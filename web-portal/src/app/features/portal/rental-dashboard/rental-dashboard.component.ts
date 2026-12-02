import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule, DecimalPipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { RentalService } from '../../../core/services/rental.service';
import { FieldWorkService, FieldWorkDashboard, AppReachStats, DistrictQuotaReport, DistrictQuotaRow, QuotaActualKey, FunnelFigure } from '../../../core/services/field-work.service';
import { FieldJourneyDialogComponent } from '../machine-live-reporting/field-journey-dialog/field-journey-dialog.component';
import { interval, Subscription } from 'rxjs';

export interface DistrictBookingItem {
  name: string;
  bookings: number;
  isSubsidy: boolean;
}

export interface HotspotDistrict {
  name: string;
  severity: 'Critical' | 'Severe' | 'High' | 'Moderate';
  percent: number;
  colorClass: string;
  acres: number;
  co2: number;
  machinesDeployed: number;
}

export interface TopPerformerFarmer {
  rank: number;
  imei: string;
  trackerId: string;
  farmerName: string;
  farmerCnic: string;
  districtName: string;
  fieldSeedingPoints: number;
  estimatedFieldHours: number;
  estimatedAcresWorked: number;
  activeDaysCount: number;
  avgSpeed: number;
  co2PreventedTons: number;
  confidenceScore: number;
}

