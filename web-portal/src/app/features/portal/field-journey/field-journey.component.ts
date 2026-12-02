import { Component, DestroyRef, signal, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, map, switchMap, tap } from 'rxjs/operators';
import { CommonModule, DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatTooltipModule } from '@angular/material/tooltip';
import { FieldJourneyDialogComponent } from '../machine-live-reporting/field-journey-dialog/field-journey-dialog.component';
import {
  SeedingService,
  SeedingLeaderboardRow,
  SeedingLeaderboardSort,
  SeedingLeaderboardSummary,
  SeedingSessionKind,
  SeedingLeaderboardQuery
} from '../../../core/services/seeding.service';
import { FieldWorkService, FieldWorkLeaderboardRow } from '../../../core/services/field-work.service';
import { FieldWorkDailyChartComponent } from './field-work-daily-chart.component';

type PeriodKey = 'today' | '7d' | '30d' | 'season' | 'all' | 'custom';
type DurationKey = 'any' | 'lt1' | '1to3' | 'gt3';

export interface FieldJourneyRecord {
  rank: number;
  farmerName: string;
  cnic: string;
  district: string;
  trackerId: string;
  imei: string;
  fieldHours: string;
  fieldHoursVal: number;
  acresWorked: string;
  acresWorkedVal: number;
  totalBookingsCompleted: number;
  isTopPerformer?: boolean;
  /** Acres taken from the operator device because the tracker recorded nothing (weaker evidence). */
  appAcresVal: number;
  acresTooltip: string;
  /** Shown as badges in the journey dialog header when known. */
  deviceModel?: string;
  batteryConfiguration?: string;
}

