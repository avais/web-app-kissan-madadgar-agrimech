import { Component, ElementRef, HostListener, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule, formatDate, formatNumber } from '@angular/common';
import { Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { Subject, Subscription, firstValueFrom } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import * as XLSX from 'xlsx';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  FarmerBookingsService, FarmerRow, FarmerTiles, FarmerBooking, FarmerFilters, FarmerStatus,
  DistrictQuotaReport, DistrictQuotaRow
} from '../../../core/services/farmer-bookings.service';
import { DistrictService, District } from '../../../core/services/district.service';

/** Rows per request while exporting: the server allows up to 200. */
const EXPORT_PAGE = 200;
const URDU = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;

@Component({
  selector: 'app-farmer-wise-acres',
  standalone: true,
  imports: [
    CommonModule, FormsModule, MatIconModule, MatButtonModule, MatSelectModule, MatFormFieldModule,
    MatInputModule, MatCheckboxModule, MatDatepickerModule, MatPaginatorModule, MatProgressBarModule,
    MatSnackBarModule
  ],
  template: `
    <div class="fwa-page">
      <!-- Export progress (Excel / PDF): fetched page by page -->
      <div class="loading-overlay" *ngIf="exporting()" role="alertdialog" aria-busy="true" aria-label="Export in progress">
        <div class="export-progress-card">
          <div class="export-progress-header">
            <mat-icon class="export-icon" [class.pdf]="exportKind() === 'pdf'">{{ exportKind() === 'pdf' ? 'picture_as_pdf' : 'file_download' }}</mat-icon>
            <div class="export-title">{{ exportKind() === 'pdf' ? 'Preparing PDF Report' : 'Exporting to Excel' }}</div>
          </div>
          <div class="export-percent-badge">{{ exportPercent() }}% Completed</div>
          <div class="export-progress-bar-wrap">
            <mat-progress-bar mode="determinate" [value]="exportPercent()"></mat-progress-bar>
          </div>
          <div class="export-status-text">{{ exportStage() }}</div>
          <button mat-stroked-button type="button" class="cancel-btn" (click)="cancelExport()">Cancel</button>
        </div>
      </div>

      <!-- Header + tiles: pinned to the top, so the figures for the current filters stay in view -->
      <div class="fwa-header">
        <div class="title-area">
          <div class="icon-wrap"><mat-icon>groups</mat-icon></div>
          <div>
            <h1>Farmer-wise Acres</h1>
            <p class="applied" [class.on]="activeFilters() > 0">
              <mat-icon>{{ activeFilters() > 0 ? 'filter_alt' : 'public' }}</mat-icon>
              <span>{{ activeFilters() > 0 ? 'Figures for ' + filterSummary().replace('Filters: ', '') : 'Figures for all farmers' }}</span>
            </p>
          </div>
        </div>
        <div class="tiles" *ngIf="tiles() as t" [class.dim-load]="loading()">
          <div class="tile"><span class="v">{{ t.farmers | number }}</span><span class="l">Farmers</span></div>
          <div class="tile prov" title="Service providers who worked for the farmers shown">
            <span class="v">{{ t.providers | number }}</span><span class="l">Providers</span></div>
          <div class="tile ok clickable" [class.on]="status === 'ELIGIBLE'" (click)="toggleStatus('ELIGIBLE')"
               title="At least one booking Qualified for Subsidy">
            <span class="v">{{ t.eligible | number }}</span><span class="l">Eligible</span></div>
          <div class="tile warn clickable" [class.on]="status === 'NEEDS_DO'" (click)="toggleStatus('NEEDS_DO')"
               title="Acres waiting for District Officer approval">
            <span class="v">{{ t.needsDistrictOfficer | number }}</span><span class="l">Needs DO</span></div>
          <div class="tile bad clickable" [class.on]="status === 'NOT_ELIGIBLE'" (click)="toggleStatus('NOT_ELIGIBLE')"
               title="Every finished booking Disqualified">
            <span class="v">{{ t.notEligible | number }}</span><span class="l">Not Eligible</span></div>
          <div class="tile grey clickable" [class.on]="status === 'UNDER_CALCULATION'" (click)="toggleStatus('UNDER_CALCULATION')"
               title="Finished bookings not decided yet">
            <span class="v">{{ t.underCalculation | number }}</span><span class="l">Under Calc.</span></div>
          <div class="tile cap clickable" [class.on]="reachedCap" (click)="reachedCap = !reachedCap; apply()"
               title="Farmers who reached the {{ t.maxAcresPerFarmer }}-acre subsidy limit">
            <span class="v">{{ t.atCap | number }}</span><span class="l">At {{ t.maxAcresPerFarmer }} Ac</span></div>
          <div class="tile acres" title="Subsidy acres of all farmers shown">
            <span class="v">{{ t.subsidyAcres | number:'1.0-1' }}</span><span class="l">Subsidy Ac.</span></div>
        </div>

        <!-- Annexure-II subsidy quota: selected district, else Punjab -->
        <div class="quota" *ngIf="tiles()?.quota as q" [class.dim-load]="loading()" [class.none]="q.acres <= 0">
          <!-- left: what quota -->
          <div class="q-head">
            <mat-icon>flag</mat-icon>
            <div class="q-name">
              <span class="q-title">Quota {{ q.financialYear }} · <b class="q-area">{{ q.area }}</b></span>
              <span class="q-total" *ngIf="q.acres > 0"><b>{{ q.acres | number }}</b> ac
                <span class="q-next" *ngIf="q.nextYearAcres" title="Annexure-II allocation for the next financial year">
                  <mat-icon>trending_up</mat-icon>{{ q.nextYearAcres | number }} in {{ q.nextFinancialYear }}</span></span>
            </div>
          </div>

          <!-- middle: bar + figures -->
          <div class="q-mid" *ngIf="q.acres > 0; else noQuota">
            <div class="q-bar" role="img"
                 [attr.aria-label]="(q.usedAcres | number:'1.0-1') + ' of ' + q.acres + ' acres used'">
              <span class="seg used" [style.width.%]="barPct(q.usedAcres, q.acres)"></span>
              <span class="seg pend" [style.width.%]="barPct(q.pendingAcres, q.acres, q.usedAcres)"></span>
            </div>
            <div class="q-nums">
              <span class="n used" title="Subsidy acres of Qualified bookings">
                <i></i>Eligible <b>{{ q.usedAcres | number:'1.0-1' }}</b></span>
              <span class="n pend" *ngIf="q.pendingAcres > 0" title="Acres waiting for District Officer approval">
                <i></i>Pending DO <b>{{ q.pendingAcres | number:'1.0-1' }}</b></span>
              <span class="n rem" *ngIf="q.usedAcres <= q.acres">
                <i></i>Remaining <b>{{ q.remainingAcres | number:'1.0-1' }}</b></span>
              <span class="n over" *ngIf="q.usedAcres > q.acres">
                <mat-icon>warning</mat-icon>Over by <b>{{ (q.usedAcres - q.acres) | number:'1.0-1' }}</b></span>
            </div>
          </div>
          <ng-template #noQuota>
            <div class="q-none"><mat-icon>info</mat-icon>No rental subsidy quota for {{ q.area }} in Annexure-II
              <span *ngIf="q.usedAcres > 0"> · {{ q.usedAcres | number:'1.0-1' }} eligible acres</span></div>
          </ng-template>

          <!-- right: share used + every district -->
          <div class="q-right">
            <span class="pct" *ngIf="q.acres > 0" [class.over]="q.usedAcres > q.acres">{{ q.usedPct | number:'1.0-1' }}%</span>
            <button mat-stroked-button type="button" class="dw-btn" (click)="openDistrictWise()"
                    title="The same quota bar for every district">
              <mat-icon>stacked_bar_chart</mat-icon> View District-Wise
            </button>
          </div>
        </div>
      </div>

      <!-- Filters: search always visible, the rest behind the Filters button -->
      <div class="fwa-filters">
        <div class="search-row">
          <mat-form-field appearance="outline" class="search">
            <mat-label>Search farmer name, CNIC or mobile</mat-label>
            <input matInput [(ngModel)]="search" (input)="typed$.next()" (keyup.enter)="apply()" placeholder="e.g. Aslam or 35201-1234567-9">
            <mat-icon matSuffix>search</mat-icon>
          </mat-form-field>

          <button mat-stroked-button type="button" class="filters-btn" [class.open]="filtersOpen()" (click)="toggleFilters()">
            <mat-icon>tune</mat-icon>
            <span>Filters</span>
            <span class="filter-count" *ngIf="drawerFilters() > 0">{{ drawerFilters() }}</span>
            <mat-icon class="chev">{{ filtersOpen() ? 'expand_less' : 'expand_more' }}</mat-icon>
          </button>
          <button mat-stroked-button type="button" class="clear-btn" (click)="clear()" [disabled]="activeFilters() === 0">
            <mat-icon>filter_alt_off</mat-icon> Clear
          </button>

          <div class="actions">
            <button mat-flat-button type="button" class="xls" (click)="export('excel')" [disabled]="!total()">
              <mat-icon>table_view</mat-icon> Excel
            </button>
            <button mat-flat-button type="button" class="pdf" (click)="export('pdf')" [disabled]="!total()">
              <mat-icon>picture_as_pdf</mat-icon> PDF
            </button>
          </div>
        </div>

        <div class="drawer" *ngIf="filtersOpen()">
          <mat-form-field appearance="outline" class="provider-field">
            <mat-label>Service Provider</mat-label>
            <input matInput [(ngModel)]="provider" (input)="typed$.next()" (keyup.enter)="apply()"
                   placeholder="Name, CNIC or mobile">
            <mat-icon matSuffix>engineering</mat-icon>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Work District</mat-label>
            <!-- several districts can be ticked; the list reloads when the dropdown closes -->
            <mat-select multiple [ngModel]="districtModel" (ngModelChange)="onDistrictPick($event)"
                        (closed)="districtClosed()">
              <mat-select-trigger>{{ districtLabel() }}</mat-select-trigger>
              <mat-option [value]="ALL">All Districts</mat-option>
              <mat-option *ngFor="let d of districts()" [value]="d.name">{{ d.name }}</mat-option>
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Farmer Status</mat-label>
            <mat-select [(ngModel)]="status" (selectionChange)="apply()">
              <mat-option value="All">All Farmers</mat-option>
              <mat-option value="ELIGIBLE">Eligible</mat-option>
              <mat-option value="NEEDS_DO">Needs District Officer</mat-option>
              <mat-option value="NOT_ELIGIBLE">Not Eligible</mat-option>
              <mat-option value="UNDER_CALCULATION">Under Calculation</mat-option>
              <mat-option value="NO_COMPLETED_WORK">No Completed Work</mat-option>
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Subsidy Acres</mat-label>
            <mat-select [(ngModel)]="acresBand" (selectionChange)="apply()">
              <mat-option value="all">Any</mat-option>
              <mat-option value="zero">0 ac</mat-option>
              <mat-option value="0-1">Up to 1 ac</mat-option>
              <mat-option value="1-3">1 – 3 ac</mat-option>
              <mat-option value="3-5">3 – 5 ac</mat-option>
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Bookings</mat-label>
            <mat-select [(ngModel)]="minBookings" (selectionChange)="apply()">
              <mat-option [value]="1">Any</mat-option>
              <mat-option [value]="2">2 or more</mat-option>
              <mat-option [value]="3">3 or more</mat-option>
              <mat-option [value]="5">5 or more</mat-option>
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Booked From</mat-label>
            <input matInput [matDatepicker]="fromPicker" [(ngModel)]="dateFrom" [max]="dateTo" (dateChange)="apply()"
                   (click)="fromPicker.open()" readonly placeholder="Any date">
            <mat-datepicker-toggle matIconSuffix [for]="fromPicker"></mat-datepicker-toggle>
            <mat-datepicker #fromPicker></mat-datepicker>
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>Booked To</mat-label>
            <input matInput [matDatepicker]="toPicker" [(ngModel)]="dateTo" [min]="dateFrom" (dateChange)="apply()"
                   (click)="toPicker.open()" readonly placeholder="Any date">
            <mat-datepicker-toggle matIconSuffix [for]="toPicker"></mat-datepicker-toggle>
            <mat-datepicker #toPicker></mat-datepicker>
          </mat-form-field>

          <div class="checks">
            <mat-checkbox [(ngModel)]="multiAccount" (change)="apply()"
                          title="Same CNIC registered on more than one account">More than one account</mat-checkbox>
            <mat-checkbox [(ngModel)]="multiDistrict" (change)="apply()"
                          title="Bookings worked in more than one district">Worked in 2+ districts</mat-checkbox>
          </div>
        </div>
      </div>

      <!-- Table -->
      <div class="fwa-table-card">
        <mat-progress-bar mode="indeterminate" *ngIf="loading()"></mat-progress-bar>
        <div class="table-scroll">
          <table class="fwa-table">
            <thead>
              <tr>
                <th class="exp"></th>
                <th class="sortable" (click)="sortBy('name')">Farmer <mat-icon>{{ sortIcon('name') }}</mat-icon></th>
                <th class="sortable" (click)="sortBy('district')">District <mat-icon>{{ sortIcon('district') }}</mat-icon></th>
                <th class="num sortable" (click)="sortBy('bookings')">Bookings <mat-icon>{{ sortIcon('bookings') }}</mat-icon></th>
                <th class="num sortable" (click)="sortBy('bookedAcres')">Booked Ac <mat-icon>{{ sortIcon('bookedAcres') }}</mat-icon></th>
                <th class="num sortable" (click)="sortBy('trackerAcres')">Tracker Ac <mat-icon>{{ sortIcon('trackerAcres') }}</mat-icon></th>
                <th class="sortable sub-col" (click)="sortBy('subsidyAcres')">Subsidy Ac <mat-icon>{{ sortIcon('subsidyAcres') }}</mat-icon></th>
                <th>Verdicts</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <ng-container *ngFor="let r of rows(); trackBy: trackPerson">
                <tr class="farmer-row" [class.open]="openPerson() === r.person" (click)="toggle(r)">
                  <td class="exp"><mat-icon>{{ openPerson() === r.person ? 'expand_less' : 'expand_more' }}</mat-icon></td>
                  <td>
                    <div class="f-name" [class.urdu]="isUrdu(r.name)">{{ r.name || 'Unknown farmer' }}</div>
                    <div class="f-line" title="Mobile">
                      <mat-icon>smartphone</mat-icon>
                      <span>{{ r.phone || '—' }}</span>
                    </div>
                    <div class="f-line" title="CNIC">
                      <mat-icon>badge</mat-icon>
                      <span>{{ formatCnic(r.cnic) }}</span>
                      <span class="acc" *ngIf="r.accounts > 1" title="Same CNIC on {{ r.accounts }} accounts">{{ r.accounts }} accounts</span>
                    </div>
                  </td>
                  <td>
                    {{ r.district || '—' }}
                    <span class="more" *ngIf="r.districts > 1" title="Bookings in {{ r.districts }} districts">+{{ r.districts - 1 }}</span>
                  </td>
                  <td class="num"><b>{{ r.finished }}</b><span class="dim">/{{ r.bookings }}</span></td>
                  <td class="num">{{ r.bookedAcres | number:'1.0-2' }}</td>
                  <td class="num">{{ r.trackerAcres | number:'1.0-2' }}</td>
                  <td class="sub-col">
                    <div class="sub-cell" [title]="(r.subsidyAcres | number:'1.0-2') + ' of ' + cap() + ' ac'">
                      <b>{{ r.subsidyAcres | number:'1.0-2' }}</b>
                      <div class="bar"><span [style.width.%]="capPct(r.subsidyAcres)" [class.full]="r.subsidyAcres >= cap() - 0.005"></span></div>
                    </div>
                  </td>
                  <td>
                    <div class="chips">
                      <span class="chip q" *ngIf="r.qualified" title="Qualified">{{ r.qualified }}</span>
                      <span class="chip o" *ngIf="r.districtOfficer" title="Needs District Officer Approval">{{ r.districtOfficer }}</span>
                      <span class="chip x" *ngIf="r.disqualified" title="Disqualified">{{ r.disqualified }}</span>
                      <span class="chip u" *ngIf="r.underCalculation" title="Under Calculation">{{ r.underCalculation }}</span>
                      <span class="dim" *ngIf="!r.finished">—</span>
                    </div>
                  </td>
                  <td><span class="status" [ngClass]="'s-' + r.status">{{ statusLabel(r.status) }}</span></td>
                </tr>

                <!-- The farmer's bookings -->
                <tr class="detail-row" *ngIf="openPerson() === r.person">
                  <td colspan="9">
                    <div class="detail-loading" *ngIf="detailLoading()">Loading bookings…</div>
                    <!-- One card per booking: booking | provider | operator | acres | verdict -->
                    <div class="bk-list" *ngIf="!detailLoading()">
                      <div class="bk" *ngFor="let b of detail()" (click)="$event.stopPropagation()">
                        <div class="bk-id">
                          <a (click)="openBooking(b.id)" title="Open this booking on the Farming Operation page">
                            #FL-{{ b.id }} <mat-icon>open_in_new</mat-icon></a>
                          <div class="meta">
                            <span title="When the farmer booked"><mat-icon>event_available</mat-icon>Booked {{ b.createdOn ? (b.createdOn | date:'MMM d, h:mm a') : '—' }}</span>
                            <span title="Work date"><mat-icon>agriculture</mat-icon>Work {{ b.date ? (b.date | date:'mediumDate') : '—' }}</span>
                            <span title="Where the work was done"><mat-icon>place</mat-icon>{{ b.district || '—' }}</span>
                          </div>
                          <span class="st" [ngClass]="'st-' + b.status">{{ bookingStatus(b.status) }}</span>
                        </div>

                        <div class="who" [class.wide]="!hasOperator(b)">
                          <div class="person">
                            <div class="av prov">{{ initials(b.providerName) }}</div>
                            <div class="p-body">
                              <div class="role prov">Service Provider</div>
                              <div class="pname" [class.urdu]="isUrdu(b.providerName)">{{ b.providerName || 'Unknown provider' }}</div>
                              <div class="contact">
                                <a class="pill call" *ngIf="b.providerPhone" [href]="'tel:' + b.providerPhone" title="Call">
                                  <mat-icon>call</mat-icon>{{ b.providerPhone }}</a>
                                <span class="pill" *ngIf="b.providerCnic" title="CNIC">
                                  <mat-icon>badge</mat-icon>{{ formatCnic(b.providerCnic) }}
                                  <mat-icon class="copy" (click)="copy(b.providerCnic)" title="Copy CNIC">content_copy</mat-icon></span>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div class="who" *ngIf="hasOperator(b)">
                          <div class="person">
                            <div class="av op">{{ initials(b.operatorName) }}</div>
                            <div class="p-body">
                              <div class="role op">Operator</div>
                              <div class="pname" [class.urdu]="isUrdu(b.operatorName)">{{ b.operatorName || 'Name not given' }}</div>
                              <div class="contact">
                                <a class="pill call" *ngIf="b.operatorPhone" [href]="'tel:' + b.operatorPhone" title="Call">
                                  <mat-icon>call</mat-icon>{{ b.operatorPhone }}</a>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div class="acres">
                          <div class="ac"><b>{{ b.bookedAcres | number:'1.0-2' }}</b><small>Booked</small></div>
                          <div class="ac" [class.zero]="b.trackerAcres === 0"><b>{{ b.trackerAcres == null ? '—' : (b.trackerAcres | number:'1.0-2') }}</b><small>Tracker</small></div>
                          <div class="ac sub" [class.zero]="b.subsidyAcres === 0"><b>{{ b.subsidyAcres == null ? '—' : (b.subsidyAcres | number:'1.0-2') }}</b><small>Subsidy</small></div>
                        </div>

                        <div class="vcol">
                          <span class="verdict" *ngIf="isFinished(b.status); else noVerdict" [ngClass]="verdictClass(b.verdict)">
                            {{ verdictShort(b.verdict) }}<b *ngIf="b.score != null"> · {{ b.score }}</b></span>
                          <ng-template #noVerdict><span class="dim">Not finished</span></ng-template>
                          <a class="vlink" (click)="openJourney(b.id)" title="Map, tracker data and subsidy review">
                            <mat-icon>map</mat-icon>Tracker data</a>
                        </div>
                      </div>
                      <div class="detail-loading" *ngIf="!detail().length">No bookings in this date range.</div>
                    </div>
                  </td>
                </tr>
              </ng-container>

              <tr *ngIf="!loading() && rows().length === 0">
                <td colspan="9" class="empty">
                  <mat-icon>person_search</mat-icon>
                  <div>No farmers match these filters.</div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <mat-paginator [length]="total()" [pageSize]="size()" [pageIndex]="page()" [pageSizeOptions]="[25, 50, 100]"
                       (page)="onPage($event)" aria-label="Farmer pages"></mat-paginator>
      </div>

      <!-- District-wise quota: the same bar for every district, slides in from the right -->
      <div class="dw-backdrop" *ngIf="dwOpen()" (click)="closeDistrictWise()"></div>
      <aside class="dw-panel" [class.open]="dwOpen()" role="dialog" aria-label="District-wise subsidy quota"
             [attr.aria-hidden]="!dwOpen()">
        <div class="dw-head">
          <div class="dw-titles">
            <h2>District-wise Quota <span class="fy" *ngIf="dw() as r">{{ r.financialYear }}</span></h2>
            <p>Eligible and pending DO acres against each district's Annexure-II allocation<span *ngIf="dwOtherFilters()">
              · other filters applied</span></p>
          </div>
          <button mat-icon-button type="button" (click)="closeDistrictWise()" aria-label="Close"><mat-icon>close</mat-icon></button>
        </div>
        <mat-progress-bar mode="indeterminate" *ngIf="dwLoading()"></mat-progress-bar>

        <ng-container *ngIf="dw() as r">
          <!-- whole area first -->
          <div class="dw-total" *ngIf="r.total as t">
            <div class="dw-r1">
              <span class="dw-name"><mat-icon>flag</mat-icon>{{ t.area }}</span>
              <span class="dw-quota"><b>{{ t.acres | number }}</b> ac quota</span>
              <span class="dw-pct" *ngIf="t.acres > 0" [class.over]="t.usedAcres > t.acres">{{ t.usedPct | number:'1.0-1' }}%</span>
            </div>
            <div class="q-bar" *ngIf="t.acres > 0">
              <span class="seg used" [style.width.%]="barPct(t.usedAcres, t.acres)"></span>
              <span class="seg pend" [style.width.%]="barPct(t.pendingAcres, t.acres, t.usedAcres)"></span>
            </div>
            <div class="q-nums">
              <span class="n used"><i></i>Eligible <b>{{ t.usedAcres | number:'1.0-1' }}</b></span>
              <span class="n pend" *ngIf="t.pendingAcres > 0"><i></i>Pending DO <b>{{ t.pendingAcres | number:'1.0-1' }}</b></span>
              <span class="n rem" *ngIf="t.usedAcres <= t.acres"><i></i>Remaining <b>{{ t.remainingAcres | number:'1.0-1' }}</b></span>
            </div>
          </div>

          <div class="dw-tools">
            <span class="dw-sort-label">Sort</span>
            <button type="button" *ngFor="let s of dwSorts" [class.on]="dwSort() === s.key" (click)="dwSort.set(s.key)">{{ s.label }}</button>
          </div>
          <p class="dw-hint"><mat-icon>touch_app</mat-icon>Click a district to add it to the filter; click again to remove it.</p>

          <div class="dw-list">
            <div class="dw-row" *ngFor="let d of dwRows(); trackBy: trackDistrict" role="button"
                 [attr.tabindex]="d.unknownLocation ? -1 : 0" [attr.aria-pressed]="isPicked(d)"
                 [class.picked]="isPicked(d)" [class.noq]="d.acres <= 0" [class.unknown]="d.unknownLocation"
                 (click)="toggleDistrict(d)" (keydown.enter)="toggleDistrict(d)" (keydown.space)="$event.preventDefault(); toggleDistrict(d)">
              <div class="dw-r1">
                <span class="dw-name">
                  <mat-icon class="tick" *ngIf="!d.unknownLocation">{{ isPicked(d) ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon>
                  <mat-icon class="tick" *ngIf="d.unknownLocation">help_outline</mat-icon>{{ d.district }}</span>
                <span class="dw-quota" *ngIf="d.acres > 0"><b>{{ d.acres | number }}</b> ac</span>
                <span class="dw-quota none" *ngIf="d.acres <= 0">{{ d.unknownLocation ? 'No district' : 'No quota' }}</span>
                <span class="dw-pct" *ngIf="d.acres > 0" [class.over]="d.usedAcres > d.acres">{{ d.usedPct | number:'1.0-1' }}%</span>
              </div>
              <div class="q-bar" *ngIf="d.acres > 0">
                <span class="seg used" [style.width.%]="barPct(d.usedAcres, d.acres)"></span>
                <span class="seg pend" [style.width.%]="barPct(d.pendingAcres, d.acres, d.usedAcres)"></span>
              </div>
              <div class="q-nums">
                <span class="n used"><i></i>Eligible <b>{{ d.usedAcres | number:'1.0-1' }}</b></span>
                <span class="n pend" *ngIf="d.pendingAcres > 0"><i></i>Pending DO <b>{{ d.pendingAcres | number:'1.0-1' }}</b></span>
                <span class="n rem" *ngIf="d.acres > 0 && d.usedAcres <= d.acres"><i></i>Remaining <b>{{ d.remainingAcres | number:'1.0-1' }}</b></span>
                <span class="n over" *ngIf="d.acres > 0 && d.usedAcres > d.acres"><mat-icon>warning</mat-icon>Over by
                  <b>{{ (d.usedAcres - d.acres) | number:'1.0-1' }}</b></span>
                <span class="n farmers" title="Farmers whose main work lies in this district">
                  <mat-icon>groups</mat-icon><b>{{ d.farmers | number }}</b> farmers</span>
              </div>
            </div>
          </div>
        </ng-container>

        <div class="dw-error" *ngIf="dwError()">
          <mat-icon>error_outline</mat-icon>Could not load the districts.
          <button mat-stroked-button type="button" (click)="loadDistrictWise()">Try again</button>
        </div>
      </aside>
    </div>
  `,
  styles: [`
    :host { display: block; }
    /* the portal shell already pads the page, so only a thin edge here */
    .fwa-page { padding: 12px 8px 20px 0; display: flex; flex-direction: column; gap: 14px; font-family: inherit; }

    .fwa-header {
      background: #fff; border: 1px solid #f1f5f9; border-radius: 16px; padding: 16px 22px;
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.02);
      .title-area { display: flex; align-items: center; gap: 14px; }
      .icon-wrap { width: 44px; height: 44px; border-radius: 12px; background: #10b98115; color: #10b981;
                   display: flex; align-items: center; justify-content: center; }
      h1 { margin: 0; font-size: 20px; font-weight: 800; color: #1e293b; letter-spacing: -0.4px; }
      .applied {
        display: flex; align-items: center; gap: 5px; margin: 3px 0 0; font-size: 12px; color: #64748b;
        mat-icon { font-size: 15px; width: 15px; height: 15px; }
        span { max-width: 560px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        &.on { color: #047857; font-weight: 700; }
      }
    }
    /* scrolls away with the page, so the farmer list gets the whole screen */
    .fwa-header { padding: 12px 18px; gap: 12px; }
    .tiles { display: flex; flex-wrap: wrap; gap: 10px; transition: opacity 0.2s; }
    .tiles.dim-load { opacity: 0.55; }

    /* Annexure-II quota: used (eligible) + pending DO over the allocation */
    /* one compact line: quota name | bar + figures | share used */
    .quota {
      flex: 1 1 100%;
      display: grid; grid-template-columns: auto 1fr auto; align-items: center; column-gap: 18px;
      border: 1px solid #e2e8f0; border-radius: 12px; padding: 8px 14px;
      background: linear-gradient(90deg, #f0fdf4 0%, #ffffff 55%); transition: opacity 0.2s;
      &.dim-load { opacity: 0.55; }
      .q-head { display: flex; align-items: center; gap: 8px; min-width: 0;
        > mat-icon { font-size: 18px; width: 18px; height: 18px; color: #047857; }
        .q-name { display: flex; flex-direction: column; line-height: 1.25; }
        .q-title { font-size: 11.5px; font-weight: 700; color: #475569; white-space: nowrap; }
        .q-area { color: #047857; font-weight: 800; }
        .q-total { font-size: 12px; color: #334155; white-space: nowrap; display: inline-flex; align-items: center; gap: 8px;
          b { font-size: 16px; color: #0f172a; } }
        .q-next { display: inline-flex; align-items: center; gap: 3px; color: #4338ca; font-weight: 700; font-size: 10.5px;
                  background: #eef2ff; border-radius: 999px; padding: 1px 7px;
          mat-icon { font-size: 13px; width: 13px; height: 13px; } } }
      .q-mid { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
      .q-right { display: flex; align-items: center; gap: 12px; }
      .pct { font-size: 20px; font-weight: 800; color: #047857; }
      .pct.over { color: #b91c1c; }
      .dw-btn { height: 32px; border-radius: 9px; font-size: 12px; font-weight: 700; color: #047857;
        border-color: #a7f3d0; background: #fff; white-space: nowrap;
        mat-icon { font-size: 17px; width: 17px; height: 17px; margin-right: 4px; } }
      .q-none { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: #64748b;
        mat-icon { font-size: 16px; width: 16px; height: 16px; } }
    }
    /* quota bar + figures: the header card and every district in the side panel */
    .q-bar { display: flex; height: 8px; border-radius: 5px; background: #e2e8f0; overflow: hidden;
      .seg { height: 100%; transition: width 0.4s; }
      .used { background: linear-gradient(90deg, #10b981, #059669); }
      .pend { background: repeating-linear-gradient(45deg, #f59e0b, #f59e0b 4px, #fbbf24 4px, #fbbf24 8px); } }
    .q-nums { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; font-size: 11.5px; color: #475569;
      .n { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; b { color: #0f172a; font-size: 12.5px; }
        i { width: 8px; height: 8px; border-radius: 2px; display: inline-block; } }
      .n.used i { background: #10b981; }
      .n.pend i { background: #f59e0b; }
      .n.rem i { background: #e2e8f0; border: 1px solid #cbd5e1; }
      .n.over { color: #b91c1c; font-weight: 700; mat-icon { font-size: 15px; width: 15px; height: 15px; } }
      .n.farmers { margin-left: auto; color: #64748b; mat-icon { font-size: 15px; width: 15px; height: 15px; } } }
    @media (max-width: 760px) {
      .quota { grid-template-columns: 1fr auto; row-gap: 6px;
        .q-mid, .q-none { grid-column: 1 / -1; grid-row: 2; } }
    }

    /* District-wise quota panel */
    .dw-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.32); z-index: 1000;
                   animation: dw-fade 0.2s ease-out; }
    @keyframes dw-fade { from { opacity: 0; } to { opacity: 1; } }
    .dw-panel {
      position: fixed; top: 0; right: 0; bottom: 0; width: min(560px, 100vw); z-index: 1001;
      background: #f8fafc; box-shadow: -18px 0 40px rgba(15, 23, 42, 0.18);
      display: flex; flex-direction: column; transform: translateX(105%); visibility: hidden;
      transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1), visibility 0s linear 0.28s;
      &.open { transform: none; visibility: visible; transition: transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1); }
    }
    .dw-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px;
      padding: 18px 16px 12px 20px; background: #fff; border-bottom: 1px solid #e2e8f0;
      h2 { margin: 0; font-size: 18px; font-weight: 800; color: #1e293b; letter-spacing: -0.3px; }
      .fy { font-size: 12px; font-weight: 700; color: #047857; background: #ecfdf5; border-radius: 999px;
            padding: 2px 8px; margin-left: 6px; vertical-align: middle; }
      p { margin: 4px 0 0; font-size: 12px; color: #64748b; } }
    .dw-total { margin: 14px 16px 6px; padding: 12px 14px; border-radius: 12px; border: 1px solid #a7f3d0;
      background: linear-gradient(90deg, #ecfdf5 0%, #ffffff 70%); display: flex; flex-direction: column; gap: 7px;
      .q-bar { height: 10px; } }
    .dw-r1 { display: flex; align-items: center; gap: 10px; min-width: 0;
      .dw-name { display: inline-flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 800; color: #0f172a;
        min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        mat-icon { font-size: 17px; width: 17px; height: 17px; color: #047857; flex: none; } }
      .dw-quota { font-size: 11.5px; color: #64748b; white-space: nowrap; b { color: #334155; } }
      .dw-quota.none { background: #f1f5f9; border-radius: 999px; padding: 1px 8px; font-weight: 700; }
      .dw-pct { margin-left: auto; font-size: 16px; font-weight: 800; color: #047857; }
      .dw-pct.over { color: #b91c1c; } }
    .dw-tools { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 8px 16px 0;
      .dw-sort-label { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; color: #94a3b8; margin-right: 2px; }
      button { border: 1px solid #e2e8f0; background: #fff; color: #475569; border-radius: 999px; padding: 4px 11px;
        font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
        &:hover { border-color: #a7f3d0; }
        &.on { background: #047857; border-color: #047857; color: #fff; } } }
    .dw-hint { display: flex; align-items: center; gap: 5px; margin: 8px 16px 6px; font-size: 11.5px; color: #64748b;
      mat-icon { font-size: 15px; width: 15px; height: 15px; } }
    .dw-list { flex: 1; overflow-y: auto; padding: 2px 16px 20px; display: flex; flex-direction: column; gap: 8px; }
    .dw-row { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px;
      display: flex; flex-direction: column; gap: 6px; cursor: pointer; outline: none;
      transition: border-color 0.15s, box-shadow 0.15s;
      .tick { color: #cbd5e1 !important; }
      &:hover, &:focus-visible { border-color: #6ee7b7; box-shadow: 0 4px 14px rgba(16, 185, 129, 0.12); }
      &.picked { border-color: #10b981; background: #f0fdf4; .tick { color: #059669 !important; } }
      &.noq { background: #fcfcfd; }
      &.unknown { cursor: default; .dw-name { color: #64748b; } &:hover { border-color: #e2e8f0; box-shadow: none; } } }
    .dw-error { display: flex; align-items: center; gap: 8px; margin: 16px; padding: 12px; border-radius: 10px;
      background: #fef2f2; color: #b91c1c; font-size: 13px; button { margin-left: auto; } }
    .tile {
      background: #f1f5f9; border-radius: 12px; padding: 8px 14px; min-width: 86px; box-sizing: border-box;
      display: flex; flex-direction: column; align-items: center; border: 1px solid transparent;
      .v { font-size: 16px; font-weight: 800; color: #1e293b; }
      .l { font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; color: #64748b; white-space: nowrap; }
      &.clickable { cursor: pointer; user-select: none; }
      &.clickable:hover { transform: translateY(-1px); }
      &.ok { background: #ecfdf5; .v, .l { color: #047857; } }
      &.warn { background: #fffbeb; .v, .l { color: #b45309; } }
      &.bad { background: #fef2f2; .v, .l { color: #b91c1c; } }
      &.grey { background: #f1f5f9; .v, .l { color: #475569; } }
      &.cap { background: #eef2ff; .v, .l { color: #4338ca; } }
      &.acres { background: #f0fdf4; .v, .l { color: #15803d; } }
      &.prov { background: #ecfeff; .v, .l { color: #0e7490; } }
      &.on { border-color: currentColor; box-shadow: 0 0 0 3px rgba(5,150,105,0.12); }
      &.ok.on { border-color: #047857; } &.warn.on { border-color: #b45309; } &.bad.on { border-color: #b91c1c; }
      &.grey.on { border-color: #475569; } &.cap.on { border-color: #4338ca; }
    }

    .fwa-filters {
      background: #fff; border: 1px solid #f1f5f9; border-radius: 16px; padding: 14px 18px 0;
      .search-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
      .search-row > button { margin-bottom: 18px; height: 44px; }
      .drawer { display: flex; flex-wrap: wrap; gap: 12px; align-items: center;
                border-top: 1px solid #f1f5f9; padding-top: 14px; }
      mat-form-field { width: 200px; }
      .search { flex: 1 1 320px; min-width: 240px; }
      .provider-field { width: 260px; }
      .filters-btn { display: inline-flex; align-items: center; gap: 4px; color: #047857; border-color: #a7f3d0;
        &.open { background: #ecfdf5; }
        .chev { margin-left: 2px; } }
      .filter-count { background: #10b981; color: #fff; border-radius: 999px; padding: 0 7px; font-size: 11px;
                      font-weight: 800; margin-left: 4px; line-height: 18px; }
      .checks { display: flex; gap: 14px; flex-wrap: wrap; margin-bottom: 18px; }
      .actions { margin-left: auto; display: flex; gap: 8px; margin-bottom: 18px; flex-wrap: wrap; }
      .xls { background: #047857; color: #fff; }
      .pdf { background: #b91c1c; color: #fff; }
      .actions button[disabled] { opacity: 0.5; }
    }

    .fwa-table-card { background: #fff; border: 1px solid #f1f5f9; border-radius: 16px; overflow: hidden; }
    .table-scroll { overflow-x: auto; }
    .fwa-table {
      width: 100%; border-collapse: collapse; font-size: 13px; min-width: 980px;
      th { text-align: left; font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.4px; color: #64748b;
           font-weight: 700; padding: 10px 10px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
      th.sortable { cursor: pointer; user-select: none; }
      th mat-icon { font-size: 14px; width: 14px; height: 14px; vertical-align: middle; color: #94a3b8; }
      td { padding: 9px 10px; border-bottom: 1px solid #f1f5f9; color: #1e293b; vertical-align: middle; }
      .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .exp { width: 22px; padding-left: 6px !important; padding-right: 0 !important; color: #94a3b8; }
      .exp mat-icon { font-size: 20px; width: 20px; height: 20px; vertical-align: middle; }
      .dim { color: #94a3b8; }
      .farmer-row { cursor: pointer; }
      .farmer-row:hover { background: #f8fafc; }
      .farmer-row.open { background: #f0fdf4; }
      .f-name { font-weight: 700; }
      .f-name.urdu { font-family: 'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', serif; font-size: 14px; line-height: 1.9; direction: rtl; text-align: left; unicode-bidi: plaintext; }
      .f-line {
        display: flex; align-items: center; gap: 5px; margin-top: 2px;
        font-size: 11.5px; color: #64748b; font-variant-numeric: tabular-nums;
        mat-icon { font-size: 14px; width: 14px; height: 14px; color: #94a3b8; flex-shrink: 0; }
      }
      .acc { margin-left: 6px; background: #eef2ff; color: #4338ca; border-radius: 6px; padding: 1px 6px; font-weight: 700; font-size: 10.5px; }
      .more { margin-left: 4px; background: #f1f5f9; color: #475569; border-radius: 6px; padding: 1px 6px; font-weight: 700; font-size: 10.5px; }
      .sub-col { width: 140px; }
      .sub-cell { display: flex; align-items: center; gap: 8px;
        b { min-width: 34px; text-align: right; font-variant-numeric: tabular-nums; }
        .bar { flex: 1; height: 6px; background: #e2e8f0; border-radius: 3px; overflow: hidden; min-width: 50px; }
        .bar span { display: block; height: 100%; background: #10b981; }
        .bar span.full { background: #4338ca; } }
      .chips { display: flex; gap: 4px; }
      .chip { min-width: 22px; text-align: center; border-radius: 6px; padding: 2px 6px; font-size: 11px; font-weight: 800; }
      .chip.q { background: #dcfce7; color: #166534; }
      .chip.o { background: #fef3c7; color: #92400e; }
      .chip.x { background: #fee2e2; color: #991b1b; }
      .chip.u { background: #f1f5f9; color: #475569; }
      .status { border-radius: 999px; padding: 3px 10px; font-size: 11px; font-weight: 800; white-space: nowrap; }
      .s-ELIGIBLE { background: #dcfce7; color: #166534; }
      .s-NEEDS_DO { background: #fef3c7; color: #92400e; }
      .s-NOT_ELIGIBLE { background: #fee2e2; color: #991b1b; }
      .s-UNDER_CALCULATION { background: #f1f5f9; color: #475569; }
      .s-NO_COMPLETED_WORK { background: #f8fafc; color: #94a3b8; border: 1px solid #e2e8f0; }
      .empty { text-align: center; padding: 40px; color: #94a3b8;
        mat-icon { font-size: 40px; width: 40px; height: 40px; } }
    }
    .detail-row > td { background: #fbfdfc; padding: 0 10px 12px 28px; }
    .detail-loading { padding: 14px; color: #64748b; font-size: 12.5px; }

    /* The farmer's bookings: one card each */
    .bk-list { display: flex; flex-direction: column; gap: 10px; padding-top: 4px; cursor: default; }
    .bk {
      display: grid; grid-template-columns: 200px minmax(220px, 1fr) minmax(200px, 1fr) 240px 150px;
      background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; font-size: 12.5px;
      > div { padding: 12px 14px; min-width: 0; }
      > div + div { border-left: 1px dashed #e2e8f0; }
      > .who.wide { grid-column: span 2; }
      mat-icon { font-size: 14px; width: 14px; height: 14px; }
    }
    .bk-id {
      a { color: #047857; font-weight: 800; font-size: 14px; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; }
      a:hover { text-decoration: underline; }
      a mat-icon { font-size: 15px; width: 15px; height: 15px; }
      .meta { font-size: 11.5px; color: #64748b; margin-top: 6px; display: flex; flex-direction: column; gap: 3px;
        span { display: flex; align-items: center; gap: 5px; white-space: nowrap; }
        mat-icon { color: #94a3b8; } }
    }
    .st { display: inline-block; margin-top: 7px; font-size: 10.5px; font-weight: 800; padding: 2px 8px; border-radius: 6px;
          background: #f1f5f9; color: #475569; }
    .st-COMPLETED_APPROVED, .st-COMPLETED { background: #e0e7ff; color: #3730a3; }
    .st-COMPLETED_REJECTED, .st-REJECTED { background: #fee2e2; color: #991b1b; }
    .st-PENDING { background: #fef3c7; color: #92400e; }

    .person { display: flex; gap: 10px; align-items: flex-start; }
    .p-body { min-width: 0; }
    .av { width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
          font-weight: 800; font-size: 12.5px; flex-shrink: 0; }
    .av.prov { background: #ecfeff; color: #0e7490; border: 1px solid #a5f3fc; }
    .av.op { background: #fff7ed; color: #c2410c; border: 1px solid #fed7aa; }
    .role { font-size: 9.5px; font-weight: 800; letter-spacing: 0.6px; text-transform: uppercase; }
    .role.prov { color: #0e7490; }
    .role.op { color: #c2410c; }
    .pname { font-weight: 700; font-size: 13px; margin-top: 1px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .pname.urdu { font-family: 'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', serif; font-size: 14px; line-height: 1.9;
                  direction: rtl; text-align: left; unicode-bidi: plaintext; }
    .contact { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
    .pill { display: inline-flex; align-items: center; gap: 4px; font-size: 11.5px; padding: 3px 8px; border-radius: 999px;
            background: #f8fafc; border: 1px solid #e2e8f0; color: #334155; font-variant-numeric: tabular-nums;
            text-decoration: none; white-space: nowrap;
      mat-icon { color: #64748b; }
      .copy { cursor: pointer; color: #94a3b8; margin-left: 2px; }
      .copy:hover { color: #047857; } }
    .pill.call { color: #047857; border-color: #a7f3d0; background: #f0fdf4;
      mat-icon { color: #047857; } }
    .pill.call:hover { background: #dcfce7; }
    .same { font-size: 11.5px; color: #94a3b8; display: flex; align-items: center; gap: 5px; margin-top: 8px;
      mat-icon { font-size: 15px; width: 15px; height: 15px; } }

    .acres { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; align-content: center; }
    .ac { background: #f8fafc; border-radius: 10px; padding: 7px 6px; text-align: center;
      b { display: block; font-size: 15px; font-weight: 800; font-variant-numeric: tabular-nums; }
      small { font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; color: #64748b; } }
    .ac.sub { background: #eef2ff; b { color: #4338ca; } }
    .ac.zero b { color: #b91c1c; }

    .vcol { display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 6px; }
    .verdict { border-radius: 999px; padding: 4px 11px; font-size: 11.5px; font-weight: 800; white-space: nowrap; }
    .v-qualified { background: #dcfce7; color: #166534; }
    .v-officer { background: #fef3c7; color: #92400e; }
    .v-disq { background: #fee2e2; color: #991b1b; }
    .v-under { background: #f1f5f9; color: #475569; }
    .vlink { font-size: 11.5px; color: #4338ca; font-weight: 700; display: inline-flex; align-items: center; gap: 3px; cursor: pointer; }
    .vlink:hover { text-decoration: underline; }

    /* narrower screens: booking + provider + operator on one line, acres + verdict below */
    @media (max-width: 1250px) {
      .bk { grid-template-columns: 1fr 1fr 1fr; }
      .bk > div:nth-child(4) { grid-column: 1 / 3; border-left: none; border-top: 1px dashed #e2e8f0; }
      .bk > div:nth-child(5) { border-top: 1px dashed #e2e8f0; }
    }
    @media (max-width: 760px) {
      .bk { grid-template-columns: 1fr; }
      .bk > div + div { border-left: none; border-top: 1px dashed #e2e8f0; }
      .bk > div:nth-child(4) { grid-column: auto; }
    }

    /* Export progress, same as Farmer Applications */
    .loading-overlay {
      position: fixed; inset: 0; background: rgba(255,255,255,0.88); backdrop-filter: blur(10px);
      display: flex; align-items: center; justify-content: center; z-index: 10000; padding: 24px; box-sizing: border-box;
    }
    .export-progress-card {
      background: #fff; border-radius: 20px; padding: 32px 36px; width: 90%; max-width: 480px;
      box-shadow: 0 25px 50px -12px rgba(0,0,0,0.25); border: 1px solid #e2e8f0; text-align: center;
      display: flex; flex-direction: column; align-items: center; gap: 16px;
      .export-progress-header { display: flex; align-items: center; gap: 12px; }
      .export-icon { font-size: 32px; width: 32px; height: 32px; color: #10b981; }
      .export-icon.pdf { color: #b91c1c; }
      .export-title { font-size: 18px; font-weight: 700; color: #0f172a; }
      .export-percent-badge { font-size: 28px; font-weight: 800; color: #059669; letter-spacing: -0.5px; }
      .export-progress-bar-wrap { width: 100%; mat-progress-bar { height: 10px; border-radius: 5px; } }
      .export-status-text { font-size: 13px; font-weight: 600; color: #64748b; }
    }

    @media (max-width: 700px) {
      .fwa-page { padding: 8px 0 16px; }
      .fwa-filters mat-form-field { width: 100%; }
      .fwa-filters .actions { margin-left: 0; }
    }
  `]
})
export class FarmerWiseAcresComponent implements OnInit, OnDestroy {
  private api = inject(FarmerBookingsService);
  private districtService = inject(DistrictService);
  private snack = inject(MatSnackBar);
  private router = inject(Router);