@Component({
  selector: 'app-rental-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatDialogModule
  ],
  providers: [DecimalPipe],
  template: `
    <div class="dashboard-root">
      
      <!-- Executive Top Header -->
      <div class="executive-header">
        <div class="header-left">
          <div class="icon-wrap">
            <mat-icon class="header-icon">analytics</mat-icon>
          </div>
          <div>
            <div class="tag-row">
              <span class="dli-pill wb">WORLD BANK PCAP (DLI-1 & DLI-2)</span>
              <span class="dli-pill gov">PUNJAB CLEAN AIR INITIATIVE</span>
              <div class="live-sync-indicator" [class.pulse-active]="isBlinking()">
                <span class="live-dot"></span>
                <span>LIVE 5S SYNC</span>
              </div>
            </div>
            <h1 class="page-title">Super Seeder Anti-Smog & Machinery Operations Executive Dashboard</h1>
            <p class="page-subtitle">Real-time telematics tracker for deployed Super Seeders, live field operations, and verified stubble burning mitigation across Punjab.</p>
          </div>
        </div>

        <div class="header-actions">
          <button mat-button class="nav-shortcut-btn green-field-journey" routerLink="/portal/machines/field-journey">
            <mat-icon class="fj-icon">radar</mat-icon>
            <span>Field Journey</span>
          </button>
          <button mat-button class="nav-shortcut-btn green" routerLink="/portal/machines/farming">
            <mat-icon>assignment</mat-icon>
            <span>Booking Requests</span>
          </button>
        </div>
      </div>

      <!-- SECTION 1: LIVE DEPLOYED MACHINERIES TELEMETRY & OPERATIONAL STATS -->
      <div class="machinery-telemetry-banner" [class.stats-blinking]="isBlinking()">
        <div class="banner-title-strip">
          <div class="strip-left">
            <mat-icon class="mach-icon">agriculture</mat-icon>
            <span class="strip-heading">Live Deployed Machineries Telemetry & Field Operations</span>
          </div>
          <div class="strip-right">
            <mat-spinner diameter="14" *ngIf="isLoadingStats()" class="header-mini-spinner"></mat-spinner>
            <span class="pulse-ring" *ngIf="!isLoadingStats()"></span>
            <span class="strip-meta">{{ isLoadingStats() ? 'Syncing Telematics...' : 'Live Telematics Feed' }}</span>
          </div>
        </div>

        <div class="machinery-stats-grid five">
          <!-- 1. Total Fleet: machines in APPROVED state -->
          <div class="mach-stat-card deployed-fleet" [class.pulse-glow]="isBlinking()">
            <div class="card-icon mach-active-icon">
              <mat-icon>agriculture</mat-icon>
            </div>
            <div class="card-body">
              <span class="stat-number text-emerald" *ngIf="liveCards() as lc; else statSk">{{ lc.totalFleet | number:'1.0-0' }}</span>
              <span class="stat-label">Total Fleet</span>
              <span class="stat-caption" *ngIf="liveCards() as lc; else capSk">Approved · {{ lc.totalFleetWithTracker | number:'1.0-0' }} with tracker</span>
            </div>
          </div>

          <!-- 2. Live Now: approved machines whose tracker reported recently (straight from tracker data;
               field work is calculated at night a day later, so it cannot show what is happening now) -->
          <div class="mach-stat-card live-op" [class.pulse-glow]="isBlinking()">
            <div class="card-icon live-icon">
              <mat-icon>sensors</mat-icon>
            </div>
            <div class="card-body">
              <span class="stat-number text-active" *ngIf="liveCards() as lc; else statSk">{{ lc.transmittingNow | number:'1.0-0' }}</span>
              <span class="stat-label">Live Now</span>
              <span class="stat-caption" *ngIf="liveCards() as lc; else capSk"
                    [title]="'Approved machines whose tracker reported in the last ' + lc.onlineMinutes + ' min'">
                Trackers reporting in the last {{ lc.onlineMinutes }} min · of {{ lc.totalFleetWithTracker | number:'1.0-0' }}</span>
            </div>
          </div>

          <!-- 3. Districts With Active Fleet -->
          <div class="mach-stat-card districts" [class.pulse-glow]="isBlinking()">
            <div class="card-icon dist-icon">
              <mat-icon>map</mat-icon>
            </div>
            <div class="card-body">
              <span class="stat-number text-blue" *ngIf="v2Ready(); else v2Wait">{{ liveCards()!.districtsActive }} <small style="font-size: 14px; font-weight: 700; color: #64748b;">/ {{ liveCards()!.districtsTotal }}</small></span>
              <span class="stat-label">Districts Active</span>
              <span class="stat-caption">{{ liveCards()?.calculating ? 'Data is being calculated…' : 'With real seeding (GPS)' }}</span>
            </div>
          </div>

          <!-- 4. Real Acres Covered (from real gps_logs) -->
          <div class="mach-stat-card real-acres" [class.pulse-glow]="isBlinking()">
            <div class="card-icon real-gps-icon">
              <mat-icon>verified</mat-icon>
            </div>
            <div class="card-body">
              <span class="stat-number text-emerald" *ngIf="v2Ready(); else v2Wait">{{ liveCards()!.realAcres | number:'1.0-0' }} <small style="font-size: 14px; font-weight: 700;">Ac</small></span>
              <span class="stat-label">Real Acres Covered</span>
              <span class="stat-caption" *ngIf="liveCards() as lc; else capSk"
                    title="Field work v2: passes side by side; verified = regular back-and-forth or round-and-round pattern">{{ lc.calculating ? 'Data is being calculated…' : (lc.verifiedPct != null ? lc.verifiedPct + '% verified (field pattern)' : 'No field work yet') }}</span>
              <div class="acres-split" *ngIf="v2Ready() && liveCards()!.realAcres > 0">
                <div class="split-bar" role="img"
                     [attr.aria-label]="(viaAppAcres() | number:'1.0-0') + ' acres through app bookings, ' + (trackerOnlyAcres() | number:'1.0-0') + ' acres tracker only'">
                  <span class="seg via-app" *ngIf="viaAppAcres() > 0" [style.flex-grow]="viaAppAcres()"></span>
                  <span class="seg tracker-only" *ngIf="trackerOnlyAcres() > 0" [style.flex-grow]="trackerOnlyAcres()"></span>
                </div>
                <div class="split-row" title="Actual Calculated Acres of completed app bookings (tracker, else GNSS; same CNIC left out). Same figure as the quota table.">
                  <span class="key via-app"></span><span class="name">App bookings</span><span class="val">{{ viaAppAcres() | number:'1.0-0' }}</span>
                </div>
                <div class="split-row" title="Recorded by the tracker, with no booking in the app. Same figure as the quota table (Completed Without Booking).">
                  <span class="key tracker-only"></span><span class="name">Tracker only</span><span class="val">{{ trackerOnlyAcres() | number:'1.0-0' }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- 5. Super seeders active this season: started a booking, or the tracker found field work -->
          <div class="mach-stat-card super-seeders" [class.pulse-glow]="isBlinking()">
            <div class="card-icon mach-active-icon">
              <mat-icon>spa</mat-icon>
            </div>
            <div class="card-body">
              <span class="stat-number text-emerald" *ngIf="liveCards()?.superSeedersActive != null; else statSk">{{ liveCards()!.superSeedersActive | number:'1.0-0' }}
                <small style="font-size: 14px; font-weight: 700; color: #64748b;">/ {{ liveCards()!.superSeedersTotal | number:'1.0-0' }}</small></span>
              <span class="stat-label">Active Super Seeders</span>
              <span class="stat-caption" *ngIf="liveCards()?.superSeedersActive != null; else capSk"
                    title="Approved super seeders that started a booking, or whose tracker found field work, this season">
                Since {{ liveCards()!.seasonStart | date:'d MMM y' }} · of approved super seeders</span>
              <div class="acres-split" *ngIf="(liveCards()?.superSeedersActive ?? 0) > 0">
                <div class="split-bar" role="img"
                     [attr.aria-label]="liveCards()!.superSeedersWithBookings + ' with bookings, ' + liveCards()!.superSeedersWithoutBookings + ' without bookings'">
                  <span class="seg via-app" *ngIf="liveCards()!.superSeedersWithBookings! > 0" [style.flex-grow]="liveCards()!.superSeedersWithBookings"></span>
                  <span class="seg tracker-only" *ngIf="liveCards()!.superSeedersWithoutBookings! > 0" [style.flex-grow]="liveCards()!.superSeedersWithoutBookings"></span>
                </div>
                <div class="split-row" title="At least one booking on this machine was started in the app (start photo) this season">
                  <span class="key via-app"></span><span class="name">With bookings</span><span class="val">{{ liveCards()!.superSeedersWithBookings | number:'1.0-0' }}</span>
                </div>
                <div class="split-row" title="No booking started, but the tracker recorded field work this season">
                  <span class="key tracker-only"></span><span class="name">Without bookings</span><span class="val">{{ liveCards()!.superSeedersWithoutBookings | number:'1.0-0' }}</span>
                </div>
              </div>
            </div>
          </div>

          <ng-template #statSk>
            <div class="stat-skeleton"></div>
          </ng-template>
          <!-- v2 figures not complete yet: say so instead of showing a number -->
          <ng-template #v2Wait>
            <span class="stat-number calculating" *ngIf="liveCards(); else statSk">Calculating…</span>
          </ng-template>
          <ng-template #capSk>
            <div class="stat-skeleton xs" style="width: 95px; height: 14px; margin-top: 4px;"></div>
          </ng-template>
        </div>
      </div>

      <!-- SECTION: BOOKING REQUESTS (app). Every booking is in exactly one of pending / completed / rejected,
           so Total = Pending + Completed + Rejected; Disqualified is the part of Completed the subsidy
           score disqualified. Left panel counts bookings, right panel the acres requested on them. -->
      <div class="machinery-telemetry-banner bf-banner" *ngIf="liveCards()?.bookings as bk">
        <div class="banner-title-strip">
          <div class="strip-left">
            <mat-icon class="mach-icon">assignment</mat-icon>
            <span class="strip-heading">Booking Requests · PCAP Rental Services App</span>
          </div>
          <div class="strip-right bf-rule" title="Every booking is counted once, by its current status">
            <mat-icon>task_alt</mat-icon>
            <span>Total = Pending + Completed + Rejected</span>
          </div>
        </div>

        <div class="bf-panels">
          <ng-container *ngTemplateOutlet="bfPanel; context: { $implicit: bk, mode: 'n' }"></ng-container>
          <ng-container *ngTemplateOutlet="bfPanel; context: { $implicit: bk, mode: 'acres' }"></ng-container>
        </div>
      </div>

      <ng-template #bfPanel let-bk let-mode="mode">
        <section class="bf-panel" [attr.aria-label]="mode === 'n' ? 'Booking requests' : 'Requested acres'">
          <header class="bf-head">
            <div class="bf-head-icon" [class.acres]="mode === 'acres'">
              <mat-icon>{{ mode === 'n' ? 'receipt_long' : 'square_foot' }}</mat-icon>
            </div>
            <div class="bf-total">
              <span class="bf-kicker">{{ mode === 'n' ? 'Total Bookings Requests' : 'Total Bookings Requests Acres' }}</span>
              <span class="bf-big">{{ bfv(bk.total, mode) | number:'1.0-0' }}<small *ngIf="mode === 'acres'"> Ac</small></span>
            </div>
            <div class="bf-comp">
              <div class="bf-bar" role="img"
                   [attr.aria-label]="'Pending ' + bfPct(bfv(bk.pending, mode), bfv(bk.total, mode)) + '%, completed '
                     + bfPct(bfv(bk.completed, mode), bfv(bk.total, mode)) + '%, rejected '
                     + bfPct(bfv(bk.rejected, mode), bfv(bk.total, mode)) + '%'">
                <span class="seg pending" *ngIf="bfv(bk.pending, mode) > 0" [style.flex-grow]="bfv(bk.pending, mode)"></span>
                <span class="seg completed" *ngIf="bfv(bk.completed, mode) > 0" [style.flex-grow]="bfv(bk.completed, mode)"></span>
                <span class="seg rejected" *ngIf="bfv(bk.rejected, mode) > 0" [style.flex-grow]="bfv(bk.rejected, mode)"></span>
              </div>
              <div class="bf-legend">
                <span><i class="pending"></i>Pending {{ bfPct(bfv(bk.pending, mode), bfv(bk.total, mode)) }}%</span>
                <span><i class="completed"></i>Completed {{ bfPct(bfv(bk.completed, mode), bfv(bk.total, mode)) }}%</span>
                <span><i class="rejected"></i>Rejected {{ bfPct(bfv(bk.rejected, mode), bfv(bk.total, mode)) }}%</span>
              </div>
            </div>
          </header>

          <div class="bf-tiles">
            <!-- Pending -->
            <div class="bf-tile t-pending">
              <div class="bf-tile-top">
                <mat-icon>schedule</mat-icon>
                <span class="bf-share">{{ bfPct(bfv(bk.pending, mode), bfv(bk.total, mode)) }}% of total</span>
              </div>
              <span class="bf-num">{{ bfv(bk.pending, mode) | number:'1.0-0' }}<small *ngIf="mode === 'acres'"> Ac</small></span>
              <span class="bf-label">{{ mode === 'n' ? 'Pending Bookings Requests' : 'Pending Bookings Acres' }}</span>
              <div class="bf-rows">
                <div title="New requests not yet approved by the service provider"><span>Awaiting approval</span><b>{{ bfv(bk.awaiting, mode) | number:'1.0-0' }}</b></div>
                <div title="Approved, work not started yet"><span>Approved</span><b>{{ bfv(bk.approved, mode) | number:'1.0-0' }}</b></div>
                <div title="Started by the service provider (start photo), not completed yet"><span>In progress</span><b>{{ bfv(bk.inProgress, mode) | number:'1.0-0' }}</b></div>
              </div>
            </div>

            <!-- Completed, split by acres status (same definition as the quota table) -->
            <div class="bf-tile t-completed">
              <div class="bf-tile-top">
                <mat-icon>check_circle</mat-icon>
                <span class="bf-share">{{ bfPct(bfv(bk.completed, mode), bfv(bk.total, mode)) }}% of total</span>
              </div>
              <span class="bf-num">{{ bfv(bk.completed, mode) | number:'1.0-0' }}<small *ngIf="mode === 'acres'"> Ac</small></span>
              <span class="bf-label">{{ mode === 'n' ? 'Completed Bookings' : 'Completed Requested Bookings Acres' }}</span>
              <div class="bf-minibar" role="img" aria-label="Completed bookings: calculated, under calculation, same CNIC">
                <span class="seg qualified" *ngIf="bfv(bk.calculated, mode) > 0" [style.flex-grow]="bfv(bk.calculated, mode)"></span>
                <span class="seg under-calc" *ngIf="bfv(bk.underCalc, mode) > 0" [style.flex-grow]="bfv(bk.underCalc, mode)"></span>
                <span class="seg disq" *ngIf="bfv(bk.sameCnic, mode) > 0" [style.flex-grow]="bfv(bk.sameCnic, mode)"></span>
              </div>
              <div class="bf-rows">
                <div title="A tracker or GNSS result exists (0 acres included)"><span><i class="qualified"></i>Calculated</span><b>{{ bfv(bk.calculated, mode) | number:'1.0-0' }}</b></div>
                <div title="No tracker or GNSS result yet"><span><i class="under-calc"></i>Under calculation</span><b>{{ bfv(bk.underCalc, mode) | number:'1.0-0' }}</b></div>
                <div title="Service taker and service provider have the same CNIC: left out of the acres"><span><i class="disq"></i>Same CNIC (left out)</span><b>{{ bfv(bk.sameCnic, mode) | number:'1.0-0' }}</b></div>
              </div>
              <!-- what tracker / GNSS measured on the calculated bookings -->
              <div class="bf-actual" title="Measured by the tracker (else the operator's GNSS track) on the calculated bookings; same CNIC left out. Same figure as the quota table.">
                <span>Actual Calculated Acres</span>
                <b>{{ liveCards()!.realAcresViaApp | number:'1.0-0' }} <small>Ac</small></b>
                <em *ngIf="bk.calculated.acres > 0">{{ bfPct(liveCards()!.realAcresViaApp, bk.calculated.acres) }}% of requested on calculated bookings</em>
              </div>
              <span class="bf-note muted" *ngIf="bk.notStopped.n > 0"
                    title="Started, never stopped, no data for 5 days, but the tracker measured the work">
                Includes {{ bfv(bk.notStopped, mode) | number:'1.0-0' }}{{ mode === 'acres' ? ' ac' : '' }} never stopped (tracker measured)</span>
            </div>

            <!-- Rejected -->
            <div class="bf-tile t-rejected">
              <div class="bf-tile-top">
                <mat-icon>cancel</mat-icon>
                <span class="bf-share">{{ bfPct(bfv(bk.rejected, mode), bfv(bk.total, mode)) }}% of total</span>
              </div>
              <span class="bf-num">{{ bfv(bk.rejected, mode) | number:'1.0-0' }}<small *ngIf="mode === 'acres'"> Ac</small></span>
              <span class="bf-label">{{ mode === 'n' ? 'Rejected Bookings' : 'Rejected Bookings Acres' }}</span>
              <div class="bf-rows">
                <div title="Request rejected before any work"><span>Before work</span><b>{{ bfv(bk.beforeWork, mode) | number:'1.0-0' }}</b></div>
                <div title="Work completed, then rejected by the farmer"><span>After completion</span><b>{{ bfv(bk.afterWork, mode) | number:'1.0-0' }}</b></div>
              </div>
            </div>

            <!-- Disqualified: part of Completed -->
            <div class="bf-tile t-disq">
              <div class="bf-tile-top">
                <mat-icon>block</mat-icon>
                <span class="bf-share part">{{ bfPct(bfv(bk.disqualified, mode), bfv(bk.completed, mode)) }}% of completed</span>
              </div>
              <span class="bf-num">{{ bfv(bk.disqualified, mode) | number:'1.0-0' }}<small *ngIf="mode === 'acres'"> Ac</small></span>
              <span class="bf-label">{{ mode === 'n' ? 'Disqualified Bookings' : 'Disqualified Bookings Acres' }}</span>
              <div class="bf-rows">
                <div title="Service taker and service provider have the same CNIC: never eligible"><span>Same CNIC</span><b>{{ bfv(bk.disqSameCnic, mode) | number:'1.0-0' }}</b></div>
                <div title="Score below the District Officer level, or rejected by the District Officer"><span>Low score / DO rejected</span><b>{{ bfv(bk.disqualified, mode) - bfv(bk.disqSameCnic, mode) | number:'1.0-0' }}</b></div>
              </div>
              <span class="bf-note">Included in Completed</span>
            </div>
          </div>
        </section>
      </ng-template>

      <!-- SECTION: APP REACH (province-wide, hidden for Division / District level users) -->
      <div class="machinery-telemetry-banner" *ngIf="appReachState() !== 'hidden'">
        <div class="banner-title-strip">
          <div class="strip-left">
            <mat-icon class="mach-icon">smartphone</mat-icon>
            <span class="strip-heading">PCAP Rental Services App — Digital Reach</span>
          </div>
        </div>

        <div class="machinery-stats-grid">
          <div class="mach-stat-card">
            <div class="card-icon mach-active-icon"><mat-icon>download</mat-icon></div>
            <div class="card-body">
              <span class="stat-number text-emerald" *ngIf="appReach() as r; else statSk">{{ r.installsTotal | number:'1.0-0' }}</span>
              <span class="stat-label">App Downloads</span>
              <span class="stat-caption" *ngIf="appReach() as r; else capSk">+{{ r.installsLast7Days | number:'1.0-0' }} phones in the last 7 days</span>
            </div>
          </div>

          <div class="mach-stat-card">
            <div class="card-icon live-icon"><mat-icon>groups</mat-icon></div>
            <div class="card-body">
              <span class="stat-number text-active" *ngIf="appReach() as r; else statSk">{{ r.usersToday | number:'1.0-0' }}</span>
              <span class="stat-label">App Users Today</span>
              <span class="stat-caption" *ngIf="appReach() as r; else capSk">{{ r.usersAllTime | number:'1.0-0' }} different people so far</span>
            </div>
          </div>

          <div class="mach-stat-card">
            <div class="card-icon dist-icon"><mat-icon>task_alt</mat-icon></div>
            <div class="card-body">
              <span class="stat-number text-blue" *ngIf="appReach() as r; else statSk">{{ r.operationsCompleted | number:'1.0-0' }}</span>
              <span class="stat-label">Operations Completed</span>
              <span class="stat-caption">Bookings finished through the app</span>
            </div>
          </div>

          <div class="mach-stat-card">
            <div class="card-icon hours-icon"><mat-icon>touch_app</mat-icon></div>
            <div class="card-body">
              <span class="stat-number text-purple" *ngIf="appReach() as r; else statSk" [title]="r.appOperationsServed | number:'1.0-0'">{{ compact(r.appOperationsServed) }}</span>
              <span class="stat-label">App Operations Served</span>
              <span class="stat-caption" *ngIf="appReach() as r; else capSk">{{ r.trackingSince ? 'All app calls handled since ' + (r.trackingSince | date:'d MMM yyyy') : 'No app activity logged yet' }}</span>
            </div>
          </div>

          <div class="mach-stat-card">
            <div class="card-icon acres-icon"><mat-icon>satellite_alt</mat-icon></div>
            <div class="card-body">
              <ng-container *ngIf="appReach() as r; else statSk">
                <span class="stat-number text-amber" *ngIf="r.gpsPointsTotal != null; else gpsWait" [title]="r.gpsPointsTotal | number:'1.0-0'">{{ compact(r.gpsPointsTotal) }}</span>
                <ng-template #gpsWait><span class="stat-number calculating">Counted tonight</span></ng-template>
              </ng-container>
              <span class="stat-label">GPS Points Recorded</span>
              <span class="stat-caption" *ngIf="appReach() as r; else capSk">{{ r.gpsPointsTotal != null ? '+' + compact(r.gpsPointsLastDay ?? 0) + ' on the last full day · updated nightly' : 'Updated once a night' }}</span>
            </div>
          </div>
        </div>

        <div class="app-daily-panel" *ngIf="appReach()">
          <div class="daily-head">
            <div>
              <span class="daily-title">Daily App Users</span>
              <span class="daily-sub">People who used the app each day{{ appDaily().bars.length > 1 ? ', last ' + appDaily().bars.length + ' days' : '' }}</span>
            </div>
            <div class="daily-facts" *ngIf="appDaily().peak as p">
              <div class="fact"><span class="fact-val">{{ p.users | number:'1.0-0' }}</span><span class="fact-lbl">Peak day · {{ p.date | date:'d MMM' }}</span></div>
              <div class="fact" *ngIf="appDaily().average != null"><span class="fact-val">{{ appDaily().average | number:'1.0-0' }}</span><span class="fact-lbl">Daily average · last 7 full days</span></div>
            </div>
          </div>

          <div class="daily-empty" *ngIf="appDaily().bars.length === 0">No app activity logged yet</div>

          <div class="daily-plot" *ngIf="appDaily().bars.length > 0" role="img"
               [attr.aria-label]="'Bar chart of daily app users over ' + appDaily().bars.length + ' days. Peak: ' + (appDaily().peak?.users ?? 0) + ' users.'">
            <div class="y-axis" aria-hidden="true">
              <span>{{ appDaily().scale | number:'1.0-0' }}</span>
              <span>{{ appDaily().scale / 2 | number:'1.0-0' }}</span>
              <span>0</span>
            </div>
            <div class="plot-area">
              <div class="grid-line" style="top: 0"></div>
              <div class="grid-line" style="top: 50%"></div>
              <div class="grid-line base" style="top: 100%"></div>
              <div class="day-col" *ngFor="let b of appDaily().bars; let i = index"
                   [class.tip-left]="i < 3" [class.tip-right]="i > appDaily().bars.length - 4">
                <div class="day-bar" [class.today]="b.isToday" [style.height.%]="b.pct">
                  <span class="peak-label" *ngIf="b.isPeak">{{ b.users | number:'1.0-0' }}</span>
                </div>
                <div class="day-tip">
                  <strong>{{ b.users | number:'1.0-0' }}</strong> {{ b.users === 1 ? 'user' : 'users' }}{{ b.isToday ? ' so far' : '' }}
                  <span>{{ b.isToday ? 'Today' : (b.date | date:'EEE, d MMM') }}</span>
                </div>
                <span class="day-x" *ngIf="b.showLabel">{{ b.isToday ? 'Today' : (b.date | date:'d MMM') }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- SECTION: TOP PERFORMER FARMERS (30-DAY OPERATIONAL LEADERBOARD) -->
      <div class="top-performers-banner">
        <div class="banner-title-strip">
          <div class="strip-left">
            <mat-icon class="tp-icon">military_tech</mat-icon>
            <div>
              <span class="strip-heading">Top Performer Farmers — 30-Day Operational Leaderboard</span>
              <span class="strip-subheading">Field work v2: only passes lying side by side count • Super Seeder (1,990 mm) • Punjab High Smog Belt</span>
            </div>
          </div>
          <div class="strip-right">
            <div class="filter-pills-group">
              <button class="pill-btn" [class.active]="selectedTimeframe() === 30" (click)="setTimeframe(30)">Last 30 Days</button>
              <button class="pill-btn" [class.active]="selectedTimeframe() === 14" (click)="setTimeframe(14)">Last 14 Days</button>
              <button class="pill-btn" [class.active]="selectedTimeframe() === 7" (click)="setTimeframe(7)">Last 7 Days</button>
            </div>
          </div>
        </div>

        <!-- Top Performer Summary KPIs -->
        <div class="tp-summary-grid">
          <div class="tp-stat-card gold">
            <div class="tp-stat-icon"><mat-icon>emoji_events</mat-icon></div>
            <div class="tp-stat-body">
              <span class="tp-stat-val" *ngIf="!isLoadingTopPerformers(); else tpValSk">{{ topPerformerLeader()?.estimatedAcresWorked | number:'1.1-1' }} <small>Ac</small></span>
              <span class="tp-stat-lbl">Top Farmer Output</span>
              <span class="tp-stat-meta" *ngIf="!isLoadingTopPerformers(); else tpSubSk">{{ topPerformerLeader()?.farmerName }} ({{ topPerformerLeader()?.districtName }})</span>
            </div>
          </div>

          <div class="tp-stat-card emerald">
            <div class="tp-stat-icon"><mat-icon>workspace_premium</mat-icon></div>
            <div class="tp-stat-body">
              <span class="tp-stat-val" *ngIf="!isLoadingTopPerformers(); else tpValSk">{{ totalTop10Acres() | number:'1.1-1' }} <small>Ac</small></span>
              <span class="tp-stat-lbl">Top 10 Total Seeding</span>
              <span class="tp-stat-meta" *ngIf="!isLoadingTopPerformers(); else tpSubSk">{{ totalTop10Hours() | number:'1.1-1' }} Total Field Hours</span>
            </div>
          </div>

          <div class="tp-stat-card blue">
            <div class="tp-stat-icon"><mat-icon>speed</mat-icon></div>
            <div class="tp-stat-body">
              <span class="tp-stat-val" *ngIf="!isLoadingTopPerformers(); else tpValSk">{{ avgTop10Speed() | number:'1.2-2' }} <small>Ac/h</small></span>
              <span class="tp-stat-lbl">Avg Work Rate</span>
              <span class="tp-stat-meta" *ngIf="!isLoadingTopPerformers(); else tpSubSk">Acres per hour of field work</span>
            </div>
          </div>

          <div class="tp-stat-card purple">
            <div class="tp-stat-icon"><mat-icon>eco</mat-icon></div>
            <div class="tp-stat-body">
              <span class="tp-stat-val" *ngIf="!isLoadingTopPerformers(); else tpValSk">{{ totalTop10Co2() | number:'1.1-1' }} <small>T</small></span>
              <span class="tp-stat-lbl">CO₂ Mitigated (Top 10)</span>
              <span class="tp-stat-meta" *ngIf="!isLoadingTopPerformers(); else tpSubSk">World Bank PCAP Anti-Smog</span>
            </div>
          </div>
          <ng-template #tpValSk><div class="stat-skeleton sm"></div></ng-template>
          <ng-template #tpSubSk><div class="stat-skeleton xs"></div></ng-template>
        </div>

        <!-- Top 10 Table -->
        <div class="tp-table-wrapper">
          <div class="tp-loading-state" *ngIf="isLoadingTopPerformers()">
            <mat-spinner diameter="32"></mat-spinner>
            <span>Querying live telemetry & calculating real field hours...</span>
          </div>

          <div class="tp-empty-state" *ngIf="!isLoadingTopPerformers() && topPerformers().length === 0">
            <mat-icon>{{ topCalculating() ? 'hourglass_top' : 'info_outline' }}</mat-icon>
            <span>{{ topCalculating()
              ? 'Data is being calculated… field work for the season is still being processed.'
              : 'No field work found in this timeframe.' }}</span>
          </div>
          <div class="tp-calc-note" *ngIf="!isLoadingTopPerformers() && topPerformers().length > 0 && topCalculating()">
            <mat-icon>hourglass_top</mat-icon>
            <span>Data is being calculated… these figures will grow until the whole season has been processed.</span>
          </div>

          <table class="tp-table" *ngIf="!isLoadingTopPerformers() && topPerformers().length > 0">
            <thead>
              <tr>
                <th class="th-rank">#</th>
                <th>Farmer Name & CNIC</th>
                <th>District</th>
                <th>Tracker / IMEI</th>
                <th class="text-right">Field Hours</th>
                <th class="text-right">Acres Worked</th>
                <th class="text-right">Active Days</th>
                <th class="text-right">Work Rate</th>
                <th class="text-center">Compliance Status</th>
                <th class="text-center">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let farmer of topPerformers()" [class.highlight-row]="farmer.rank === 1">
                <td class="td-rank">
                  <span class="rank-badge" [ngClass]="'rank-' + farmer.rank">
                    {{ farmer.rank === 1 ? '🥇' : farmer.rank === 2 ? '🥈' : farmer.rank === 3 ? '🥉' : farmer.rank }}
                  </span>
                </td>
                <td class="td-farmer">
                  <span class="f-name">{{ farmer.farmerName }}</span>
                  <span class="f-cnic">{{ farmer.farmerCnic }}</span>
                </td>
                <td><span class="dist-badge">{{ farmer.districtName }}</span></td>
                <td class="td-device">
                  <span class="dev-id">{{ farmer.trackerId }}</span>
                  <span class="dev-imei mono">{{ farmer.imei }}</span>
                </td>
                <td class="text-right mono bold">{{ farmer.estimatedFieldHours | number:'1.1-1' }} h</td>
                <td class="text-right mono bold text-emerald">{{ farmer.estimatedAcresWorked | number:'1.1-1' }} Ac</td>
                <td class="text-right mono">{{ farmer.activeDaysCount }} / {{ selectedTimeframe() }}d</td>
                <td class="text-right mono">{{ farmer.avgSpeed | number:'1.2-2' }} Ac/h</td>
                <td class="text-center">
                  <span class="compliance-badge verified" *ngIf="farmer.confidenceScore > 0"
                        title="Share of the acres with a regular back-and-forth or round-and-round pattern">
                    <mat-icon>verified</mat-icon>
                    <span>{{ farmer.confidenceScore }}% Verified</span>
                  </span>
                  <span class="compliance-badge probable" *ngIf="farmer.confidenceScore === 0"
                        title="Passes side by side, but no regular turning pattern yet">
                    <mat-icon>help_outline</mat-icon>
                    <span>Probable</span>
                  </span>
                </td>
                <td class="text-center">
                  <button class="view-journey-mini-btn" (click)="openFarmerJourney(farmer)">
                    <mat-icon>map</mat-icon>
                    <span>View Journey</span>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- SECTION 2: WORLD BANK ANTI-SMOG & ECOLOGICAL IMPACT MATRIX (TEMPORARILY DISABLED) -->
      <ng-container *ngIf="false">
        <div class="smog-analytics-card">
          <div class="smog-card-header">
            <div class="smog-title-group">
              <div class="leaf-glow-badge">
                <mat-icon class="smog-badge-icon">air</mat-icon>
              </div>
              <div>
                <div class="smog-tag-row">
                  <span class="smog-tag">PUNJAB CLEAN AIR INITIATIVE</span>
                  <span class="est-badge">
                    <mat-icon class="est-icon">info</mat-icon> ESTIMATED METRICS
                  </span>
                </div>
                <h2 class="smog-main-title">Super Seeder Anti-Smog & Ecological Impact Matrix</h2>
                <p class="smog-estimation-subtitle">
                  <mat-icon class="sub-info-icon">info</mat-icon>
                  <span>Estimation on the basis of verified field telemetry and current operations. Final figures reconciled at season end.</span>
                </p>
              </div>
            </div>
            <div class="smog-live-pill">
              <span class="pulse-dot"></span>
              <span>Zero Stubble Burning Active</span>
            </div>
          </div>

          <div class="smog-metrics-grid" [class.stats-blinking]="isBlinking()">
            <!-- CO2 Prevented -->
            <div class="smog-stat-box co2" [class.pulse-glow]="isBlinking()">
              <div class="box-icon">
                <mat-icon>cloud_off</mat-icon>
              </div>
              <div class="box-content">
                <span class="box-label">Smog CO₂ Prevented</span>
                <span class="box-value">{{ smogCo2PreventedTons() | number:'1.1-1' }} <small>Tons</small></span>
                <span class="box-desc">Avoided from crop residue burning</span>
              </div>
            </div>

            <!-- PM2.5 Smog Dust Saved -->
            <div class="smog-stat-box pm25" [class.pulse-glow]="isBlinking()">
              <div class="box-icon">
                <mat-icon>filter_vintage</mat-icon>
              </div>
              <div class="box-content">
                <span class="box-label">PM2.5 / PM10 Smog Dust Saved</span>
                <span class="box-value">{{ pm25PreventedKg() | number:'1.0-0' }} <small>kg</small></span>
                <span class="box-desc">Toxic smog particulates prevented</span>
              </div>
            </div>

            <!-- Stubble Residue Mulched -->
            <div class="smog-stat-box stubble" [class.pulse-glow]="isBlinking()">
              <div class="box-icon">
                <mat-icon>grass</mat-icon>
              </div>
              <div class="box-content">
                <span class="box-label">Paddy Straw Mulched</span>
                <span class="box-value">{{ stubbleMulchedTons() | number:'1.1-1' }} <small>Tons</small></span>
                <span class="box-desc">Converted into organic soil fertilizer</span>
              </div>
            </div>

            <!-- Soil Organic & Carbon Value -->
            <div class="smog-stat-box soil" [class.pulse-glow]="isBlinking()">
              <div class="box-icon">
                <mat-icon>savings</mat-icon>
              </div>
              <div class="box-content">
                <span class="box-label">Retained Soil & Health Value</span>
                <span class="box-value">PKR {{ (ecologicalValuePkr() / 1000) | number:'1.0-0' }}K</span>
                <span class="box-desc">Nutrient & carbon retention benefit</span>
              </div>
            </div>
          </div>

          <!-- Super Seeder Per Acre Ecological Standard Calculator -->
          <div class="smog-calculator-bar">
            <div class="calc-info">
              <mat-icon class="calc-icon">calculate</mat-icon>
              <div class="calc-text">
                <span class="calc-heading">Super Seeder Per Acre Environmental Formula:</span>
                <span class="calc-sub">1 Acre Super Seeder = <strong>3.21 Tons CO₂ Saved</strong> • <strong>6.6 kg PM2.5 Smog Avoided</strong> • <strong>2.2 Tons Stubble Recycled</strong> • <strong>Rs 15,000 Soil Value</strong></span>
              </div>
            </div>
            
            <div class="calc-interactive">
              <label for="acresInput" class="slider-lbl">Calculate Custom Area:</label>
              <div class="input-unit-wrap">
                <input id="acresInput" type="number" [(ngModel)]="calcInputAcres" min="1" max="10000" class="acres-num-input" />
                <span class="unit">Acres</span>
              </div>
              <div class="calc-result-badge">
                <span class="lbl">CO₂ Mitigated:</span>
                <span class="val">{{ (calcInputAcres || 1) * 3.21 | number:'1.1-1' }} Tons</span>
              </div>
            </div>
          </div>
        </div>
      </ng-container>

      <!-- SECTION 3: RENTAL BOOKINGS BY DISTRICT (EXECUTIVE REPORT TEMPLATE) -->
      <div class="district-bookings-report-card">
        <!-- Report Header -->
        <div class="report-header">
          <div class="report-title-group">
            <span class="report-tag">ADVANCE DEMAND VIA ANDROID APP</span>
            <h2 class="report-title">Future Rental Bookings by Farmers, district-wise</h2>
          </div>
          <div class="report-hero-stat">
            <span class="hero-val" *ngIf="!isLoadingStats(); else heroSk">{{ totalDistrictBookings() | number:'1.0-0' }}</span>
            <ng-template #heroSk><div class="stat-skeleton lg"></div></ng-template>
            <span class="hero-lbl">ADVANCE BOOKINGS PLACED</span>
          </div>
        </div>

        <!-- 6 KPI Summary Cards -->
        <div class="report-kpi-strip">
          <div class="kpi-box">
            <span class="kpi-label">ADVANCE BOOKINGS</span>
            <span class="kpi-val" *ngIf="!isLoadingStats(); else kpiSk">{{ totalDistrictBookings() | number:'1.0-0' }}</span>
          </div>
          <div class="kpi-box">
            <span class="kpi-label">DISTRICTS REACHED</span>
            <span class="kpi-val" *ngIf="!isLoadingStats(); else kpiSk">{{ reachedDistrictsCount() }} <small class="kpi-sub">of {{ liveCards()?.districtsTotal ?? '…' }}</small></span>
          </div>
          <div class="kpi-box">
            <span class="kpi-label">FARMERS BOOKING</span>
            <span class="kpi-val" *ngIf="!isLoadingStats(); else kpiSk">{{ totalFarmersBooking() | number:'1.0-0' }}</span>
          </div>
          <div class="kpi-box">
            <span class="kpi-label">MACHINES REQUESTED</span>
            <span class="kpi-val" *ngIf="!isLoadingStats(); else kpiSk">{{ totalMachinesBooked() | number:'1.0-0' }}</span>
          </div>
          <div class="kpi-box">
            <span class="kpi-label">ACRES RESERVED</span>
            <span class="kpi-val" *ngIf="!isLoadingStats(); else kpiSk">{{ totalAcresBooked() | number:'1.0-0' }}</span>
          </div>
          <div class="kpi-box">
            <span class="kpi-label">MEDIAN RESERVED</span>
            <span class="kpi-val" *ngIf="!isLoadingStats(); else kpiSk">{{ medianBookingAcres() }} <small class="kpi-sub">acres</small></span>
          </div>
          <ng-template #kpiSk><div class="stat-skeleton xs"></div></ng-template>
        </div>

        <!-- Horizontal Bar Chart -->
        <div class="district-chart-section">
          <div class="district-bars-wrapper">
            <!-- Subtle vertical grid guides matching 0, 25, 50, 75, 100, 125, 150, 175, 200 -->
            <div class="chart-grid-lines">
              <div class="grid-line" style="left: 0%;"></div>
              <div class="grid-line" style="left: 12.5%;"></div>
              <div class="grid-line" style="left: 25%;"></div>
              <div class="grid-line" style="left: 37.5%;"></div>
              <div class="grid-line" style="left: 50%;"></div>
              <div class="grid-line" style="left: 62.5%;"></div>
              <div class="grid-line" style="left: 75%;"></div>
              <div class="grid-line" style="left: 87.5%;"></div>
              <div class="grid-line" style="left: 100%;"></div>
            </div>

            <!-- District Rows -->
            <div class="calc-empty" *ngIf="districtBookings().length === 0">
              <mat-icon>hourglass_top</mat-icon>
              <span>Data is being calculated…</span>
            </div>
            <div class="district-bar-row" *ngFor="let dist of districtBookings()">
              <div class="dist-name-col">{{ dist.name }}</div>
              <div class="dist-track-col">
                <div class="dist-bar"
                     [ngClass]="dist.isSubsidy ? 'subsidy-bar' : 'non-subsidy-bar'"
                     [style.width.%]="(dist.bookings / maxDistrictBookings()) * 100">
                </div>
                <span class="dist-val">{{ dist.bookings }}</span>
              </div>
            </div>
          </div>

          <!-- X-Axis Scale -->
          <div class="chart-x-axis">
            <div class="axis-spacer"></div>
            <div class="axis-ticks">
              <span class="tick" style="left: 0%;">0</span>
              <span class="tick" style="left: 12.5%;">25</span>
              <span class="tick" style="left: 25%;">50</span>
              <span class="tick" style="left: 37.5%;">75</span>
              <span class="tick" style="left: 50%;">100</span>
              <span class="tick" style="left: 62.5%;">125</span>
              <span class="tick" style="left: 75%;">150</span>
              <span class="tick" style="left: 87.5%;">175</span>
              <span class="tick" style="left: 100%;">200</span>
            </div>
          </div>
          <div class="axis-title-row">
            <span>Advance Rental Bookings via Android App Across Punjab Districts</span>
          </div>

          <!-- Legend & Source Footnote -->
          <div class="chart-footer-row">
            <div class="chart-footnote">
              Source: Advance booking reservations placed by farmers via Kissan Madadgar Android App.
            </div>
            <div class="chart-legend">
              <div class="legend-item">
                <span class="legend-box subsidy"></span>
                <span>Subsidy district</span>
              </div>
              <div class="legend-item">
                <span class="legend-box non-subsidy"></span>
                <span>Non-subsidy district</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- SECTION 4: ANNEXURE-II ALLOCATED VS ACTUAL (allocated districts only) -->
      <div class="district-bookings-report-card" *ngIf="quota() as q">
        <div class="report-header">
          <div class="report-title-group">
            <span class="report-tag">ANNEXURE-II / P-3 · RENTAL OPERATION SUBSIDY</span>
            <h2 class="report-title">Allocated vs Actual, district-wise {{ q.financialYear }}</h2>
          </div>
          <div class="report-hero-stat">
            <span class="hero-val">{{ q.calculating ? '…' : pctOf(quotaTotals().allocatedActual, quotaTotals().allocatedQuota) + '%' }}</span>
            <span class="hero-lbl">OF {{ q.financialYear }} ALLOCATION ACHIEVED</span>
          </div>
        </div>

        <div class="quota-toggles">
          <button type="button" class="quota-toggle" role="switch" *ngFor="let c of quotaCats"
                  [class.on]="quotaOn()[c.key]" [attr.aria-checked]="quotaOn()[c.key]" (click)="toggleQuotaCat(c.key)">
            <span class="switch"><span class="knob"></span></span>
            <span class="text">
              <span class="label">{{ c.label }}</span>
              <span class="hint">{{ c.hint }}</span>
            </span>
            <span class="acres" *ngIf="!q.calculating">{{ quotaCatTotal(c.key) | number:'1.0-0' }} <small>Ac</small></span>
          </button>
        </div>

        <div class="quota-table-wrap">
          <table class="quota-table">
            <thead>
              <tr>
                <th rowspan="2" class="name">District</th>
                <th colspan="2" class="group">Allocation {{ q.financialYear }}</th>
                <th rowspan="2" *ngFor="let c of quotaCols()">{{ c.column }}</th>
                <th rowspan="2">Actual Acres</th>
                <th rowspan="2" class="name achieved">Achieved</th>
              </tr>
              <tr>
                <th>Acres</th>
                <th>Subsidy (Rs M)</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of q.rows" [class.no-allocation]="r.quotaAcres === 0">
                <td class="name">{{ r.district }}</td>
                <td>{{ r.quotaAcres | number:'1.0-0' }}</td>
                <td>{{ r.subsidyMillion | number:'1.3-3' }}</td>
                <td [attr.colspan]="quotaCols().length + 2" class="waiting" *ngIf="q.calculating">Data is being calculated…</td>
                <ng-container *ngIf="!q.calculating">
                  <td *ngFor="let c of quotaCols()">{{ r[c.key] | number:'1.0-0' }}</td>
                  <td class="strong">{{ actualOf(r) | number:'1.0-0' }}</td>
                  <td class="achieved">
                    <div class="meter-cell" *ngIf="r.quotaAcres > 0; else noQuota">
                      <div class="meter"><span [style.width.%]="meterOf(actualOf(r), r.quotaAcres)"></span></div>
                      <span class="pct">{{ pctOf(actualOf(r), r.quotaAcres) }}%</span>
                    </div>
                    <ng-template #noQuota><span class="no-subsidy">No rental subsidy</span></ng-template>
                  </td>
                </ng-container>
              </tr>
            </tbody>
            <tfoot>
              <tr class="total">
                <td class="name">Total, allocated districts</td>
                <td>{{ quotaTotals().allocatedQuota | number:'1.0-0' }}</td>
                <td>{{ quotaTotals().subsidy | number:'1.3-3' }}</td>
                <td [attr.colspan]="quotaCols().length + 2" class="waiting" *ngIf="q.calculating">Data is being calculated…</td>
                <ng-container *ngIf="!q.calculating">
                  <td *ngFor="let c of quotaCols()">{{ quotaCatTotal(c.key, true) | number:'1.0-0' }}</td>
                  <td>{{ quotaTotals().allocatedActual | number:'1.0-0' }}</td>
                  <td class="achieved">
                    <div class="meter-cell">
                      <div class="meter"><span [style.width.%]="meterOf(quotaTotals().allocatedActual, quotaTotals().allocatedQuota)"></span></div>
                      <span class="pct">{{ pctOf(quotaTotals().allocatedActual, quotaTotals().allocatedQuota) }}%</span>
                    </div>
                  </td>
                </ng-container>
              </tr>
              <tr class="total" *ngIf="!q.calculating">
                <td class="name">Total, all districts</td>
                <td>{{ quotaTotals().allocatedQuota | number:'1.0-0' }}</td>
                <td>{{ quotaTotals().subsidy | number:'1.3-3' }}</td>
                <td *ngFor="let c of quotaCols()">{{ quotaCatTotal(c.key) | number:'1.0-0' }}</td>
                <td>{{ quotaTotals().allActual | number:'1.0-0' }}</td>
                <td class="achieved"></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div class="quota-footnote">
          Source: Annexure-II/P-3; districts with no allocation have no rental subsidy. Actuals are from {{ q.yearStart | date:'d MMM yyyy' }} to {{ q.yearEnd | date:'d MMM yyyy' }}.
          Achieved is counted on allocated districts only, using the switched-on categories.
          <ng-container *ngIf="q.unmatchedDistricts.length > 0"> No matching district found in the system for: {{ q.unmatchedDistricts.join(', ') }}.</ng-container>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      background: #f8fafc;
      min-height: 100vh;
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    }

    .dashboard-root {
      padding: 24px 32px;
      display: flex;
      flex-direction: column;
      gap: 24px;
      max-width: 1720px;
      margin: 0 auto;
    }

    /* Executive Top Header */
    .executive-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 24px;
      background: #ffffff;
      border-radius: 20px;
      padding: 24px 28px;
      box-shadow: 0 4px 25px rgba(0, 0, 0, 0.03);
      border: 1px solid #f1f5f9;

      .header-left {
        display: flex;
        gap: 18px;
        align-items: flex-start;
        min-width: 0;
        flex: 1;

        .icon-wrap {
          width: 52px;
          height: 52px;
          border-radius: 14px;
          background: linear-gradient(135deg, #059669, #10b981);
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 6px 18px rgba(16, 185, 129, 0.25);
          flex-shrink: 0;

          .header-icon {
            color: #ffffff;
            font-size: 28px;
            width: 28px;
            height: 28px;
          }
        }

        .tag-row {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 6px;

          .dli-pill {
            font-size: 10px;
            font-weight: 800;
            padding: 3px 8px;
            border-radius: 6px;
            letter-spacing: 0.5px;

            &.wb {
              background: #eff6ff;
              border: 1px solid #bfdbfe;
              color: #2563eb;
            }

            &.gov {
              background: #ecfdf5;
              border: 1px solid #a7f3d0;
              color: #059669;
            }
          }

          .live-sync-indicator {
            display: flex;
            align-items: center;
            gap: 6px;
            background: #f0fdf4;
            border: 1px solid #bbf7d0;
            color: #16a34a;
            font-size: 10px;
            font-weight: 800;
            padding: 3px 10px;
            border-radius: 12px;
            letter-spacing: 0.5px;

            .live-dot {
              width: 7px;
              height: 7px;
              border-radius: 50%;
              background: #16a34a;
              box-shadow: 0 0 8px #16a34a;
            }

            &.pulse-active {
              border-color: #86efac;
              background: #dcfce7;
              animation: headerPillPulse 0.9s ease;
            }
          }
        }

        .page-title {
          margin: 0;
          font-size: 22px;
          font-weight: 800;
          color: #0f172a;
          letter-spacing: -0.5px;
        }

        .page-subtitle {
          margin: 4px 0 0 0;
          font-size: 13px;
          color: #64748b;
          max-width: 820px;
        }
      }

      .header-actions {
        display: flex;
        gap: 12px;
        align-items: center;
        flex-shrink: 0;

        .nav-shortcut-btn {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          color: #334155;
          font-size: 13px;
          font-weight: 700;
          border-radius: 10px;
          height: 42px;
          padding: 0 18px;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          white-space: nowrap;
          flex-shrink: 0;
          line-height: normal;
          transition: all 0.2s;

          ::ng-deep .mdc-button__label {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            white-space: nowrap;
          }

          span {
            white-space: nowrap;
            line-height: 1;
          }

          &:hover {
            background: #f1f5f9;
            color: #0f172a;
          }

          &.green-field-journey {
            background: #2e7d32;
            border: 2px solid #ffffff;
            color: #ffffff;
            border-radius: 12px;
            box-shadow: 0 4px 15px rgba(46, 125, 50, 0.4);

            .fj-icon {
              color: #ffffff;
            }

            span {
              color: #ffffff;
              font-weight: 700;
            }

            &:hover {
              background: #1b5e20;
              box-shadow: 0 6px 18px rgba(46, 125, 50, 0.5);
              color: #ffffff;
            }
          }

          &.green {
            background: #ecfdf5;
            border-color: #a7f3d0;
            color: #059669;

            &:hover {
              background: #d1fae5;
            }
          }

          mat-icon {
            font-size: 20px;
            width: 20px;
            height: 20px;
            flex-shrink: 0;
          }
        }
      }
    }

    /* SECTION 1: LIVE DEPLOYED MACHINERIES TELEMETRY & STATS */
    .machinery-telemetry-banner {
      background: #ffffff;
      border-radius: 20px;
      padding: 24px;
      box-shadow: 0 4px 25px rgba(0, 0, 0, 0.03);
      border: 1px solid #f1f5f9;
      transition: all 0.4s ease;

      .banner-title-strip {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 20px;

        .strip-left {
          display: flex;
          align-items: center;
          gap: 10px;

          .mach-icon {
            color: #059669;
            font-size: 24px;
            width: 24px;
            height: 24px;
          }

          .strip-heading {
            font-size: 16px;
            font-weight: 800;
            color: #0f172a;
            letter-spacing: -0.3px;
          }
        }

        .strip-right {
          display: flex;
          align-items: center;
          gap: 8px;

          .header-mini-spinner {
            width: 14px !important;
            height: 14px !important;
            ::ng-deep circle {
              stroke: #059669;
            }
          }

          .pulse-ring {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: #10b981;
            box-shadow: 0 0 10px #10b981;
            animation: dotGlow 2s infinite;
          }

          .strip-meta {
            font-size: 12px;
            font-weight: 700;
            color: #059669;
          }
        }
      }

      .machinery-stats-grid {
        display: grid;
        grid-template-columns: repeat(6, minmax(0, 1fr));
        gap: 16px;

        @media (max-width: 1500px) {
          grid-template-columns: repeat(3, minmax(0, 1fr));
        }
        @media (max-width: 850px) {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        @media (max-width: 550px) {
          grid-template-columns: 1fr;
        }

        .mach-stat-card {
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 16px;
          padding: 20px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 14px;
          transition: all 0.25s ease;
          box-shadow: 0 1px 3px rgba(0, 0, 0, 0.02);
          min-width: 0;

          &:hover {
            transform: translateY(-2px);
            box-shadow: 0 8px 20px rgba(0, 0, 0, 0.05);
            border-color: #cbd5e1;
          }

          .card-icon {
            width: 44px;
            height: 44px;
            border-radius: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;

            mat-icon {
              font-size: 24px;
              width: 24px;
              height: 24px;
            }

            &.total { background: #f1f5f9; color: #475569; }
            &.mach-active-icon { background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0; }
            &.live-icon { background: #ecfeff; color: #0891b2; border: 1px solid #a5f3fc; }
            &.dist-icon { background: #eff6ff; color: #2563eb; border: 1px solid #bfdbfe; }
            &.acres-icon { background: #fffbeb; color: #d97706; border: 1px solid #fde68a; }
            &.real-gps-icon { background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0; }
            &.hours-icon { background: #faf5ff; color: #7c3aed; border: 1px solid #f3e8ff; }
            &.dic-icon { background: #fdf2f8; color: #db2777; border: 1px solid #fbcfe8; }
            &.active-icon { background: #ecfeff; color: #0891b2; border: 1px solid #a5f3fc; }
            &.transit-icon { background: #eff6ff; color: #2563eb; border: 1px solid #bfdbfe; }
            &.standby-icon { background: #fffbeb; color: #d97706; border: 1px solid #fde68a; }
          }

          .card-body {
            display: flex;
            flex-direction: column;
            gap: 4px;
            width: 100%;
            min-width: 0;

            .stat-number {
              font-size: 26px;
              font-weight: 800;
              color: #0f172a;
              line-height: 1.1;
              letter-spacing: -0.5px;

              &.text-emerald { color: #059669; }
              &.text-active { color: #0891b2; }
              &.text-blue { color: #2563eb; }
              &.text-amber { color: #d97706; }
              &.text-purple { color: #7c3aed; }
              &.text-dic { color: #db2777; }
              &.calculating { font-size: 16px; font-weight: 700; color: #94a3b8; letter-spacing: 0; }
            }

            .stat-label {
              font-size: 13px;
              font-weight: 800;
              color: #1e293b;
              white-space: normal;
              line-height: 1.25;
            }

            .stat-caption {
              font-size: 11px;
              color: #64748b;
              font-weight: 600;
              white-space: normal;
              line-height: 1.2;
              margin-top: 2px;
            }

            .stat-skeleton {
              width: 80px;
              height: 28px;
              border-radius: 6px;
              background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
              background-size: 200% 100%;
              animation: shimmer 1.5s infinite;
              display: inline-block;
              margin: 2px 0;

              &.sm {
                width: 65px;
                height: 22px;
              }

              &.xs {
                width: 50px;
                height: 18px;
              }

              &.lg {
                width: 100px;
                height: 32px;
              }
            }
          }
        }
      }
    }

    /* Annexure-II district quota vs actual */
    .quota-toggles {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 18px;

      @media (max-width: 1100px) {
        grid-template-columns: 1fr;
      }
    }

    .quota-toggle {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px 14px;
      min-width: 0;
      text-align: left;
      font-family: inherit;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      cursor: pointer;
      transition: border-color 0.15s ease, background 0.15s ease;

      .switch {
        position: relative;
        flex-shrink: 0;
        width: 34px;
        height: 20px;
        border-radius: 10px;
        background: #cbd5e1;
        transition: background 0.15s ease;
      }

      .knob {
        position: absolute;
        top: 2px;
        left: 2px;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: #ffffff;
        transition: transform 0.15s ease;
      }

      &.on {
        border-color: #059669;
        background: #f0fdf4;

        .switch { background: #059669; }
        .knob { transform: translateX(14px); }
      }

      &:focus-visible { outline: 2px solid #2563eb; outline-offset: 2px; }

      .text { display: flex; flex-direction: column; gap: 2px; flex: 1; min-width: 0; }
      .label { font-size: 12px; font-weight: 800; color: #0f172a; line-height: 1.25; }
      .hint { font-size: 11px; font-weight: 600; color: #64748b; line-height: 1.25; }
      .acres { flex-shrink: 0; font-size: 15px; font-weight: 800; color: #0f172a; white-space: nowrap; }
      .acres small { font-size: 11px; font-weight: 700; color: #64748b; }
    }

    .quota-table-wrap {
      overflow-x: auto;
      margin-bottom: 14px;
    }

    .quota-table {
      width: 100%;
      min-width: 620px;
      border-collapse: collapse;
      font-size: 13px;
      font-variant-numeric: tabular-nums;
      color: #1e293b;

      th, td {
        padding: 9px 12px;
        text-align: right;
        border-bottom: 1px solid #f1f5f9;
        white-space: nowrap;
      }

      th {
        font-size: 11px;
        font-weight: 800;
        color: #64748b;
        background: #f8faf9;
        border-bottom: 1px solid #e2e8f0;
        vertical-align: bottom;
      }

      th.group {
        text-align: center;
        color: #0f172a;
        border-left: 2px solid #ffffff;
        border-right: 2px solid #ffffff;
      }

      .name { text-align: left; font-weight: 700; color: #0f172a; }
      th.name { font-weight: 800; color: #64748b; }
      .strong { font-weight: 800; color: #0f172a; }
      .achieved { width: 34%; text-align: left; }
      .waiting { text-align: center; color: #94a3b8; font-weight: 600; }

      tbody tr:hover td { background: #f8fafc; }

      tfoot td { font-weight: 700; color: #475569; }
      tfoot .total td {
        font-weight: 800;
        color: #0f172a;
        background: #f8faf9;
        border-top: 2px solid #cbd5e1;
      }

      .meter-cell { display: flex; align-items: center; gap: 10px; }

      .meter {
        flex: 1;
        height: 8px;
        border-radius: 4px;
        background: #d1fae5;
        overflow: hidden;

        span { display: block; height: 100%; background: #059669; border-radius: 4px; }
      }

      .pct { min-width: 44px; text-align: right; font-weight: 800; color: #0f172a; }

      .no-allocation .name { font-weight: 600; color: #475569; }
      .no-subsidy { font-size: 11px; font-weight: 600; color: #94a3b8; }
    }

    .quota-footnote {
      font-size: 11px;
      color: #64748b;
      line-height: 1.5;
    }

    /* Live telemetry: five cards, 3 per row (3 + 2 filling the width), then 2+2+1, then 1.
       Same parent selector as the base grid rule so this one wins. */
    .machinery-telemetry-banner .machinery-stats-grid.five {
      grid-template-columns: repeat(6, minmax(0, 1fr));
      > .mach-stat-card:nth-child(-n + 3) { grid-column: span 2; }
      > .mach-stat-card:nth-child(n + 4) { grid-column: span 3; }
      @media (max-width: 850px) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        > .mach-stat-card:nth-child(n) { grid-column: auto; }
        > .mach-stat-card:nth-child(5) { grid-column: span 2; }
      }
      @media (max-width: 550px) {
        grid-template-columns: 1fr;
        > .mach-stat-card:nth-child(n) { grid-column: auto; }
      }
    }

    /* Booking requests: counts panel + acres panel, same layout so the two read side by side */
    .bf-banner {
      --bf-pending: #f59e0b;
      --bf-completed: #059669;
      --bf-rejected: #94a3b8;
      --bf-disq: #e11d48;
      --bf-do: #0ea5e9;
      --bf-calc: #cbd5e1;

      .bf-rule {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        font-weight: 700;
        color: #047857;
        background: #ecfdf5;
        border: 1px solid #a7f3d0;
        border-radius: 999px;
        padding: 4px 12px;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
        @media (max-width: 700px) { display: none; }
      }
    }

    .bf-panels {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      @media (max-width: 1250px) { grid-template-columns: 1fr; }
    }

    .bf-panel {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }

    .bf-head {
      display: grid;
      grid-template-columns: auto auto minmax(0, 1fr);
      align-items: center;
      gap: 14px;
      @media (max-width: 600px) {
        grid-template-columns: auto minmax(0, 1fr);
        .bf-comp { grid-column: 1 / -1; }
      }

      .bf-head-icon {
        width: 44px; height: 44px; border-radius: 12px;
        display: grid; place-items: center;
        background: #eff6ff; color: #2563eb;
        &.acres { background: #ecfdf5; color: #059669; }
      }
      .bf-total { display: flex; flex-direction: column; min-width: 0; }
      .bf-kicker { font-size: 12px; font-weight: 800; color: #475569; }
      .bf-big {
        font-size: 30px; font-weight: 900; color: #0f172a; line-height: 1.1;
        font-variant-numeric: tabular-nums;
        small { font-size: 14px; font-weight: 700; color: #64748b; }
      }
    }

    .bf-comp {
      display: flex; flex-direction: column; gap: 6px; min-width: 0;
      .bf-bar {
        display: flex; gap: 2px; height: 10px;
        .seg { min-width: 4px; flex: 1 1 0; }
        .seg:first-child { border-radius: 5px 0 0 5px; }
        .seg:last-child { border-radius: 0 5px 5px 0; }
        .seg:only-child { border-radius: 5px; }
      }
      .bf-legend {
        display: flex; flex-wrap: wrap; gap: 4px 12px;
        font-size: 11px; font-weight: 700; color: #475569;
        span { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
        i { width: 8px; height: 8px; border-radius: 2px; display: inline-block; }
      }
    }

    .bf-banner .pending { background: var(--bf-pending); }
    .bf-banner .completed { background: var(--bf-completed); }
    .bf-banner .rejected { background: var(--bf-rejected); }
    .bf-banner .qualified { background: var(--bf-completed); }
    .bf-banner .needs-do { background: var(--bf-do); }
    .bf-banner .under-calc { background: var(--bf-calc); }
    .bf-banner .disq { background: var(--bf-disq); }

    .bf-tiles {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
      @media (max-width: 1500px) and (min-width: 1251px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      @media (max-width: 900px) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      @media (max-width: 480px) { grid-template-columns: 1fr; }
    }

    .bf-tile {
      position: relative;
      border: 1px solid #e2e8f0;
      border-top: 3px solid var(--tone);
      border-radius: 12px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
      background: linear-gradient(180deg, color-mix(in srgb, var(--tone) 7%, #fff) 0%, #fff 55%);

      &.t-pending { --tone: var(--bf-pending); }
      &.t-completed { --tone: var(--bf-completed); }
      &.t-rejected { --tone: var(--bf-rejected); }
      &.t-disq { --tone: var(--bf-disq); border-style: dashed; border-top-style: solid; }

      .bf-tile-top {
        display: flex; align-items: center; justify-content: space-between; gap: 6px;
        mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--tone); }
      }
      .bf-share {
        font-size: 10px; font-weight: 800; color: #475569;
        background: #f1f5f9; border-radius: 999px; padding: 2px 7px; white-space: nowrap;
        &.part { background: #fff1f2; color: #be123c; }
      }
      .bf-num {
        font-size: 22px; font-weight: 900; color: #0f172a; line-height: 1.15; margin-top: 4px;
        font-variant-numeric: tabular-nums;
        small { font-size: 12px; font-weight: 700; color: #64748b; }
      }
      .bf-label { font-size: 12px; font-weight: 800; color: #1e293b; line-height: 1.25; }

      .bf-minibar {
        display: flex; gap: 2px; height: 6px; margin-top: 6px;
        .seg { min-width: 3px; flex: 1 1 0; }
        .seg:first-child { border-radius: 3px 0 0 3px; }
        .seg:last-child { border-radius: 0 3px 3px 0; }
        .seg:only-child { border-radius: 3px; }
      }

      .bf-rows {
        display: flex; flex-direction: column; gap: 3px; margin-top: 6px;
        border-top: 1px dashed #e2e8f0; padding-top: 6px;
        > div {
          display: flex; align-items: center; justify-content: space-between; gap: 6px;
          font-size: 11px; line-height: 1.3;
          span { color: #64748b; font-weight: 600; display: inline-flex; align-items: center; gap: 5px; min-width: 0; }
          b { color: #0f172a; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; }
          i { width: 7px; height: 7px; border-radius: 2px; display: inline-block; flex-shrink: 0; }
        }
      }
      .bf-note { margin-top: auto; padding-top: 6px; font-size: 10px; font-weight: 700; color: #be123c;
        &.muted { color: #64748b; font-weight: 600; } }

      .bf-actual {
        margin-top: 8px;
        padding: 8px 10px;
        border-radius: 10px;
        background: #ecfdf5;
        border: 1px solid #a7f3d0;
        display: grid;
        grid-template-columns: 1fr auto;
        align-items: baseline;
        gap: 2px 8px;
        span { font-size: 11px; font-weight: 800; color: #047857; }
        b { font-size: 16px; font-weight: 900; color: #065f46; font-variant-numeric: tabular-nums; white-space: nowrap;
          small { font-size: 11px; font-weight: 700; } }
        em { grid-column: 1 / -1; font-style: normal; font-size: 10px; font-weight: 600; color: #047857; }
      }
    }

    /* Real acres card: app bookings vs tracker only */
    .acres-split {
      display: flex;
      flex-direction: column;
      gap: 5px;
      margin-top: 8px;
      width: 100%;

      .split-bar {
        display: flex;
        gap: 2px;
        height: 8px;

        .seg {
          flex: 1 1 0;
          min-width: 4px;
          &:first-child { border-radius: 4px 0 0 4px; }
          &:last-child { border-radius: 0 4px 4px 0; }
          &:only-child { border-radius: 4px; }
        }
      }

      .via-app { background: #059669; }
      .tracker-only { background: #2563eb; }

      .split-row {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        line-height: 1.2;

        .key { width: 8px; height: 8px; border-radius: 2px; flex-shrink: 0; }
        .name { color: #64748b; font-weight: 600; white-space: nowrap; }
        .val { margin-left: auto; color: #0f172a; font-weight: 800; white-space: nowrap; }
      }
    }

    /* App reach: daily users chart */
    .app-daily-panel {
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 20px;
      background: #ffffff;

      .daily-head {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        flex-wrap: wrap;
        gap: 12px 32px;
        margin-bottom: 26px;
      }

      .daily-title { display: block; font-size: 14px; font-weight: 800; color: #0f172a; }
      .daily-sub { display: block; font-size: 12px; font-weight: 600; color: #64748b; margin-top: 2px; }

      .daily-facts { display: flex; gap: 32px; }
      .fact { display: flex; flex-direction: column; gap: 2px; text-align: right; }
      .fact-val { font-size: 20px; font-weight: 800; color: #0f172a; line-height: 1.1; letter-spacing: -0.3px; }
      .fact-lbl { font-size: 11px; font-weight: 600; color: #64748b; }

      .daily-empty { padding: 32px 0; text-align: center; font-size: 13px; font-weight: 600; color: #94a3b8; }

      .daily-plot { display: flex; gap: 10px; padding-bottom: 20px; }

      .y-axis {
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        height: 170px;
        margin: -7px 0;
        text-align: right;
        font-size: 11px;
        font-weight: 600;
        color: #94a3b8;
        min-width: 34px;
      }

      .plot-area {
        position: relative;
        flex: 1;
        min-width: 0;
        height: 156px;
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
      }

      .grid-line {
        position: absolute;
        left: 0;
        right: 0;
        height: 1px;
        background: #f1f5f9;
        &.base { background: #cbd5e1; }
      }

      .day-col {
        position: relative;
        flex: 1 1 0;
        min-width: 0;
        height: 100%;
        display: flex;
        align-items: flex-end;
        justify-content: center;
        padding: 0 1px;

        &:hover .day-bar { background: #047857; }
        &:hover .day-bar.today { background: #059669; }
        &:hover .day-tip { opacity: 1; visibility: visible; }
      }

      .day-bar {
        position: relative;
        width: 100%;
        max-width: 24px;
        min-height: 1px;
        background: #059669;
        border-radius: 4px 4px 0 0;
        transition: background 0.15s ease;

        &.today { background: #6ee7b7; }
      }

      .peak-label {
        position: absolute;
        bottom: 100%;
        left: 50%;
        transform: translateX(-50%);
        margin-bottom: 3px;
        font-size: 11px;
        font-weight: 800;
        color: #0f172a;
        white-space: nowrap;
      }

      .day-tip {
        position: absolute;
        bottom: calc(100% - 44px);
        left: 50%;
        transform: translateX(-50%);
        z-index: 3;
        padding: 6px 10px;
        border-radius: 8px;
        background: #0f172a;
        color: #ffffff;
        font-size: 12px;
        white-space: nowrap;
        opacity: 0;
        visibility: hidden;
        pointer-events: none;
        transition: opacity 0.12s ease;

        span { display: block; font-size: 11px; color: #cbd5e1; }
      }

      .tip-left .day-tip { left: 0; transform: none; }
      .tip-right .day-tip { left: auto; right: 0; transform: none; }

      .day-x {
        position: absolute;
        top: 100%;
        left: 50%;
        transform: translateX(-50%);
        margin-top: 6px;
        font-size: 11px;
        font-weight: 600;
        color: #94a3b8;
        white-space: nowrap;
      }
    }

    /* SECTION: TOP PERFORMER FARMERS (30-DAY OPERATIONAL LEADERBOARD) */
    .top-performers-banner {
      background: #ffffff;
      border-radius: 20px;
      padding: 24px;
      box-shadow: 0 4px 25px rgba(0, 0, 0, 0.03);
      border: 1px solid #f1f5f9;
      display: flex;
      flex-direction: column;
      gap: 20px;

      .banner-title-strip {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        flex-wrap: wrap;

        .strip-left {
          display: flex;
          align-items: center;
          gap: 12px;

          .tp-icon {
            color: #d97706;
            font-size: 28px;
            width: 28px;
            height: 28px;
          }

          .strip-heading {
            font-size: 16px;
            font-weight: 800;
            color: #0f172a;
            display: block;
          }

          .strip-subheading {
            font-size: 11px;
            font-weight: 600;
            color: #64748b;
            display: block;
            margin-top: 2px;
          }
        }

        .filter-pills-group {
          display: flex;
          gap: 6px;
          background: #f1f5f9;
          padding: 4px;
          border-radius: 10px;

          .pill-btn {
            background: transparent;
            border: none;
            padding: 6px 14px;
            font-size: 12px;
            font-weight: 700;
            color: #64748b;
            border-radius: 8px;
            cursor: pointer;
            transition: all 0.2s;

            &:hover { color: #0f172a; }
            &.active {
              background: #ffffff;
              color: #059669;
              box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
            }
          }
        }
      }

      /* Summary KPIs Grid */
      .tp-summary-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 16px;

        @media (max-width: 1100px) {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        @media (max-width: 600px) {
          grid-template-columns: 1fr;
        }

        .tp-stat-card {
          border-radius: 14px;
          padding: 16px 20px;
          display: flex;
          align-items: center;
          gap: 14px;
          border: 1px solid transparent;

          .tp-stat-icon {
            width: 44px;
            height: 44px;
            border-radius: 12px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            mat-icon { font-size: 24px; width: 24px; height: 24px; }
          }

          .tp-stat-body {
            display: flex;
            flex-direction: column;
            min-width: 0;

            .tp-stat-val {
              font-size: 22px;
              font-weight: 900;
              font-family: 'JetBrains Mono', monospace;
              line-height: 1.1;
              small { font-size: 13px; font-weight: 700; }
            }

            .tp-stat-lbl {
              font-size: 11px;
              font-weight: 800;
              text-transform: uppercase;
              letter-spacing: 0.4px;
              margin-top: 3px;
            }

            .tp-stat-meta {
              font-size: 11px;
              color: #64748b;
              font-weight: 600;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
              margin-top: 2px;
            }
          }

          &.gold {
            background: #fffbeb;
            border-color: #fef3c7;
            .tp-stat-icon { background: #fef3c7; color: #d97706; }
            .tp-stat-val { color: #b45309; }
            .tp-stat-lbl { color: #92400e; }
          }

          &.emerald {
            background: #ecfdf5;
            border-color: #d1fae5;
            .tp-stat-icon { background: #d1fae5; color: #059669; }
            .tp-stat-val { color: #047857; }
            .tp-stat-lbl { color: #065f46; }
          }

          &.blue {
            background: #eff6ff;
            border-color: #dbeafe;
            .tp-stat-icon { background: #dbeafe; color: #2563eb; }
            .tp-stat-val { color: #1d4ed8; }
            .tp-stat-lbl { color: #1e40af; }
          }

          &.purple {
            background: #faf5ff;
            border-color: #f3e8ff;
            .tp-stat-icon { background: #f3e8ff; color: #7c3aed; }
            .tp-stat-val { color: #6d28d9; }
            .tp-stat-lbl { color: #5b21b6; }
          }
        }
      }

      /* Leaderboard Table */
      .tp-table-wrapper {
        overflow-x: auto;
        border: 1px solid #e2e8f0;
        border-radius: 14px;

        .tp-table {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;

          thead {
            background: #f8fafc;
            tr {
              th {
                padding: 12px 14px;
                font-size: 11px;
                font-weight: 800;
                text-transform: uppercase;
                color: #64748b;
                letter-spacing: 0.5px;
                border-bottom: 1px solid #e2e8f0;
                white-space: nowrap;
                &.th-rank { width: 48px; text-align: center; }
              }
            }
          }

          tbody {
            tr {
              border-bottom: 1px solid #f1f5f9;
              transition: background 0.15s;

              &:hover { background: #f8fafc; }
              &.highlight-row { background: #fefce8; }

              td {
                padding: 12px 14px;
                color: #1e293b;
                vertical-align: middle;
                white-space: nowrap;

                &.td-rank {
                  text-align: center;
                  .rank-badge {
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    width: 26px;
                    height: 26px;
                    border-radius: 50%;
                    font-size: 12px;
                    font-weight: 800;
                    background: #f1f5f9;
                    color: #475569;

                    &.rank-1 { background: #fef3c7; color: #b45309; font-size: 16px; }
                    &.rank-2 { background: #f1f5f9; color: #475569; font-size: 16px; }
                    &.rank-3 { background: #ffedd5; color: #c2410c; font-size: 16px; }
                  }
                }

                &.td-farmer {
                  .f-name { font-weight: 700; color: #0f172a; display: block; }
                  .f-cnic { font-size: 11px; color: #64748b; font-family: 'JetBrains Mono', monospace; }
                }

                .dist-badge {
                  background: #f1f5f9;
                  padding: 3px 8px;
                  border-radius: 6px;
                  font-weight: 700;
                  font-size: 11px;
                  color: #334155;
                }

                &.td-device {
                  .dev-id { font-weight: 700; color: #0284c7; display: block; font-size: 12px; }
                  .dev-imei { font-size: 11px; color: #64748b; }
                }

                .compliance-badge {
                  display: inline-flex;
                  align-items: center;
                  gap: 4px;
                  font-size: 11px;
                  font-weight: 700;
                  padding: 3px 8px;
                  border-radius: 6px;

                  &.verified {
                    background: #ecfdf5;
                    border: 1px solid #a7f3d0;
                    color: #059669;
                    mat-icon { font-size: 14px; width: 14px; height: 14px; }
                  }
                  &.probable {
                    background: #fffbeb;
                    border: 1px solid #fde68a;
                    color: #b45309;
                    mat-icon { font-size: 14px; width: 14px; height: 14px; }
                  }
                }

                .view-journey-mini-btn {
                  display: inline-flex;
                  align-items: center;
                  gap: 5px;
                  background: #059669;
                  color: #ffffff;
                  border: none;
                  padding: 6px 12px;
                  border-radius: 8px;
                  font-size: 11px;
                  font-weight: 700;
                  cursor: pointer;
                  transition: all 0.2s;
                  box-shadow: 0 2px 6px rgba(5, 150, 105, 0.25);

                  mat-icon { font-size: 14px; width: 14px; height: 14px; }
                  &:hover { background: #047857; transform: translateY(-1px); }
                }
              }
            }
          }
        }

        .tp-loading-state, .tp-empty-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 12px;
          padding: 40px 20px;
          color: #64748b;
          font-size: 13px;
          font-weight: 600;
          mat-icon { font-size: 32px; width: 32px; height: 32px; color: #94a3b8; }
        }

        .tp-calc-note {
          display: flex;
          align-items: center;
          gap: 8px;
          margin: 0 0 10px;
          padding: 8px 12px;
          border-radius: 8px;
          background: #fffbeb;
          border: 1px solid #fde68a;
          color: #92400e;
          font-size: 12px;
          font-weight: 600;
          mat-icon { font-size: 18px; width: 18px; height: 18px; }
        }
      }
    }

    .calc-empty {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 28px 12px;
      color: #64748b;
      font-size: 13px;
      font-weight: 600;
      mat-icon { font-size: 22px; width: 22px; height: 22px; color: #94a3b8; }
    }

    /* SECTION 2: WORLD BANK ANTI-SMOG & ECOLOGICAL IMPACT MATRIX */
    .smog-analytics-card {
      background: linear-gradient(135deg, #064e3b 0%, #065f46 50%, #047857 100%);
      border-radius: 20px;
      padding: 28px;
      color: #ffffff;
      box-shadow: 0 10px 30px rgba(6, 78, 59, 0.25);
      position: relative;
      overflow: hidden;

      &::after {
        content: '';
        position: absolute;
        top: -60px;
        right: -60px;
        width: 240px;
        height: 240px;
        background: radial-gradient(circle, rgba(52, 211, 153, 0.2) 0%, transparent 70%);
        border-radius: 50%;
        pointer-events: none;
      }

      .smog-card-header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        margin-bottom: 24px;

        .smog-title-group {
          display: flex;
          align-items: flex-start;
          gap: 16px;

          .leaf-glow-badge {
            width: 48px;
            height: 48px;
            border-radius: 14px;
            background: rgba(255, 255, 255, 0.15);
            display: flex;
            align-items: center;
            justify-content: center;
            backdrop-filter: blur(8px);
            border: 1px solid rgba(255, 255, 255, 0.2);

            .smog-badge-icon {
              font-size: 26px;
              width: 26px;
              height: 26px;
              color: #6ee7b7;
            }
          }

          .smog-tag-row {
            display: flex;
            align-items: center;
            gap: 8px;
            margin-bottom: 4px;

            .smog-tag {
              font-size: 10px;
              font-weight: 800;
              letter-spacing: 0.8px;
              color: #a7f3d0;
            }

            .est-badge {
              display: inline-flex;
              align-items: center;
              gap: 3px;
              background: rgba(245, 158, 11, 0.2);
              border: 1px solid rgba(245, 158, 11, 0.5);
              color: #fde68a;
              font-size: 9px;
              font-weight: 800;
              padding: 2px 7px;
              border-radius: 6px;

              .est-icon {
                font-size: 11px;
                width: 11px;
                height: 11px;
              }
            }
          }

          .smog-main-title {
            font-size: 20px;
            font-weight: 800;
            margin: 0 0 4px 0;
            letter-spacing: -0.3px;
            color: #ffffff;
          }

          .smog-estimation-subtitle {
            margin: 0;
            font-size: 11px;
            color: #d1fae5;
            display: flex;
            align-items: center;
            gap: 5px;

            .sub-info-icon {
              font-size: 13px;
              width: 13px;
              height: 13px;
              color: #fde68a;
            }
          }
        }

        .smog-live-pill {
          display: flex;
          align-items: center;
          gap: 6px;
          background: rgba(0, 0, 0, 0.25);
          border: 1px solid rgba(52, 211, 153, 0.4);
          padding: 6px 14px;
          border-radius: 20px;
          font-size: 11px;
          font-weight: 700;
          color: #a7f3d0;

          .pulse-dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: #34d399;
            box-shadow: 0 0 10px #34d399;
            animation: dotGlow 2s infinite;
          }
        }
      }

      .smog-metrics-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 16px;
        margin-bottom: 24px;

        @media (max-width: 1100px) {
          grid-template-columns: repeat(2, 1fr);
        }

        .smog-stat-box {
          background: rgba(255, 255, 255, 0.08);
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 14px;
          padding: 18px;
          display: flex;
          gap: 14px;
          backdrop-filter: blur(8px);
          transition: all 0.3s;

          &:hover {
            background: rgba(255, 255, 255, 0.14);
            transform: translateY(-2px);
          }

          .box-icon {
            width: 44px;
            height: 44px;
            border-radius: 12px;
            background: rgba(255, 255, 255, 0.12);
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;

            mat-icon {
              font-size: 24px;
              width: 24px;
              height: 24px;
              color: #a7f3d0;
            }
          }

          .box-content {
            display: flex;
            flex-direction: column;
            gap: 3px;

            .box-label {
              font-size: 11px;
              font-weight: 700;
              color: #d1fae5;
            }

            .box-value {
              font-size: 24px;
              font-weight: 900;
              color: #ffffff;
              line-height: 1.1;

              small {
                font-size: 13px;
                font-weight: 700;
                color: #a7f3d0;
              }
            }

            .box-desc {
              font-size: 10px;
              color: #cbd5e1;
              opacity: 0.85;
            }
          }
        }
      }

      /* Calculator Bar */
      .smog-calculator-bar {
        background: rgba(0, 0, 0, 0.2);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 12px;
        padding: 12px 18px;
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 16px;

        @media (max-width: 992px) {
          flex-direction: column;
          align-items: flex-start;
        }

        .calc-info {
          display: flex;
          align-items: center;
          gap: 10px;

          .calc-icon {
            color: #34d399;
            font-size: 22px;
            width: 22px;
            height: 22px;
          }

          .calc-text {
            display: flex;
            flex-direction: column;
            gap: 2px;

            .calc-heading {
              font-size: 11px;
              font-weight: 800;
              color: #6ee7b7;
            }

            .calc-sub {
              font-size: 11px;
              color: #e2e8f0;

              strong {
                color: #ffffff;
              }
            }
          }
        }

        .calc-interactive {
          display: flex;
          align-items: center;
          gap: 12px;

          .slider-lbl {
            font-size: 11px;
            font-weight: 700;
            color: #d1fae5;
          }

          .input-unit-wrap {
            display: flex;
            align-items: center;
            background: rgba(255, 255, 255, 0.15);
            border: 1px solid rgba(255, 255, 255, 0.3);
            border-radius: 8px;
            padding: 4px 8px;
            gap: 4px;

            .acres-num-input {
              width: 50px;
              background: transparent;
              border: none;
              color: #ffffff;
              font-size: 14px;
              font-weight: 800;
              text-align: right;
              outline: none;
            }

            .unit {
              font-size: 11px;
              font-weight: 700;
              color: #a7f3d0;
            }
          }

          .calc-result-badge {
            background: #10b981;
            padding: 6px 12px;
            border-radius: 8px;
            display: flex;
            align-items: center;
            gap: 6px;
            box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);

            .lbl {
              font-size: 11px;
              font-weight: 700;
              color: #d1fae5;
            }

            .val {
              font-size: 13px;
              font-weight: 900;
              color: #ffffff;
            }
          }
        }
      }
    }

    /* SECTION 3: RENTAL BOOKINGS BY DISTRICT (EXECUTIVE REPORT) */
    .district-bookings-report-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 20px;
      padding: 32px 36px;
      box-shadow: 0 4px 25px rgba(0, 0, 0, 0.03);

      .report-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        margin-bottom: 24px;
        padding-bottom: 16px;
        border-bottom: 1px solid #f1f5f9;

        .report-title-group {
          .report-tag {
            display: inline-block;
            font-size: 11px;
            font-weight: 800;
            color: #1d4ed8;
            letter-spacing: 1.5px;
            margin-bottom: 6px;
          }

          .report-title {
            margin: 0;
            font-family: 'Merriweather', Georgia, 'Playfair Display', serif;
            font-size: 28px;
            font-weight: 800;
            color: #0f172a;
            letter-spacing: -0.5px;
          }
        }

        .report-hero-stat {
          display: flex;
          flex-direction: column;
          align-items: flex-end;

          .hero-val {
            font-size: 38px;
            font-weight: 900;
            color: #1e3a8a;
            line-height: 1;
            letter-spacing: -1px;
          }

          .hero-lbl {
            font-size: 10px;
            font-weight: 800;
            color: #64748b;
            letter-spacing: 1px;
            margin-top: 4px;
          }
        }
      }

      .report-kpi-strip {
        display: grid;
        grid-template-columns: repeat(6, 1fr);
        gap: 14px;
        margin-bottom: 32px;

        @media (max-width: 1200px) {
          grid-template-columns: repeat(3, 1fr);
        }
        @media (max-width: 600px) {
          grid-template-columns: repeat(2, 1fr);
        }

        .kpi-box {
          background: #f8faf9;
          border: 1px solid #edf2ee;
          border-radius: 8px;
          padding: 14px 18px;
          display: flex;
          flex-direction: column;
          gap: 6px;

          .kpi-label {
            font-size: 10px;
            font-weight: 800;
            color: #64748b;
            letter-spacing: 0.8px;
          }

          .kpi-val {
            font-size: 26px;
            font-weight: 800;
            color: #0f172a;
            line-height: 1.1;

            .kpi-sub {
              font-size: 14px;
              font-weight: 500;
              color: #64748b;
            }
          }
        }
      }

      .district-chart-section {
        position: relative;

        .district-bars-wrapper {
          position: relative;
          display: flex;
          flex-direction: column;
          gap: 4px;
          margin-bottom: 12px;

          .chart-grid-lines {
            position: absolute;
            top: 0;
            bottom: 0;
            left: 120px;
            right: 40px;
            pointer-events: none;

            .grid-line {
              position: absolute;
              top: 0;
              bottom: 0;
              width: 1px;
              background: #f1f5f9;
              transform: translateX(-50%);
            }
          }

          .district-bar-row {
            display: flex;
            align-items: center;
            height: 18px;
            position: relative;
            z-index: 1;

            .dist-name-col {
              width: 120px;
              font-size: 11px;
              font-weight: 600;
              color: #1e293b;
              text-align: right;
              padding-right: 12px;
              flex-shrink: 0;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }

            .dist-track-col {
              flex: 1;
              display: flex;
              align-items: center;
              height: 100%;
              padding-right: 40px;

              .dist-bar {
                height: 11px;
                border-radius: 2px;
                transition: width 0.6s cubic-bezier(0.4, 0, 0.2, 1);

                &.subsidy-bar {
                  background: #1b4d2e;
                }

                &.non-subsidy-bar {
                  background: #c6e4ba;
                  border: 1px solid #99cc88;
                }
              }

              .dist-val {
                font-size: 11px;
                font-weight: 700;
                color: #0f172a;
                margin-left: 8px;
                flex-shrink: 0;
              }
            }
          }
        }

        .chart-x-axis {
          display: flex;
          align-items: center;
          position: relative;
          padding-top: 6px;
          border-top: 1px solid #cbd5e1;

          .axis-spacer {
            width: 120px;
            flex-shrink: 0;
          }

          .axis-ticks {
            flex: 1;
            position: relative;
            height: 20px;
            padding-right: 40px;

            .tick {
              position: absolute;
              top: 0;
              font-size: 11px;
              color: #64748b;
              transform: translateX(-50%);
              font-weight: 600;
            }
          }
        }

        .axis-title-row {
          text-align: center;
          font-size: 11px;
          color: #64748b;
          font-weight: 500;
          margin-top: 8px;
          margin-bottom: 24px;
        }

        .chart-footer-row {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 24px;
          padding-top: 16px;
          border-top: 1px solid #f1f5f9;

          .chart-footnote {
            font-size: 11px;
            color: #64748b;
            line-height: 1.5;
            max-width: 70%;
          }

          .chart-legend {
            display: flex;
            align-items: center;
            gap: 20px;
            flex-shrink: 0;

            .legend-item {
              display: flex;
              align-items: center;
              gap: 8px;
              font-size: 12px;
              font-weight: 600;
              color: #1e293b;

              .legend-box {
                width: 14px;
                height: 14px;
                border-radius: 2px;

                &.subsidy {
                  background: #1b4d2e;
                }

                &.non-subsidy {
                  background: #c6e4ba;
                  border: 1px solid #99cc88;
                }
              }
            }
          }
        }
      }
    }

    /* Pulse Glow Animations */
    .pulse-glow {
      animation: statPulseGlow 0.9s ease;
    }

    @keyframes statPulseGlow {
      0% {
        box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.5);
        border-color: rgba(16, 185, 129, 0.8);
      }
      50% {
        box-shadow: 0 0 20px 4px rgba(16, 185, 129, 0.4);
        border-color: #10b981;
      }
      100% {
        box-shadow: 0 0 0 0 rgba(16, 185, 129, 0);
        border-color: inherit;
      }
    }

    @keyframes headerPillPulse {
      0% { transform: scale(1); }
      50% { transform: scale(1.06); }
      100% { transform: scale(1); }
    }

    @keyframes dotGlow {
      0% { transform: scale(0.9); opacity: 0.8; }
      50% { transform: scale(1.3); opacity: 1; }
      100% { transform: scale(0.9); opacity: 0.8; }
    }
  `]
})
export class RentalDashboardComponent implements OnInit, OnDestroy {
  private rentalService = inject(RentalService);
  private fieldWorkService = inject(FieldWorkService);
  /** The five live cards, from /api/v3/field-work/dashboard (real counts only). */
  liveCards = signal<FieldWorkDashboard | null>(null);
  private liveCardsSub?: Subscription;
  private dialog = inject(MatDialog);