@Component({
  selector: 'app-field-journey',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    MatTooltipModule,
    FieldWorkDailyChartComponent
  ],
  providers: [DecimalPipe],
  template: `
    <div class="field-journey-page-root" [attr.aria-busy]="isLoading() ? 'true' : null">

      <!-- Runs for the first load and for every filter change -->
      <div class="page-load-bar" *ngIf="isLoading()" aria-hidden="true"><span></span></div>

      <!-- Executive Header & Breadcrumb -->
      <div class="executive-page-header">
        <div class="header-left">
          <div class="breadcrumb-strip">
            <span class="bc-link" routerLink="/portal/dashboard">Dashboard</span>
            <mat-icon class="bc-sep">chevron_right</mat-icon>
            <span class="bc-link" routerLink="/portal/machines/rental-dashboard">Machineries</span>
            <mat-icon class="bc-sep">chevron_right</mat-icon>
            <span class="bc-current">Field Journey Operations</span>
          </div>

          <div class="title-meta-row">
            <span class="badge-tag world-bank">WORLD BANK PCAP (DLI-1 & DLI-2)</span>
            <span class="badge-tag super-seeder">SUPER SEEDER (1,990 mm)</span>
            <span class="badge-tag live-sync">
              <span class="pulse-dot"></span>
              Verified Field Operations
            </span>
          </div>

          <h1 class="page-title">Super Seeder Field Journey & Anti-Smog Leaderboard</h1>
          <p class="page-subtitle">
            Comprehensive verified field operations, acreage worked, and anti-smog compliance metrics across Punjab districts.
          </p>
        </div>

        <div class="header-right-actions">
          <button mat-button class="executive-btn outline" routerLink="/portal/machines/rental-dashboard">
            <mat-icon>dashboard</mat-icon>
            <span>Rental Dashboard</span>
          </button>
          <button mat-button class="executive-btn green" (click)="openFirstLeader()">
            <mat-icon>map</mat-icon>
            <span>Inspect #1 Leader Map</span>
          </button>
        </div>
      </div>

      <!-- Quick KPI Metric Cards -->
      <div class="kpi-metrics-grid">
        <div class="kpi-card">
          <div class="kpi-icon-wrap blue">
            <mat-icon>agriculture</mat-icon>
          </div>
          <div class="kpi-content">
            <span class="kpi-label">Active Machines</span>
            <span class="kpi-value" *ngIf="!firstLoad(); else kpiSk" [class.stale]="isLoading()">{{ totalMachines() }} <small>Super Seeders</small></span>
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-icon-wrap emerald">
            <mat-icon>nature</mat-icon>
          </div>
          <div class="kpi-content">
            <span class="kpi-label">Total Acreage Worked</span>
            <span class="kpi-value" *ngIf="!firstLoad(); else kpiSk" [class.stale]="isLoading()">{{ totalAcres() | number:'1.1-1' }} <small>Acres</small></span>
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-icon-wrap purple">
            <mat-icon>schedule</mat-icon>
          </div>
          <div class="kpi-content">
            <span class="kpi-label">Cumulative Field Work</span>
            <span class="kpi-value" *ngIf="!firstLoad(); else kpiSk" [class.stale]="isLoading()">{{ totalHours() | number:'1.1-1' }} <small>Hours</small></span>
          </div>
        </div>

        <div class="kpi-card">
          <div class="kpi-icon-wrap amber">
            <mat-icon>task_alt</mat-icon>
          </div>
          <div class="kpi-content">
            <span class="kpi-label">Total Bookings Completed</span>
            <span class="kpi-value" *ngIf="!firstLoad(); else kpiSk" [class.stale]="isLoading()">{{ totalBookings() }} <small>Bookings</small></span>
          </div>
        </div>
      </div>

      <ng-template #kpiSk><span class="kpi-skeleton"></span></ng-template>

      <!-- Filter Toolbar -->
      <div class="table-toolbar-card">
        <div class="search-input-box">
          <mat-icon class="search-icon">search</mat-icon>
          <input
            type="text"
            [ngModel]="searchQuery()"
            (ngModelChange)="onSearch($event)"
            placeholder="Search farmer, CNIC, Tracker ID, IMEI or Booking ID (e.g. 3099)"
            class="native-search-input"
          />
          <button *ngIf="searchQuery()" class="clear-search-btn" (click)="onSearch('')">
            <mat-icon>close</mat-icon>
          </button>
        </div>

        <!-- District Filter Dropdown -->
        <div class="district-dropdown-box">
          <mat-icon class="dist-icon">location_on</mat-icon>
          <select
            class="native-district-select"
            [ngModel]="selectedDistrict()"
            (ngModelChange)="onDistrict($event)">
            <option value="ALL">All Districts ({{ allDistrictsCount() }})</option>
            <option *ngFor="let d of availableDistrictsWithCounts()" [value]="d.name">
              {{ d.name }} ({{ d.count }})
            </option>
          </select>
          <mat-icon class="dist-chevron">expand_more</mat-icon>
        </div>

        <div class="toolbar-spacer"></div>

        <span class="matching-count updating" *ngIf="isLoading()">
          <mat-icon class="spin">autorenew</mat-icon> Updating…
        </span>
        <span class="matching-count" *ngIf="totalElements() > 0 && !isLoading()">
          Showing <strong>{{ rangeStart() }}–{{ rangeEnd() }}</strong> of {{ totalElements() }} Machines
        </span>
        <span class="matching-count" *ngIf="totalElements() === 0 && !isLoading()">
          Showing <strong>0</strong> Machines
        </span>
      </div>

      <!-- Quick Filters: one tap each; they decide which sessions count -->
      <div class="quick-filters-card">
        <div class="qf-row">
          <span class="qf-label"><mat-icon>date_range</mat-icon> Period</span>
          <div class="qf-seg">
            <button *ngFor="let p of periodOptions" class="qf-btn"
                    [class.active]="period() === p.key" (click)="setPeriod(p.key)">
              {{ p.label }}
            </button>
          </div>
          <div class="qf-custom" *ngIf="period() === 'custom'">
            <input type="date" class="qf-date" [ngModel]="customFrom()" (ngModelChange)="setCustomFrom($event)" [max]="customTo() || todayIso" />
            <span class="qf-to">to</span>
            <input type="date" class="qf-date" [ngModel]="customTo()" (ngModelChange)="setCustomTo($event)" [min]="customFrom()" [max]="todayIso" />
          </div>
        </div>

        <div class="qf-row">
          <span class="qf-label"><mat-icon>assignment</mat-icon> Activity</span>
          <div class="qf-seg">
            <button *ngFor="let k of kindOptions" class="qf-btn"
                    [class.active]="kind() === k.key" (click)="setKind(k.key)" [matTooltip]="k.hint">
              {{ k.label }}
            </button>
          </div>
        </div>

        <div class="qf-row">
          <span class="qf-label"><mat-icon>timer</mat-icon> Run length</span>
          <div class="qf-seg">
            <button *ngFor="let d of durationOptions" class="qf-btn"
                    [class.active]="duration() === d.key" (click)="setDuration(d.key)"
                    matTooltip="Length of each session, from start to end">
              {{ d.label }}
            </button>
          </div>
          <button class="qf-more" (click)="showMore.set(!showMore())">
            <mat-icon>{{ showMore() ? 'expand_less' : 'tune' }}</mat-icon>
            {{ showMore() ? 'Fewer filters' : 'More filters' }}
            <span class="qf-more-count" *ngIf="!showMore() && moreFiltersActive() > 0">{{ moreFiltersActive() }}</span>
          </button>
        </div>

        <div class="qf-row" *ngIf="showMore()">
          <span class="qf-label"><mat-icon>sensors</mat-icon> Data</span>
          <div class="qf-seg">
            <button class="qf-btn" [class.active]="!dataSource()" (click)="setDataSource(null)">All</button>
            <button class="qf-btn" [class.active]="dataSource() === 'TRACKER'" (click)="setDataSource('TRACKER')"
                    matTooltip="Recorded by the machine's tracker">Tracker</button>
            <button class="qf-btn" [class.active]="dataSource() === 'APP'" (click)="setDataSource('APP')"
                    matTooltip="Tracker was silent; measured from the driver's phone (weaker evidence)">Phone app</button>
          </div>
          <span class="qf-label qf-label-gap"><mat-icon>verified</mat-icon> Quality</span>
          <div class="qf-seg">
            <button *ngFor="let g of gradeOptions" class="qf-btn grade"
                    [class.active]="grades().includes(g.key)" (click)="toggleGrade(g.key)" [matTooltip]="g.hint">
              {{ g.key }}
            </button>
          </div>
        </div>

        <!-- Active filters summary -->
        <div class="qf-active" *ngIf="activeFilterChips().length > 0">
          <span class="qf-active-lbl">Showing:</span>
          <span *ngFor="let c of activeFilterChips()" class="qf-chip">
            {{ c.label }}
            <button (click)="c.clear()" [attr.aria-label]="'Remove ' + c.label"><mat-icon>close</mat-icon></button>
          </span>
          <button class="qf-clear" (click)="clearAllFilters()">Clear all</button>
        </div>

        <div class="qf-booking-hint" *ngIf="searchedBookingId()">
          <mat-icon>receipt_long</mat-icon>
          Search matched <strong>Booking #{{ searchedBookingId() }}</strong>: showing the machine that did it.
          Open its map to see the booking session.
        </div>
      </div>

      <!-- Acres per day under the same filters (reloads on filter changes, not on paging/sorting) -->
      <app-field-work-daily-chart [query]="chartQuery()" [focusDate]="chartFocusDate()"></app-field-work-daily-chart>

      <!-- Main Journey Table Card -->
      <div class="journey-table-card">
        <div class="table-responsive">
          <table class="journey-table">
            <thead>
              <tr>
                <th class="col-rank">#</th>
                <th class="col-farmer">FARMER NAME & CNIC</th>
                <th class="col-district">DISTRICT</th>
                <th class="col-tracker">TRACKER / IMEI</th>
                <th class="col-hours sortable" (click)="toggleSort('hours')">
                  FIELD HOURS <mat-icon class="sort-icon" *ngIf="sortKey() === 'hours'">{{ direction() === 'desc' ? 'arrow_downward' : 'arrow_upward' }}</mat-icon>
                </th>
                <th class="col-acres sortable" (click)="toggleSort('acres')">
                  ACRES WORKED <mat-icon class="sort-icon" *ngIf="sortKey() === 'acres'">{{ direction() === 'desc' ? 'arrow_downward' : 'arrow_upward' }}</mat-icon>
                </th>
                <th class="col-bookings sortable" (click)="toggleSort('bookings')">
                  TOTAL BOOKINGS COMPLETED <mat-icon class="sort-icon" *ngIf="sortKey() === 'bookings'">{{ direction() === 'desc' ? 'arrow_downward' : 'arrow_upward' }}</mat-icon>
                </th>
                <th class="col-action"></th>
              </tr>
            </thead>
            <tbody [class.is-loading]="isLoading() && records().length > 0">
              <tr *ngIf="isLoading() && records().length === 0">
                <td colspan="8" class="empty-state-cell">
                  <div class="empty-state-wrap">
                    <mat-icon class="empty-icon spin">autorenew</mat-icon>
                    <h3>Loading verified field operations…</h3>
                  </div>
                </td>
              </tr>

              <tr *ngIf="loadError() && !isLoading()">
                <td colspan="8" class="empty-state-cell">
                  <div class="empty-state-wrap">
                    <mat-icon class="empty-icon">cloud_off</mat-icon>
                    <h3>Could not load the leaderboard</h3>
                    <p>{{ loadError() }}</p>
                    <button mat-button class="reset-filter-btn" (click)="reload()">Try Again</button>
                  </div>
                </td>
              </tr>

              <tr
                *ngFor="let row of records()"
                [class.top-row]="row.isTopPerformer">
                
                <!-- Rank # -->
                <td class="col-rank">
                  <span *ngIf="row.rank === 1" class="rank-badge medal" title="1st Place (Top Performer)">🥇</span>
                  <span *ngIf="row.rank === 2" class="rank-badge medal" title="2nd Place">🥈</span>
                  <span *ngIf="row.rank === 3" class="rank-badge medal" title="3rd Place">🥉</span>
                  <span *ngIf="row.rank > 3" class="rank-badge circle">{{ row.rank }}</span>
                </td>

                <!-- Farmer Name & CNIC -->
                <td class="col-farmer">
                  <div class="farmer-cell">
                    <span class="farmer-name">{{ row.farmerName }}</span>
                    <span class="farmer-cnic">{{ row.cnic }}</span>
                  </div>
                </td>

                <!-- District -->
                <td class="col-district">
                  <span class="district-badge">{{ row.district }}</span>
                </td>

                <!-- Tracker / IMEI -->
                <td class="col-tracker">
                  <div class="tracker-cell">
                    <span class="tracker-id">{{ row.trackerId }}</span>
                    <span class="imei-no">{{ row.imei }}</span>
                  </div>
                </td>

                <!-- Field Hours -->
                <td class="col-hours">
                  <span class="metric-val">{{ row.fieldHours }}</span>
                </td>

                <!-- Acres Worked -->
                <td class="col-acres">
                  <span class="metric-val acres" [matTooltip]="row.acresTooltip">{{ row.acresWorked }}</span>
                  <span class="app-acres-flag" *ngIf="row.appAcresVal > 0" matTooltip="Includes acres measured from the driver's phone because the tracker recorded nothing">
                    incl. {{ row.appAcresVal | number:'1.1-2' }} Ac app
                  </span>
                </td>

                <!-- Total Bookings Completed -->
                <td class="col-bookings">
                  <span class="bookings-pill">
                    <mat-icon class="booking-check">task_alt</mat-icon>
                    <span class="bookings-num">{{ row.totalBookingsCompleted }}</span>
                    <span class="bookings-lbl">Bookings</span>
                  </span>
                </td>

                <!-- Action Button: Green square with map icon -->
                <td class="col-action">
                  <button 
                    class="map-action-btn" 
                    (click)="openFieldJourney(row)"
                    [matTooltip]="'Open Live Map & Field Swaths for ' + row.farmerName">
                    <mat-icon>map</mat-icon>
                  </button>
                </td>

              </tr>

              <tr *ngIf="!isLoading() && !loadError() && records().length === 0">
                <td colspan="8" class="empty-state-cell">
                  <div class="empty-state-wrap" *ngIf="calculating()">
                    <mat-icon class="empty-icon">hourglass_top</mat-icon>
                    <h3>Data is being calculated…</h3>
                    <p>Field work is being recalculated for every session, newest first. This page fills in within a few minutes.</p>
                  </div>
                  <div class="empty-state-wrap" *ngIf="!calculating()">
                    <mat-icon class="empty-icon">search_off</mat-icon>
                    <ng-container *ngIf="hasActiveFilters(); else noDataYet">
                      <h3>No matching farmers or machines found</h3>
                      <p>Try clearing your search query or choosing a different district filter.</p>
                      <button mat-button class="reset-filter-btn" (click)="resetFilters()">Reset Filters</button>
                    </ng-container>
                    <ng-template #noDataYet>
                      <h3>No verified field operations yet</h3>
                      <p>Seeding sessions appear here once trackers record field work.</p>
                    </ng-template>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Server-side Pagination -->
        <div class="table-pager" *ngIf="totalPages() > 1">
          <span class="pager-info">Page {{ page() + 1 }} of {{ totalPages() }}</span>
          <div class="pager-controls">
            <button class="pager-btn" [disabled]="page() === 0 || isLoading()" (click)="goToPage(0)" matTooltip="First page">
              <mat-icon>first_page</mat-icon>
            </button>
            <button class="pager-btn" [disabled]="page() === 0 || isLoading()" (click)="goToPage(page() - 1)" matTooltip="Previous page">
              <mat-icon>chevron_left</mat-icon>
            </button>
            <button
              *ngFor="let p of pageNumbers()"
              class="pager-btn num"
              [class.active]="p === page()"
              [disabled]="isLoading()"
              (click)="goToPage(p)">
              {{ p + 1 }}
            </button>
            <button class="pager-btn" [disabled]="page() >= totalPages() - 1 || isLoading()" (click)="goToPage(page() + 1)" matTooltip="Next page">
              <mat-icon>chevron_right</mat-icon>
            </button>
            <button class="pager-btn" [disabled]="page() >= totalPages() - 1 || isLoading()" (click)="goToPage(totalPages() - 1)" matTooltip="Last page">
              <mat-icon>last_page</mat-icon>
            </button>
          </div>
          <select class="page-size-select" [ngModel]="pageSize()" (ngModelChange)="onPageSize($event)">
            <option *ngFor="let s of pageSizes" [ngValue]="s">{{ s }} / page</option>
          </select>
        </div>

        <p class="methodology-note" *ngIf="methodology()">
          <mat-icon>info</mat-icon>
          <span>{{ methodology() }}</span>
        </p>
      </div>

    </div>
  `,
  styles: [`
    :host {
      display: block;
      background: #f8fafc;
      min-height: 100vh;
      font-family: 'Outfit', 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
      color: #0f172a;
    }

    .field-journey-page-root {
      max-width: 1440px;
      margin: 0 auto;
      padding: 16px 20px 48px;
    }

    /* Executive Header */
    .executive-page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      margin-bottom: 16px;

      .header-left {
        flex: 1;

        .breadcrumb-strip {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 11.5px;
          font-weight: 600;
          color: #64748b;
          margin-bottom: 6px;

          .bc-link {
            color: #0284c7;
            text-decoration: none;
            cursor: pointer;
            &:hover { text-decoration: underline; }
          }
          .bc-sep {
            font-size: 13px;
            width: 13px;
            height: 13px;
            color: #94a3b8;
          }
          .bc-current {
            color: #1e293b;
            font-weight: 700;
          }
        }

        .title-meta-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 6px;
          margin-bottom: 6px;

          .badge-tag {
            font-size: 10px;
            font-weight: 800;
            padding: 3px 8px;
            border-radius: 5px;
            letter-spacing: 0.3px;
            display: inline-flex;
            align-items: center;
            gap: 5px;

            &.world-bank {
              background: #eff6ff;
              border: 1px solid #bfdbfe;
              color: #1d4ed8;
            }
            &.super-seeder {
              background: #fdf4ff;
              border: 1px solid #f5d0fe;
              color: #a21caf;
            }
            &.live-sync {
              background: #f0fdf4;
              border: 1px solid #bbf7d0;
              color: #15803d;

              .pulse-dot {
                width: 6px;
                height: 6px;
                border-radius: 50%;
                background: #16a34a;
                box-shadow: 0 0 6px #16a34a;
                animation: livePulse 1.8s infinite;
              }
            }
          }
        }

        .page-title {
          font-size: 22px;
          font-weight: 900;
          color: #0f172a;
          margin: 0 0 4px 0;
          letter-spacing: -0.4px;
        }

        .page-subtitle {
          font-size: 12.5px;
          color: #64748b;
          margin: 0;
          line-height: 1.4;
        }
      }

      .header-right-actions {
        display: flex;
        gap: 10px;
        align-items: center;
        flex-shrink: 0;

        .executive-btn {
          height: 38px;
          padding: 0 14px;
          border-radius: 8px;
          font-size: 12.5px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          transition: all 0.2s;
          cursor: pointer;

          mat-icon {
            font-size: 16px;
            width: 16px;
            height: 16px;
          }

          &.outline {
            background: #ffffff;
            border: 1px solid #cbd5e1;
            color: #334155;
            &:hover {
              background: #f1f5f9;
              color: #0f172a;
            }
          }

          &.green {
            background: #16a34a;
            color: #ffffff;
            border: 1px solid #22c55e;
            box-shadow: 0 3px 8px rgba(22, 163, 74, 0.25);
            &:hover {
              background: #15803d;
              box-shadow: 0 4px 12px rgba(22, 163, 74, 0.35);
            }
          }
        }
      }
    }

    /* KPI Cards */
    .kpi-metrics-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 12px;
      margin-bottom: 16px;

      .kpi-card {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        padding: 12px 16px;
        display: flex;
        align-items: center;
        gap: 12px;
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.02);

        .kpi-icon-wrap {
          width: 38px;
          height: 38px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;

          mat-icon {
            font-size: 20px;
            width: 20px;
            height: 20px;
          }

          &.blue { background: #eff6ff; color: #2563eb; }
          &.emerald { background: #ecfdf5; color: #059669; }
          &.purple { background: #faf5ff; color: #7c3aed; }
          &.amber { background: #fffbeb; color: #d97706; }
        }

        .kpi-content {
          display: flex;
          flex-direction: column;
          gap: 1px;

          .kpi-label {
            font-size: 10.5px;
            font-weight: 700;
            text-transform: uppercase;
            letter-spacing: 0.4px;
            color: #64748b;
          }

          .kpi-value {
            font-size: 18px;
            font-weight: 900;
            color: #0f172a;
            font-family: 'JetBrains Mono', 'Outfit', sans-serif;

            small {
              font-size: 11px;
              font-weight: 600;
              color: #64748b;
              margin-left: 2px;
            }
          }
        }
      }
    }

    /* Filter Toolbar Card */
    .table-toolbar-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 10px 14px;
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      gap: 12px;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.02);

      .search-input-box {
        position: relative;
        display: flex;
        align-items: center;
        width: 320px;

        .search-icon {
          position: absolute;
          left: 10px;
          font-size: 16px;
          width: 16px;
          height: 16px;
          color: #94a3b8;
          pointer-events: none;
        }

        .native-search-input {
          width: 100%;
          height: 36px;
          padding: 0 32px 0 34px;
          background: #f8fafc;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          font-size: 12.5px;
          font-weight: 500;
          color: #0f172a;
          outline: none;
          transition: all 0.2s;

          &:focus {
            background: #ffffff;
            border-color: #0284c7;
            box-shadow: 0 0 0 2px rgba(2, 132, 199, 0.12);
          }

          &::placeholder {
            color: #94a3b8;
          }
        }

        .clear-search-btn {
          position: absolute;
          right: 6px;
          background: none;
          border: none;
          cursor: pointer;
          color: #94a3b8;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 2px;
          border-radius: 50%;
          &:hover { color: #0f172a; background: #e2e8f0; }
          mat-icon { font-size: 14px; width: 14px; height: 14px; }
        }
      }

      .district-dropdown-box {
        position: relative;
        display: flex;
        align-items: center;
        min-width: 190px;

        .dist-icon {
          position: absolute;
          left: 10px;
          font-size: 16px;
          width: 16px;
          height: 16px;
          color: #0284c7;
          pointer-events: none;
        }

        .native-district-select {
          width: 100%;
          height: 36px;
          padding: 0 30px 0 32px;
          background: #f8fafc;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          font-size: 12.5px;
          font-weight: 700;
          color: #0f172a;
          cursor: pointer;
          outline: none;
          -webkit-appearance: none;
          appearance: none;
          transition: all 0.2s;

          &:hover {
            border-color: #94a3b8;
            background: #f1f5f9;
          }

          &:focus {
            background: #ffffff;
            border-color: #0284c7;
            box-shadow: 0 0 0 2px rgba(2, 132, 199, 0.12);
          }
        }

        .dist-chevron {
          position: absolute;
          right: 8px;
          font-size: 18px;
          width: 18px;
          height: 18px;
          color: #64748b;
          pointer-events: none;
        }
      }

      .toolbar-spacer {
        flex: 1;
      }

      .matching-count {
        font-size: 12px;
        color: #64748b;
        white-space: nowrap;
        strong { color: #0f172a; font-weight: 700; }
      }
    }

    /* Main Table Card */
    .journey-table-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.03);
      overflow: hidden;

      .table-responsive {
        width: 100%;
        overflow-x: auto;
      }

      .journey-table {
        width: 100%;
        border-collapse: collapse;
        text-align: left;

        thead {
          tr {
            background: #f8fafc;
            border-bottom: 1px solid #e2e8f0;

            th {
              padding: 10px 12px;
              font-size: 10.5px;
              font-weight: 800;
              letter-spacing: 0.4px;
              text-transform: uppercase;
              color: #475569;
              white-space: nowrap;

              &.col-rank { width: 36px; text-align: center; padding: 10px 4px; }
              &.col-farmer { min-width: 140px; }
              &.col-district { min-width: 85px; }
              &.col-tracker { min-width: 120px; }
              &.col-hours { min-width: 80px; }
              &.col-acres { min-width: 85px; }
              &.col-bookings { min-width: 140px; text-align: center; }
              &.col-action { width: 44px; text-align: center; padding: 10px 6px; }
            }
          }
        }

        tbody {
          tr {
            border-bottom: 1px solid #f1f5f9;
            transition: background 0.15s ease;

            &:hover {
              background: #f8fafc;
            }

            /* #1 Leader Special Yellow Warm Glow (Exact match to provided design) */
            &.top-row {
              background: #fffdf0;

              &:hover {
                background: #fffce6;
              }
            }

            td {
              padding: 9px 12px;
              vertical-align: middle;
              font-size: 12.5px;
              color: #1e293b;

              &.col-rank {
                text-align: center;
                padding: 9px 4px;
              }

              &.col-bookings {
                text-align: center;
              }

              &.col-action {
                text-align: center;
                padding: 9px 6px;
              }
            }
          }
        }
      }
    }

    /* Cell Component Styles */
    .rank-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;

      &.medal {
        font-size: 18px;
        line-height: 1;
      }

      &.circle {
        width: 22px;
        height: 22px;
        border-radius: 50%;
        background: #f1f5f9;
        color: #475569;
        font-size: 11px;
        font-weight: 800;
        font-family: 'JetBrains Mono', monospace;
      }
    }

    .farmer-cell {
      display: flex;
      flex-direction: column;
      gap: 1px;

      .farmer-name {
        font-weight: 800;
        color: #0f172a;
        font-size: 12.5px;
        letter-spacing: -0.1px;
      }

      .farmer-cnic {
        font-size: 10.5px;
        font-weight: 500;
        color: #64748b;
        font-family: 'JetBrains Mono', monospace;
      }
    }

    .district-badge {
      display: inline-block;
      font-weight: 600;
      color: #334155;
      font-size: 12.5px;
    }

    .tracker-cell {
      display: flex;
      flex-direction: column;
      gap: 1px;

      .tracker-id {
        font-weight: 800;
        color: #0284c7;
        font-size: 12px;
        letter-spacing: -0.1px;
      }

      .imei-no {
        font-size: 10.5px;
        font-weight: 500;
        color: #64748b;
        font-family: 'JetBrains Mono', monospace;
      }
    }

    .metric-val {
      font-weight: 600;
      color: #1e293b;
      font-size: 12.5px;
      white-space: nowrap;

      &.acres {
        font-weight: 700;
        color: #0f172a;
      }
    }

    .bookings-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      color: #15803d;
      padding: 3px 9px;
      border-radius: 9999px;
      font-size: 11.5px;
      font-weight: 700;
      white-space: nowrap;

      .booking-check {
        font-size: 14px;
        width: 14px;
        height: 14px;
        color: #16a34a;
      }

      .bookings-num {
        font-family: 'JetBrains Mono', monospace;
        font-weight: 800;
        font-size: 12px;
        color: #0f172a;
      }

      .bookings-lbl {
        font-size: 10px;
        font-weight: 700;
        color: #166534;
        text-transform: uppercase;
        letter-spacing: 0.3px;
      }
    }

    .map-action-btn {
      width: 30px;
      height: 30px;
      background: #059669;
      border: none;
      border-radius: 6px;
      color: #ffffff;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.2s ease;
      box-shadow: 0 1px 4px rgba(5, 150, 105, 0.2);

      mat-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
        color: #ffffff;
      }

      &:hover {
        background: #047857;
        transform: translateY(-1px);
        box-shadow: 0 3px 6px rgba(5, 150, 105, 0.3);
      }

      &:active {
        transform: translateY(0);
      }
    }

    /* Empty state */
    .empty-state-cell {
      padding: 48px !important;
      text-align: center;

      .empty-state-wrap {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;

        .empty-icon {
          font-size: 40px;
          width: 40px;
          height: 40px;
          color: #94a3b8;
          margin-bottom: 4px;
        }

        h3 {
          font-size: 16px;
          font-weight: 800;
          color: #1e293b;
          margin: 0;
        }

        p {
          font-size: 13px;
          color: #64748b;
          margin: 0 0 12px 0;
        }

        .reset-filter-btn {
          background: #0284c7;
          color: #ffffff;
          font-weight: 700;
          font-size: 12px;
          border-radius: 8px;
          padding: 0 16px;
        }
      }
    }

    @keyframes livePulse {
      0% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.4; transform: scale(1.2); }
      100% { opacity: 1; transform: scale(1); }
    }

    /* ---- Quick filters ---- */
    .quick-filters-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 12px 16px;
      margin-bottom: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;

      .qf-row {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px 10px;
      }

      .qf-label {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        min-width: 104px;
        font-size: 12px;
        font-weight: 700;
        color: #64748b;
        text-transform: uppercase;
        letter-spacing: 0.02em;
        mat-icon { font-size: 16px; width: 16px; height: 16px; color: #94a3b8; }
        &.qf-label-gap { min-width: auto; margin-left: 12px; }
      }

      .qf-seg {
        display: inline-flex;
        flex-wrap: wrap;
        gap: 4px;
        padding: 3px;
        background: #f1f5f9;
        border-radius: 10px;
      }

      .qf-btn {
        border: 0;
        background: transparent;
        color: #334155;
        font-size: 13px;
        font-weight: 600;
        padding: 6px 12px;
        border-radius: 8px;
        cursor: pointer;
        white-space: nowrap;
        &:hover { background: #e2e8f0; }
        &.active {
          background: #16a34a;
          color: #ffffff;
          box-shadow: 0 1px 2px rgba(22, 163, 74, 0.35);
        }
        &.grade { min-width: 36px; font-weight: 800; }
      }

      .qf-custom {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        .qf-date {
          height: 32px;
          padding: 0 8px;
          border: 1px solid #cbd5e1;
          border-radius: 8px;
          background: #f8fafc;
          color: #0f172a;
          font-size: 13px;
        }
        .qf-to { font-size: 12px; color: #64748b; }
      }

      .qf-more {
        margin-left: auto;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #0284c7;
        font-size: 12.5px;
        font-weight: 700;
        padding: 6px 10px;
        border-radius: 8px;
        cursor: pointer;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
        .qf-more-count {
          background: #0284c7;
          color: #ffffff;
          border-radius: 9px;
          padding: 0 6px;
          font-size: 11px;
        }
      }

      .qf-active {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        padding-top: 8px;
        border-top: 1px dashed #e2e8f0;
        .qf-active-lbl { font-size: 12px; color: #64748b; font-weight: 600; }
        .qf-chip {
          display: inline-flex;
          align-items: center;
          gap: 2px;
          background: #ecfdf5;
          border: 1px solid #bbf7d0;
          color: #15803d;
          font-size: 12px;
          font-weight: 700;
          padding: 2px 4px 2px 10px;
          border-radius: 14px;
          button {
            border: 0;
            background: transparent;
            color: #15803d;
            display: inline-flex;
            cursor: pointer;
            padding: 0;
            mat-icon { font-size: 15px; width: 15px; height: 15px; }
          }
        }
        .qf-clear {
          border: 0;
          background: transparent;
          color: #dc2626;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }
      }

      .qf-booking-hint {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12.5px;
        color: #1d4ed8;
        background: #eff6ff;
        border: 1px solid #bfdbfe;
        border-radius: 8px;
        padding: 6px 10px;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
      }
    }

    @media (max-width: 768px) {
      .quick-filters-card .qf-label { min-width: 100%; }
      .quick-filters-card .qf-more { margin-left: 0; }
    }

    /* ---- Live data: sorting, loading, pagination ---- */
    th.sortable {
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
      &:hover { color: #0284c7; }
      .sort-icon {
        font-size: 14px;
        width: 14px;
        height: 14px;
        vertical-align: middle;
        color: #0284c7;
      }
    }

    /* Thin indeterminate bar: the only cue for a filter change that returns the same row count */
    .page-load-bar {
      position: sticky;
      top: 0;
      z-index: 20;
      height: 3px;
      margin: -16px -20px 13px;
      background: #e2e8f0;
      overflow: hidden;

      span {
        display: block;
        height: 100%;
        width: 40%;
        border-radius: 0 3px 3px 0;
        background: linear-gradient(90deg, #059669, #34d399);
        animation: fjBar 1.1s ease-in-out infinite;
      }
    }

    @keyframes fjBar {
      0% { margin-left: -40%; }
      100% { margin-left: 100%; }
    }

    .kpi-skeleton {
      display: block;
      width: 92px;
      height: 18px;
      margin: 2px 0 1px;
      border-radius: 5px;
      background: linear-gradient(90deg, #eef2f7 25%, #e2e8f0 37%, #eef2f7 63%);
      background-size: 400% 100%;
      animation: fjShimmer 1.3s ease-in-out infinite;
    }

    @keyframes fjShimmer {
      0% { background-position: 100% 50%; }
      100% { background-position: 0 50%; }
    }

    /* Figures already on screen stay readable, but marked as being refreshed */
    .kpi-value.stale {
      opacity: 0.45;
      transition: opacity 0.15s ease;
    }

    .matching-count.updating {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: #059669;
      font-weight: 700;

      mat-icon {
        font-size: 15px;
        width: 15px;
        height: 15px;
      }
    }

    .matching-count .spin {
      animation: fjSpin 1s linear infinite;
    }

    tbody.is-loading {
      opacity: 0.55;
      transition: opacity 0.15s ease;
    }

    .empty-icon.spin {
      animation: fjSpin 1s linear infinite;
    }

    @keyframes fjSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    .app-acres-flag {
      display: block;
      margin-top: 2px;
      font-size: 10.5px;
      font-weight: 600;
      color: #d97706;
      white-space: nowrap;
    }

    .table-pager {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 12px;
      padding: 12px 16px;
      border-top: 1px solid #e2e8f0;

      .pager-info {
        font-size: 12.5px;
        color: #64748b;
      }

      .pager-controls {
        display: flex;
        align-items: center;
        gap: 4px;
      }

      .pager-btn {
        min-width: 32px;
        height: 32px;
        padding: 0 8px;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: 8px;
        border: 1px solid #cbd5e1;
        background: #ffffff;
        color: #334155;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;

        mat-icon { font-size: 18px; width: 18px; height: 18px; }
        &:hover:not(:disabled) { background: #f1f5f9; color: #0f172a; }
        &:disabled { opacity: 0.4; cursor: default; }
        &.active {
          background: #16a34a;
          border-color: #16a34a;
          color: #ffffff;
        }
      }

      .page-size-select {
        height: 32px;
        padding: 0 8px;
        border-radius: 8px;
        border: 1px solid #cbd5e1;
        background: #f8fafc;
        color: #0f172a;
        font-size: 12.5px;
        cursor: pointer;
      }
    }

    .methodology-note {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      margin: 0;
      padding: 10px 16px 14px;
      font-size: 11.5px;
      line-height: 1.5;
      color: #64748b;

      mat-icon {
        font-size: 15px;
        width: 15px;
        height: 15px;
        flex-shrink: 0;
        margin-top: 1px;
        color: #94a3b8;
      }
    }

    @media (max-width: 1024px) {
      .kpi-metrics-grid {
        grid-template-columns: repeat(2, 1fr);
      }
      .table-toolbar-card {
        flex-direction: column;
        align-items: stretch;
        .search-input-box {
          width: 100%;
        }
      }
    }
  `]
})
export class FieldJourneyComponent {
  private dialog = inject(MatDialog);
  private seedingService = inject(SeedingService);
  /** Leaderboard acres come from field work v2 (/api/v3/field-work/leaderboard). */
  private fieldWorkService = inject(FieldWorkService);
  private destroyRef = inject(DestroyRef);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  // Filter / paging state (all applied server-side)
  searchQuery = signal<string>('');
  selectedDistrict = signal<string>('ALL');
  sortKey = signal<SeedingLeaderboardSort>('acres');
  direction = signal<'asc' | 'desc'>('desc');
  page = signal<number>(0);
  pageSize = signal<number>(20);
  readonly pageSizes = [10, 20, 50, 100];