  // filters
  search = '';
  /** Districts ticked in the Work District filter; empty = every district. */
  districtSel: string[] = [];
  /** What the multi-select shows: the ticked districts, or the All option alone. */
  districtModel: string[] = ['__ALL__'];
  readonly ALL = '__ALL__';
  private districtDirty = false;
  status = 'All';
  acresBand = 'all';
  minBookings = 1;
  multiAccount = false;
  multiDistrict = false;
  reachedCap = false;
  /** Service provider name, CNIC or mobile. */
  provider = '';
  dateFrom: Date | null = null;
  dateTo: Date | null = null;

  // table
  rows = signal<FarmerRow[]>([]);
  tiles = signal<FarmerTiles | null>(null);
  total = signal(0);
  page = signal(0);
  size = signal(25);
  sort = signal('subsidyAcres');
  dir = signal<'asc' | 'desc'>('desc');
  loading = signal(false);
  districts = signal<District[]>([]);

  // district-wise quota panel
  dwOpen = signal(false);
  dw = signal<DistrictQuotaReport | null>(null);
  dwLoading = signal(false);
  dwError = signal(false);
  dwSort = signal<'pct' | 'quota' | 'eligible' | 'name'>('pct');
  readonly dwSorts: { key: 'pct' | 'quota' | 'eligible' | 'name'; label: string }[] = [
    { key: 'pct', label: '% used' }, { key: 'quota', label: 'Quota' },
    { key: 'eligible', label: 'Eligible ac' }, { key: 'name', label: 'A–Z' }
  ];
  /** Districts in the chosen order; farmers with no known location always last. */
  dwRows = computed<DistrictQuotaRow[]>(() => {
    const rows = [...(this.dw()?.districts ?? [])];
    const key = this.dwSort();
    const by = (a: DistrictQuotaRow, b: DistrictQuotaRow): number => {
      if (key === 'name') return a.district.localeCompare(b.district);
      if (key === 'quota') return (b.acres - a.acres) || (b.usedAcres - a.usedAcres);
      if (key === 'eligible') return (b.usedAcres - a.usedAcres) || (b.acres - a.acres);
      // % used: districts with a quota first, then the rest by eligible acres
      if ((a.acres > 0) !== (b.acres > 0)) return a.acres > 0 ? -1 : 1;
      return ((b.usedPct ?? 0) - (a.usedPct ?? 0)) || (b.usedAcres - a.usedAcres);
    };
    return rows.sort((a, b) => (Number(!!a.unknownLocation) - Number(!!b.unknownLocation)) || by(a, b)
      || a.district.localeCompare(b.district));
  });
  private dwSub?: Subscription;