  /** App reach section, from /api/v3/field-work/app-reach. Hidden for district-level users or on error. */
  appReach = signal<AppReachStats | null>(null);
  appReachState = signal<'loading' | 'ready' | 'hidden'>('loading');
  private appReachSub?: Subscription;

  /** Annexure-II allocated vs actual table, from /api/v3/field-work/district-quota. */
  quota = signal<DistrictQuotaReport | null>(null);

  readonly quotaCats: { key: QuotaActualKey; label: string; hint: string; column: string }[] = [
    { key: 'completedUnderCalculation', label: 'Completed Bookings – Under Calculation', hint: 'Requested acres, no tracker or GNSS result yet', column: 'Under Calculation' },
    { key: 'completedCalculated', label: 'Completed Bookings – Actual Calculated Acres', hint: 'Measured by tracker or GNSS · same-CNIC left out', column: 'Actual Calculated' },
    { key: 'completedWithoutBooking', label: 'Completed Without Booking', hint: 'Tracker work with no booking', column: 'Without Booking' }
  ];
  quotaOn = signal<Record<QuotaActualKey, boolean>>({
    completedUnderCalculation: false,
    completedCalculated: true,
    completedWithoutBooking: false
  });

  /** A column per category only when more than one is on; with one, Actual Acres already is that column. */
  quotaCols = computed(() => {
    const on = this.quotaCats.filter(c => this.quotaOn()[c.key]);
    return on.length > 1 ? on : [];
  });

