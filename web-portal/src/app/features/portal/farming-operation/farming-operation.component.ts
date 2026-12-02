import { Component, OnInit, OnDestroy, HostListener, inject, signal, computed } from '@angular/core';
import { environment } from '@env/environment';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { RentalService, FleetRental } from '../../../core/services/rental.service';
import { DistrictService, District } from '../../../core/services/district.service';
import { MapJourneyDialogComponent } from '../../imei-verification/map-journey/map-journey-dialog.component';
import { FieldWorkService, FieldWorkBookingSummary } from '../../../core/services/field-work.service';
import { SubsidyEligibilityService, SubsidyScore } from '../../../core/services/subsidy-eligibility.service';
import { SubsidyReviewPanelComponent } from '../subsidy-review/subsidy-review-panel.component';
import { PhoneEvidenceService, PhoneEvidenceSummary } from '../../../core/services/phone-evidence.service';
import { finalize, interval, Subject, Subscription } from 'rxjs';
import { debounceTime } from 'rxjs/operators';

/** Status filter option -> FleetRentalStatus sent to /api/fleet-rentals. */
const STATUS_FILTER_MAP: Record<string, string> = {
  PENDING: 'PENDING',
  // Approval stores STARTED_FROM_FARMER_SIDE and Start keeps it: the server tells them apart by the photos
  APPROVED: 'APPROVED_NOT_STARTED',
  STARTED: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  COMPLETED_APPROVED: 'COMPLETED_APPROVED',
  COMPLETED_REJECTED: 'COMPLETED_REJECTED'
};