  // expanded farmer
  openPerson = signal<string | null>(null);
  detail = signal<FarmerBooking[]>([]);
  detailLoading = signal(false);

  // export
  exporting = signal(false);
  exportKind = signal<'excel' | 'pdf'>('excel');
  exportPercent = signal(0);
  exportStage = signal('');
  private exportCancelled = false;

  readonly typed$ = new Subject<void>();
  private typedSub?: Subscription;
  private listSub?: Subscription;
  private static readonly KEY = 'farmerWiseAcres.filters';

  ngOnInit() {
    this.restore();
    this.restoreView();
    this.loadDistricts();
    this.load();
    this.typedSub = this.typed$.pipe(debounceTime(450)).subscribe(() => this.apply());
  }

  ngOnDestroy() {
    this.typedSub?.unsubscribe();
    this.listSub?.unsubscribe();
    this.dwSub?.unsubscribe();
    this.exportCancelled = true;
  }

  // ---------------------------------------------------------------- data

  private filters(): FarmerFilters {
    const band: Record<string, [number | undefined, number | undefined]> = {
      all: [undefined, undefined], zero: [undefined, 0], '0-1': [0.01, 1], '1-3': [1, 3], '3-5': [3, 5]
    };
    const [minSubsidy, maxSubsidy] = band[this.acresBand] ?? [undefined, undefined];
    return {
      search: this.search.trim() || undefined,
      district: this.districtSel.length ? this.districtSel.join(',') : undefined,
      status: this.status !== 'All' ? this.status : undefined,
      dateFrom: this.dateFrom ? this.iso(this.dateFrom) : undefined,
      dateTo: this.dateTo ? this.iso(this.dateTo) : undefined,
      reachedCap: this.reachedCap || undefined,
      minSubsidy, maxSubsidy,
      minBookings: this.minBookings > 1 ? this.minBookings : undefined,
      multiAccount: this.multiAccount || undefined,
      multiDistrict: this.multiDistrict || undefined,
      provider: this.provider.trim() || undefined
    };
  }