  // ---- Quick filters (decide which sessions count; kept in the URL so views can be shared) ----
  /** Start of the sowing season; the default period. */
  readonly SEASON_START = '2026-09-01';
  readonly todayIso = FieldJourneyComponent.iso(new Date());

  readonly periodOptions: { key: PeriodKey; label: string }[] = [
    { key: 'today', label: 'Today' },
    { key: '7d', label: '7 days' },
    { key: '30d', label: '30 days' },
    { key: 'season', label: 'Season (since 01 Sep)' },
    { key: 'all', label: 'All time' },
    { key: 'custom', label: 'Custom' }
  ];
  readonly kindOptions: { key: SeedingSessionKind; label: string; hint: string }[] = [
    { key: 'all', label: 'All', hint: 'Every session: bookings and auto-detected runs' },
    { key: 'booking', label: 'With booking', hint: 'Sessions of a rental booking (any status)' },
    { key: 'completed', label: 'Completed bookings', hint: 'Sessions of bookings marked completed' },
    { key: 'auto', label: 'Auto-detected', hint: 'Seeding the system found without any booking' }
  ];
  readonly durationOptions: { key: DurationKey; label: string; min: number | null; max: number | null }[] = [
    { key: 'any', label: 'Any', min: null, max: null },
    { key: 'lt1', label: 'Under 1 h', min: null, max: 60 },
    { key: '1to3', label: '1–3 h', min: 60, max: 180 },
    { key: 'gt3', label: 'Over 3 h', min: 180, max: null }
  ];
  readonly gradeOptions = [
    { key: 'A', hint: 'A: at most 10% of distance estimated, no anomalies' },
    { key: 'B', hint: 'B: at most 35% estimated' },
    { key: 'C', hint: 'C: needs review (always C for operator device data)' }
  ];