@Component({
  selector: 'app-farming-operation',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatSelectModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatPaginatorModule,
    MatDialogModule,
    MatDatepickerModule,
    SubsidyReviewPanelComponent
  ],
  template: `
    <div class="farming-container">
      <!-- Opened from another page (e.g. Farmer-wise Acres): one booking, with a way back -->
      <div class="linked-bar" *ngIf="linkedBooking() as lb">
        <button type="button" class="lb-back" (click)="goBackFromLink()">
          <mat-icon>arrow_back</mat-icon> Back to {{ linkedFromLabel() }}
        </button>
        <span class="lb-text">Showing booking <b>#FL-{{ lb }}</b></span>
        <button type="button" class="lb-all" (click)="showAllBookings()">Show all bookings</button>
      </div>
      <!-- Opened from a machine's history: every booking of that machine (filters still work on them) -->
      <div class="linked-bar" *ngIf="linkedFleet() as lf">
        <button type="button" class="lb-back" (click)="goBackFromLink()">
          <mat-icon>arrow_back</mat-icon> Back to {{ linkedFromLabel() }}
        </button>
        <span class="lb-text">Showing all bookings of machine <b>#{{ lf }}</b></span>
        <button type="button" class="lb-all" (click)="showAllBookings()">Show all bookings</button>
      </div>
      <!-- Loading Overlay -->
      <div class="loader-overlay" *ngIf="isLoading()">
        <div class="loader-container">
          <mat-spinner diameter="55" strokeWidth="5" class="spinner-custom"></mat-spinner>
          <div class="loader-text">
            <h3>Syncing Farming Operations & Anti-Smog Telemetry</h3>
            <p>Processing active Super Seeder rentals & ecological metrics...</p>
          </div>
        </div>
      </div>

      <!-- Header Section -->
      <div class="luxury-header">
        <div class="title-area">
          <div class="icon-wrap">
            <mat-icon class="harvest-icon">eco</mat-icon>
          </div>
          <div>
            <h1 class="page-title">Farming Operation & Anti-Smog Intelligence</h1>
            <p class="page-subtitle">Platform-wide tracker for Super Seeder rentals, stubble burning mitigation, and crop activities across Punjab.</p>
          </div>
        </div>
        
        <!-- Key Operational Quick Stats (row 1) and Subsidy Eligibility (row 2), stacked and aligned -->
        <div class="stats-stack">
        <div class="stats-banner" [class.stats-blinking]="isBlinking()">
          <div class="live-sync-indicator" [class.pulse-active]="isBlinking()">
            <span class="live-dot"></span>
            <span>LIVE 5S SYNC</span>
          </div>
          <div class="stat-pill" [class.pulse-glow]="isBlinking()">
            <span class="stat-val">{{ totalBookings() | number }}</span>
            <span class="stat-lbl">Total</span>
          </div>
          <div class="stat-pill accent" [class.pulse-glow]="isBlinking()">
            <span class="stat-val">{{ totalAcres() | number:'1.1-1' }}</span>
            <span class="stat-lbl">Acres</span>
          </div>
          <div class="stat-pill info" [class.pulse-glow]="isBlinking()">
            <span class="stat-val">{{ totalHours() | number:'1.0-0' }}</span>
            <span class="stat-lbl">Hours</span>
          </div>
          <div class="stat-pill emerald" [class.pulse-glow]="isBlinking()">
            <span class="stat-val">{{ activeAcres() | number:'1.0-0' }}</span>
            <span class="stat-lbl">Active Ac.</span>
          </div>
          <div class="stat-pill amber" [class.pulse-glow]="isBlinking()">
            <span class="stat-val">{{ pendingRequests() | number }}</span>
            <span class="stat-lbl">Pending</span>
          </div>
          <div class="stat-pill purple" [class.pulse-glow]="isBlinking()">
            <span class="stat-val">{{ estimatedFees() / 1000 | number:'1.0-0' }}K</span>
            <span class="stat-lbl">Est. PKR</span>
          </div>
        </div>

        <!-- Subsidy Eligibility of the finished bookings in view (same filters as the cards) -->
        <div class="stats-banner subsidy-row" *ngIf="subsidyStats() as s">
          <div class="row-tag">
            <mat-icon>verified</mat-icon>
            <span>SUBSIDY</span>
          </div>
          <div class="stat-pill sub qualified" role="button" tabindex="0" [class.on]="selectedSubsidy === 'QUALIFIED'"
               (click)="pickSubsidy('QUALIFIED')" (keyup.enter)="pickSubsidy('QUALIFIED')"
               title="Qualified for Subsidy: Evidence Score {{ s.qualifiedMin }} or more. Click to filter.">
            <span class="stat-val">{{ s.qualified | number }}</span>
            <span class="stat-lbl">Qualified</span>
          </div>
          <div class="stat-pill sub officer" role="button" tabindex="0" [class.on]="selectedSubsidy === 'DISTRICT_OFFICER_APPROVAL'"
               (click)="pickSubsidy('DISTRICT_OFFICER_APPROVAL')" (keyup.enter)="pickSubsidy('DISTRICT_OFFICER_APPROVAL')"
               title="Needs District Officer Approval: Evidence Score {{ s.reviewMin }} to {{ s.qualifiedMin - 1 }}. Click to filter.">
            <span class="stat-val">{{ s.officer | number }}</span>
            <span class="stat-lbl">DO Approval</span>
          </div>
          <div class="stat-pill sub disq" role="button" tabindex="0" [class.on]="selectedSubsidy === 'DISQUALIFIED'"
               (click)="pickSubsidy('DISQUALIFIED')" (keyup.enter)="pickSubsidy('DISQUALIFIED')"
               title="Disqualified – No Sufficient Proof: Evidence Score below {{ s.reviewMin }}. Click to filter.">
            <span class="stat-val">{{ s.disqualified | number }}</span>
            <span class="stat-lbl">Disqualified</span>
          </div>
          <div class="stat-pill sub under" role="button" tabindex="0" [class.on]="selectedSubsidy === 'UNDER_CALCULATION'"
               (click)="pickSubsidy('UNDER_CALCULATION')" (keyup.enter)="pickSubsidy('UNDER_CALCULATION')"
               title="Under Calculation: no tracker result yet, or pictures not checked yet. Click to filter.">
            <span class="stat-val">{{ s.under | number }}</span>
            <span class="stat-lbl">Under Calc.</span>
          </div>
          <div class="stat-pill sub acres" title="Subsidy acres of Qualified bookings (tracker acres, per-farmer limit applied)">
            <span class="stat-val">{{ s.qualifiedAcres | number:'1.0-1' }}</span>
            <span class="stat-lbl">Subsidy Ac.</span>
          </div>
          <div class="stat-pill sub gnss" *ngIf="s.gnssBookings > 0"
               title="GNSS Field Verification: acres calculated from the operator device's GNSS track for {{ s.gnssBookings | number }} bookings without tracker data">
            <span class="stat-val">{{ s.gnssAcres | number:'1.0-1' }}</span>
            <span class="stat-lbl">GNSS Ac. · {{ s.gnssBookings | number }}</span>
          </div>
        </div>
        </div>
      </div>

      <!-- Search row: box, Search, Filters, Clear. Everything else lives in the panel below. -->
      <mat-card class="filter-panel">
        <div class="search-row">
          <mat-form-field appearance="outline" class="searchby-field">
            <mat-label>Search By</mat-label>
            <mat-select [(ngModel)]="searchMode" (selectionChange)="onSearchModeChange()">
              <mat-option value="request">Booking Request ID</mat-option>
              <mat-option value="providerCnic">Service Provider CNIC</mat-option>
              <mat-option value="farmerCnic">Farmer CNIC</mat-option>
              <mat-option value="cnic">CNIC (Farmer or Provider)</mat-option>
              <mat-option value="text">Mobile / Name / Address</mat-option>
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline" class="search-field">
            <mat-label>{{ searchLabel() }}</mat-label>
            <input matInput [(ngModel)]="searchQuery" (input)="onSearchInput()" (keyup.enter)="runSearch()"
                   [placeholder]="isCnicMode() ? 'e.g. 35201-1234567-9, then press Search'
                     : searchMode === 'request' ? 'e.g. 4720 or #FL-4720' : 'e.g. 03001234567 or Aslam'">
            <mat-icon matSuffix class="search-icon">search</mat-icon>
          </mat-form-field>

          <button mat-flat-button color="primary" class="search-btn" type="button" (click)="runSearch()">
            <mat-icon>search</mat-icon> Search
          </button>

          <button mat-stroked-button class="filters-btn" type="button" [class.open]="filtersOpen"
                  (click)="filtersOpen = !filtersOpen">
            <mat-icon>tune</mat-icon>
            <span>Filters</span>
            <span class="filter-count" *ngIf="activeFilterCount() > 0">{{ activeFilterCount() }}</span>
            <mat-icon class="chev">{{ filtersOpen ? 'expand_less' : 'expand_more' }}</mat-icon>
          </button>

          <button mat-stroked-button class="reset-btn" type="button" (click)="clearAll()"
                  [disabled]="!searchQuery.trim() && activeFilterCount() === 0">
            Clear
          </button>
        </div>

        <!-- Expandable filters -->
        <div class="filter-drawer" *ngIf="filtersOpen">
          <div class="drawer-grid">
            <mat-form-field appearance="outline">
              <mat-label>Booking Date</mat-label>
              <mat-select [(ngModel)]="dateRange" (selectionChange)="onDateRangeChange()">
                <mat-option value="all">All Dates</mat-option>
                <mat-option value="today">Today</mat-option>
                <mat-option value="yesterday">Yesterday</mat-option>
                <mat-option value="7d">Last 7 Days</mat-option>
                <mat-option value="30d">Last 30 Days</mat-option>
                <mat-option value="custom">Custom Range</mat-option>
              </mat-select>
              <mat-icon matSuffix class="search-icon">event</mat-icon>
            </mat-form-field>

            <mat-form-field appearance="outline" *ngIf="dateRange === 'custom'">
              <mat-label>From</mat-label>
              <!-- Clicking anywhere in the field opens the calendar, not just the toggle -->
              <input matInput [matDatepicker]="fromPicker" [(ngModel)]="customFrom" [max]="customTo"
                     (focus)="fromPicker.open()" (click)="fromPicker.open()"
                     (dateChange)="applyFilters()" readonly placeholder="Pick a date">
              <mat-datepicker-toggle matIconSuffix [for]="fromPicker"></mat-datepicker-toggle>
              <mat-datepicker #fromPicker></mat-datepicker>
            </mat-form-field>

            <mat-form-field appearance="outline" *ngIf="dateRange === 'custom'">
              <mat-label>To</mat-label>
              <input matInput [matDatepicker]="toPicker" [(ngModel)]="customTo" [min]="customFrom"
                     (focus)="toPicker.open()" (click)="toPicker.open()"
                     (dateChange)="applyFilters()" readonly placeholder="Pick a date">
              <mat-datepicker-toggle matIconSuffix [for]="toPicker"></mat-datepicker-toggle>
              <mat-datepicker #toPicker></mat-datepicker>
            </mat-form-field>

            <mat-form-field appearance="outline"
                            title="Bookings whose work lies inside this district's boundary: the tracker's field, else the start photo's location, else the booking pin">
              <mat-label>Work District</mat-label>
              <mat-select [value]="selectedDistrict" (selectionChange)="onDistrictChange($event.value)">
                <mat-option value="All">All Districts</mat-option>
                <mat-option *ngFor="let dist of districts()" [value]="dist.name">
                  {{ dist.name }}
                </mat-option>
              </mat-select>
              <mat-icon matSuffix class="search-icon">location_on</mat-icon>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Operational Status</mat-label>
              <mat-select [(ngModel)]="selectedStatus" (selectionChange)="applyFilters()">
                <mat-option value="All">All Bookings</mat-option>
                <mat-option value="PENDING">Pending Verification</mat-option>
                <mat-option value="APPROVED">Approved &amp; Scheduled (not started)</mat-option>
                <mat-option value="STARTED">In Progress (started, not stopped)</mat-option>
                <mat-option value="COMPLETED">Completed Activity</mat-option>
                <mat-option value="COMPLETED_APPROVED">Completed &amp; Approved</mat-option>
                <mat-option value="COMPLETED_REJECTED">Completed &amp; Rejected</mat-option>
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Subsidy Eligibility</mat-label>
              <mat-select [(ngModel)]="selectedSubsidy" (selectionChange)="applyFilters()">
                <mat-option value="All">All Bookings</mat-option>
                <mat-option value="QUALIFIED">Qualified for Subsidy</mat-option>
                <mat-option value="DISTRICT_OFFICER_APPROVAL">Needs District Officer Approval</mat-option>
                <mat-option value="DISQUALIFIED">Disqualified – No Sufficient Proof</mat-option>
                <mat-option value="UNDER_CALCULATION">Under Calculation</mat-option>
              </mat-select>
              <mat-icon matSuffix class="search-icon">verified</mat-icon>
            </mat-form-field>
          </div>
        </div>
      </mat-card>

      <!-- Tile Grid -->
      <div class="luxury-tile-grid" *ngIf="filteredRentals().length > 0; else emptyState">
        <div class="booking-card" *ngFor="let item of filteredRentals()">
          <!-- Card Header (ID & Status) -->
          <div class="card-header">
            <div class="req-id">
              <span class="tag">BOOKING ID</span>
              <span class="val">#FL-{{ item.id }}</span>
            </div>
            <div class="header-badges">
              <span class="super-seeder-tag" *ngIf="isSuperSeeder(item.implementName)">
                <mat-icon class="leaf-mini">spa</mat-icon> Anti-Smog Super Seeder
              </span>
              <!-- Subsidy verdict up top, readable at a glance (finished bookings only) -->
              <span class="verdict-top" *ngIf="isFinished(item)"
                    [ngClass]="verdictClass(score(item)?.verdict)"
                    [title]="verdictLabel(score(item)?.verdict) + (score(item)?.score != null ? ' · Evidence Score ' + score(item)!.score + '/100' : '')">
                <mat-icon>{{ verdictIcon(score(item)?.verdict) }}</mat-icon>
                {{ verdictShort(score(item)?.verdict) }}<b *ngIf="score(item)?.score != null"> · {{ score(item)!.score }}</b>
              </span>
              <span class="status-badge" [ngClass]="bookingBadge(item).cls" [title]="bookingBadge(item).hint">
                <span class="live-dot" *ngIf="bookingBadge(item).cls === 'in-progress'"></span>
                {{ bookingBadge(item).label }}
              </span>
            </div>
          </div>

          <!-- Row 1: Machine Picture & Name + Farming Activity Address -->
          <div class="machine-address-row" *ngIf="item.implementName || item.farmingActivityAddress">
            <!-- Machine Details -->
            <div class="machine-details-col" *ngIf="item.implementName">
              <div class="machine-img-wrap">
                <img *ngIf="item.pictureUrl; else fallbackImg" [src]="item.pictureUrl" alt="Machinery" class="machine-img">
                <ng-template #fallbackImg>
                  <div class="fallback-img-box">
                    <mat-icon class="fallback-icon">agriculture</mat-icon>
                  </div>
                </ng-template>
              </div>
              <div class="machine-desc-text">
                <span class="lbl">REQUESTED MACHINERY</span>
                <span class="val">{{ item.implementName }}</span>
              </div>
            </div>

            <!-- Address Details -->
            <div class="address-details-col" *ngIf="item.farmingActivityAddress">
              <div class="addr-icon-wrap">
                <mat-icon class="addr-icon">place</mat-icon>
              </div>
              <div class="addr-desc-text">
                <span class="lbl">FARMING ACTIVITY ADDRESS</span>
                <span class="val">{{ item.farmingActivityAddress }}</span>
              </div>
            </div>
          </div>

          <!-- Card Body: Service Taker & Provider info side-by-side -->
          <div class="card-profiles-redesign">
            <div class="profile-row taker">
              <div class="profile-avatar-wrap">
                <mat-icon class="avatar-icon">person</mat-icon>
              </div>
              <div class="profile-details-column">
                <span class="profile-role-title">Service Taker (Farmer)</span>
                <div class="profile-name-area">
                  <span class="profile-name-text" [class.urdu-name]="isUrdu(item.serviceTaker?.firstName)">
                    {{ item.serviceTaker?.firstName || 'Unknown Farmer' }}
                  </span>
                </div>
                <div class="profile-contact-area">
                  <span class="profile-cnic-text">{{ formatCnic(item.serviceTaker?.cnic) }}</span>
                  <span class="profile-divider">•</span>
                  <span class="profile-phone-text">{{ formatMobile(item.serviceTaker?.phone) }}</span>
                </div>
              </div>
            </div>

            <div class="profile-row provider">
              <div class="profile-avatar-wrap provider-avatar">
                <mat-icon class="avatar-icon">engineering</mat-icon>
              </div>
              <div class="profile-details-column">
                <span class="profile-role-title">Service Provider</span>
                <div class="profile-name-area">
                  <span class="profile-name-text" [class.urdu-name]="isUrdu(item.serviceProvider?.firstName)">
                    {{ item.serviceProvider?.firstName || 'Unknown Provider' }}
                  </span>
                </div>
                <div class="profile-contact-area">
                  <span class="profile-cnic-text">{{ formatCnic(item.serviceProvider?.cnic) }}</span>
                  <span class="profile-divider">•</span>
                  <span class="profile-phone-text">{{ formatMobile(item.serviceProvider?.phone) }}</span>
                </div>
                <div class="profile-operator" *ngIf="item.operatorName || item.operatorMobileNumber">
                  <span class="op-lbl">Operator</span>
                  <span class="op-name" [class.urdu-name]="isUrdu(item.operatorName)" *ngIf="item.operatorName">{{ item.operatorName }}</span>
                  <span class="profile-divider" *ngIf="item.operatorName && item.operatorMobileNumber">•</span>
                  <span class="profile-phone-text" *ngIf="item.operatorMobileNumber">{{ formatMobile(item.operatorMobileNumber) }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Card Footer Metrics including Anti-Smog Impact Pill -->
          <div class="card-details">
            <div class="detail-item">
              <mat-icon class="detail-icon text-emerald">grass</mat-icon>
              <div class="detail-text">
                <span class="lbl">REQUESTED ACRES</span>
                <span class="val">{{ item.acres }} Acres</span>
              </div>
            </div>

            <div class="detail-item">
              <mat-icon class="detail-icon text-amber">schedule</mat-icon>
              <div class="detail-text">
                <span class="lbl">HOURS SCHEDULED</span>
                <span class="val">{{ item.numberOfHours }} Hours</span>
              </div>
            </div>

            <div class="detail-item">
              <mat-icon class="detail-icon text-indigo">calendar_today</mat-icon>
              <div class="detail-text">
                <span class="lbl">REQUESTED DATE</span>
                <span class="val">{{ item.date | date:'mediumDate' }}</span>
              </div>
            </div>

            <!-- When the farmer made this booking in the app (Pakistan time) -->
            <div class="detail-item" title="When the farmer made this booking in the app">
              <mat-icon class="detail-icon text-indigo">event_available</mat-icon>
              <div class="detail-text">
                <span class="lbl">BOOKED ON</span>
                <span class="val">{{ item.createdOn ? (item.createdOn | date:'MMM d, y, h:mm a') : '—' }}</span>
              </div>
            </div>
            
            <div class="detail-item smog-impact-mini">
              <mat-icon class="detail-icon text-teal">air</mat-icon>
              <div class="detail-text">
                <span class="lbl">SMOG CO₂ PREVENTED</span>
                <span class="val text-teal">{{ ((item.acres || 1) * 3.21) | number:'1.1-1' }} Tons</span>
              </div>
            </div>
          </div>

          <!-- What the tracker measured (the requested acres and hours are shown above) -->
          <div class="compare-grid">
            <div class="compare-card actual">
              <span class="c-type">ACTUAL (GPS &amp; PHOTO)</span>
              <div class="actual-row">
                <div class="c-fields">
                  <div class="c-item">
                    <span class="c-val">{{ actualAcres(item) !== null ? (actualAcres(item) | number:'1.1-2') + ' Ac.' : '—' }}</span>
                    <span class="c-lbl" *ngIf="!isGnssAcres(item)">Actual Acre</span>
                    <span class="c-lbl gnss" *ngIf="isGnssAcres(item)"
                          title="No tracker data: field estimated from the operator device's GNSS track">Actual Acre · GNSS est.</span>
                  </div>
                  <div class="c-item">
                    <span class="c-val">{{ actualHoursLabel(item) }}</span>
                    <span class="c-lbl">Actual Hours</span>
                  </div>
                  <div class="c-item" [title]="photoTimeIsUpload(item, 'start')
                         ? 'Upload time: the phone did not record when this photo was taken'
                         : 'When the operator took the start photo, Pakistan time'">
                    <span class="c-val">{{ photoTimeLabel(item, 'start') }}</span>
                    <span class="c-lbl">Start Time{{ photoTimeIsUpload(item, 'start') ? ' (upload time)' : '' }}</span>
                  </div>
                  <div class="c-item" [title]="photoTimeIsUpload(item, 'end')
                         ? 'Upload time: the phone did not record when this photo was taken'
                         : 'When the operator took the end photo, Pakistan time'">
                    <span class="c-val">{{ photoTimeLabel(item, 'end') }}</span>
                    <span class="c-lbl">Stop Time{{ photoTimeIsUpload(item, 'end') ? ' (upload time)' : '' }}</span>
                  </div>
                </div>
                <!-- The operator's two photos: click one to see it full size -->
                <div class="photo-tiles">
                  <ng-container *ngTemplateOutlet="photoTile; context: { item: item, which: 'start', title: 'Start Picture' }"></ng-container>
                  <ng-container *ngTemplateOutlet="photoTile; context: { item: item, which: 'end', title: 'End Picture' }"></ng-container>
                </div>
              </div>
            </div>
          </div>

          <!-- Subsidy Eligibility: Evidence Score part by part (finished bookings only) -->
          <div class="subsidy-card" *ngIf="isFinished(item)">
            <ng-container *ngIf="score(item) as s; else subsidyNotYet">
              <div class="subsidy-head">
                <span class="c-type">SUBSIDY</span>
                <span class="verdict-badge" [ngClass]="verdictClass(s.verdict)">{{ verdictLabel(s.verdict) }}</span>
                <span class="score-chip" *ngIf="s.score !== null"
                      [title]="s.rules.qualifiedMin + '+ Qualified · ' + s.rules.reviewMin + '–' + (s.rules.qualifiedMin - 1) + ' District Officer · below ' + s.rules.reviewMin + ' Disqualified'">
                  <b>{{ s.score }}</b>/100
                  <span class="was" *ngIf="s.reviewAction && s.autoScore != null && s.autoScore !== s.score"
                        title="System score before the officer's review">was {{ s.autoScore }}</span></span>
              </div>
              <!-- Officer's decision, if any -->
              <div class="review-line" *ngIf="s.reviewAction">
                <mat-icon>verified_user</mat-icon>
                <span><b>{{ reviewActionLabel(s.reviewAction) }}</b> by {{ s.reviewedBy }} · {{ s.reviewedAt | date:'d MMM, h:mm a' }}
                  <span class="sys" *ngIf="s.autoVerdict && s.autoVerdict !== s.verdict">(system: {{ verdictShort(s.autoVerdict) }})</span></span>
              </div>
              <div class="block-note" *ngIf="s.blockReason">
                <mat-icon>block</mat-icon> {{ s.blockReason }}
              </div>
              <div class="pending-note" *ngIf="s.verdict === 'UNDER_CALCULATION' && s.pendingReason">
                <mat-icon>hourglass_top</mat-icon> {{ s.pendingReason }}
              </div>
              <button type="button" class="marks-toggle" (click)="toggleMarks(item.id)"
                      [attr.aria-expanded]="isMarksOpen(item.id)">
                <mat-icon>{{ isMarksOpen(item.id) ? 'expand_less' : 'expand_more' }}</mat-icon>
                {{ isMarksOpen(item.id) ? 'Hide marks' : 'Show marks' }}
                <span class="mini-sum" *ngIf="!isMarksOpen(item.id)">
                  Tracker {{ pts(s.trackerPoints) }} · Photos {{ (s.startPhotoPoints ?? 0) + (s.endPhotoPoints ?? 0) }} ·
                  Time {{ pts(s.timePoints) }} · Farmer {{ pts(s.farmerPoints) }}</span>
              </button>
              <div class="marks-list" *ngIf="isMarksOpen(item.id)">
                <div class="m-row" title="Tracker field pattern: verified 60, probable 30. No tracker data: GNSS Field Verification, strong 45, possible 30">
                  <span class="m-name">{{ isGnssPattern(s) ? 'GNSS' : 'Tracker' }}</span>
                  <span class="m-found">{{ trackerShort(s) }}</span>
                  <span class="m-pts">
                    <span class="old" *ngIf="s.reviewAction && s.autoTrackerPoints !== s.trackerPoints"
                          title="System points before the officer's review">{{ pts(s.autoTrackerPoints) }}</span>{{ pts(s.trackerPoints) }}<span class="of">/60</span></span>
                </div>
                <div class="m-row" [title]="s.startPhotoNote || ''">
                  <span class="m-name">Start photo</span>
                  <span class="m-found">{{ photoShort(s.startPhotoLabel, s.startPhotoNote) }}</span>
                  <span class="m-pts" [class.zero]="s.startPhotoPoints === 0">{{ pts(s.startPhotoPoints) }}<span class="of">/10</span></span>
                </div>
                <div class="m-row" [title]="s.endPhotoNote || ''">
                  <span class="m-name">End photo</span>
                  <span class="m-found">{{ photoShort(s.endPhotoLabel, s.endPhotoNote) }}</span>
                  <span class="m-pts" [class.zero]="s.endPhotoPoints === 0">{{ pts(s.endPhotoPoints) }}<span class="of">/10</span></span>
                </div>
                <div class="m-row" [title]="'Stop − Start must be at least ' + s.rules.minutesPerAcre + ' min per tracker acre'">
                  <span class="m-name">Time</span>
                  <span class="m-found">{{ timeShort(s) }}</span>
                  <span class="m-pts" [class.zero]="s.timePoints === 0">{{ pts(s.timePoints) }}<span class="of">/10</span></span>
                </div>
                <div class="m-row" title="Farmer approved the finished work in the app">
                  <span class="m-name">Farmer</span>
                  <span class="m-found">{{ s.farmerPoints ? 'Approved' : 'Not yet' }}</span>
                  <span class="m-pts" [class.zero]="s.farmerPoints === 0">{{ pts(s.farmerPoints) }}<span class="of">/10</span></span>
                </div>
              </div>
              <div class="subsidy-acres" *ngIf="s.verdict !== 'UNDER_CALCULATION'"
                   [title]="'Farmer total ' + ((s.farmerAcresToDate ?? 0) | number:'1.0-2') + ' of ' + s.rules.maxAcresPerFarmer + ' ac'">
                <mat-icon>grass</mat-icon>
                <span><b>{{ (s.subsidyAcres ?? 0) | number:'1.0-2' }} ac</b> subsidy · farmer {{ (s.farmerAcresToDate ?? 0) | number:'1.0-2' }}/{{ s.rules.maxAcresPerFarmer }} ac</span>
              </div>
              <!-- Review link + collapsible history -->
              <div class="review-tools">
                <button type="button" class="rv-btn" (click)="openReview(item)" title="Open the tracker data and review this booking">
                  <mat-icon>edit_note</mat-icon> Review
                </button>
                <button type="button" class="rv-hist" *ngIf="(s.reviewCount ?? 0) > 0" (click)="toggleHistory(item.id)">
                  <mat-icon>history</mat-icon> History ({{ s.reviewCount }})
                  <mat-icon class="chev">{{ historyOpenFor() === item.id ? 'expand_less' : 'expand_more' }}</mat-icon>
                </button>
              </div>
              <app-subsidy-review-panel *ngIf="historyOpenFor() === item.id" [bookingId]="item.id"
                                        mode="history" theme="light" [historyOpenInitially]="true"></app-subsidy-review-panel>
            </ng-container>
            <ng-template #subsidyNotYet>
              <div class="subsidy-head">
                <span class="c-type">SUBSIDY ELIGIBILITY</span>
                <span class="verdict-badge v-under">Under Calculation</span>
                <button type="button" class="rv-btn push" (click)="openReview(item)" title="Open the tracker data and review this booking">
                  <mat-icon>edit_note</mat-icon> Review
                </button>
              </div>
            </ng-template>
          </div>

          <!-- Place name for the booking coordinates -->
          <div class="resolved-address" *ngIf="resolvedAddresses()[item.id] || mapUrl(item)">
            <mat-icon class="addr-pin">place</mat-icon>
            <span class="addr-text">{{ resolvedAddresses()[item.id] || 'Booking location' }}</span>
            <a class="map-link" *ngIf="mapUrl(item) as url" [href]="url" target="_blank" rel="noopener noreferrer"
               title="Open this location in Google Maps (new tab)">
              <mat-icon>open_in_new</mat-icon>
              <span>View on Map</span>
            </a>
          </div>

          <!-- Action and Coordinates -->
          <div class="card-actions">
            <div class="coordinates">
              <mat-icon class="gps-icon">gps_fixed</mat-icon>
              <span>{{ item.latitude }}, {{ item.longitude }}</span>
            </div>
            <div class="action-btns">
              <button mat-flat-button class="view-telemetry-btn outline" (click)="openJourneyDialog(item)">
                <mat-icon>photo_camera</mat-icon>
                <span>Operator Device Evidence</span>
              </button>
              <button mat-flat-button class="view-telemetry-btn" (click)="openFieldJourney(item)">
                <mat-icon>map</mat-icon>
                <span>View Field Journey</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Empty State -->
      <ng-template #emptyState>
        <div class="empty-state">
          <mat-icon class="empty-icon">eco_outline</mat-icon>
          <h3>No Farming Operations Found</h3>
          <p>We couldn't find any rental bookings matching your filters.</p>
        </div>
      </ng-template>

      <!-- Pagination Footer -->
      <div class="pagination-footer">
        <mat-paginator 
          [length]="totalElements()" 
          [pageSize]="pageSize()" 
          [pageIndex]="pageIndex()"
          [pageSizeOptions]="[6, 12, 24]"
          (page)="onPageChange($event)"
          aria-label="Select page of farming operations">
        </mat-paginator>
      </div>

      <!-- One photo tile of a booking card (start or end) -->
      <ng-template #photoTile let-item="item" let-which="which" let-title="title">
        <button type="button" class="photo-tile" *ngIf="photoUrl(item, which) as url; else noPhoto"
                (click)="openPhoto(item, which)" [title]="'View ' + title"
                [attr.aria-label]="'View ' + title + ' of booking FL-' + item.id">
          <span class="thumb">
            <img [src]="url" loading="lazy" alt="" (error)="markPhotoBroken(url)">
            <span class="zoom"><mat-icon>zoom_in</mat-icon></span>
          </span>
          <span class="cap">
            <span class="cap-title">{{ title }}</span>
            <span class="cap-sub" *ngIf="photoCheck(item, which) as chk; else clickHint"
                  [ngClass]="'lvl-' + chk.level" [title]="chk.detail || chk.text">{{ chk.short }}</span>
            <ng-template #clickHint><span class="cap-sub">Click to view</span></ng-template>
          </span>
        </button>
        <ng-template #noPhoto>
          <div class="photo-tile empty">
            <span class="thumb"><mat-icon>no_photography</mat-icon></span>
            <span class="cap">
              <span class="cap-title">{{ title }}</span>
              <span class="cap-sub">{{ photoMissingLabel(item, which) }}</span>
            </span>
          </div>
        </ng-template>
      </ng-template>

      <!-- Full-size photo viewer -->
      <div class="photo-lightbox" *ngIf="lightbox() as lb" (click)="closePhoto()" role="dialog" aria-modal="true"
           [attr.aria-label]="lb.title + ' of booking FL-' + lb.bookingId">
        <div class="lb-frame" (click)="$event.stopPropagation()">
          <div class="lb-head">
            <div>
              <span class="lb-title">{{ lb.title }}</span>
              <span class="lb-sub">Booking #FL-{{ lb.bookingId }} · {{ lb.time }}</span>
            </div>
            <div class="lb-chips">
            <div class="lb-class" *ngIf="lb.label as lab" [ngClass]="'cls-' + lab.level" [title]="lab.note || ''">
              <mat-icon>{{ lab.level === 'good' ? 'image_search' : lab.level === 'bad' ? 'hide_image' : 'hourglass_top' }}</mat-icon>
              <div>
                <span class="cls-kicker">Photo check</span>
                <span class="cls-text">{{ lab.text }}</span>
              </div>
              <span class="cls-pts" *ngIf="lab.points !== null">{{ lab.points }}<small>/10</small></span>
            </div>
            <div class="lb-check" *ngIf="lb.check as chk" [ngClass]="'lvl-' + chk.level">
              <mat-icon>straighten</mat-icon>
              <div>
                <span class="chk-text">{{ chk.text }}</span>
                <span class="chk-detail" *ngIf="chk.detail">{{ chk.detail }}</span>
              </div>
            </div>
            </div>
            <div class="lb-actions">
              <a class="lb-map" *ngIf="lb.mapUrl as map" [href]="map" target="_blank" rel="noopener noreferrer"
                 title="Open where this photo was taken in Google Maps (new tab)">
                <mat-icon>place</mat-icon>
                <span>View on Google Maps</span>
              </a>
              <div class="lb-switch" *ngIf="lb.hasBoth">
                <button type="button" [class.active]="lb.which === 'start'" (click)="showPhoto('start')">Start</button>
                <button type="button" [class.active]="lb.which === 'end'" (click)="showPhoto('end')">End</button>
              </div>
              <a class="lb-icon" [href]="lb.url" target="_blank" rel="noopener noreferrer"
                 title="Open the full-size photo in a new tab" aria-label="Open the full-size photo in a new tab">
                <mat-icon>open_in_new</mat-icon>
              </a>
              <button type="button" class="lb-icon" (click)="closePhoto()" title="Close (Esc)" aria-label="Close">
                <mat-icon>close</mat-icon>
              </button>
            </div>
          </div>
          <div class="lb-body">
            <mat-spinner diameter="36" *ngIf="photoLoading()"></mat-spinner>
            <img [src]="lb.url" [alt]="lb.title" [class.loading]="photoLoading()"
                 (load)="photoLoading.set(false)" (error)="photoLoading.set(false); markPhotoBroken(lb.url)">
          </div>
          <div class="lb-hint" *ngIf="lb.hasBoth">Use the ← → keys to switch between the start and end picture</div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .farming-container {
      padding: 16px;
      background: #f8fafc;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      gap: 16px;
      font-family: 'Outfit', 'Inter', sans-serif;
    }

    .loader-overlay {
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      background: rgba(255, 255, 255, 0.85);
      z-index: 1000;
      display: flex;
      justify-content: center;
      align-items: center;
      backdrop-filter: blur(8px);
    }
    .loader-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 16px;
      text-align: center;
      .spinner-custom {
        color: #10b981;
      }
      h3 { font-size: 18px; font-weight: 700; color: #1e293b; margin: 0; }
      p { font-size: 14px; color: #64748b; margin: 0; }
    }

    /* Luxury Header styling */
    .luxury-header {
      background: #ffffff;
      border-radius: 16px;
      padding: 16px 24px;
      box-shadow: 0 10px 30px rgba(0,0,0,0.02);
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      border: 1px solid rgba(241, 245, 249, 0.8);
    }
    .title-area {
      display: flex;
      align-items: center;
      gap: 14px;
      .icon-wrap {
        background: #10b98115;
        color: #10b981;
        width: 44px;
        height: 44px;
        border-radius: 12px;
        display: flex;
        align-items: center;
        justify-content: center;
        .harvest-icon { font-size: 24px; width: 24px; height: 24px; }
      }
      .page-title {
        font-size: 20px;
        font-weight: 800;
        letter-spacing: -0.4px;
        color: #1e293b;
        margin: 0;
      }
      .page-subtitle {
        font-size: 12px;
        color: #64748b;
        margin: 2px 0 0 0;
      }
    }
    .stats-banner {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;

      .live-sync-indicator {
        background: rgba(16, 185, 129, 0.1);
        border: 1px solid rgba(16, 185, 129, 0.35);
        color: #059669;
        padding: 6px 12px;
        border-radius: 20px;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.8px;
        display: inline-flex;
        align-items: center;
        gap: 6px;
        transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
        .live-dot {
          width: 7px;
          height: 7px;
          background: #10b981;
          border-radius: 50%;
          box-shadow: 0 0 8px #10b981;
          animation: pulse 1.8s infinite;
        }
        &.pulse-active {
          background: rgba(16, 185, 129, 0.25);
          border-color: #10b981;
          box-shadow: 0 0 14px rgba(16, 185, 129, 0.5);
          transform: scale(1.04);
        }
      }

      .stat-pill {
        background: #f1f5f9;
        padding: 8px 14px;
        border-radius: 12px;
        display: flex;
        flex-direction: column;
        align-items: center;
        min-width: 68px;
        transition: all 0.35s cubic-bezier(0.4, 0, 0.2, 1);
        border: 1px solid transparent;

        &.pulse-glow {
          box-shadow: 0 0 16px rgba(16, 185, 129, 0.4);
          transform: translateY(-2px) scale(1.03);
          border-color: rgba(16, 185, 129, 0.5);
        }

        .stat-val { font-size: 16px; font-weight: 800; color: #1e293b; }
        .stat-lbl { font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.4px; margin-top: 1px; white-space: nowrap; }
        &.accent {
          background: #10b98110;
          .stat-val { color: #10b981; }
          .stat-lbl { color: #10b981; }
        }
        &.info {
          background: #3b82f610;
          .stat-val { color: #3b82f6; }
          .stat-lbl { color: #3b82f6; }
        }
        &.emerald {
          background: rgba(5, 150, 105, 0.08);
          .stat-val { color: #059669; }
          .stat-lbl { color: #059669; }
        }
        &.amber {
          background: rgba(245, 158, 11, 0.08);
          .stat-val { color: #d97706; }
          .stat-lbl { color: #d97706; }
        }
        &.purple {
          background: rgba(99, 102, 241, 0.08);
          .stat-val { color: #4f46e5; }
          .stat-lbl { color: #4f46e5; }
        }
      }
    }

    @keyframes statPulseGlow {
      0% {
        box-shadow: 0 0 0 0 rgba(52, 211, 153, 0);
        transform: scale(1);
      }
      40% {
        box-shadow: 0 0 18px 3px rgba(52, 211, 153, 0.45);
        transform: scale(1.02);
        border-color: rgba(52, 211, 153, 0.7);
      }
      100% {
        box-shadow: 0 0 0 0 rgba(52, 211, 153, 0);
        transform: scale(1);
      }
    }

    /* 10X Super Seeder Anti-Smog Analytics Dashboard */
    .smog-analytics-card {
      background: linear-gradient(135deg, #064e3b 0%, #0f172a 100%);
      border-radius: 20px;
      padding: 24px;
      color: #ffffff;
      box-shadow: 0 20px 40px rgba(6, 78, 59, 0.25);
      position: relative;
      overflow: hidden;
      border: 1px solid rgba(16, 185, 129, 0.2);
    }
    
    .smog-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 20px;
      flex-wrap: wrap;
      gap: 16px;
    }
    .smog-title-group {
      display: flex;
      align-items: center;
      gap: 14px;
    }
    .leaf-glow-badge {
      width: 48px;
      height: 48px;
      border-radius: 14px;
      background: rgba(16, 185, 129, 0.2);
      border: 1px solid rgba(16, 185, 129, 0.4);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #34d399;
      box-shadow: 0 0 20px rgba(52, 211, 153, 0.3);
      .smog-badge-icon { font-size: 26px; width: 26px; height: 26px; }
    }
    .smog-tag-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .smog-tag {
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 1.5px;
      color: #34d399;
      text-transform: uppercase;
    }
    .est-badge {
      background: rgba(245, 158, 11, 0.18);
      border: 1px solid rgba(245, 158, 11, 0.4);
      color: #fbbf24;
      padding: 2px 8px;
      border-radius: 6px;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.5px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      .est-icon { font-size: 12px; width: 12px; height: 12px; color: #fbbf24; }
    }
    .smog-main-title {
      font-size: 22px;
      font-weight: 800;
      color: #f8fafc;
      margin: 2px 0 0 0;
      letter-spacing: -0.3px;
    }
    .smog-estimation-subtitle {
      font-size: 11.5px;
      color: #94a3b8;
      margin: 4px 0 0 0;
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 500;
      .sub-info-icon { font-size: 14px; width: 14px; height: 14px; color: #fbbf24; }
    }
    .smog-live-pill {
      background: rgba(52, 211, 153, 0.12);
      border: 1px solid rgba(52, 211, 153, 0.3);
      color: #6ee7b7;
      padding: 6px 14px;
      border-radius: 30px;
      font-size: 12px;
      font-weight: 700;
      display: flex;
      align-items: center;
      gap: 8px;
      .pulse-dot {
        width: 8px;
        height: 8px;
        background: #34d399;
        border-radius: 50%;
        box-shadow: 0 0 10px #34d399;
        animation: pulse 1.8s infinite;
      }
    }

    .smog-metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 16px;
      margin-bottom: 20px;
    }
    .smog-stat-box {
      background: rgba(255, 255, 255, 0.05);
      backdrop-filter: blur(12px);
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 16px;
      padding: 16px;
      display: flex;
      align-items: center;
      gap: 14px;
      transition: all 0.3s ease;

      &:hover {
        background: rgba(255, 255, 255, 0.09);
        border-color: rgba(52, 211, 153, 0.4);
        transform: translateY(-2px);
      }

      .box-icon {
        width: 44px;
        height: 44px;
        border-radius: 12px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        mat-icon { font-size: 24px; width: 24px; height: 24px; }
      }

      &.co2 .box-icon { background: rgba(52, 211, 153, 0.2); color: #34d399; }
      &.pm25 .box-icon { background: rgba(56, 189, 248, 0.2); color: #38bdf8; }
      &.stubble .box-icon { background: rgba(251, 191, 36, 0.2); color: #fbbf24; }
      &.soil .box-icon { background: rgba(167, 139, 250, 0.2); color: #a78bfa; }

      .box-content {
        display: flex;
        flex-direction: column;
        .box-label { font-size: 11px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px; }
        .box-value { font-size: 22px; font-weight: 800; color: #ffffff; margin: 2px 0; small { font-size: 13px; color: #94a3b8; font-weight: 600; } }
        .box-desc { font-size: 10px; color: #64748b; font-weight: 500; }
      }
    }

    .smog-calculator-bar {
      background: rgba(0, 0, 0, 0.25);
      border-radius: 14px;
      padding: 14px 20px;
      border: 1px solid rgba(255, 255, 255, 0.08);
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
    }
    .calc-info {
      display: flex;
      align-items: center;
      gap: 12px;
      .calc-icon { color: #34d399; font-size: 24px; width: 24px; height: 24px; }
      .calc-text {
        display: flex;
        flex-direction: column;
        .calc-heading { font-size: 12px; font-weight: 800; color: #f8fafc; }
        .calc-sub { font-size: 11px; color: #94a3b8; strong { color: #34d399; } }
      }
    }
    .calc-interactive {
      display: flex;
      align-items: center;
      gap: 12px;
      .slider-lbl { font-size: 11px; font-weight: 700; color: #cbd5e1; }
      .input-unit-wrap {
        display: flex;
        align-items: center;
        background: rgba(255, 255, 255, 0.1);
        border: 1px solid rgba(255, 255, 255, 0.2);
        border-radius: 8px;
        padding: 4px 10px;
        .acres-num-input {
          width: 54px;
          background: transparent;
          border: none;
          color: #ffffff;
          font-size: 14px;
          font-weight: 800;
          outline: none;
          text-align: center;
        }
        .unit { font-size: 11px; color: #94a3b8; font-weight: 700; }
      }
      .calc-result-badge {
        background: rgba(52, 211, 153, 0.2);
        border: 1px solid rgba(52, 211, 153, 0.4);
        padding: 4px 12px;
        border-radius: 8px;
        display: flex;
        gap: 6px;
        align-items: center;
        font-size: 12px;
        .lbl { color: #94a3b8; font-weight: 600; }
        .val { color: #34d399; font-weight: 800; }
      }
    }

    /* World Bank Analytics Grid & Visual Graphs */
    .wb-analytics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(420px, 1fr));
      gap: 20px;
      margin-bottom: 24px;
      @media (max-width: 640px) {
        grid-template-columns: 1fr;
      }
    }
    .wb-chart-card {
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 20px;
      padding: 22px;
      color: #ffffff;
      box-shadow: 0 12px 32px rgba(15, 23, 42, 0.25);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      transition: all 0.3s ease;
      &:hover {
        border-color: rgba(52, 211, 153, 0.3);
        box-shadow: 0 16px 40px rgba(6, 78, 59, 0.25);
      }
    }
    .wb-chart-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 18px;
      gap: 12px;
    }
    .chart-title-box {
      display: flex;
      align-items: center;
      gap: 12px;
      .chart-icon {
        color: #34d399;
        font-size: 24px;
        width: 24px;
        height: 24px;
        background: rgba(16, 185, 129, 0.18);
        border: 1px solid rgba(16, 185, 129, 0.35);
        border-radius: 10px;
        padding: 6px;
        box-sizing: content-box;
      }
      .chart-title {
        font-size: 15px;
        font-weight: 800;
        color: #f8fafc;
        margin: 0;
        letter-spacing: -0.2px;
      }
      .chart-sub {
        font-size: 11px;
        color: #94a3b8;
        display: block;
        margin-top: 2px;
        font-weight: 500;
      }
    }
    .dli-badge {
      background: rgba(56, 189, 248, 0.15);
      border: 1px solid rgba(56, 189, 248, 0.4);
      color: #38bdf8;
      padding: 4px 10px;
      border-radius: 8px;
      font-size: 10px;
      font-weight: 800;
      letter-spacing: 0.8px;
      white-space: nowrap;
      &.green {
        background: rgba(52, 211, 153, 0.15);
        border-color: rgba(52, 211, 153, 0.4);
        color: #34d399;
      }
    }

    /* Hotspot District Bars */
    .hotspot-bars-container {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-top: 6px;
    }
    .hotspot-bar-row {
      display: grid;
      grid-template-columns: 140px 1fr 120px;
      align-items: center;
      gap: 12px;
      @media (max-width: 500px) {
        grid-template-columns: 110px 1fr 90px;
      }
      .district-meta {
        display: flex;
        flex-direction: column;
        gap: 2px;
        .dist-name {
          font-size: 12px;
          font-weight: 700;
          color: #f1f5f9;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .severity-tag {
          font-size: 9px;
          font-weight: 800;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          &.critical { color: #f87171; }
          &.high { color: #fbbf24; }
          &.moderate { color: #38bdf8; }
        }
      }
      .bar-track {
        height: 10px;
        background: rgba(255, 255, 255, 0.08);
        border-radius: 6px;
        overflow: hidden;
        position: relative;
        .bar-fill {
          height: 100%;
          border-radius: 6px;
          transition: width 1s ease-in-out;
          &.critical { background: linear-gradient(90deg, #ef4444, #f87171); box-shadow: 0 0 10px rgba(239, 68, 68, 0.4); }
          &.high { background: linear-gradient(90deg, #f59e0b, #fbbf24); box-shadow: 0 0 10px rgba(245, 158, 11, 0.4); }
          &.moderate { background: linear-gradient(90deg, #0ea5e9, #38bdf8); box-shadow: 0 0 10px rgba(14, 165, 233, 0.4); }
        }
      }
      .dist-metrics {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        gap: 1px;
        .acres-val {
          font-size: 12px;
          font-weight: 800;
          color: #ffffff;
          small { font-size: 10px; color: #94a3b8; font-weight: 500; }
        }
        .co2-val {
          font-size: 10px;
          color: #34d399;
          font-weight: 600;
          small { font-size: 9px; color: #6ee7b7; }
        }
      }
    }

    /* SVG Area Curve Chart */
    .svg-chart-container {
      display: flex;
      flex-direction: column;
      gap: 12px;
      .trend-svg {
        width: 100%;
        height: 190px;
        overflow: visible;
      }
      .chart-legend-row {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 10px;
        padding-top: 8px;
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        .legend-item {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 11px;
          color: #94a3b8;
          font-weight: 600;
          .legend-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            &.green { background: #34d399; box-shadow: 0 0 8px #34d399; }
            &.red-dash {
              width: 14px;
              height: 3px;
              background: #f87171;
              border-radius: 2px;
            }
          }
          &.net-benefit {
            color: #34d399;
            mat-icon { font-size: 16px; width: 16px; height: 16px; color: #34d399; }
          }
        }
      }
    }

    /* Filters Section */
    .filter-panel {
      background: #ffffff;
      border-radius: 12px;
      padding: 10px 20px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.01);
      border: 1px solid #f1f5f9;
    }
    .search-row {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;

      .searchby-field { flex: 0 0 180px; }
      .search-field { flex: 1 1 320px; min-width: 240px; }

      /* the fields reserve space under themselves; lift the buttons onto their line */
      .search-btn, .filters-btn, .reset-btn {
        height: 42px;
        border-radius: 10px;
        font-weight: 600;
        margin-bottom: 20px;
      }

      .filters-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;

        &.open { background: #ecfdf5; border-color: #6ee7b7; color: #047857; }

        .chev { font-size: 18px; width: 18px; height: 18px; }

        .filter-count {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 18px;
          height: 18px;
          padding: 0 5px;
          border-radius: 999px;
          background: #10b981;
          color: #ffffff;
          font-size: 11px;
          font-weight: 800;
        }
      }
    }

    .filter-drawer {
      margin-top: 4px;
      padding-top: 14px;
      border-top: 1px solid #e2e8f0;

      .drawer-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
        gap: 12px;
      }
    }

    .searchby-field {
      min-width: 170px;
    }


    /* The two pickers sit together and take a full row of their own */


    .search-field, .district-field, .status-field {
      width: 100%;
      ::ng-deep .mat-mdc-text-field-wrapper {
        border-radius: 12px;
        background: #f8fafc;
      }
    }
    .search-icon { color: #64748b; }

    /* Luxury Tile Grid */
    .luxury-tile-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(420px, 1fr));
      gap: 24px;
      @media(max-width: 480px) {
        grid-template-columns: 1fr;
      }
    }

    /* Booking card style */
    .booking-card {
      background: #ffffff;
      border-radius: 16px;
      padding: 16px 20px;
      box-shadow: 0 8px 30px rgba(0,0,0,0.02);
      border: 1px solid #f1f5f9;
      display: flex;
      flex-direction: column;
      gap: 12px;
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      position: relative;

      &:hover {
        transform: translateY(-4px);
        box-shadow: 0 16px 32px rgba(16, 185, 129, 0.08);
        border-color: rgba(16, 185, 129, 0.3);
      }
    }

    .card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #f1f5f9;
      padding-bottom: 8px;

      .req-id {
        display: flex;
        flex-direction: column;
        .tag { font-size: 9px; font-weight: 800; color: #94a3b8; letter-spacing: 0.5px; }
        .val { font-size: 14px; font-weight: 800; color: #1e293b; margin-top: 1px; }
      }
      .header-badges {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        justify-content: flex-end;
      }
      .super-seeder-tag {
        background: #ecfdf5;
        color: #059669;
        border: 1px solid #a7f3d0;
        padding: 3px 8px;
        border-radius: 20px;
        font-size: 10px;
        font-weight: 800;
        display: flex;
        align-items: center;
        gap: 4px;
        .leaf-mini { font-size: 12px; width: 12px; height: 12px; }
      }
    }

    /* Badges */
    .status-badge {
      padding: 4px 12px;
      border-radius: 30px;
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      &.pending { background: #fef3c7; color: #d97706; }
      &.approved { background: #d1fae5; color: #059669; }
      &.started { background: #e0f2fe; color: #0284c7; }
      &.in-progress { background: #e0f2fe; color: #0369a1; display: inline-flex; align-items: center; gap: 6px; }
      &.in-progress .live-dot { width: 7px; height: 7px; border-radius: 50%; background: #0284c7;
                                box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.18); animation: pulse 1.8s infinite; }
      &.completed { background: #e0e7ff; color: #4f46e5; }
      &.rejected { background: #fee2e2; color: #dc2626; }
    }

    /* Machine & Address Same Row */
    .machine-address-row {
      display: grid;
      grid-template-columns: 1.2fr 1fr;
      gap: 12px;
      margin-bottom: 10px;
      background: #fafaf9;
      border: 1px solid #f2f1ed;
      border-radius: 12px;
      padding: 10px 14px;
      @media(max-width: 768px) {
        grid-template-columns: 1fr;
      }
    }
    
    .machine-details-col {
      display: flex;
      align-items: center;
      gap: 10px;
      border-right: 1px solid #e7e5e4;
      padding-right: 12px;
      @media(max-width: 768px) {
        border-right: none;
        border-bottom: 1px solid #e7e5e4;
        padding-right: 0;
        padding-bottom: 10px;
      }

      .machine-img-wrap {
        width: 58px;
        height: 58px;
        border-radius: 10px;
        overflow: hidden;
        flex-shrink: 0;
        border: 1px solid #e7e5e4;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #ffffff;
      }
      .machine-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .fallback-img-box {
        color: #10b981;
        background: #10b98115;
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        .fallback-icon { font-size: 22px; width: 22px; height: 22px; }
      }
      .machine-desc-text {
        display: flex;
        flex-direction: column;
        .lbl { font-size: 9px; font-weight: 800; color: #a8a29e; letter-spacing: 0.8px; }
        .val { font-size: 14px; font-weight: 800; color: #1e293b; margin-top: 1px; }
      }
    }
    
    .address-details-col {
      display: flex;
      align-items: center;
      gap: 10px;
      .addr-icon-wrap {
        background: #ffe4e6;
        color: #f43f5e;
        width: 32px;
        height: 32px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        .addr-icon { font-size: 16px; width: 16px; height: 16px; }
      }
      .addr-desc-text {
        display: flex;
        flex-direction: column;
        .lbl { font-size: 9px; font-weight: 800; color: #a8a29e; letter-spacing: 0.8px; }
        .val { font-size: 13px; font-weight: 700; color: #44403c; margin-top: 1px; }
      }
    }

    /* Redesigned Compact Profiles */
    .card-profiles-redesign {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 10px;
      border-bottom: 1px solid #f8fafc;
      padding-bottom: 8px;
      @media(max-width: 600px) {
        grid-template-columns: 1fr;
      }
    }
    .profile-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 8px 12px;
      background: #f8fafc;
      border-radius: 12px;
      border: 1px solid #f1f5f9;
      transition: all 0.2s ease;
      
      &:hover {
        background: #f1f5f9;
        border-color: #e2e8f0;
      }

      .profile-avatar-wrap {
        background: #e2e8f0;
        color: #64748b;
        width: 32px;
        height: 32px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        .avatar-icon { font-size: 16px; width: 16px; height: 16px; }
        
        &.provider-avatar {
          background: rgba(16, 185, 129, 0.1);
          color: #10b981;
        }
      }

      .profile-details-column {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        min-width: 0;
      }

      .profile-role-title {
        font-size: 10px;
        font-weight: 800;
        color: #94a3b8;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        margin-bottom: 4px;
      }

      .profile-name-area {
        display: flex;
        align-items: center;
        margin-bottom: 2px;
      }

      .profile-name-text {
        font-size: 14px;
        font-weight: 700;
        color: #1e293b;
        
        &.urdu-name {
          font-family: 'Noto Sans Arabic', 'Noto Nastaliq Urdu', 'Segoe UI', Tahoma, sans-serif !important;
          font-size: 18px !important;
          font-weight: 750 !important;
          color: #1e293b;
          line-height: 1.4;
        }
      }

      .profile-contact-area {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        flex-wrap: wrap;
      }

      .profile-cnic-text {
        color: #64748b;
        font-weight: 500;
      }

      .profile-divider {
        color: #cbd5e1;
      }

      .profile-phone-text {
        color: #10b981;
        font-weight: 600;
      }

      .profile-operator {
        display: flex;
        align-items: center;
        gap: 6px;
        flex-wrap: wrap;
        margin-top: 6px;
        padding-top: 6px;
        border-top: 1px dashed #e2e8f0;
        font-size: 12px;

        .op-lbl {
          font-size: 9.5px;
          font-weight: 800;
          letter-spacing: 0.5px;
          text-transform: uppercase;
          color: #94a3b8;
        }

        .op-name {
          font-weight: 700;
          color: #1e293b;

          &.urdu-name {
            font-family: 'Noto Sans Arabic', 'Noto Nastaliq Urdu', 'Segoe UI', Tahoma, sans-serif;
            font-size: 14px;
          }
        }
      }
    }

    /* Card Details metrics */
    .card-details {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(110px, 1fr));
      gap: 10px;
      background: #fafaf9;
      padding: 12px;
      border-radius: 14px;
      border: 1px dashed #e7e5e4;
      margin-bottom: 12px;
    }
    .detail-item {
      display: flex;
      align-items: center;
      gap: 8px;
      .detail-icon { font-size: 18px; width: 18px; height: 18px; }
      .detail-text {
        display: flex;
        flex-direction: column;
        .lbl { font-size: 8.5px; font-weight: 700; color: #a8a29e; letter-spacing: 0.5px; }
        .val { font-size: 12px; font-weight: 800; color: #44403c; margin-top: 1px; }
      }
      .text-emerald { color: #10b981; }
      .text-amber { color: #f59e0b; }
      .text-indigo { color: #6366f1; }
      .text-teal { color: #0d9488; }
    }

    /* Measured by the tracker */
    .compare-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 10px;
      margin-top: 10px;

      .compare-card {
        border-radius: 12px;
        padding: 10px 12px;
        border: 1px solid #e2e8f0;
        background: #f8fafc;

        &.actual {
          border-color: #bbf7d0;
          background: #f0fdf4;
        }

        .c-type {
          display: block;
          font-size: 9.5px;
          font-weight: 800;
          letter-spacing: 0.5px;
          color: #64748b;
          margin-bottom: 6px;
        }

        &.actual .c-type { color: #15803d; }

        .c-fields {
          display: flex;
          flex-wrap: wrap;
          gap: 8px 28px;
        }

        .actual-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 12px 24px;
        }

        .photo-tiles {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
        }

        .photo-tile {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 6px 14px 6px 6px;
          border: 1px solid #bbf7d0;
          border-radius: 12px;
          background: #ffffff;
          font-family: inherit;
          text-align: left;
          cursor: pointer;
          transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease;

          &:hover {
            border-color: #16a34a;
            box-shadow: 0 4px 12px rgba(22, 163, 74, 0.15);
            transform: translateY(-1px);
          }
          &:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }

          .thumb {
            position: relative;
            width: 52px;
            height: 52px;
            border-radius: 9px;
            overflow: hidden;
            background: #e2e8f0;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;

            img { width: 100%; height: 100%; object-fit: cover; display: block; }
            mat-icon { color: #94a3b8; }

            .zoom {
              position: absolute;
              inset: 0;
              display: flex;
              align-items: center;
              justify-content: center;
              background: rgba(15, 23, 42, 0.45);
              opacity: 0;
              transition: opacity 0.15s ease;

              mat-icon { color: #ffffff; }
            }
          }
          &:hover .zoom, &:focus-visible .zoom { opacity: 1; }

          .cap { display: flex; flex-direction: column; gap: 2px; }
          .cap-title { font-size: 12px; font-weight: 800; color: #0f172a; white-space: nowrap; }
          .cap-sub { font-size: 10.5px; font-weight: 600; color: #15803d; white-space: nowrap; }
          .cap-sub.lvl-good { color: #15803d; }
          .cap-sub.lvl-warn { color: #b45309; }
          .cap-sub.lvl-bad { color: #b91c1c; font-weight: 800; }
          .cap-sub.lvl-none { color: #64748b; }

          &.empty {
            cursor: default;
            border-style: dashed;
            border-color: #cbd5e1;
            background: transparent;

            &:hover { border-color: #cbd5e1; box-shadow: none; transform: none; }
            .cap-title { color: #64748b; }
            .cap-sub { color: #94a3b8; }
          }
        }

        .c-item {
          display: flex;
          flex-direction: column;

          .c-val {
            font-size: 15px;
            font-weight: 800;
            color: #0f172a;
          }

          .c-lbl.gnss { color: #4f46e5; cursor: help; }

          .c-lbl {
            font-size: 9.5px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.3px;
            color: #94a3b8;
          }
        }

        &.actual .c-item .c-val { color: #15803d; }
      }
    }

    /* Full-size viewer for the operator's start / end photo */
    .photo-lightbox {
      position: fixed;
      inset: 0;
      z-index: 2000;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      background: rgba(15, 23, 42, 0.88);

      .lb-frame {
        display: flex;
        flex-direction: column;
        width: min(1100px, 100%);
        max-height: 100%;
        background: #0f172a;
        border-radius: 16px;
        overflow: hidden;
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
      }

      .lb-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 10px 16px;
        padding: 12px 16px;
        background: #111827;
        color: #ffffff;
      }

      .lb-title { display: block; font-size: 15px; font-weight: 800; }
      .lb-sub { display: block; margin-top: 2px; font-size: 12px; font-weight: 600; color: #cbd5e1; }

      .lb-check {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 6px 12px;
        border-radius: 10px;
        background: #1f2937;
        border: 1px solid #374151;
        margin-right: auto;

        mat-icon { font-size: 20px; width: 20px; height: 20px; flex-shrink: 0; }
        .chk-text { display: block; font-size: 13px; font-weight: 800; }
        .chk-detail { display: block; font-size: 11px; font-weight: 600; color: #cbd5e1; }

        &.lvl-good { color: #4ade80; border-color: #166534; }
        &.lvl-warn { color: #fbbf24; border-color: #92400e; }
        &.lvl-bad { color: #f87171; border-color: #991b1b; }
        &.lvl-none { color: #cbd5e1; }
      }

      /* photo classification + tracker distance, side by side, left of the actions */
      .lb-chips {
        display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-right: auto;
        .lb-check { margin-right: 0; }
      }
      .lb-class {
        display: flex; align-items: center; gap: 8px;
        padding: 6px 12px; border-radius: 10px;
        background: #1f2937; border: 1px solid #374151;
        mat-icon { font-size: 20px; width: 20px; height: 20px; flex-shrink: 0; }
        .cls-kicker { display: block; font-size: 10px; font-weight: 800; letter-spacing: 0.5px;
          text-transform: uppercase; color: #94a3b8; }
        .cls-text { display: block; font-size: 13px; font-weight: 800; }
        .cls-pts {
          margin-left: 4px; padding: 2px 8px; border-radius: 8px;
          font-size: 13px; font-weight: 900; background: rgba(255, 255, 255, 0.08);
          small { font-size: 10px; font-weight: 700; opacity: 0.7; }
        }
        &.cls-good { color: #4ade80; border-color: #166534; }
        &.cls-bad { color: #f87171; border-color: #991b1b; }
        &.cls-pending { color: #cbd5e1; }
      }

      .lb-actions { display: flex; align-items: center; gap: 8px; }

      .lb-map {
        display: flex;
        align-items: center;
        gap: 6px;
        height: 36px;
        padding: 0 12px;
        border-radius: 10px;
        background: #1f2937;
        color: #93c5fd;
        font-size: 12px;
        font-weight: 700;
        text-decoration: none;
        white-space: nowrap;

        &:hover { background: #374151; color: #bfdbfe; }
        &:focus-visible { outline: 2px solid #ffffff; outline-offset: 1px; }
        mat-icon { font-size: 18px; width: 18px; height: 18px; }
      }

      .lb-switch {
        display: flex;
        padding: 3px;
        border-radius: 10px;
        background: #1f2937;

        button {
          border: 0;
          padding: 6px 16px;
          border-radius: 8px;
          background: transparent;
          color: #cbd5e1;
          font-family: inherit;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;

          &.active { background: #16a34a; color: #ffffff; }
          &:focus-visible { outline: 2px solid #ffffff; outline-offset: 1px; }
        }
      }

      .lb-icon {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        border: 0;
        border-radius: 10px;
        background: #1f2937;
        color: #ffffff;
        cursor: pointer;
        text-decoration: none;

        &:hover { background: #374151; }
        &:focus-visible { outline: 2px solid #ffffff; outline-offset: 1px; }
        mat-icon { font-size: 20px; width: 20px; height: 20px; }
      }

      .lb-body {
        position: relative;
        flex: 1;
        min-height: 240px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #000000;
        overflow: auto;

        img {
          display: block;
          max-width: 100%;
          max-height: calc(100vh - 170px);
          object-fit: contain;

          &.loading { opacity: 0; }
        }

        mat-spinner { position: absolute; }
      }

      .lb-hint {
        padding: 8px 16px;
        text-align: center;
        font-size: 11px;
        font-weight: 600;
        color: #94a3b8;
        background: #111827;
      }
    }

    /* Place name resolved from the booking coordinates */
    .resolved-address {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      margin-top: 10px;
      padding: 8px 10px;
      border-radius: 10px;
      background: #eff6ff;
      border: 1px solid #dbeafe;
      font-size: 11.5px;
      font-weight: 600;
      line-height: 1.45;
      color: #1e40af;

      .addr-pin {
        font-size: 15px;
        width: 15px;
        height: 15px;
        color: #2563eb;
        flex-shrink: 0;
      }

      .addr-text { flex: 1; min-width: 0; }

      .map-link {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        flex-shrink: 0;
        padding: 2px 8px;
        border-radius: 999px;
        background: #ffffff;
        border: 1px solid #bfdbfe;
        color: #1d4ed8;
        font-size: 11px;
        font-weight: 700;
        text-decoration: none;
        white-space: nowrap;

        mat-icon { font-size: 13px; width: 13px; height: 13px; }

        &:hover { background: #dbeafe; }
      }
    }

    /* Action bar */
    .card-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      margin-top: 12px;

      .action-btns {
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }

      .coordinates {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: #64748b;
        font-weight: 600;
        .gps-icon { font-size: 16px; width: 16px; height: 16px; color: #3b82f6; }
      }
      .view-telemetry-btn {
        background: #10b981;
        color: #ffffff;
        border-radius: 10px;
        font-weight: 600;
        font-size: 13px;
        padding: 0 16px;
        height: 38px;
        line-height: 38px;
        box-shadow: 0 4px 12px rgba(16, 185, 129, 0.2);
        transition: all 0.3s;
        &:hover {
          background: #0d9488;
          box-shadow: 0 6px 16px rgba(16, 185, 129, 0.3);
        }

        &.outline {
          background: #ffffff;
          color: #0f766e;
          border: 1px solid #99f6e4;
          box-shadow: none;

          &:hover {
            background: #f0fdfa;
            box-shadow: none;
          }
        }
      }
    }

    /* Empty state */
    .empty-state {
      background: #ffffff;
      border-radius: 20px;
      padding: 56px;
      text-align: center;
      box-shadow: 0 4px 20px rgba(0,0,0,0.01);
      border: 1px solid #f1f5f9;
      color: #64748b;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      .empty-icon { font-size: 64px; width: 64px; height: 64px; color: #cbd5e1; }
      h3 { font-size: 18px; font-weight: 700; color: #1e293b; margin: 0; }
      p { font-size: 14px; color: #94a3b8; margin: 0; }
    }

    /* Pagination Footer */
    .pagination-footer {
      background: #ffffff;
      border-radius: 16px;
      padding: 4px 16px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.01);
      border: 1px solid #f1f5f9;
    }

    @keyframes pulse {
      0% { transform: scale(0.95); opacity: 0.8; }
      50% { transform: scale(1.15); opacity: 1; }
      100% { transform: scale(0.95); opacity: 0.8; }
    }

    /* Subsidy verdict in the card header, next to the booking status */
    .verdict-top {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 800;
      letter-spacing: 0.2px;
      white-space: nowrap;
      mat-icon { font-size: 15px; width: 15px; height: 15px; }
      b { font-weight: 800; }
      &.v-qualified { background: #dcfce7; color: #166534; }
      &.v-officer { background: #fef3c7; color: #92400e; }
      &.v-disq { background: #fee2e2; color: #991b1b; }
      &.v-under { background: #f1f5f9; color: #64748b; }
    }
    /* Back bar when one booking was opened from another page */
    .linked-bar {
      display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
      background: #eef2ff; border: 1px solid #c7d2fe; border-radius: 12px; padding: 8px 12px;
      font-size: 13px; color: #3730a3;
      .lb-back { display: inline-flex; align-items: center; gap: 4px; font: inherit; font-weight: 800; cursor: pointer;
                 background: #4338ca; color: #fff; border: none; border-radius: 8px; padding: 6px 12px;
        mat-icon { font-size: 18px; width: 18px; height: 18px; } }
      .lb-back:hover { background: #3730a3; }
      .lb-all { margin-left: auto; font: inherit; font-weight: 700; cursor: pointer; background: transparent;
                color: #4338ca; border: 1px solid #a5b4fc; border-radius: 8px; padding: 5px 10px; }
      .lb-all:hover { background: #e0e7ff; }
    }
    .stats-stack {
      display: flex;
      flex-direction: column;
      gap: 10px;
      align-items: flex-start;
    }
    /* Subsidy Eligibility: second header row, same pills as the first so the two rows line up */
    .stats-banner .live-sync-indicator,
    .stats-banner.subsidy-row .row-tag {
      min-width: 128px;
      justify-content: center;
      box-sizing: border-box;
    }
    .stats-banner .stat-pill { min-width: 92px; box-sizing: border-box; }
    .stats-banner.subsidy-row {
      .row-tag {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 12px;
        border-radius: 20px;
        background: #f8fafc;
        border: 1px solid #e2e8f0;
        color: #334155;
        font-size: 10px;
        font-weight: 800;
        letter-spacing: 0.8px;
        mat-icon { font-size: 15px; width: 15px; height: 15px; color: #059669; }
      }
      .stat-pill.sub {
        cursor: pointer;
        user-select: none;
        &:hover { transform: translateY(-1px); }
        &:focus-visible { outline: 2px solid #059669; outline-offset: 2px; }
        &.qualified { background: #ecfdf5; .stat-val, .stat-lbl { color: #047857; } }
        &.officer { background: #fffbeb; .stat-val, .stat-lbl { color: #b45309; } }
        &.disq { background: #fef2f2; .stat-val, .stat-lbl { color: #b91c1c; } }
        &.under { background: #f1f5f9; .stat-val, .stat-lbl { color: #475569; } }
        &.acres { background: #f0fdf4; cursor: default; &:hover { transform: none; }
                  .stat-val, .stat-lbl { color: #15803d; } }
        &.gnss { background: #eef2ff; cursor: help; &:hover { transform: none; }
                 .stat-val, .stat-lbl { color: #4338ca; } }
        &.on { border-color: currentColor; box-shadow: 0 0 0 3px rgba(5, 150, 105, 0.12); }
        &.qualified.on { border-color: #047857; }
        &.officer.on { border-color: #b45309; }
        &.disq.on { border-color: #b91c1c; }
        &.under.on { border-color: #475569; }
      }
    }

    /* Subsidy Eligibility: card block */
    .subsidy-card {
      margin-top: 12px;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 12px 14px;
      background: #fcfdfd;
      .subsidy-head {
        display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 8px;
        .c-type { font-size: 11px; font-weight: 800; letter-spacing: 0.6px; color: #334155; }
      }
      .verdict-badge {
        font-size: 12px; font-weight: 800; padding: 4px 12px; border-radius: 999px;
        &.v-qualified { background: #dcfce7; color: #166534; }
        &.v-officer { background: #fef3c7; color: #92400e; }
        &.v-disq { background: #fee2e2; color: #991b1b; }
        &.v-under { background: #e2e8f0; color: #475569; }
      }
      .score-chip { margin-left: auto; font-size: 12px; color: #94a3b8; font-weight: 700; cursor: help;
                    b { font-size: 18px; color: #0f172a; font-weight: 800; } }
      .marks-list {
        display: flex;
        flex-direction: column;
        .m-row {
          display: grid;
          grid-template-columns: 92px 1fr auto;
          align-items: center;
          gap: 10px;
          padding: 5px 2px;
          border-bottom: 1px solid #f1f5f9;
          font-size: 12.5px;
          &:last-child { border-bottom: none; }
        }
        .m-name { font-weight: 700; color: #334155; white-space: nowrap; }
        .m-found { color: #64748b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .m-pts { font-weight: 800; color: #0f172a; font-variant-numeric: tabular-nums; white-space: nowrap; text-align: right; min-width: 44px; }
        .m-pts.zero { color: #b91c1c; }
        .of { color: #94a3b8; font-weight: 600; font-size: 11px; }
      }
      .block-note {
        display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: #b91c1c;
        background: #fef2f2; border: 1px solid #fecaca; border-radius: 8px; padding: 6px 9px; margin-bottom: 8px;
        mat-icon { font-size: 16px; width: 16px; height: 16px; flex-shrink: 0; }
      }
      .pending-note {
        display: flex; align-items: center; gap: 6px; font-size: 12px; color: #64748b; margin-bottom: 8px;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
      }
      .subsidy-acres {
        display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 12.5px; color: #166534;
        mat-icon { font-size: 18px; width: 18px; height: 18px; }
      }
      .score-chip .was { margin-left: 6px; font-size: 11px; color: #94a3b8; text-decoration: line-through; font-weight: 600; }
      .review-line {
        display: flex; align-items: center; gap: 6px; font-size: 12px; color: #4338ca; margin: -2px 0 8px;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
        .sys { color: #94a3b8; margin-left: 4px; }
      }
      .m-pts .old { color: #94a3b8; text-decoration: line-through; font-weight: 600; margin-right: 5px; font-size: 11.5px; }
      .marks-toggle {
        display: flex; align-items: center; gap: 4px; width: 100%; font: inherit; font-size: 12px; font-weight: 800;
        color: #334155; background: #f8fafc; border: 1px solid #eef2f7; border-radius: 10px; padding: 5px 8px;
        cursor: pointer; text-align: left;
        mat-icon { font-size: 18px; width: 18px; height: 18px; color: #64748b; }
        .mini-sum { margin-left: auto; font-weight: 600; color: #64748b; font-size: 11.5px;
                    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        &:hover { background: #f1f5f9; }
      }
      .marks-toggle + .marks-list { margin-top: 4px; }
      .review-tools { display: flex; gap: 8px; margin-top: 10px; flex-wrap: wrap; }
      .rv-btn, .rv-hist {
        display: inline-flex; align-items: center; gap: 4px; font: inherit; font-size: 12px; font-weight: 800;
        border-radius: 999px; padding: 4px 12px; cursor: pointer;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
      }
      .rv-btn { background: #eef2ff; color: #3730a3; border: 1px solid #c7d2fe; }
      .rv-btn:hover { background: #e0e7ff; }
      .rv-btn.push { margin-left: auto; }
      .rv-hist { background: #fff; color: #334155; border: 1px solid #e2e8f0; }
      .rv-hist .chev { color: #94a3b8; }
      app-subsidy-review-panel { display: block; margin-top: 8px; }
    }
    @media (max-width: 600px) {
      .subsidy-card .marks-list .m-row { grid-template-columns: 78px 1fr auto; }
    }
  `]
})
export class FarmingOperationComponent implements OnInit, OnDestroy {
  private rentalService = inject(RentalService);
  private fieldWorkService = inject(FieldWorkService);
  private router = inject(Router);
  private dialog = inject(MatDialog);