  load() {
    this.loading.set(true);
    this.listSub?.unsubscribe();
    this.listSub = this.api.list(this.filters(), this.page(), this.size(), this.sort(), this.dir()).subscribe({
      next: res => {
        this.rows.set(res.content || []);
        this.total.set(res.totalElements || 0);
        this.tiles.set(res.tiles);
        this.loading.set(false);
        this.afterLoadRestore();
      },
      error: () => {
        this.loading.set(false);
        this.snack.open('Could not load farmers. Please try again.', 'Dismiss', { duration: 4000 });
      }
    });
  }

  apply() {
    this.save();
    this.page.set(0);
    this.openPerson.set(null);
    this.load();
  }

  clear() {
    this.search = '';
    this.setDistricts([]);
    this.status = 'All';
    this.acresBand = 'all';
    this.minBookings = 1;
    this.multiAccount = false;
    this.multiDistrict = false;
    this.reachedCap = false;
    this.provider = '';
    this.dateFrom = null;
    this.dateTo = null;
    this.apply();
  }

  activeFilters(): number {
    return [this.search.trim(), this.districtSel.length > 0, this.status !== 'All', this.acresBand !== 'all',
      this.minBookings > 1, this.multiAccount, this.multiDistrict, this.reachedCap, this.dateFrom, this.dateTo,
      this.provider.trim()].filter(Boolean).length;
  }