  period = signal<PeriodKey>('season');
  customFrom = signal<string>('');
  customTo = signal<string>('');
  kind = signal<SeedingSessionKind>('all');
  duration = signal<DurationKey>('any');
  dataSource = signal<'TRACKER' | 'APP' | null>(null);
  grades = signal<string[]>([]);
  showMore = signal<boolean>(false);
  searchedBookingId = signal<number | null>(null);

  moreFiltersActive = computed(() => (this.dataSource() ? 1 : 0) + (this.grades().length > 0 ? 1 : 0));

  /** Non-default filters, shown as removable chips. */
  activeFilterChips = computed(() => {
    const chips: { label: string; clear: () => void }[] = [];
    const p = this.period();
    if (p !== 'season') {
      const label = p === 'custom'
        ? `${this.customFrom() || '…'} to ${this.customTo() || '…'}`
        : this.periodOptions.find(o => o.key === p)?.label ?? p;
      chips.push({ label, clear: () => this.setPeriod('season') });
    }
    if (this.kind() !== 'all') {
      chips.push({ label: this.kindOptions.find(o => o.key === this.kind())!.label, clear: () => this.setKind('all') });
    }
    if (this.duration() !== 'any') {
      chips.push({ label: 'Run ' + this.durationOptions.find(o => o.key === this.duration())!.label, clear: () => this.setDuration('any') });
    }
    if (this.dataSource()) {
      chips.push({ label: this.dataSource() === 'APP' ? 'Phone app data' : 'Tracker data', clear: () => this.setDataSource(null) });
    }
    if (this.grades().length > 0) {
      chips.push({ label: 'Quality ' + this.grades().join(', '), clear: () => { this.grades.set([]); this.applyFilters(); } });
    }
    if (this.selectedDistrict() !== 'ALL') {
      chips.push({ label: this.selectedDistrict(), clear: () => this.onDistrict('ALL') });
    }
    if (this.searchQuery().trim()) {
      chips.push({ label: `“${this.searchQuery().trim()}”`, clear: () => this.onSearch('') });
    }
    return chips;
  });