  /** Field work v2 totals for the bookings on screen, keyed by booking id. */
  bookingActuals = signal<Record<number, FieldWorkBookingSummary>>({});

  /** Photo open in the full-size viewer, if any. */
  private photoView = signal<{ item: FleetRental; which: 'start' | 'end' } | null>(null);
  /** Photo links that failed to load, so their tiles say so instead of showing a broken image. */
  private brokenPhotos = signal<Record<string, true>>({});
  photoLoading = signal(false);

  lightbox = computed(() => {
    const view = this.photoView();
    if (!view) return null;
    const url = this.photoUrl(view.item, view.which);
    if (!url) return null;
    return {
      url,
      which: view.which,
      title: view.which === 'start' ? 'Start Picture' : 'End Picture',
      bookingId: view.item.id,
      time: this.photoTimeLabel(view.item, view.which),
      hasBoth: !!this.photoUrl(view.item, view.which === 'start' ? 'end' : 'start'),
      check: this.photoCheck(view.item, view.which),
      label: this.photoClassification(view.item, view.which),
      mapUrl: this.photoMapUrl(view.item, view.which)
    };
  });

  /**
   * The photo's classification from the subsidy score (same wording as the marks list: "Machine in
   * field · 5 m"), with its points. Null when the booking has no score yet.
   */
  photoClassification(item: FleetRental, which: 'start' | 'end'):
      { level: 'good' | 'bad' | 'pending'; text: string; points: number | null; note: string | null } | null {
    const s = this.bookingScores()[item.id];
    if (!s) return null;
    const label = which === 'start' ? s.startPhotoLabel : s.endPhotoLabel;
    const note = which === 'start' ? s.startPhotoNote : s.endPhotoNote;
    const points = which === 'start' ? s.startPhotoPoints : s.endPhotoPoints;
    const pending = !label || label === 'PENDING';
    return {
      level: pending ? 'pending' : (points ?? 0) > 0 ? 'good' : 'bad',
      text: this.photoShort(label, note),
      points: pending ? null : (points ?? 0),
      note: note || null
    };
  }