  /** Filters panel (search stays visible); opens by itself when a filter inside it is set. */
  filtersOpen = signal(false);

  toggleFilters() {
    this.filtersOpen.set(!this.filtersOpen());
    this.save();
  }

  /** Filters inside the panel (the search box is not one of them). */
  drawerFilters(): number {
    return [this.districtSel.length > 0, this.status !== 'All', this.acresBand !== 'all', this.minBookings > 1,
      this.multiAccount, this.multiDistrict, this.reachedCap, this.dateFrom, this.dateTo, this.provider.trim()]
      .filter(Boolean).length;
  }

  toggleStatus(s: FarmerStatus) {
    this.status = this.status === s ? 'All' : s;
    this.apply();
  }

  // ---------------------------------------------------------------- district filter (several allowed)

  /** Ticking All clears the districts; ticking a district unticks All; nothing ticked = All. */
  onDistrictPick(values: string[]) {
    const hadAll = this.districtModel.includes(this.ALL);
    const picked = values.includes(this.ALL) && !hadAll ? [] : values.filter(v => v !== this.ALL);
    this.setDistricts(picked);
    this.districtDirty = true;
  }

  /** The list reloads once, when the dropdown closes, not on every tick. */
  districtClosed() {
    if (!this.districtDirty) return;
    this.districtDirty = false;
    this.apply();
  }