  hasActiveFilters = computed(() => this.activeFilterChips().length > 0);

  // Server data
  records = signal<FieldJourneyRecord[]>([]);
  summary = signal<SeedingLeaderboardSummary | null>(null);
  availableDistrictsWithCounts = signal<{ name: string; count: number }[]>([]);
  totalElements = signal<number>(0);
  totalPages = signal<number>(0);
  methodology = signal<string>('');
  /** Field work v2 is still being calculated on the server: figures are incomplete. */
  calculating = signal<boolean>(false);
  isLoading = signal<boolean>(true);
  loadError = signal<string | null>(null);
  /** First load only: nothing to show yet, so the KPI cards render skeletons. */
  firstLoad = computed(() => this.isLoading() && this.summary() === null);
  /** Set by ?open=1; cleared once the dialog has been opened, so paging does not reopen it. */
  private autoOpenBooking = false;

  // KPI cards: totals over every machine matching the filters (not only this page)
  totalMachines = computed(() => this.summary()?.activeMachines ?? 0);
  totalAcres = computed(() => this.summary()?.totalAcres ?? 0);
  totalHours = computed(() => this.summary()?.totalFieldHours ?? 0);
  totalBookings = computed(() => this.summary()?.totalBookingsCompleted ?? 0);

  allDistrictsCount = computed(() =>
    this.availableDistrictsWithCounts().reduce((sum, d) => sum + d.count, 0));
  rangeStart = computed(() => this.totalElements() === 0 ? 0 : this.page() * this.pageSize() + 1);
  rangeEnd = computed(() => Math.min((this.page() + 1) * this.pageSize(), this.totalElements()));
  pageNumbers = computed(() => {
    const total = this.totalPages();
    const current = this.page();
    const start = Math.max(0, Math.min(current - 2, total - 5));
    const end = Math.min(total, start + 5);
    return Array.from({ length: end - start }, (_, i) => start + i);
  });