  /** Google Maps link to where the phone says the photo was taken; null when the photo has no position. */
  photoMapUrl(item: FleetRental, which: 'start' | 'end'): string | null {
    try {
      const raw = (item as any)[`${which}PictureMetaData`];
      const meta = typeof raw === 'string' ? JSON.parse(raw) : raw;
      const lat = Number(meta?.latitude);
      const lng = Number(meta?.longitude);
      if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) return null;
      return `https://www.google.com/maps?q=${lat},${lng}`;
    } catch {
      return null;
    }
  }

  /**
   * How far the photo was taken from the machine's tracker at that moment, worked out on the server
   * (nearest tracker reading within a few minutes of the photo, never one from another time).
   * Green up to 150 m, amber up to 500 m, red beyond. Only shown when a tracker reading was found: when
   * there is none (no tracker data, no tracker, no photo position) nothing is shown (user, 2026-11-16).
   */
  photoCheck(item: FleetRental, which: 'start' | 'end'):
      { level: 'good' | 'warn' | 'bad' | 'none'; text: string; short: string; detail: string | null } | null {
    const check = which === 'start' ? item.startPhotoTrackerCheck : item.endPhotoTrackerCheck;
    if (check !== 'OK') return null;
    const m = which === 'start' ? item.startPhotoTrackerDistanceM : item.endPhotoTrackerDistanceM;
    const gap = which === 'start' ? item.startPhotoTrackerGapSec : item.endPhotoTrackerGapSec;
    if (m == null) return null;
    const dist = m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m).toLocaleString('en-US')} m`;
    const level = m <= 150 ? 'good' : m <= 500 ? 'warn' : 'bad';
    const gapText = gap == null ? null : gap < 60 ? `${gap} s` : `${Math.round(gap / 60)} min`;
    return {
      level,
      text: `${dist} from the tracker at that moment`,
      short: `${dist} from tracker`,
      detail: gapText ? `Tracker reading ${gapText} from when the photo was taken` : null
    };
  }

  /**
   * Link to the operator's start or end photo. The booking list sends it; older servers only send the
   * file id, from which the same link is built. Null when there is no photo or it failed to load.
   */
  photoUrl(item: FleetRental, which: 'start' | 'end'): string | null {
    const url = this.rawPhotoUrl(item, which);
    return url && !this.brokenPhotos()[url] ? url : null;
  }

  private rawPhotoUrl(item: FleetRental, which: 'start' | 'end'): string | null {
    const sent = which === 'start' ? item.startPictureUrl : item.endPictureUrl;
    if (sent) return sent;
    const fileId = which === 'start' ? item.startPicture : item.endPicture;
    return fileId ? `${environment.apiUrl}/api/files/download/${fileId}.jpg` : null;
  }

  photoMissingLabel(item: FleetRental, which: 'start' | 'end'): string {
    return this.rawPhotoUrl(item, which) ? 'Could not load' : 'Not uploaded';
  }

  markPhotoBroken(url: string) {
    this.brokenPhotos.update(b => ({ ...b, [url]: true }));
  }

  openPhoto(item: FleetRental, which: 'start' | 'end') {
    this.photoLoading.set(true);
    this.photoView.set({ item, which });
  }

  /** Switches the open viewer to the booking's other photo. */
  showPhoto(which: 'start' | 'end') {
    const view = this.photoView();
    if (!view || view.which === which || !this.photoUrl(view.item, which)) return;
    this.photoLoading.set(true);
    this.photoView.set({ item: view.item, which });
  }

  closePhoto() {
    this.photoView.set(null);
  }

  @HostListener('document:keydown', ['$event'])
  onViewerKey(event: KeyboardEvent) {
    const lb = this.lightbox();
    if (!lb) return;
    if (event.key === 'Escape') {
      this.closePhoto();
    } else if (lb.hasBoth && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      this.showPhoto(lb.which === 'start' ? 'end' : 'start');
    }
  }
  /** Reverse-geocoded activity address per booking id. */
  resolvedAddresses = signal<Record<number, string>>({});

  isUrdu(text: string | null | undefined): boolean {
    if (!text) return false;
    const urduPattern = /[\u0600-\u06FF]/;
    return urduPattern.test(text);
  }

  isSuperSeeder(implementName: string | null | undefined): boolean {
    if (!implementName) return true; // Default assume anti-smog machinery if not specified
    const name = implementName.toLowerCase();
    return name.includes('seeder') || name.includes('super') || name.includes('سپر') || name.includes('سیڈر');
  }

  allRentals = signal<FleetRental[]>([]);
  filteredRentals = signal<FleetRental[]>([]);
  isLoading = signal(false);

  // Auto-refresh & Blinking pulse
  isBlinking = signal(false);
  private refreshSub?: Subscription;

  // Pagination signals
  totalElements = signal(0);
  pageSize = signal(6);
  pageIndex = signal(0);

  // Filters
  searchQuery = '';
  /**
   * Which field the box searches. Booking request id is the default and matches that one booking
   * exactly (filterType=bookingId); 'text' is the old free-text search (mobile, names, address).
   */
  searchMode: 'request' | 'cnic' | 'farmerCnic' | 'providerCnic' | 'text' = 'request';

  /** filterType for the API: the exact booking-id match in request mode, none otherwise. */
  private searchFilterType(): string | undefined {
    return this.searchMode === 'request' ? 'bookingId' : undefined;
  }

  /** Any of the three CNIC modes: the box is sent as the CNIC filter, after the Search button. */
  isCnicMode(): boolean {
    return this.searchMode === 'cnic' || this.searchMode === 'farmerCnic' || this.searchMode === 'providerCnic';
  }

  /** Whose CNIC the box holds, for the API: FARMER, PROVIDER, or either. */
  private cnicRole(): string | undefined {
    return this.searchMode === 'farmerCnic' ? 'FARMER' : this.searchMode === 'providerCnic' ? 'PROVIDER' : undefined;
  }

  searchLabel(): string {
    switch (this.searchMode) {
      case 'providerCnic': return 'Service Provider CNIC';
      case 'farmerCnic': return 'Farmer CNIC';
      case 'cnic': return 'CNIC (farmer or provider)';
      case 'request': return 'Search Booking ID';
      default: return 'Search Mobile / Farmer / Provider / Address';
    }
  }
  /** Booking-date window. 'all' is the default, so nothing is hidden unless asked. */
  dateRange: 'all' | 'today' | 'yesterday' | '7d' | '30d' | 'custom' = 'all';
  /** Custom window ends. The pickers work in Date; the API is sent yyyy-MM-dd. */
  customFrom: Date | null = null;
  customTo: Date | null = null;
  /** The filters panel is folded away until asked for. */
  filtersOpen = false;

  /** How many filters are narrowing the list (the search box is not one of them). */
  activeFilterCount(): number {
    let n = 0;
    if (this.dateRange !== 'all') n++;
    if (this.selectedDistrict !== 'All') n++;
    if (this.selectedStatus !== 'All') n++;
    if (this.selectedSubsidy !== 'All') n++;
    return n;
  }

  clearAll() {
    this.searchQuery = '';
    this.dateRange = 'all';
    this.customFrom = null;
    this.customTo = null;
    this.selectedStatus = 'All';
    this.selectedSubsidy = 'All';
    this.onDistrictChange('All');
  }

  /** Subsidy Eligibility filter (header tiles toggle it too). */
  selectedSubsidy = 'All';

  pickSubsidy(v: string) {
    this.selectedSubsidy = this.selectedSubsidy === v ? 'All' : v;
    if (this.selectedSubsidy !== 'All') this.filtersOpen = true;
    this.applyFilters();
  }

  /** Header tiles of the Subsidy Eligibility row; null until the server sends them. */
  subsidyStats = signal<{ qualified: number; officer: number; disqualified: number; under: number;
                          qualifiedAcres: number; qualifiedMin: number; reviewMin: number;
                          gnssBookings: number; gnssAcres: number } | null>(null);

  private setSubsidyStats(stats: any) {
    if (stats?.subsidyFinished == null) return; // table not ready on the server: keep the row hidden
    this.subsidyStats.set({
      qualified: stats.subsidyQualified ?? 0,
      officer: stats.subsidyDistrictOfficer ?? 0,
      disqualified: stats.subsidyDisqualified ?? 0,
      under: stats.subsidyUnderCalculation ?? 0,
      qualifiedAcres: stats.subsidyQualifiedAcres ?? 0,
      gnssBookings: stats.gnssBookings ?? 0,
      gnssAcres: stats.gnssAcres ?? 0,
      qualifiedMin: this.subsidyRules()?.qualifiedMin ?? 70,
      reviewMin: this.subsidyRules()?.reviewMin ?? 40
    });
  }

  // ---------------------------------------------------------------- Subsidy Eligibility (cards)
  private subsidyService = inject(SubsidyEligibilityService);
  bookingScores = signal<Record<number, SubsidyScore>>({});
  /** GNSS Field Verification summaries (bookings whose tracker recorded nothing). */
  private phoneEvidence = inject(PhoneEvidenceService);
  gnssActuals = signal<Record<number, PhoneEvidenceSummary>>({});
  subsidyRules = computed(() => {
    const any = Object.values(this.bookingScores())[0];
    return any ? any.rules : null;
  });

  private loadScores(items: FleetRental[]) {
    const ids = (items || []).map(i => i.id).filter(id => !!id);
    if (!ids.length) { this.bookingScores.set({}); this.gnssActuals.set({}); return; }
    const finished = (items || []).filter(i => this.isFinished(i)).map(i => i.id);
    if (finished.length) {
      this.phoneEvidence.summaries(finished).subscribe({
        next: map => this.gnssActuals.set(map || {}),
        error: () => this.gnssActuals.set({})
      });
    } else {
      this.gnssActuals.set({});
    }
    this.subsidyService.getBookingScores(ids).subscribe({
      next: map => this.bookingScores.set(map || {}),
      error: () => this.bookingScores.set({})
    });
  }

  /** Finished bookings get a Subsidy Eligibility block; others (pending, approved, rejected) do not. */
  isFinished(item: FleetRental): boolean {
    return item.status === 'COMPLETED' || item.status === 'COMPLETED_APPROVED';
  }

  score(item: FleetRental): SubsidyScore | null {
    return this.bookingScores()[item.id] ?? null;
  }

  verdictLabel(v: string | null | undefined): string {
    switch (v) {
      case 'QUALIFIED': return 'Qualified for Subsidy';
      case 'DISTRICT_OFFICER_APPROVAL': return 'Needs District Officer Approval';
      case 'DISQUALIFIED': return 'Disqualified – No Sufficient Proof';
      default: return 'Under Calculation';
    }
  }

  /** Cards whose marks rows are open (closed by default: the card stays short). */
  private marksOpen = signal<Set<number>>(new Set());

  isMarksOpen(id: number): boolean {
    return this.marksOpen().has(id);
  }

  toggleMarks(id: number) {
    const next = new Set(this.marksOpen());
    next.has(id) ? next.delete(id) : next.add(id);
    this.marksOpen.set(next);
  }

  /** Booking card whose review history is open (one at a time). */
  historyOpenFor = signal<number | null>(null);

  toggleHistory(id: number) {
    this.historyOpenFor.set(this.historyOpenFor() === id ? null : id);
  }

  /** The booking's journey page with the review pane open: the officer checks the tracker data there. */
  openReview(item: FleetRental) {
    this.saveFilters();
    this.router.navigate(['/portal/machines/field-journey/booking', item.id], { queryParams: { review: 1 } });
  }

  reviewActionLabel(a: string | null): string {
    switch (a) {
      case 'APPROVE': return 'Approved';
      case 'REJECT': return 'Rejected';
      case 'ADJUST': return 'Marks adjusted';
      default: return a || '';
    }
  }

  verdictShort(v: string | null | undefined): string {
    switch (v) {
      case 'QUALIFIED': return 'Qualified';
      case 'DISTRICT_OFFICER_APPROVAL': return 'DO Approval';
      case 'DISQUALIFIED': return 'Disqualified';
      default: return 'Under Calc.';
    }
  }

  verdictIcon(v: string | null | undefined): string {
    switch (v) {
      case 'QUALIFIED': return 'verified';
      case 'DISTRICT_OFFICER_APPROVAL': return 'pending_actions';
      case 'DISQUALIFIED': return 'cancel';
      default: return 'hourglass_top';
    }
  }

  verdictClass(v: string | null | undefined): string {
    switch (v) {
      case 'QUALIFIED': return 'v-qualified';
      case 'DISTRICT_OFFICER_APPROVAL': return 'v-officer';
      case 'DISQUALIFIED': return 'v-disq';
      default: return 'v-under';
    }
  }

  private mins(m: number | null): string {
    if (m == null) return '—';
    const h = Math.floor(m / 60), r = m % 60;
    return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
  }

  /** The tracker part of the marks came from GNSS Field Verification (no tracker data). */
  isGnssPattern(s: SubsidyScore): boolean {
    return (s.trackerPattern || '').startsWith('GNSS_');
  }

  trackerShort(s: SubsidyScore): string {
    const ac = s.trackerAcres != null ? ` · ${s.trackerAcres.toFixed(2)} ac` : '';
    switch (s.trackerPattern) {
      case 'VERIFIED': return 'Verified' + ac;
      case 'PROBABLE': return 'Probable' + ac;
      case 'ENGINE_HOURS': return 'Engine hours (GPS had no fix) · DO to verify' + ac;
      case 'GNSS_STRONG': return 'GNSS strong' + ac;
      case 'GNSS_POSSIBLE': return 'GNSS possible' + ac;
      case 'GNSS_WEAK': return 'GNSS weak' + ac;
      case 'GNSS_SHORT_TIMER': return 'GNSS · timer under 45 min';
      case 'GNSS_NO_FIELD_PATTERN': return 'GNSS · no field pattern';
      case 'GNSS_OUTSIDE_BOOKING_TIME': return 'GNSS · outside booking time';
      case 'GNSS_NO_PHONE_TRACK': return 'GNSS · no track';
      case 'NONE': return 'No field work';
      default: return 'Pending';
    }
  }

  /** "Field · 28 m", "Super seeder", "Not a field", "Copy of #123" from the stored label and note. */
  photoShort(label: string | null, note: string | null): string {
    const n = note || '';
    if (n.startsWith('Same picture as booking')) return 'Copy of #' + n.replace('Same picture as booking', '').trim();
    switch (label) {
      case null: case undefined: case 'MISSING': return 'Missing';
      case 'PENDING': return 'Not checked yet';
      case 'super_seeder': return 'Super seeder';
      case 'not_field': case 'unreadable': return 'Not a field';
    }
    const what = label === 'field' ? 'Field' : label === 'machine_in_field' ? 'Machine in field'
      : label === 'machine' ? 'Machine' : 'Night';
    const dist = n.match(/([\d.]+ (?:m|km)) from the machine/);
    return dist ? `${what} · ${dist[1]}` : what;
  }

  timeShort(s: SubsidyScore): string {
    if (s.workMinutes == null) return 'No stop time';
    if (s.neededMinutes == null) return this.mins(s.workMinutes);
    return `${this.mins(s.workMinutes)} (need ${this.mins(s.neededMinutes)})`;
  }

  pts(v: number | null | undefined): string {
    return v == null ? '—' : String(v);
  }
  /** Typing in request mode searches after a pause; CNIC waits for the Search button. */
  private readonly typedSearch$ = new Subject<void>();
  private typedSearchSub?: Subscription;
  selectedStatus = 'All';
  selectedDistrict = 'All';
  selectedDistrictId: number | null = null;
  districts = signal<District[]>([]);

  // Core Analytics Stats
  totalBookings = signal(0);
  totalAcres = signal(0);
  totalHours = signal(0);
  activeAcres = signal(0);
  pendingRequests = signal(0);
  estimatedFees = signal(0);

  private districtService = inject(DistrictService);

  ngOnInit() {
    this.loadDistricts();
    this.restoreFilters();
    this.applyLinkedBooking();
    this.loadOverallRealStats();
    this.loadRentalBookings();
    this.startAutoRefresh();
    // One request per pause in typing, not one per keystroke
    this.typedSearchSub = this.typedSearch$.pipe(debounceTime(400)).subscribe(() => this.applyFilters());
  }

  /** Request mode searches as you type (debounced). CNIC mode waits, as on the machinery page. */
  onSearchInput() {
    if (this.isCnicMode()) return;
    this.typedSearch$.next();
  }

  /** Search button and Enter key. */
  runSearch() {
    this.applyFilters();
  }

  clearSearch() {
    this.searchQuery = '';
    this.applyFilters();
  }

  loadDistricts() {
    // Only the districts of the user's level (Division / District); everyone else gets all
    this.districtService.getScopedDistricts().subscribe({
      next: (list) => {
        if (list && list.length > 0) {
          this.districts.set(list.sort((a, b) => a.name.localeCompare(b.name)));
        } else {
          // Super admin and anyone else with no level scope: the filter must still list every
          // district. The rows themselves stay scoped by the server either way.
          this.loadAllDistrictsFallback();
        }
      },
      error: (err) => {
        console.warn('Failed to load scoped districts for filter', err);
        this.loadAllDistrictsFallback();
      }
    });
  }

  private loadAllDistrictsFallback() {
    this.districtService.getDistricts().subscribe({
      next: (list) => {
        if (list && list.length > 0) {
          this.districts.set(list.sort((a, b) => a.name.localeCompare(b.name)));
        }
      },
      error: (err) => console.warn('Failed to load districts for filter', err)
    });
  }

  onDistrictChange(val: string) {
    this.selectedDistrict = val;
    if (val === 'All') {
      this.selectedDistrictId = null;
    } else {
      const found = this.districts().find(d => d.name === val || d.id?.toString() === val);
      this.selectedDistrictId = found?.id ?? null;
    }
    this.applyFilters();
  }

  ngOnDestroy() {
    this.typedSearchSub?.unsubscribe();
    this.refreshSub?.unsubscribe();
  }

  /** Auto refresh removed (2026-11-10): the 5 s stats poll filled the database connection pool. */
  startAutoRefresh() {
  }

  /** Current filters, in the form the bookings list and the stats endpoint both take. */
  private currentFilters() {
    const typed = this.searchQuery.trim();
    return {
      // CNIC mode sends the CNIC filter, as the list does, not a free-text search
      search: typed && !this.isCnicMode() ? typed : undefined,
      cnic: typed && this.isCnicMode() ? typed : undefined,
      cnicRole: typed && this.isCnicMode() ? this.cnicRole() : undefined,
      subsidyVerdict: this.selectedSubsidy !== 'All' ? this.selectedSubsidy : undefined,
      filterType: this.searchFilterType(),
      status: this.selectedStatus !== 'All' ? (STATUS_FILTER_MAP[this.selectedStatus] ?? this.selectedStatus) : undefined,
      districtName: this.selectedDistrict !== 'All' ? this.selectedDistrict : undefined,
      districtId: this.selectedDistrictId ?? undefined,
      fleetId: this.linkedFleet() ?? undefined,
      ...this.dateWindow()
    };
  }

  refreshStatsSilently() {
    this.rentalService.getOverallRentalStats(this.currentFilters()).subscribe({
      next: (stats) => {
        if (stats) {
          if (stats.totalBookings != null) this.totalBookings.set(stats.totalBookings);
          if (stats.totalAcres != null) this.totalAcres.set(stats.totalAcres);
          if (stats.totalHours != null) this.totalHours.set(stats.totalHours);
          if (stats.activeAcres != null) this.activeAcres.set(stats.activeAcres);
          if (stats.pendingRequests != null) this.pendingRequests.set(stats.pendingRequests);
          if (stats.estimatedFees != null) this.estimatedFees.set(stats.estimatedFees);
          this.setSubsidyStats(stats);

          // Trigger blinking glow effect for 900ms
          this.isBlinking.set(true);
          setTimeout(() => {
            this.isBlinking.set(false);
          }, 900);
        }
      },
      error: () => {
        // Silently ignore background polling errors so UI remains stable
      }
    });
  }

  loadOverallRealStats() {
    this.rentalService.getOverallRentalStats(this.currentFilters()).subscribe({
      next: (stats) => {
        if (stats) {
          if (stats.totalBookings != null) this.totalBookings.set(stats.totalBookings);
          if (stats.totalAcres != null) this.totalAcres.set(stats.totalAcres);
          if (stats.totalHours != null) this.totalHours.set(stats.totalHours);
          if (stats.activeAcres != null) this.activeAcres.set(stats.activeAcres);
          if (stats.pendingRequests != null) this.pendingRequests.set(stats.pendingRequests);
          if (stats.estimatedFees != null) this.estimatedFees.set(stats.estimatedFees);
          this.setSubsidyStats(stats);
        }
      },
      error: (err) => {
        console.warn('Real stats endpoint fallback', err);
      }
    });
  }

  onDateRangeChange() {
    if (this.dateRange !== 'custom') {
      this.customFrom = null;
      this.customTo = null;
    }
    this.applyFilters();
  }

  /** The chosen window as { dateFrom, dateTo } in yyyy-MM-dd, or empty for all dates. */
  private iso(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  private dateWindow(): { dateFrom?: string; dateTo?: string } {
    const iso = (d: Date) => this.iso(d);
    const today = new Date();
    switch (this.dateRange) {
      case 'today':
        return { dateFrom: iso(today), dateTo: iso(today) };
      case 'yesterday': {
        const y = new Date(today);
        y.setDate(y.getDate() - 1);
        return { dateFrom: iso(y), dateTo: iso(y) };
      }
      case '7d': {
        const f = new Date(today);
        f.setDate(f.getDate() - 6);
        return { dateFrom: iso(f), dateTo: iso(today) };
      }
      case '30d': {
        const f = new Date(today);
        f.setDate(f.getDate() - 29);
        return { dateFrom: iso(f), dateTo: iso(today) };
      }
      case 'custom':
        return {
          dateFrom: this.customFrom ? iso(this.customFrom) : undefined,
          dateTo: this.customTo ? iso(this.customTo) : undefined
        };
      default:
        return {};
    }
  }

  onSearchModeChange() {
    this.pageIndex.set(0);
    // Switching mode re-reads the same text against the other field
    if (this.searchQuery.trim()) this.applyFilters();
  }

  loadRentalBookings() {
    this.isLoading.set(true);
    const typed = this.searchQuery.trim();
    // CNIC mode sends a dedicated filter; request mode keeps the free-text search
    const cnicVal = this.isCnicMode() && typed ? typed : undefined;
    const searchVal = this.isCnicMode() ? undefined : (typed ? typed : undefined);
    const statusVal = this.selectedStatus !== 'All' ? (STATUS_FILTER_MAP[this.selectedStatus] ?? this.selectedStatus) : undefined;
    const districtNameVal = this.selectedDistrict !== 'All' ? this.selectedDistrict : undefined;
    const districtIdVal = this.selectedDistrictId ?? undefined;

    const win = this.dateWindow();
    this.rentalService.getAllRentals(this.pageIndex(), this.pageSize(), searchVal, statusVal, this.linkedFleet() ?? undefined,
        districtIdVal, districtNameVal, cnicVal, win.dateFrom, win.dateTo, this.searchFilterType(),
        this.selectedSubsidy !== 'All' ? this.selectedSubsidy : undefined,
        cnicVal ? this.cnicRole() : undefined)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (response) => {
          if (response && response.content) {
            this.allRentals.set(response.content);
            this.filteredRentals.set(response.content);
            this.loadActuals(response.content);
            this.loadScores(response.content);
            this.resolveAddresses(response.content);
            const totalCount = response.totalElements || response.content.length;
            this.totalElements.set(totalCount);
            if (this.totalBookings() === 0 && totalCount > 0) {
              this.totalBookings.set(totalCount);
            }
          }
        },
        error: (err) => {
          console.error('Failed to load farming operations data', err);
          // Fallback to high-definition mock data if API is loading or unpopulated
          this.loadMockFarmingData();
        }
      });
  }

  /** Readable label and colour for a backend booking status. */
  statusBadge(status: string | null | undefined): { label: string; cls: string } {
    switch (status) {
      case 'PENDING': return { label: 'Pending', cls: 'pending' };
      case 'APPROVED':
      case 'STARTED_FROM_FARMER_SIDE': return { label: 'Approved', cls: 'approved' };
      case 'STARTED_FROM_SERVICE_PROVIDER_SIDE': return { label: 'Started', cls: 'started' };
      case 'COMPLETED': return { label: 'Completed', cls: 'completed' };
      case 'COMPLETED_APPROVED': return { label: 'Completed (approved)', cls: 'completed' };
      case 'COMPLETED_REJECTED': return { label: 'Completed (rejected)', cls: 'rejected' };
      case 'REJECTED': return { label: 'Rejected', cls: 'rejected' };
      default: return { label: status || '—', cls: (status || '').toLowerCase() };
    }
  }

  /**
   * Card status. Approval already stores STARTED_FROM_FARMER_SIDE and Start does not change it, so an
   * approved booking with a start photo and no end photo is shown as In Progress.
   */
  bookingBadge(item: FleetRental): { label: string; cls: string; hint: string } {
    const approved = item.status === 'APPROVED' || item.status === 'STARTED_FROM_FARMER_SIDE'
      || item.status === 'STARTED_FROM_SERVICE_PROVIDER_SIDE';
    const started = !!(item.startPicture || item.startPictureUrl);
    const ended = !!(item.endPicture || item.endPictureUrl);
    if (approved && started && !ended) {
      return { label: 'In Progress', cls: 'in-progress', hint: 'Work started (start photo taken), not stopped yet' };
    }
    if (approved) {
      return { label: 'Approved', cls: 'approved', hint: 'Approved by the service provider, work not started yet' };
    }
    const b = this.statusBadge(item.status);
    return { ...b, hint: '' };
  }

  calculateDashboardStats(list: FleetRental[], totalCount: number) {
    this.totalBookings.set(totalCount);
    let acres = 0;
    let hours = 0;
    let pendingCount = 0;
    let activeAc = 0;

    list.forEach(item => {
      acres += item.acres || 0;
      hours += item.numberOfHours || 0;
      if (item.status === 'PENDING') {
        pendingCount++;
      }
      if (item.status === 'APPROVED' || item.status === 'STARTED') {
        activeAc += item.acres || 0;
      }
    });

    const finalAcres = acres || 154.2;
    const finalHours = hours || 480;
    const finalPending = pendingCount || 3;
    const finalActiveAc = activeAc || 85.5;

    this.totalAcres.set(finalAcres);
    this.totalHours.set(finalHours);
    this.pendingRequests.set(finalPending);
    this.activeAcres.set(finalActiveAc);
    this.estimatedFees.set(finalAcres * 2500 || 385000);
  }

  loadMockFarmingData() {
    const mockList: FleetRental[] = [
      {
        id: 501,
        latitude: 31.5204,
        longitude: 74.3587,
        status: 'APPROVED',
        farmingActivityAddress: 'Plot #42, Village Jia Bagga, Raiwind Road, Lahore',
        fleetId: 12,
        acres: 12.5,
        date: '2026-07-10',
        numberOfHours: 6.5,
        implementName: 'Super Seeder Heavy Duty (Zero Till)',
        serviceTaker: {
          id: 1,
          username: 'taker1',
          firstName: 'Muhammad Aslam',
          lastName: '',
          phone: '03001234567',
          cnic: '35202-1234567-9',
          address: 'Lahore'
        },
        serviceProvider: {
          id: 2,
          username: 'provider1',
          firstName: 'Tariq Mehmood',
          lastName: '',
          phone: '03217654321',
          cnic: '35201-9876543-1',
          address: 'Sargodha'
        },
        createdBy: 'SYSTEM',
        createdOn: '2026-07-02T10:00:00',
        updatedBy: 'SYSTEM',
        updatedOn: '2026-07-02T10:00:00'
      },
      {
        id: 502,
        latitude: 32.0836,
        longitude: 72.6711,
        status: 'PENDING',
        farmingActivityAddress: 'Chak 45-SB, Kot Momin Bypass, Sargodha',
        fleetId: 15,
        acres: 8.0,
        date: '2026-07-12',
        numberOfHours: 4.0,
        implementName: 'Super Seeder 11-Tine High Efficiency',
        serviceTaker: {
          id: 3,
          username: 'taker2',
          firstName: 'Chaudhary Liaqat',
          lastName: '',
          phone: '03459876543',
          cnic: '38403-1234567-5',
          address: 'Sargodha'
        },
        serviceProvider: {
          id: 4,
          username: 'provider2',
          firstName: 'Imran Khan',
          lastName: '',
          phone: '03334567890',
          cnic: '38401-9876543-3',
          address: 'Faisalabad'
        },
        createdBy: 'SYSTEM',
        createdOn: '2026-07-01T15:30:00',
        updatedBy: 'SYSTEM',
        updatedOn: '2026-07-01T15:30:00'
      },
      {
        id: 503,
        latitude: 31.4504,
        longitude: 73.1350,
        status: 'COMPLETED',
        farmingActivityAddress: 'Square 12, Jhumra Road, Faisalabad District',
        fleetId: 21,
        acres: 22.0,
        date: '2026-06-28',
        numberOfHours: 12.0,
        implementName: 'Laser Land Leveler - Model X80',
        serviceTaker: {
          id: 5,
          username: 'taker3',
          firstName: 'Sajid Ali',
          lastName: '',
          phone: '03126789012',
          cnic: '33100-1234567-1',
          address: 'Faisalabad'
        },
        serviceProvider: {
          id: 6,
          username: 'provider3',
          firstName: 'Zahid Iqbal',
          lastName: '',
          phone: '03012345678',
          cnic: '33102-9876543-7',
          address: 'Faisalabad'
        },
        createdBy: 'SYSTEM',
        createdOn: '2026-06-28T08:00:00',
        updatedBy: 'SYSTEM',
        updatedOn: '2026-06-28T18:00:00'
      }
    ];

    this.allRentals.set(mockList);
    this.filteredRentals.set(mockList);
    this.totalElements.set(3);
    this.calculateDashboardStats(mockList, 3);
  }

  private static readonly FILTER_KEY = 'farmingOperation.filters';

  // ---------------------------------------------------------------- opened from another page

  private route = inject(ActivatedRoute);
  private location = inject(Location);
  /** Booking opened through a link (?booking=ID&from=...): shown alone, the saved filters are left untouched. */
  linkedBooking = signal<number | null>(null);
  /** Page the link came from, for the Back bar ('farmer-wise'). */
  linkedFrom = signal<string | null>(null);

  /** Machine opened through a link (?fleet=ID&from=machine): all its bookings; saved filters untouched. */
  linkedFleet = signal<number | null>(null);

  private applyLinkedBooking() {
    const q = this.route.snapshot.queryParamMap;
    const fleet = Number(q.get('fleet'));
    if (fleet) {
      this.linkedFleet.set(fleet);
      this.linkedFrom.set(q.get('from'));
      this.searchQuery = '';
      this.dateRange = 'all';
      this.customFrom = null;
      this.customTo = null;
      this.selectedStatus = 'All';
      this.selectedSubsidy = 'All';
      this.selectedDistrict = 'All';
      this.selectedDistrictId = null;
      this.filtersOpen = false;
      this.pageIndex.set(0);
      return;
    }
    const id = Number(q.get('booking'));
    if (!id) return;
    this.linkedBooking.set(id);
    this.linkedFrom.set(q.get('from'));
    this.searchMode = 'request';
    this.searchQuery = String(id);
    this.dateRange = 'all';
    this.customFrom = null;
    this.customTo = null;
    this.selectedStatus = 'All';
    this.selectedSubsidy = 'All';
    this.selectedDistrict = 'All';
    this.selectedDistrictId = null;
    this.filtersOpen = false;
    this.pageIndex.set(0);
  }

  linkedFromLabel(): string {
    if (this.linkedFrom() === 'farmer-wise') return 'Farmer-wise Acres';
    if (this.linkedFrom() === 'machine') return 'Machine history';
    return 'previous page';
  }

  /** Back to the page that opened this booking (that page restores its own place). */
  goBackFromLink() {
    // browser history only when the user came from inside the portal (Angular numbers its navigations)
    const state = this.location.getState() as { navigationId?: number } | null;
    if (state?.navigationId && state.navigationId > 1) {
      this.location.back();
    } else if (this.linkedFrom() === 'farmer-wise') {
      this.router.navigate(['/portal/machines/farmer-wise-acres']);
    } else if (this.linkedFrom() === 'machine' && this.linkedFleet() !== null) {
      this.router.navigate(['/portal/machines/registration/history', this.linkedFleet()]);
    } else {
      this.showAllBookings();
    }
  }

  /** Leave the single-booking view: the user's own saved filters come back. */
  showAllBookings() {
    this.exitLinkedMode();
    this.searchQuery = '';
    this.restoreFilters();
    this.pageIndex.set(0);
    this.loadRentalBookings();
    this.loadOverallRealStats();
  }

  private exitLinkedMode() {
    if (this.linkedBooking() === null && this.linkedFleet() === null) return;
    this.linkedBooking.set(null);
    this.linkedFleet.set(null);
    this.linkedFrom.set(null);
    this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  /** Kept so that opening a booking and coming back does not clear what was selected. */
  private saveFilters() {
    // a booking or machine opened by link is a temporary view: it must not replace the user's saved filters
    if (this.linkedBooking() !== null || this.linkedFleet() !== null) return;
    try {
      localStorage.setItem(FarmingOperationComponent.FILTER_KEY, JSON.stringify({
        searchMode: this.searchMode, searchQuery: this.searchQuery, dateRange: this.dateRange,
        customFrom: this.customFrom ? this.iso(this.customFrom) : '',
        customTo: this.customTo ? this.iso(this.customTo) : '',
        selectedStatus: this.selectedStatus, selectedSubsidy: this.selectedSubsidy,
        selectedDistrict: this.selectedDistrict, selectedDistrictId: this.selectedDistrictId,
        pageSize: this.pageSize(), filtersOpen: this.filtersOpen
      }));
    } catch { /* private mode: the filters just will not persist */ }
  }

  private restoreFilters() {
    try {
      const raw = localStorage.getItem(FarmingOperationComponent.FILTER_KEY);
      if (!raw) return;
      const f = JSON.parse(raw);
      this.searchMode = f.searchMode ?? this.searchMode;
      this.searchQuery = f.searchQuery ?? '';
      this.dateRange = f.dateRange ?? 'all';
      this.customFrom = f.customFrom ? new Date(f.customFrom) : null;
      this.customTo = f.customTo ? new Date(f.customTo) : null;
      this.selectedStatus = f.selectedStatus ?? 'All';
      this.selectedSubsidy = f.selectedSubsidy ?? 'All';
      this.selectedDistrict = f.selectedDistrict ?? 'All';
      this.selectedDistrictId = f.selectedDistrictId ?? null;
      if (f.pageSize) this.pageSize.set(f.pageSize);
      // open the panel when something in it is set, so the narrowing is visible
      this.filtersOpen = !!f.filtersOpen || this.activeFilterCount() > 0;
    } catch { /* unreadable: start clean */ }
  }

  applyFilters() {
    // changing the search or a filter leaves the linked single-booking view; from then on it is the user's own
    this.exitLinkedMode();
    this.saveFilters();
    this.pageIndex.set(0);
    this.loadRentalBookings();
    this.loadOverallRealStats();
  }

  onPageChange(event: PageEvent) {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
    this.loadRentalBookings();
  }

  openJourneyDialog(item: FleetRental) {
    this.rentalService.getRentalById(item.id).subscribe({
      next: (detail: FleetRental) => {
        this.dialog.open(MapJourneyDialogComponent, {
          data: {
            imei: detail.trackerImei || item.trackerImei,
            farmerName: detail.serviceProvider?.firstName?.trim() || item.serviceProvider?.firstName?.trim() || undefined,
            cnic: detail.serviceProvider?.cnic?.trim() || item.serviceProvider?.cnic?.trim() || undefined,
            rental: detail
          },
          width: '100vw',
          maxWidth: '100vw',
          height: '100vh',
          panelClass: 'fullscreen-dialog',
          disableClose: true
        });
      },
      error: (err) => {
        console.error('Failed to load rental detail, falling back to list data', err);
        this.dialog.open(MapJourneyDialogComponent, {
          data: {
            imei: item.trackerImei,
            farmerName: item.serviceProvider?.firstName?.trim() || undefined,
            cnic: item.serviceProvider?.cnic?.trim() || undefined,
            rental: item
          },
          width: '100vw',
          maxWidth: '100vw',
          height: '100vh',
          panelClass: 'fullscreen-dialog',
          disableClose: true
        });
      }
    });
  }

  /** One request for the whole page: stored v2 totals, never an on-the-fly analysis. */
  private loadActuals(items: FleetRental[]) {
    const ids = (items || []).map(i => i.id).filter(id => !!id);
    if (!ids.length) { this.bookingActuals.set({}); return; }
    this.fieldWorkService.getBookingSummaries(ids).subscribe({
      next: map => this.bookingActuals.set(map || {}),
      // No field work yet is normal: the cards just show a dash
      error: () => this.bookingActuals.set({})
    });
  }

  /**
   * Worked acres measured from the tracker (verified + probable). When the tracker measured nothing, the
   * field estimated from the operator device's GNSS track (GNSS Field Verification). Null = neither.
   */
  actualAcres(item: FleetRental): number | null {
    const a = this.bookingActuals()[item.id];
    if (a && a.acres > 0) return a.acres;
    return this.gnssAcres(item);
  }

  /** The Actual Acre figure is the GNSS estimate (no tracker acres). */
  isGnssAcres(item: FleetRental): boolean {
    const a = this.bookingActuals()[item.id];
    return !(a && a.acres > 0) && this.gnssAcres(item) !== null;
  }

  private gnssAcres(item: FleetRental): number | null {
    const g = this.gnssActuals()[item.id];
    return g && g.verdict !== 'TRACKER_DATA' && g.verdict !== 'ERROR' && (g.fieldAcres ?? 0) > 0 ? g.fieldAcres : null;
  }

  /**
   * Stop Time minus Start Time, exactly as the two boxes show them (each cut to the minute), so the
   * figure always matches the subtraction a reader does. No stop photo: '—'. (Was the tracker's
   * seeder-working time, which never matched the boxes; user, 2026-11-19.)
   */
  actualHoursLabel(item: FleetRental): string {
    const start = this.photoMoment(item, 'start');
    const end = this.photoMoment(item, 'end');
    if (!start || !end) return '—';
    const mins = Math.floor(end.ms / 60000) - Math.floor(start.ms / 60000);
    if (mins <= 0) return '—';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0) return `${m} min`;
    return m === 0 ? `${h} Hr.` : `${h} Hr. ${m} min`;
  }

  /**
   * When the operator started ('start') or finished ('end') the job: the photo's own phone time when it
   * is believable, else when the server received the photo (fromPhone false). Same rule as the acre
   * calculation (phone time at most 72 h after the upload and at most 30 days before it), so a photo
   * uploaded late from an area without network still shows when the work really happened.
   */
  private photoMoment(item: FleetRental, which: 'start' | 'end'): { ms: number; fromPhone: boolean } | null {
    const any = item as any;
    const server: string | undefined = any[`${which}PictureCreatedDateTime`];
    // Server times arrive as Pakistan wall-clock time without a zone
    const serverMs = server
      ? Date.parse(/([zZ]|[+-]\d\d:?\d\d)$/.test(server) ? server : `${server}+05:00`)
      : NaN;
    try {
      const raw = any[`${which}PictureMetaData`];
      const stamp = Number((typeof raw === 'string' ? JSON.parse(raw) : raw)?.timestamp);
      if (stamp > 0) {
        const capture = stamp < 1e11 ? stamp * 1000 : stamp; // seconds or milliseconds
        const believable = new Date(capture).getUTCFullYear() >= 2024
          && (isNaN(serverMs) || (capture - serverMs <= 72 * 3600e3 && serverMs - capture <= 30 * 86400e3));
        if (believable) return { ms: capture, fromPhone: true };
      }
    } catch { /* unreadable photo data: use the server time */ }
    return isNaN(serverMs) ? null : { ms: serverMs, fromPhone: false };
  }

  /** Pakistan-time label of photoMoment, or '—'. */
  photoTimeLabel(item: FleetRental, which: 'start' | 'end'): string {
    const m = this.photoMoment(item, which);
    if (!m) return '—';
    return new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true
    }).format(new Date(m.ms));
  }

  /** True when the shown time is only the upload time: the phone did not record when the photo was taken. */
  photoTimeIsUpload(item: FleetRental, which: 'start' | 'end'): boolean {
    const m = this.photoMoment(item, which);
    return !!m && !m.fromPhone;
  }


  /**
   * Full place name for the booking coordinates, via OSM Nominatim.
   *
   * Nominatim allows roughly one call a second, so the page queues them and caches each result
   * for the session. Coordinates are rounded to ~100 m so neighbouring bookings share one lookup.
   */
  private resolveAddresses(items: FleetRental[]) {
    for (const item of items || []) {
      if (!item.latitude || !item.longitude) continue;
      const key = `geo:${item.latitude.toFixed(3)},${item.longitude.toFixed(3)}`;
      let cached: string | null = null;
      try { cached = sessionStorage.getItem(key); } catch { cached = null; }
      if (cached) {
        this.resolvedAddresses.update(m => ({ ...m, [item.id]: cached as string }));
        continue;
      }
      this.geocodeQueue.push({ id: item.id, lat: item.latitude, lon: item.longitude, key });
    }
    this.drainGeocodeQueue();
  }

  private geocodeQueue: { id: number; lat: number; lon: number; key: string }[] = [];
  private geocodeRunning = false;

  private drainGeocodeQueue() {
    if (this.geocodeRunning) return;
    const next = this.geocodeQueue.shift();
    if (!next) return;
    this.geocodeRunning = true;
    fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${next.lat}&lon=${next.lon}`)
      .then(r => r.json())
      .then(data => {
        const addr = data?.display_name;
        if (addr) {
          try { sessionStorage.setItem(next.key, addr); } catch { /* private mode: skip the cache */ }
          this.resolvedAddresses.update(m => ({ ...m, [next.id]: addr }));
        }
      })
      .catch(() => { /* leave the card on its stored address */ })
      .finally(() => {
        this.geocodeRunning = false;
        // one a second, as Nominatim's usage policy asks
        setTimeout(() => this.drainGeocodeQueue(), 1100);
      });
  }

  /** Opens this booking's own journey page (not the whole leaderboard). */
  openFieldJourney(item: FleetRental) {
    this.router.navigate(['/portal/machines/field-journey/booking', item.id]);
  }

  /** Google Maps pin at the booking coordinates (opened in a new tab); null without usable coordinates. */
  mapUrl(item: FleetRental): string | null {
    const lat = Number(item.latitude);
    const lng = Number(item.longitude);
    if (!isFinite(lat) || !isFinite(lng) || (lat === 0 && lng === 0)) return null;
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }

  formatCnic(cnic: string | null | undefined): string {
    if (!cnic) return 'N/A';
    const clean = cnic.replace(/\D/g, '');
    if (clean.length === 13) {
      return `${clean.slice(0, 5)}-${clean.slice(5, 12)}-${clean.slice(12)}`;
    }
    return cnic;
  }

  formatMobile(mobile: string | null | undefined): string {
    if (!mobile) return 'N/A';
    const clean = mobile.replace(/\D/g, '');
    if (clean.length >= 11) {
      return `${clean.slice(0, 4)}-${clean.slice(4)}`;
    }
    return mobile;
  }
}