  districtLabel(): string {
    const d = this.districtSel;
    if (!d.length) return 'All Districts';
    if (d.length <= 2) return d.join(', ');
    return `${d.slice(0, 2).join(', ')} +${d.length - 2}`;
  }

  private setDistricts(list: string[]) {
    this.districtSel = [...list];
    this.districtModel = list.length ? [...list] : [this.ALL];
  }

  private static normDistrict(s: string | null | undefined): string {
    return (s || '').toLowerCase().replace(/[^a-z]/g, '');
  }

  // ---------------------------------------------------------------- district-wise quota panel

  openDistrictWise() {
    this.dwOpen.set(true);
    this.loadDistrictWise();
  }

  closeDistrictWise() {
    this.dwOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.dwOpen()) this.closeDistrictWise();
  }

  /** Same filters as the list except the district one (every district is shown). */
  loadDistrictWise() {
    this.dwLoading.set(true);
    this.dwError.set(false);
    this.dwSub?.unsubscribe();
    this.dwSub = this.api.districtQuota(this.filters()).subscribe({
      next: r => { this.dw.set(r); this.dwLoading.set(false); },
      error: () => { this.dwLoading.set(false); this.dwError.set(true); }
    });
  }

  /** Filters other than the district one are set, so the panel's figures are narrowed too. */
  dwOtherFilters(): boolean {
    return this.activeFilters() - (this.districtSel.length ? 1 : 0) > 0;
  }

  isPicked(d: DistrictQuotaRow): boolean {
    const n = FarmerWiseAcresComponent.normDistrict(d.district);
    return this.districtSel.some(s => FarmerWiseAcresComponent.normDistrict(s) === n);
  }

  /** Adds the district to the Work District filter, or takes it out; the list behind reloads. */
  toggleDistrict(d: DistrictQuotaRow) {
    if (d.unknownLocation) return;
    const n = FarmerWiseAcresComponent.normDistrict(d.district);
    if (this.isPicked(d)) {
      this.setDistricts(this.districtSel.filter(s => FarmerWiseAcresComponent.normDistrict(s) !== n));
    } else {
      // use the dropdown's own spelling when it has this district, so its tick shows there too
      const option = this.districts().find(x => FarmerWiseAcresComponent.normDistrict(x.name) === n);
      this.setDistricts([...this.districtSel, option ? option.name : d.district]);
    }
    this.apply();
  }

  trackDistrict = (_: number, d: DistrictQuotaRow) => d.district;

  onPage(e: PageEvent) {
    this.page.set(e.pageIndex);
    this.size.set(e.pageSize);
    this.openPerson.set(null);
    this.save();
    this.load();
  }

  sortBy(key: string) {
    if (this.sort() === key) {
      this.dir.set(this.dir() === 'desc' ? 'asc' : 'desc');
    } else {
      this.sort.set(key);
      this.dir.set(key === 'name' || key === 'district' ? 'asc' : 'desc');
    }
    this.page.set(0);
    this.load();
  }

  sortIcon(key: string): string {
    if (this.sort() !== key) return 'unfold_more';
    return this.dir() === 'desc' ? 'arrow_downward' : 'arrow_upward';
  }

  toggle(r: FarmerRow) {
    if (this.openPerson() === r.person) { this.openPerson.set(null); return; }
    this.openPerson.set(r.person);
    this.detail.set([]);
    this.detailLoading.set(true);
    const f = this.filters();
    this.api.bookings(r.person, f.dateFrom, f.dateTo, f.provider).subscribe({
      next: list => { this.detail.set(list || []); this.detailLoading.set(false); },
      error: () => { this.detailLoading.set(false); this.snack.open('Could not load bookings.', 'Dismiss', { duration: 3000 }); }
    });
  }

  /** Opens the booking on the Farming Operation page (that page reads its search from here). */
  openBooking(id: number) {
    // The booking goes in the link (the Farming Operation page's own saved filters are left alone),
    // and this page remembers where the user was, so Back returns to the same farmer.
    this.saveView();
    this.router.navigate(['/portal/machines/farming'], { queryParams: { booking: id, from: 'farmer-wise' } });
  }

  // ---------------------------------------------------------------- coming back (Back button)

  private static readonly VIEW_KEY = 'farmerWiseAcres.view';
  private host = inject(ElementRef);
  private restoreScrollTo: number | null = null;
  private reopenPerson: string | null = null;

  /** Page, sort, open farmer and scroll position, kept for this browser tab only. */
  private saveView() {
    try {
      sessionStorage.setItem(FarmerWiseAcresComponent.VIEW_KEY, JSON.stringify({
        page: this.page(), sort: this.sort(), dir: this.dir(), openPerson: this.openPerson(),
        scroll: this.scroller()?.scrollTop ?? window.scrollY
      }));
    } catch { /* storage blocked: Back opens the first page */ }
  }

  private restoreView() {
    try {
      const v = JSON.parse(sessionStorage.getItem(FarmerWiseAcresComponent.VIEW_KEY) || 'null');
      sessionStorage.removeItem(FarmerWiseAcresComponent.VIEW_KEY);
      if (!v) return;
      if (typeof v.page === 'number') this.page.set(v.page);
      if (v.sort) this.sort.set(v.sort);
      if (v.dir === 'asc' || v.dir === 'desc') this.dir.set(v.dir);
      this.reopenPerson = v.openPerson ?? null;
      this.restoreScrollTo = typeof v.scroll === 'number' ? v.scroll : null;
    } catch { /* start at the top */ }
  }

  /** After the list has loaded: reopen the farmer the user had open and scroll back to it. */
  private afterLoadRestore() {
    const person = this.reopenPerson;
    this.reopenPerson = null;
    if (person) {
      const row = this.rows().find(r => r.person === person);
      if (row) this.toggle(row);
    }
    const y = this.restoreScrollTo;
    this.restoreScrollTo = null;
    if (y != null) {
      setTimeout(() => {
        const s = this.scroller();
        if (s) s.scrollTop = y; else window.scrollTo(0, y);
      }, 350);
    }
  }

  /** The element that scrolls this page (the portal shell's content area), or null for the window. */
  private scroller(): HTMLElement | null {
    let el: HTMLElement | null = (this.host.nativeElement as HTMLElement).parentElement;
    while (el) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight) return el;
      el = el.parentElement;
    }
    return null;
  }

  private loadDistricts() {
    this.districtService.getScopedDistricts().subscribe({
      next: list => {
        if (list?.length) this.districts.set([...list].sort((a, b) => a.name.localeCompare(b.name)));
        else this.loadAllDistricts();
      },
      error: () => this.loadAllDistricts()
    });
  }

  private loadAllDistricts() {
    this.districtService.getDistricts().subscribe({
      next: list => { if (list?.length) this.districts.set([...list].sort((a, b) => a.name.localeCompare(b.name))); },
      error: () => { /* filter stays with All Districts */ }
    });
  }

  // ---------------------------------------------------------------- export (page by page)

  cancelExport() {
    this.exportCancelled = true;
    this.exporting.set(false);
  }

  async export(kind: 'excel' | 'pdf') {
    if (!this.total()) return;
    this.exportKind.set(kind);
    this.exportCancelled = false;
    this.exportPercent.set(0);
    this.exporting.set(true);
    const fetchShare = kind === 'pdf' ? 70 : 95; // PDF still needs time to build after fetching
    try {
      const all: FarmerRow[] = [];
      let total = this.total();
      let page = 0;
      this.exportStage.set(`Fetched 0 of ${formatNumber(total, 'en-US')} farmers (Page Size: ${EXPORT_PAGE})`);
      while (all.length < total) {
        const res = await firstValueFrom(this.api.list(this.filters(), page, EXPORT_PAGE, this.sort(), this.dir()));
        if (this.exportCancelled) return;
        if (page === 0) total = res.totalElements;
        all.push(...(res.content || []));
        this.exportPercent.set(Math.min(fetchShare, Math.round(all.length / Math.max(total, 1) * fetchShare)));
        this.exportStage.set(`Fetched ${formatNumber(all.length, 'en-US')} of ${formatNumber(total, 'en-US')} farmers (Page Size: ${EXPORT_PAGE})`);
        if (!res.content?.length) break;
        page++;
      }
      if (!all.length) {
        this.exporting.set(false);
        this.snack.open('No farmers to export for these filters.', 'Dismiss', { duration: 4000 });
        return;
      }
      if (kind === 'excel') {
        this.writeExcel(all);
      } else {
        await this.writePdf(all, fetchShare);
      }
      if (this.exportCancelled) return;
      this.exportPercent.set(100);
      setTimeout(() => {
        this.exporting.set(false);
        this.snack.open(`Exported ${formatNumber(all.length, 'en-US')} farmer(s).`, 'OK', { duration: 3500 });
      }, 300);
    } catch (e) {
      console.error('Farmer-wise export failed', e);
      this.exporting.set(false);
      this.snack.open('Export failed. Please try again.', 'Dismiss', { duration: 5000 });
    }
  }

  private writeExcel(rows: FarmerRow[]) {
    this.exportStage.set('Writing Excel file…');
    const data = rows.map((r, i) => ({
      '#': i + 1,
      'Farmer': r.name ?? '',
      'CNIC': this.formatCnic(r.cnic),
      'Mobile': r.phone ?? '',
      'Accounts': r.accounts,
      'District': r.district ?? '',
      'Districts Worked': r.districts,
      'Bookings': r.bookings,
      'Finished': r.finished,
      'Booked Acres': r.bookedAcres,
      'Tracker Acres': r.trackerAcres,
      'Subsidy Acres': r.subsidyAcres,
      'Qualified': r.qualified,
      'DO Approval': r.districtOfficer,
      'Disqualified': r.disqualified,
      'Under Calculation': r.underCalculation,
      'Status': this.statusLabel(r.status),
      'Last Booked': r.lastBooked ? formatDate(r.lastBooked, 'yyyy-MM-dd HH:mm', 'en-US') : ''
    }));
    const ws = XLSX.utils.json_to_sheet(data);
    ws['!cols'] = [{ wch: 6 }, { wch: 26 }, { wch: 17 }, { wch: 14 }, { wch: 9 }, { wch: 16 }, { wch: 9 }, { wch: 9 },
      { wch: 9 }, { wch: 12 }, { wch: 12 }, { wch: 12 }, { wch: 9 }, { wch: 11 }, { wch: 11 }, { wch: 11 }, { wch: 22 }, { wch: 17 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Farmer-wise Acres');
    XLSX.writeFile(wb, `farmer-wise-acres-${formatDate(new Date(), 'yyyy-MM-dd-HHmm', 'en-US')}.xlsx`);
  }

  /**
   * Landscape A4 report. Urdu names are drawn by the browser (which shapes Urdu correctly) and placed as
   * small images, prepared in chunks so the progress bar keeps moving.
   */
  private async writePdf(rows: FarmerRow[], startPct: number) {
    this.exportStage.set('Preparing Urdu names…');
    await this.loadUrduFont();
    const names = new Map<string, { url: string; w: number; h: number }>();
    const urdu = Array.from(new Set(rows.map(r => r.name || '').filter(n => URDU.test(n))));
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    for (let i = 0; i < urdu.length; i++) {
      names.set(urdu[i], this.renderUrdu(ctx, canvas, urdu[i]));
      if (i % 200 === 0) {
        if (this.exportCancelled) return;
        this.exportPercent.set(startPct + Math.round(i / Math.max(urdu.length, 1) * 15));
        this.exportStage.set(`Preparing Urdu names… ${formatNumber(i, 'en-US')} of ${formatNumber(urdu.length, 'en-US')}`);
        await new Promise(r => setTimeout(r));
      }
    }
    if (this.exportCancelled) return;
    this.exportPercent.set(startPct + 15);
    this.exportStage.set(`Building PDF: ${formatNumber(rows.length, 'en-US')} farmers…`);
    await new Promise(r => setTimeout(r, 50));

    const doc = new jsPDF('l', 'mm', 'a4');
    const pw = doc.internal.pageSize.getWidth();
    const t = this.tiles();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('Farmer-wise Acres', 12, 14);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(100);
    doc.text(`Generated ${formatDate(new Date(), 'd MMM y, h:mm a', 'en-US')}  ·  ${this.filterSummary()}`, 12, 20);
    if (t) {
      doc.text(`Farmers ${formatNumber(t.farmers, 'en-US')}  ·  Eligible ${formatNumber(t.eligible, 'en-US')}  ·  Needs DO ${formatNumber(t.needsDistrictOfficer, 'en-US')}`
        + `  ·  Not Eligible ${formatNumber(t.notEligible, 'en-US')}  ·  Under Calc. ${formatNumber(t.underCalculation, 'en-US')}`
        + `  ·  At ${t.maxAcresPerFarmer} ac ${formatNumber(t.atCap, 'en-US')}  ·  Subsidy acres ${formatNumber(t.subsidyAcres, 'en-US', '1.0-1')}`, 12, 25);
    }
    doc.setTextColor(0);

    const body = rows.map((r, i) => [
      String(i + 1),
      URDU.test(r.name || '') ? '' : (r.name || 'Unknown'),
      this.formatCnic(r.cnic),
      r.phone || '',
      (r.district || '—') + (r.districts > 1 ? ` (+${r.districts - 1})` : ''),
      `${r.finished}/${r.bookings}`,
      formatNumber(r.bookedAcres, 'en-US', '1.0-2'),
      formatNumber(r.trackerAcres, 'en-US', '1.0-2'),
      formatNumber(r.subsidyAcres, 'en-US', '1.0-2'),
      `${r.qualified} / ${r.districtOfficer} / ${r.disqualified} / ${r.underCalculation}`,
      this.statusLabel(r.status)
    ]);

    autoTable(doc, {
      startY: 29,
      head: [['#', 'Farmer', 'CNIC', 'Mobile', 'District', 'Fin./Book.', 'Booked Ac', 'Tracker Ac', 'Subsidy Ac', 'Q / DO / X / U', 'Status']],
      body,
      theme: 'grid',
      styles: { fontSize: 7.5, cellPadding: 1.4, valign: 'middle', lineColor: [226, 232, 240], lineWidth: 0.1 },
      headStyles: { fillColor: [4, 120, 87], textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 10, halign: 'right' }, 1: { cellWidth: 52 }, 2: { cellWidth: 27 }, 3: { cellWidth: 23 },
        4: { cellWidth: 28 }, 5: { cellWidth: 17, halign: 'right' }, 6: { cellWidth: 17, halign: 'right' },
        7: { cellWidth: 17, halign: 'right' }, 8: { cellWidth: 17, halign: 'right' }, 9: { cellWidth: 26, halign: 'center' },
        10: { cellWidth: 'auto' }
      },
      margin: { left: 12, right: 12 },
      didDrawCell: (d: any) => {
        if (d.section !== 'body' || d.column.index !== 1) return;
        const name = rows[d.row.index]?.name || '';
        const img = names.get(name);
        if (!img) return;
        const h = Math.min(d.cell.height - 1, 4.6);
        const w = Math.min(d.cell.width - 2, h * img.w / img.h);
        doc.addImage(img.url, 'PNG', d.cell.x + d.cell.width - w - 1, d.cell.y + (d.cell.height - h) / 2, w, h, name, 'FAST');
      },
      didDrawPage: () => {
        const n = (doc as any).internal.getNumberOfPages();
        doc.setFontSize(8);
        doc.setTextColor(120);
        doc.text(`Page ${n}`, pw - 12, doc.internal.pageSize.getHeight() - 6, { align: 'right' });
        doc.text('PCAP Rental Services · Farmer-wise Acres', 12, doc.internal.pageSize.getHeight() - 6);
        doc.setTextColor(0);
      }
    });
    if (this.exportCancelled) return;
    this.exportPercent.set(98);
    this.exportStage.set('Saving PDF…');
    doc.save(`farmer-wise-acres-${formatDate(new Date(), 'yyyy-MM-dd-HHmm', 'en-US')}.pdf`);
  }

  private urduFontReady = false;

  private async loadUrduFont() {
    if (this.urduFontReady) return;
    try {
      const font = new FontFace('Noto Nastaliq Urdu', 'url(report-assets/NotoNastaliqUrdu-Regular.ttf)');
      await font.load();
      (document as any).fonts.add(font);
      this.urduFontReady = true;
    } catch { /* falls back to the system Urdu font */ }
  }

  /** Urdu name -> PNG drawn by the browser, right-aligned, transparent background. */
  private renderUrdu(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement, text: string) {
    const font = `34px 'Noto Nastaliq Urdu', 'Jameel Noori Nastaleeq', serif`;
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(text).width) + 8;
    const h = 64;
    canvas.width = Math.min(Math.max(w, 20), 1200);
    canvas.height = h;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = font;
    ctx.fillStyle = '#0f172a';
    ctx.textBaseline = 'middle';
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillText(text, canvas.width - 4, h / 2 + 4);
    return { url: canvas.toDataURL('image/png'), w: canvas.width, h };
  }

  filterSummary(): string {
    const parts: string[] = [];
    if (this.search.trim()) parts.push(`Search "${this.search.trim()}"`);
    if (this.districtSel.length) parts.push(`${this.districtSel.length > 1 ? 'Districts' : 'District'} ${this.districtSel.join(', ')}`);
    if (this.provider.trim()) parts.push(`Provider "${this.provider.trim()}"`);
    if (this.status !== 'All') parts.push(`Status ${this.statusLabel(this.status as FarmerStatus)}`);
    if (this.acresBand !== 'all') parts.push(`Subsidy ${this.acresBand === 'zero' ? '0' : this.acresBand} ac`);
    if (this.minBookings > 1) parts.push(`${this.minBookings}+ bookings`);
    if (this.multiAccount) parts.push('More than one account');
    if (this.multiDistrict) parts.push('2+ districts');
    if (this.reachedCap) parts.push('At acre limit');
    if (this.dateFrom || this.dateTo) {
      parts.push(`Booked ${this.dateFrom ? formatDate(this.dateFrom, 'd MMM y', 'en-US') : '…'} – ${this.dateTo ? formatDate(this.dateTo, 'd MMM y', 'en-US') : '…'}`);
    }
    return parts.length ? 'Filters: ' + parts.join(', ') : 'All farmers';
  }

  // ---------------------------------------------------------------- display helpers

  /** Width of a quota bar segment in percent of the allocation; `before` = what is already drawn left of it. */
  barPct(acres: number, quota: number, before = 0): number {
    if (!quota || quota <= 0) return 0;
    const room = Math.max(0, 100 - (before / quota) * 100);
    return Math.max(0, Math.min(room, (acres / quota) * 100));
  }

  cap(): number {
    return this.tiles()?.maxAcresPerFarmer ?? 5;
  }

  capPct(acres: number): number {
    return Math.min(100, Math.round((acres || 0) / this.cap() * 100));
  }

  statusLabel(s: FarmerStatus | string): string {
    switch (s) {
      case 'ELIGIBLE': return 'Eligible';
      case 'NEEDS_DO': return 'Needs DO';
      case 'NOT_ELIGIBLE': return 'Not Eligible';
      case 'UNDER_CALCULATION': return 'Under Calc.';
      case 'NO_COMPLETED_WORK': return 'No Completed Work';
      default: return s || '';
    }
  }

  bookingStatus(s: string): string {
    switch (s) {
      case 'PENDING': return 'Pending';
      case 'APPROVED': case 'STARTED_FROM_FARMER_SIDE': return 'Approved';
      case 'STARTED_FROM_SERVICE_PROVIDER_SIDE': return 'Started';
      case 'COMPLETED': return 'Completed';
      case 'COMPLETED_APPROVED': return 'Completed & Approved';
      case 'COMPLETED_REJECTED': return 'Completed & Rejected';
      case 'REJECTED': return 'Rejected';
      default: return s;
    }
  }

  isFinished(s: string): boolean {
    return s === 'COMPLETED' || s === 'COMPLETED_APPROVED';
  }

  verdictShort(v: string | null): string {
    switch (v) {
      case 'QUALIFIED': return 'Qualified';
      case 'DISTRICT_OFFICER_APPROVAL': return 'DO Approval';
      case 'DISQUALIFIED': return 'Disqualified';
      default: return 'Under Calc.';
    }
  }

  verdictClass(v: string | null): string {
    switch (v) {
      case 'QUALIFIED': return 'v-qualified';
      case 'DISTRICT_OFFICER_APPROVAL': return 'v-officer';
      case 'DISQUALIFIED': return 'v-disq';
      default: return 'v-under';
    }
  }

  /** Two letters for the round badge ("Muhammad Aslam" -> "MA"); Urdu names keep their first letter. */
  initials(name: string | null): string {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (URDU.test(parts[0])) return parts[0].charAt(0);
    return (parts[0].charAt(0) + (parts.length > 1 ? parts[parts.length - 1].charAt(0) : '')).toUpperCase();
  }

  /** An operator is shown when the machine has one that is not just the provider again. */
  hasOperator(b: FarmerBooking): boolean {
    return !!(b.operatorName || b.operatorPhone) && !this.operatorIsProvider(b);
  }

  operatorIsProvider(b: FarmerBooking): boolean {
    const digits = (s: string | null) => (s || '').replace(/\D/g, '').replace(/^(92|0)/, '');
    return !!b.operatorPhone && !!b.providerPhone && digits(b.operatorPhone) === digits(b.providerPhone);
  }

  copy(text: string | null) {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(
      () => this.snack.open('CNIC copied', '', { duration: 1500 }),
      () => { /* clipboard blocked: nothing to do */ });
  }

  /** The booking's map / tracker data page (subsidy review is there too). */
  openJourney(id: number) {
    this.saveView();
    this.router.navigate(['/portal/machines/field-journey/booking', id], { queryParams: { from: 'farmer-wise' } });
  }

  isUrdu(s: string | null): boolean {
    return !!s && URDU.test(s);
  }

  formatCnic(c: string | null): string {
    const d = (c || '').replace(/\D/g, '');
    return d.length === 13 ? `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}` : (c || '—');
  }

  trackPerson = (_: number, r: FarmerRow) => r.person;

  private iso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  private save() {
    try {
      localStorage.setItem(FarmerWiseAcresComponent.KEY, JSON.stringify({
        search: this.search, districts: this.districtSel, status: this.status, acresBand: this.acresBand,
        minBookings: this.minBookings, multiAccount: this.multiAccount, multiDistrict: this.multiDistrict,
        reachedCap: this.reachedCap, provider: this.provider, dateFrom: this.dateFrom ? this.iso(this.dateFrom) : '',
        dateTo: this.dateTo ? this.iso(this.dateTo) : '', size: this.size(), filtersOpen: this.filtersOpen()
      }));
    } catch { /* filters just won't persist */ }
  }

  private restore() {
    try {
      const f = JSON.parse(localStorage.getItem(FarmerWiseAcresComponent.KEY) || 'null');
      if (!f) return;
      this.search = f.search ?? '';
      // older saves kept one district as a string
      this.setDistricts(Array.isArray(f.districts) ? f.districts
        : (f.district && f.district !== 'All' ? [f.district] : []));
      this.status = f.status ?? 'All';
      this.acresBand = f.acresBand ?? 'all';
      this.minBookings = f.minBookings ?? 1;
      this.multiAccount = !!f.multiAccount;
      this.multiDistrict = !!f.multiDistrict;
      this.reachedCap = !!f.reachedCap;
      this.provider = f.provider ?? '';
      this.dateFrom = f.dateFrom ? new Date(f.dateFrom) : null;
      this.dateTo = f.dateTo ? new Date(f.dateTo) : null;
      if (f.size) this.size.set(f.size);
      // open the panel when something in it is set, so the narrowing is visible
      this.filtersOpen.set(!!f.filtersOpen || this.drawerFilters() > 0);
    } catch { /* start clean */ }
  }
}