  quotaTotals = computed(() => {
    const rows = this.quota()?.rows ?? [];
    const allocated = rows.filter(r => r.quotaAcres > 0);
    return {
      allocatedQuota: allocated.reduce((s, r) => s + r.quotaAcres, 0),
      subsidy: allocated.reduce((s, r) => s + r.subsidyMillion, 0),
      allocatedActual: allocated.reduce((s, r) => s + this.actualOf(r), 0),
      allActual: rows.reduce((s, r) => s + this.actualOf(r), 0)
    };
  });

  /** Actual acres of a row: the switched-on categories added together. */
  actualOf(r: DistrictQuotaRow): number {
    const on = this.quotaOn();
    return this.quotaCats.reduce((s, c) => s + (on[c.key] ? r[c.key] : 0), 0);
  }

  quotaCatTotal(key: QuotaActualKey, allocatedOnly = false): number {
    return (this.quota()?.rows ?? [])
      .filter(r => !allocatedOnly || r.quotaAcres > 0)
      .reduce((s, r) => s + r[key], 0);
  }

  /** At least one category stays on, so the table always shows an actual. */
  toggleQuotaCat(key: QuotaActualKey) {
    const on = this.quotaOn();
    const count = this.quotaCats.filter(c => on[c.key]).length;
    if (on[key] && count === 1) return;
    this.quotaOn.set({ ...on, [key]: !on[key] });
  }