  private readonly search$ = new Subject<string>();
  private readonly reload$ = new Subject<void>();
  /** Filters for the acres-per-day chart (no page/sort, so paging the table does not refetch it). */
  chartQuery = signal<SeedingLeaderboardQuery | null>(null);
  /** Day the chart emphasises (today when the period is "Today"); null = whole range equally. */
  chartFocusDate = signal<string | null>(null);

  constructor() {
    this.readFiltersFromUrl();

    // Typing in the search box: wait until the user pauses, then query from page 1
    this.search$.pipe(
      debounceTime(400),
      map(q => q.trim()),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(() => {
      this.page.set(0);
      this.writeFiltersToUrl();
      this.reload$.next();
    });

    // Every reload cancels the previous in-flight request (switchMap)
    this.reload$.pipe(
      tap(() => {
        this.isLoading.set(true);
        this.loadError.set(null);
        // "Today" alone is a single column: the chart shows the last 7 days, with today in focus.
        const isToday = this.period() === 'today';
        const sixDaysAgo = new Date();
        sixDaysAgo.setDate(sixDaysAgo.getDate() - 6);
        this.chartFocusDate.set(isToday ? this.todayIso : null);
        this.chartQuery.set({
          district: this.selectedDistrict(),
          search: this.searchQuery(),
          ...(isToday ? { from: FieldJourneyComponent.iso(sixDaysAgo), to: this.todayIso } : this.dateRange()),
          kind: this.kind(),
          minMinutes: this.durationOptions.find(o => o.key === this.duration())?.min ?? undefined,
          maxMinutes: this.durationOptions.find(o => o.key === this.duration())?.max ?? undefined,
          dataSource: this.dataSource() ?? undefined,
          grades: this.grades()
        });
      }),
      switchMap(() => this.fieldWorkService.getLeaderboard({
        page: this.page(),
        size: this.pageSize(),
        district: this.selectedDistrict(),
        search: this.searchQuery(),
        sort: this.sortKey(),
        direction: this.direction(),
        ...this.dateRange(),
        kind: this.kind(),
        minMinutes: this.durationOptions.find(o => o.key === this.duration())?.min ?? undefined,
        maxMinutes: this.durationOptions.find(o => o.key === this.duration())?.max ?? undefined,
        dataSource: this.dataSource() ?? undefined,
        grades: this.grades()
      }).pipe(
        catchError(err => {
          this.loadError.set(err?.error?.message || err?.message || 'Server did not respond.');
          return of(null);
        })
      )),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(res => {
      this.isLoading.set(false);
      if (!res) {
        this.records.set([]);
        return;
      }
      this.records.set(res.content.map(r => this.toRecord(r)));
      this.summary.set(res.summary);
      this.availableDistrictsWithCounts.set(res.districts ?? []);
      this.totalElements.set(res.totalElements);
      this.totalPages.set(res.totalPages);
      this.methodology.set(res.methodology ?? '');
      this.calculating.set(!!res.calculating);
      this.searchedBookingId.set(res.searchedBookingId ?? null);
      // Page beyond the end (e.g. data shrank): jump back to the last page
      if (res.content.length === 0 && res.totalPages > 0 && this.page() >= res.totalPages) {
        this.page.set(res.totalPages - 1);
        this.reload$.next();
        return;
      }
      // ?open=1 from a booking card: the search matched one machine, so show its journey at once
      if (this.autoOpenBooking && this.searchedBookingId() && this.records().length > 0) {
        this.autoOpenBooking = false;
        this.openFieldJourney(this.records()[0]);
      }
    });

    this.reload$.next();
  }

  reload() {
    this.reload$.next();
  }

  onSearch(value: string) {
    this.searchQuery.set(value ?? '');
    this.search$.next(value ?? '');
  }

  onDistrict(value: string) {
    this.selectedDistrict.set(value || 'ALL');
    this.applyFilters();
  }

  toggleSort(key: SeedingLeaderboardSort) {
    if (this.sortKey() === key) {
      this.direction.set(this.direction() === 'desc' ? 'asc' : 'desc');
    } else {
      this.sortKey.set(key);
      this.direction.set('desc');
    }
    this.applyFilters();
  }

  goToPage(p: number) {
    if (p < 0 || p >= this.totalPages() || p === this.page()) return;
    this.page.set(p);
    this.writeFiltersToUrl();
    this.reload$.next();
  }

  onPageSize(size: number) {
    this.pageSize.set(size);
    this.applyFilters();
  }

  setPeriod(p: PeriodKey) {
    this.period.set(p);
    if (p === 'custom') {
      // Pre-fill a sensible range; nothing is queried until both dates exist
      if (!this.customFrom()) this.customFrom.set(this.SEASON_START);
      if (!this.customTo()) this.customTo.set(this.todayIso);
    }
    this.applyFilters();
  }

  setCustomFrom(v: string) {
    this.customFrom.set(v || '');
    if (this.customFrom() && this.customTo()) this.applyFilters();
  }

  setCustomTo(v: string) {
    this.customTo.set(v || '');
    if (this.customFrom() && this.customTo()) this.applyFilters();
  }

  setKind(k: SeedingSessionKind) {
    this.kind.set(k);
    this.applyFilters();
  }

  setDuration(d: DurationKey) {
    this.duration.set(d);
    this.applyFilters();
  }

  setDataSource(ds: 'TRACKER' | 'APP' | null) {
    this.dataSource.set(ds);
    this.applyFilters();
  }

  toggleGrade(g: string) {
    const current = this.grades();
    this.grades.set(current.includes(g) ? current.filter(x => x !== g) : [...current, g].sort());
    this.applyFilters();
  }

  clearAllFilters() {
    this.searchQuery.set('');
    this.selectedDistrict.set('ALL');
    this.period.set('season');
    this.customFrom.set('');
    this.customTo.set('');
    this.kind.set('all');
    this.duration.set('any');
    this.dataSource.set(null);
    this.grades.set([]);
    this.applyFilters();
  }

  /** Kept for the empty-state button. */
  resetFilters() {
    this.clearAllFilters();
  }

  /** Any filter change: back to page 1, update the URL, reload. */
  private applyFilters() {
    this.page.set(0);
    this.writeFiltersToUrl();
    this.reload$.next();
  }

  /** from/to (yyyy-MM-dd) for the selected period; undefined means open-ended. */
  private dateRange(): { from?: string; to?: string } {
    const today = new Date();
    const daysAgo = (n: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() - n);
      return FieldJourneyComponent.iso(d);
    };
    switch (this.period()) {
      case 'today': return { from: this.todayIso, to: this.todayIso };
      case '7d': return { from: daysAgo(6), to: this.todayIso };
      case '30d': return { from: daysAgo(29), to: this.todayIso };
      case 'season': return { from: this.SEASON_START };
      case 'custom': return { from: this.customFrom() || undefined, to: this.customTo() || undefined };
      default: return {};
    }
  }

  private readFiltersFromUrl() {
    const q = this.route.snapshot.queryParamMap;
    const period = q.get('period') as PeriodKey | null;
    if (period && this.periodOptions.some(o => o.key === period)) this.period.set(period);
    if (q.get('from')) this.customFrom.set(q.get('from')!);
    if (q.get('to')) this.customTo.set(q.get('to')!);
    const kind = q.get('kind') as SeedingSessionKind | null;
    if (kind && this.kindOptions.some(o => o.key === kind)) this.kind.set(kind);
    const len = q.get('len') as DurationKey | null;
    if (len && this.durationOptions.some(o => o.key === len)) this.duration.set(len);
    const data = q.get('data');
    if (data === 'TRACKER' || data === 'APP') this.dataSource.set(data);
    const grades = (q.get('grades') || '').split(',').filter(g => ['A', 'B', 'C'].includes(g));
    if (grades.length) this.grades.set(grades);
    if (this.dataSource() || this.grades().length) this.showMore.set(true);
    if (q.get('district')) this.selectedDistrict.set(q.get('district')!);
    if (q.get('q')) this.searchQuery.set(q.get('q')!);
    const sort = q.get('sort') as SeedingLeaderboardSort | null;
    if (sort) this.sortKey.set(sort);
    if (q.get('dir') === 'asc' || q.get('dir') === 'desc') this.direction.set(q.get('dir') as 'asc' | 'desc');
    const page = Number(q.get('page'));
    if (Number.isInteger(page) && page > 0) this.page.set(page - 1);
    const size = Number(q.get('size'));
    if (this.pageSizes.includes(size)) this.pageSize.set(size);
    // Arrived from a booking card: open that booking's journey as soon as the row is known
    this.autoOpenBooking = q.get('open') === '1';
  }

  /** Mirrors the filters into the URL (defaults omitted) without adding browser history entries. */
  private writeFiltersToUrl() {
    const qp: Record<string, string | null> = {
      period: this.period() !== 'season' ? this.period() : null,
      from: this.period() === 'custom' ? this.customFrom() || null : null,
      to: this.period() === 'custom' ? this.customTo() || null : null,
      kind: this.kind() !== 'all' ? this.kind() : null,
      len: this.duration() !== 'any' ? this.duration() : null,
      data: this.dataSource(),
      grades: this.grades().length ? this.grades().join(',') : null,
      district: this.selectedDistrict() !== 'ALL' ? this.selectedDistrict() : null,
      q: this.searchQuery().trim() || null,
      sort: this.sortKey() !== 'acres' ? this.sortKey() : null,
      dir: this.direction() !== 'desc' ? this.direction() : null,
      page: this.page() > 0 ? String(this.page() + 1) : null,
      size: this.pageSize() !== 20 ? String(this.pageSize()) : null
    };
    this.router.navigate([], { relativeTo: this.route, queryParams: qp, replaceUrl: true });
  }

  private static iso(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  openFirstLeader() {
    const leader = this.records().find(r => r.rank === 1) ?? this.records()[0];
    if (leader) {
      this.openFieldJourney(leader);
    }
  }

  private toRecord(r: SeedingLeaderboardRow): FieldJourneyRecord {
    const acres = r.acresWorked ?? 0;
    const acresText = acres < 10 ? acres.toFixed(2) : acres.toFixed(1);
    const v2 = r as Partial<FieldWorkLeaderboardRow>;
    const tooltip = [
      v2.verifiedAcres != null
        ? `${v2.verifiedAcres.toFixed(2)} Ac verified + ${(v2.probableAcres ?? 0).toFixed(2)} Ac probable`
        : `Upper bound ${r.acresUpperBound?.toFixed(2) ?? '0.00'} Ac`,
      `${r.totalBookings} booking(s), ${r.runsWithoutBooking} run(s) without booking`,
      r.appAcres > 0 ? `${r.appAcres.toFixed(2)} Ac from operator device (tracker silent)` : null
    ].filter(Boolean).join(' · ');
    return {
      rank: r.rank,
      farmerName: r.farmerName || 'Unassigned tracker',
      cnic: r.farmerCnic || '—',
      district: r.districtName || 'Unknown',
      trackerId: r.trackerId || '—',
      imei: r.imei,
      fieldHours: `${(r.fieldHours ?? 0).toFixed(1)} h`,
      fieldHoursVal: r.fieldHours ?? 0,
      acresWorked: `${acresText} Ac`,
      acresWorkedVal: acres,
      totalBookingsCompleted: r.totalBookingsCompleted ?? 0,
      isTopPerformer: r.rank === 1,
      appAcresVal: r.appAcres ?? 0,
      acresTooltip: tooltip,
      deviceModel: v2.deviceModel?.trim() || undefined,
      batteryConfiguration: v2.batteryConfiguration?.trim() || undefined
    };
  }

  /**
   * Opens the interactive Leaflet Field Journey Dialog for this specific machine/farmer
   */
  openFieldJourney(record: FieldJourneyRecord) {
    this.dialog.open(FieldJourneyDialogComponent, {
      width: '100vw',
      height: '100vh',
      maxWidth: '100vw',
      maxHeight: '100vh',
      panelClass: 'full-screen-dialog-backdrop',
      data: {
        imei: record.imei,
        farmerName: record.farmerName,
        cnic: record.cnic,
        machineName: `${record.trackerId !== '—' ? record.trackerId : record.imei} - Super Seeder (1,990 mm)`,
        district: record.district,
        deviceModel: record.deviceModel,
        batteryConfiguration: record.batteryConfiguration,
        // Search matched a booking: open that booking's session (the dialog ignores it for
        // machines that did not do the booking).
        focusBookingId: this.searchedBookingId() ?? undefined,
        source: 'seeding'
      }
    });
  }
}