  pctOf(actual: number, quota: number): number {
    return quota > 0 ? Math.round((actual / quota) * 100) : 0;
  }

  /** Bar width: an over-achieving district fills the bar, its percentage says by how much. */
  meterOf(actual: number, quota: number): number {
    return Math.min(100, this.pctOf(actual, quota));
  }

  /** Rounded so the two parts always add up to the total shown on the card. */
  viaAppAcres = computed(() => Math.round(this.liveCards()?.realAcresViaApp ?? 0));
  trackerOnlyAcres = computed(() => Math.max(0, Math.round(this.liveCards()?.realAcres ?? 0) - this.viaAppAcres()));

  /** Booking requests section: bookings (mode 'n') or requested acres (mode 'acres') of one bucket. */
  bfv(f: FunnelFigure | undefined, mode: string): number {
    return f ? (mode === 'n' ? f.n : f.acres) : 0;
  }

  /** Whole-number share, so the three status shares read like the bar. */
  bfPct(part: number, whole: number): number {
    return whole > 0 ? Math.round((part / whole) * 100) : 0;
  }

  appDaily = computed(() => {
    const days = this.appReach()?.dailyUsers ?? [];
    const top = days.reduce((m, d) => Math.max(m, d.users), 0);
    const scale = RentalDashboardComponent.niceScale(top);
    const peak = top > 0 ? days.find(d => d.users === top)! : null;
    const fullDays = days.slice(0, -1).slice(-7);
    const every = days.length > 12 ? 5 : 1;
    return {
      scale,
      peak,
      average: fullDays.length ? fullDays.reduce((s, d) => s + d.users, 0) / fullDays.length : null,
      bars: days.map((d, i) => ({
        ...d,
        pct: (d.users / scale) * 100,
        isToday: i === days.length - 1,
        isPeak: d === peak,
        showLabel: (days.length - 1 - i) % every === 0
      }))
    };
  });

  /** Smallest round axis top (2, 4, 6 or 10 times a power of ten) that holds the value; its half is a whole number. */
  private static niceScale(value: number): number {
    for (let unit = 1; ; unit *= 10) {
      for (const step of [2, 4, 6, 10]) {
        if (value <= step * unit) return step * unit;
      }
    }
  }

  /** Big counts in a card: 12.4 M, 1.23 B; below a million in full. */
  compact(n: number): string {
    if (n >= 1e9) return (n / 1e9).toFixed(2) + ' B';
    if (n >= 1e6) return (n / 1e6).toFixed(1) + ' M';
    return n.toLocaleString('en-US');
  }

  // Top Performer Farmers State (Telemetry Seeding Speed: 2.0 - 8.0 km/h)
  selectedTimeframe = signal<number>(30);
  isLoadingTopPerformers = signal<boolean>(false);
  topPerformers = signal<TopPerformerFarmer[]>([]);
  /** The v2 job is still going through history: say so instead of showing partial figures as final. */
  topCalculating = signal<boolean>(false);
  /** Live cards whose v2 figures are complete. */
  v2Ready = computed(() => { const lc = this.liveCards(); return !!lc && !lc.calculating; });

  topPerformerLeader = computed(() => this.topPerformers()[0] || null);

  totalTop10Acres = computed(() => {
    return Math.round(this.topPerformers().reduce((acc, f) => acc + (f.estimatedAcresWorked || 0), 0) * 10) / 10;
  });

  totalTop10Hours = computed(() => {
    return Math.round(this.topPerformers().reduce((acc, f) => acc + (f.estimatedFieldHours || 0), 0) * 10) / 10;
  });

  avgTop10Speed = computed(() => {
    const list = this.topPerformers();
    if (list.length === 0) return 0;
    return Math.round((list.reduce((acc, f) => acc + (f.avgSpeed || 0), 0) / list.length) * 10) / 10;
  });

  totalTop10Co2 = computed(() => {
    return Math.round(this.topPerformers().reduce((acc, f) => acc + (f.co2PreventedTons || 0), 0) * 10) / 10;
  });

  /** Top 10 machines by field-work v2 acres over the last `days` days (real figures only). */
  loadTopPerformers(days: number) {
    this.isLoadingTopPerformers.set(true);
    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const to = new Date();
    const from = new Date(to.getFullYear(), to.getMonth(), to.getDate() - (days - 1));
    this.fieldWorkService.getLeaderboard({ from: iso(from), to: iso(to), sort: 'acres', direction: 'desc', page: 0, size: 10 }).subscribe({
      next: (page) => {
        this.isLoadingTopPerformers.set(false);
        this.topCalculating.set(!!page?.calculating);
        const rows = (page?.content || []).filter(r => (r.acresWorked || 0) > 0);
        this.topPerformers.set(rows.map((r, i) => ({
          rank: i + 1,
          imei: r.imei,
          trackerId: r.trackerId || '',
          farmerName: r.farmerName || 'Unassigned tracker',
          farmerCnic: r.farmerCnic || '',
          districtName: r.districtName || 'Unknown',
          fieldSeedingPoints: 0,
          estimatedFieldHours: r.fieldHours || 0,
          estimatedAcresWorked: r.acresWorked || 0,
          activeDaysCount: r.activeDays || 0,
          // work rate, acres per hour of field work
          avgSpeed: r.fieldHours > 0 ? Math.round((r.acresWorked / r.fieldHours) * 100) / 100 : 0,
          co2PreventedTons: Math.round(r.acresWorked * 3.21 * 10) / 10,
          confidenceScore: r.acresWorked > 0 ? Math.round(((r.verifiedAcres || 0) / r.acresWorked) * 100) : 0
        })));
      },
      error: (err) => {
        this.isLoadingTopPerformers.set(false);
        this.topPerformers.set([]);
        console.warn('Could not load top performers from live database', err);
      }
    });
  }

  setTimeframe(days: number) {
    this.selectedTimeframe.set(days);
    this.loadTopPerformers(days);
  }

  openFarmerJourney(farmer: TopPerformerFarmer) {
    this.dialog.open(FieldJourneyDialogComponent, {
      width: '100vw',
      maxWidth: '100vw',
      height: '100vh',
      panelClass: 'full-screen-journey-dialog',
      data: {
        imei: farmer.imei,
        farmerName: farmer.farmerName,
        cnic: farmer.farmerCnic,
        machineName: `${farmer.trackerId || farmer.imei} - Super Seeder (1,990 mm)`,
        district: farmer.districtName,
        // seeding sessions with field work v2, same as the Field Journey page
        source: 'seeding'
      }
    });
  }

  // Auto-refresh & Blinking pulse
  isLoadingStats = signal(true);
  isBlinking = signal(false);
  private refreshSub?: Subscription;

  // Live Deployed Machineries Telemetry Signals (dynamically loaded from database)
  deployedMachineries = signal(0);
  dicApprovedMachineries = signal(0);
  activeStateMachineries = signal(0);
  liveOnOperation = signal(0);
  inTransitMachineries = signal(0);
  standbyMachineries = signal(0);
  avgDailyOperatingSpeed = signal(0);
  realGpsAcres = signal<number | null>(null);
  gpsConfidence = signal<number | null>(null);

  totalTrackedMachineries = computed(() => {
    const sum = this.liveOnOperation() + this.inTransitMachineries() + this.standbyMachineries();
    return sum > 0 ? sum : this.activeStateMachineries();
  });

  liveOnOpPercent = computed(() => {
    const total = this.totalTrackedMachineries();
    return total > 0 ? Math.round((this.liveOnOperation() / total) * 1000) / 10 : 0;
  });

  inTransitPercent = computed(() => {
    const total = this.totalTrackedMachineries();
    return total > 0 ? Math.round((this.inTransitMachineries() / total) * 1000) / 10 : 0;
  });

  standbyPercent = computed(() => {
    const total = this.totalTrackedMachineries();
    return total > 0 ? Math.round((this.standbyMachineries() / total) * 1000) / 10 : 0;
  });

  activeStatePercent = computed(() => {
    const base = this.dicApprovedMachineries() > 0 ? this.dicApprovedMachineries() : this.totalTrackedMachineries();
    return base > 0 ? Math.round((this.activeStateMachineries() / base) * 1000) / 10 : 0;
  });

  // Core Analytics Stats
  totalBookings = signal(0);
  totalAcres = signal(0);
  totalHours = signal(0);
  activeAcres = signal(0);
  pendingRequests = signal(0);
  estimatedFees = signal(0);

  // Super Seeder Environmental Anti-Smog Metrics Signals
  smogCo2PreventedTons = signal(0);
  pm25PreventedKg = signal(0);
  stubbleMulchedTons = signal(0);
  ecologicalValuePkr = signal(0);

  // Interactive Calculator Signal
  calcInputAcres = 1;

  // World Bank Analytics: Hotspot Districts (dynamically loaded from database)
  hotspotDistricts = signal<HotspotDistrict[]>([]);

  // District-wise bookings report signals (image 2 template)
  // Filled from the live backend only (no built-in figures)
  districtBookings = signal<DistrictBookingItem[]>([]);

  maxDistrictBookings = computed(() => {
    const list = this.districtBookings();
    const maxVal = list.length > 0 ? Math.max(...list.map(d => d.bookings)) : 200;
    return Math.max(200, maxVal);
  });

  totalBookingsPlacedInDistricts = computed(() => {
    return this.totalDistrictBookings();
  });

  totalDistrictBookings = computed(() => this.totalBookings());

  /** Districts with at least one booking ('Other' = no district on record, not a district). */
  reachedDistrictsCount = computed(() => {
    return this.districtBookings().filter(d => d.bookings > 0 && (d.name || '').toLowerCase() !== 'other').length;
  });

  totalFarmersBooking = computed(() => this.totalBookings());
  uniqueMachinesBooked = signal(0);
  totalMachinesBooked = computed(() => this.uniqueMachinesBooked());
  totalAcresBooked = computed(() => Math.round(this.totalAcres()));
  medianBookingAcres = computed(() => {
    const b = this.totalBookings();
    return b > 0 ? Math.round((this.totalAcres() / b) * 10) / 10 : 0;
  });

  trendPoints = signal<{ x: number; y: number; val: string }[]>([]);

  trendLinePath = computed(() => {
    const pts = this.trendPoints();
    if (!pts || pts.length === 0) return '';
    return `M ${pts[0].x} ${pts[0].y} ` + pts.slice(1).map(p => `L ${p.x} ${p.y}`).join(' ');
  });

  trendAreaPath = computed(() => {
    const pts = this.trendPoints();
    if (!pts || pts.length === 0) return '';
    const line = `M ${pts[0].x} ${pts[0].y} ` + pts.slice(1).map(p => `L ${p.x} ${p.y}`).join(' ');
    return `${line} L ${pts[pts.length - 1].x} 165 L ${pts[0].x} 165 Z`;
  });

  ngOnInit() {
    // Loaded once when the page opens; reload the page for new figures. Auto refresh was removed
    // (2026-11-10): the 5 s stats poll per open tab filled the database connection pool.
    this.loadLiveCards();
    this.loadAppReach();
    this.loadDistrictQuota();
    this.loadOverallRealStats();
    this.loadTopPerformers(30);
  }

  loadLiveCards() {
    this.fieldWorkService.getDashboard().subscribe({
      next: d => this.liveCards.set(d),
      error: err => console.warn('Could not load live dashboard cards', err)
    });
  }

  loadDistrictQuota() {
    this.fieldWorkService.getDistrictQuota().subscribe({
      next: q => this.quota.set(q.rows.length > 0 ? q : null),
      error: err => console.warn('Could not load district quota', err)
    });
  }

  loadAppReach() {
    this.fieldWorkService.getAppReach().subscribe({
      next: r => {
        this.appReach.set(r.available ? r : null);
        this.appReachState.set(r.available ? 'ready' : 'hidden');
      },
      error: err => {
        console.warn('Could not load app reach stats', err);
        if (!this.appReach()) this.appReachState.set('hidden');
      }
    });
  }

  ngOnDestroy() {
    this.appReachSub?.unsubscribe();
    this.liveCardsSub?.unsubscribe();
    this.refreshSub?.unsubscribe();
  }

  startAutoRefresh() {
    this.refreshSub = interval(5000).subscribe(() => {
      this.refreshStatsSilently();
    });
  }

  refreshStatsSilently() {
    this.rentalService.getOverallRentalStats().subscribe({
      next: (stats) => {
        if (stats) {
          if (stats.totalBookings != null) this.totalBookings.set(stats.totalBookings);
          if (stats.totalAcres != null) this.totalAcres.set(stats.totalAcres);
          if (stats.totalHours != null) this.totalHours.set(stats.totalHours);
          if (stats.activeAcres != null) this.activeAcres.set(stats.activeAcres);
          if (stats.pendingRequests != null) this.pendingRequests.set(stats.pendingRequests);
          if (stats.estimatedFees != null) this.estimatedFees.set(stats.estimatedFees);
          if (stats.smogCo2PreventedTons != null) this.smogCo2PreventedTons.set(stats.smogCo2PreventedTons);
          if (stats.pm25PreventedKg != null) this.pm25PreventedKg.set(stats.pm25PreventedKg);
          if (stats.stubbleMulchedTons != null) this.stubbleMulchedTons.set(stats.stubbleMulchedTons);
          if (stats.ecologicalValuePkr != null) this.ecologicalValuePkr.set(stats.ecologicalValuePkr);

          if (stats.deployedMachineries != null) this.deployedMachineries.set(stats.deployedMachineries);
          if (stats.dicApprovedMachineries != null) this.dicApprovedMachineries.set(stats.dicApprovedMachineries);
          if (stats.activeStateMachineries != null) this.activeStateMachineries.set(stats.activeStateMachineries);
          if (stats.liveOnOperation != null) this.liveOnOperation.set(stats.liveOnOperation);
          if (stats.inTransitMachineries != null) this.inTransitMachineries.set(stats.inTransitMachineries);
          if (stats.standbyMachineries != null) this.standbyMachineries.set(stats.standbyMachineries);
          if (stats.avgDailyOperatingSpeed != null) this.avgDailyOperatingSpeed.set(stats.avgDailyOperatingSpeed);
          if (stats.uniqueMachinesBooked != null) this.uniqueMachinesBooked.set(stats.uniqueMachinesBooked);
          this.realGpsAcres.set(stats.realGpsAcres ?? null);
          this.gpsConfidence.set(stats.gpsConfidence ?? null);

          // Real District-wise bookings from live backend
          if (stats.districtBookings && stats.districtBookings.length > 0) {
            this.districtBookings.set(stats.districtBookings);
          }

          // Real Hotspot Districts from backend
          if (stats.hotspotDistricts && stats.hotspotDistricts.length > 0) {
            this.hotspotDistricts.set(stats.hotspotDistricts);
          }

          // Real Weekly Trajectory from backend
          if (stats.weeklyTrajectory && stats.weeklyTrajectory.length > 0) {
            const maxAcres = Math.max(...stats.weeklyTrajectory.map((w: any) => w.acres || 0), 100);
            const newPts = stats.weeklyTrajectory.map((w: any, idx: number) => {
              const x = 50 + (idx * 80);
              const ratio = Math.min(1, (w.acres || 0) / maxAcres);
              const y = Math.round(155 - (ratio * 115));
              return { x, y, val: w.val || ('W' + (idx + 1)) };
            });
            this.trendPoints.set(newPts);
          }

          // Trigger blinking glow effect for 900ms
          this.isBlinking.set(true);
          setTimeout(() => {
            this.isBlinking.set(false);
          }, 900);
        }
      },
      error: () => {
        // Silent catch for background polling
      }
    });
  }

  loadOverallRealStats() {
    this.isLoadingStats.set(true);
    this.rentalService.getOverallRentalStats().subscribe({
      next: (stats) => {
        this.isLoadingStats.set(false);
        if (stats) {
          if (stats.totalBookings != null) this.totalBookings.set(stats.totalBookings);
          if (stats.totalAcres != null) this.totalAcres.set(stats.totalAcres);
          if (stats.totalHours != null) this.totalHours.set(stats.totalHours);
          if (stats.activeAcres != null) this.activeAcres.set(stats.activeAcres);
          if (stats.pendingRequests != null) this.pendingRequests.set(stats.pendingRequests);
          if (stats.estimatedFees != null) this.estimatedFees.set(stats.estimatedFees);
          if (stats.smogCo2PreventedTons != null) this.smogCo2PreventedTons.set(stats.smogCo2PreventedTons);
          if (stats.pm25PreventedKg != null) this.pm25PreventedKg.set(stats.pm25PreventedKg);
          if (stats.stubbleMulchedTons != null) this.stubbleMulchedTons.set(stats.stubbleMulchedTons);
          if (stats.ecologicalValuePkr != null) this.ecologicalValuePkr.set(stats.ecologicalValuePkr);

          if (stats.deployedMachineries != null) this.deployedMachineries.set(stats.deployedMachineries);
          if (stats.dicApprovedMachineries != null) this.dicApprovedMachineries.set(stats.dicApprovedMachineries);
          if (stats.activeStateMachineries != null) this.activeStateMachineries.set(stats.activeStateMachineries);
          if (stats.liveOnOperation != null) this.liveOnOperation.set(stats.liveOnOperation);
          if (stats.inTransitMachineries != null) this.inTransitMachineries.set(stats.inTransitMachineries);
          if (stats.standbyMachineries != null) this.standbyMachineries.set(stats.standbyMachineries);
          if (stats.avgDailyOperatingSpeed != null) this.avgDailyOperatingSpeed.set(stats.avgDailyOperatingSpeed);
          if (stats.uniqueMachinesBooked != null) this.uniqueMachinesBooked.set(stats.uniqueMachinesBooked);
          this.realGpsAcres.set(stats.realGpsAcres ?? null);
          this.gpsConfidence.set(stats.gpsConfidence ?? null);

          // Real District-wise bookings from live backend
          if (stats.districtBookings && stats.districtBookings.length > 0) {
            this.districtBookings.set(stats.districtBookings);
          }

          // Real Hotspot Districts from backend
          if (stats.hotspotDistricts && stats.hotspotDistricts.length > 0) {
            this.hotspotDistricts.set(stats.hotspotDistricts);
          }

          // Real Weekly Trajectory from backend
          if (stats.weeklyTrajectory && stats.weeklyTrajectory.length > 0) {
            const maxAcres = Math.max(...stats.weeklyTrajectory.map((w: any) => w.acres || 0), 100);
            const newPts = stats.weeklyTrajectory.map((w: any, idx: number) => {
              const x = 50 + (idx * 80);
              const ratio = Math.min(1, (w.acres || 0) / maxAcres);
              const y = Math.round(155 - (ratio * 115));
              return { x, y, val: w.val || ('W' + (idx + 1)) };
            });
            this.trendPoints.set(newPts);
          }
        }
      },
      error: (err) => {
        this.isLoadingStats.set(false);
        console.warn('Dashboard stats fallback', err);
      }
    });
  }
}
