import { Component, OnInit, OnDestroy, signal, computed, inject } from '@angular/core';
import { HttpEventType } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormControl, FormGroup, Validators } from '@angular/forms';
import { MatDialog, MatDialogRef, MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { BookingPhotoDialogComponent, BookingPhotoDialogData } from './booking-photo-dialog.component';
import { TelemetryGraphsDialogComponent, TelemetryGraphsDialogData } from './telemetry-graphs-dialog.component';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import * as L from 'leaflet';
import 'leaflet-rotatedmarker';
import { TelemetryJourneyService, TelemetryRunSummary, TelemetryPoint, ActiveOperationDate } from '../../../../core/services/telemetry-journey.service';
import { SeedingService, SeedingSession, SeedingSessionDetail, SeedingTrackPoint } from '../../../../core/services/seeding.service';
import { FieldWorkService, FieldWorkSessionDetail, FieldWorkLineClass, FieldWorkVerdict } from '../../../../core/services/field-work.service';
import { FieldWorkV2PanelComponent, FIELD_WORK_COLORS } from './field-work-v2-panel.component';
import { SatellitePanelComponent } from './satellite-panel.component';
import { environment } from '@env/environment';

/** v2 has a figure for the session (otherwise the v1 figure is shown). */
function v2Usable(verdict: FieldWorkVerdict): boolean {
  return verdict !== 'NOT_VERIFIABLE' && verdict !== 'NO_DATA' && verdict !== 'ERROR';
}

/** Booking start / end photo placed on the timeline and the map. */
interface PhotoMarker {
  kind: 'START' | 'END';
  label: string;
  url: string | null;
  time: string;
  lat: number | null;
  lng: number | null;
  /** Point nearest in time to the photo. */
  index: number;
  /** Position on the timeline, 0–100. */
  pct: number;
  /** Distance between the photo location and the tracker at that moment. */
  distanceToTrackM: number | null;
}

export interface FieldJourneyDialogData {
  imei: string;
  farmerName?: string;
  cnic?: string;
  machineName?: string;
  district?: string;
  /** Tracker hardware, shown as header badges when known (iot_devices.device_model / battery_configuration). */
  deviceModel?: string;
  batteryConfiguration?: string;
  /**
   * Open this booking's session instead of the latest date (seeding source only). Used when the
   * Field Journey search matched a booking id. Ignored when the booking has no session on this
   * tracker; the dialog then opens as usual.
   */
  focusBookingId?: number | null;
  /**
   * The booking's own date(s), yyyy-MM-dd. When given, the date strip is cut down to these days
   * instead of every day the tracker worked - including when the booking has no session at all.
   */
  bookingDates?: string[] | null;
  /**
   * Show nothing but this booking's own runs. Used by the single-booking page: other bookings and
   * auto-detected runs on the same tracker are hidden, and none of them is ever selected.
   */
  restrictToBookingId?: number | null;
  /**
   * 'seeding': sessions and full raw logs from /api/v2/seeding (GNSS holds filled in and marked
   * as estimated). Default 'telemetry': the older /api/v2/telemetry runs.
   */
  source?: 'telemetry' | 'seeding';
}

/** Run shown in the selector; seeding sessions add their own fields. */
type JourneyRun = TelemetryRunSummary & {
  sessionId?: number;
  sessionName?: string;
  qualityGrade?: string | null;
  acresUpperBound?: number | null;
  rentalBookingId?: number | null;
  dataSource?: string;
  sessionSource?: string;
};

/** Point on the map; seeding points add measured/estimated and phase information. */
type JourneyPoint = TelemetryPoint & {
  estimated?: boolean;
  phase?: 'BEFORE' | 'SESSION' | 'AFTER';
  movement?: string | null;
  rawLat?: number;
  rawLng?: number;
  ignition?: number | null;
  accuracyM?: number | null;
  /** Accelerometer X/Y/Z parsed from the raw "(x, y, z)" text. */
  axisX?: number | null;
  axisY?: number | null;
  axisZ?: number | null;
  batteryLevel?: number | null;
  batteryVoltageMv?: number | null;
  externalVoltageMv?: number | null;
};

/** "(-1050, 30, -1000)" -> [-1050, 30, -1000]; null when missing or malformed. */
function parseAxis(axis: string | null | undefined): [number, number, number] | null {
  if (!axis) return null;
  const m = axis.match(/-?\d+(?:\.\d+)?/g);
  if (!m || m.length < 3) return null;
  return [Number(m[0]), Number(m[1]), Number(m[2])];
}

const MOVEMENT_TEXT: Record<string, string> = {
  START: 'First point',
  WORK: 'Moving at seeding speed (measured)',
  HOLD: 'GPS chip held the position (machine not moving)',
  RELEASE_CRAWL: 'GPS hold released after ~10 m of slow movement',
  RELEASE_STOP_THEN_CRAWL: 'Stopped, then GPS hold released after slow movement',
  RELEASE_STOP: 'Small position update after a stop (not movement)',
  RELEASE_ANOMALY: 'Jump too large for a GPS hold (not counted, flagged)',
  IDLE: 'Too slow or too fast for seeding (not counted)',
  TRANSIT: 'Road speed (not counted)',
  GAP: 'Data gap (not counted)',
  BREAK: 'Long data gap',
  GLITCH: 'GPS glitch (not counted)'
};

@Component({
  selector: 'app-field-journey-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FieldWorkV2PanelComponent,
    SatellitePanelComponent,
    FormsModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatSelectModule,
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatProgressSpinnerModule
  ],
  providers: [DatePipe, DecimalPipe],
  template: `
    <div class="field-journey-root">
      
      <!-- Executive Top Bar: Anti-Smog & World Bank Intelligence -->
      <header class="executive-topbar">
        <div class="brand-cluster">
          <div class="logo-shield">
            <mat-icon class="shield-icon">radar</mat-icon>
            <span class="live-dot"></span>
          </div>
          <div>
            <div class="title-meta-row">
              <span class="badge-world-bank">WORLD BANK PCAP (DLI-1 & DLI-2)</span>
              <span class="badge-seeder">SUPER SEEDER (1,990 mm WIDTH)</span>
              <span class="badge-imei mono">IMEI: {{ data.imei }}</span>
              <span class="badge-imei mono" *ngIf="data.deviceModel">MODEL: {{ data.deviceModel }}</span>
              <span class="badge-imei mono" *ngIf="data.batteryConfiguration">BATTERY: {{ data.batteryConfiguration }}</span>
            </div>
            <h1 class="topbar-title">Super Seeder Field Operation & Journey Detection Engine</h1>
          </div>
        </div>

        <div class="topbar-actions">
          <div class="stat-mini-pill" *ngIf="currentRun()" [title]="headerAcresTitle()">
            <span class="val">{{ headerAcres() | number:'1.2-2' }} <small>Ac</small></span>
            <span class="lbl">Field Seeding</span>
          </div>
          <div class="stat-mini-pill emerald" *ngIf="currentRun()">
            <span class="val">{{ headerAcres() * 3.21 | number:'1.1-1' }} <small>T</small></span>
            <span class="lbl">CO₂ Mitigated</span>
          </div>
          <div class="stat-mini-pill purple" *ngIf="currentRun() && !isSeeding">
            <span class="val">{{ currentRun()?.overallConfidence }}%</span>
            <span class="lbl">Verified Compliance</span>
          </div>
          <div class="stat-mini-pill purple" *ngIf="currentRun() && isSeeding"
               [title]="'A: ≤10% of distance estimated, no anomalies · B: ≤35% estimated · C: needs review (always C for operator device data)'">
            <span class="val">{{ currentRun()?.qualityGrade || '—' }}</span>
            <span class="lbl">Data Quality</span>
          </div>
          <button mat-icon-button class="close-dialog-btn" (click)="closeDialog()" title="Close Journey Viewer">
            <mat-icon>close</mat-icon>
          </button>
        </div>
      </header>

      <!-- Timeline Filter Toolbar with Dynamic Operating Dates -->
      <div class="timeline-filter-toolbar">
        
        <!-- Dynamic Auto-Detected Operating Dates (When Available) -->
        <div class="active-dates-group" *ngIf="activeDates().length > 0">
          <span class="ad-label">
            <mat-icon>event_available</mat-icon>
            {{ datesAreBookingOnly() ? 'Booking Operation Dates:' : 'Detected Operation Dates:' }}
          </span>
          <div class="ad-chips-row">
            <button 
              *ngFor="let d of activeDates().slice(0, 6)" 
              class="ad-chip" 
              [class.active]="selectedActiveDate() === d.date"
              (click)="selectActiveDate(d.date)"
              [title]="d.pointsCount ? d.pointsCount + ' verified GPS points on ' + d.date : d.date">
              <mat-icon class="ad-chip-icon">agriculture</mat-icon>
              <span class="ad-date">{{ d.date | date:'dd MMM yyyy':'+0500' }}</span>
              <span class="ad-pts" *ngIf="d.pointsCount">{{ d.pointsCount }} pts</span>
            </button>
          </div>
        </div>

        <div class="timeline-presets" *ngIf="!isSingleBooking && !datesAreBookingOnly()">
          <span class="tf-label"><mat-icon>date_range</mat-icon> Range:</span>
          <button class="tf-btn" [class.active]="activeTimeline() === 'today' && !selectedActiveDate()" (click)="setTimeline('today')">Today</button>
          <button class="tf-btn" [class.active]="activeTimeline() === '3days' && !selectedActiveDate()" (click)="setTimeline('3days')">Last 3 Days</button>
          <button class="tf-btn" [class.active]="activeTimeline() === 'week' && !selectedActiveDate()" (click)="setTimeline('week')">Last Week</button>
          <button class="tf-btn" [class.active]="activeTimeline() === '2weeks' && !selectedActiveDate()" (click)="setTimeline('2weeks')">Last 2 Weeks</button>
          <button class="tf-btn" [class.active]="activeTimeline() === 'custom' && !selectedActiveDate()" (click)="toggleCustomRange()">Custom</button>
        </div>

        <!-- Custom Date Range Form with 14-Day Validation -->
        <div class="custom-range-form" *ngIf="showCustomRange() && !isSingleBooking && !datesAreBookingOnly()">
          <mat-form-field appearance="outline" class="date-field">
            <mat-label>Start Date</mat-label>
            <input matInput [matDatepicker]="startPicker" [formControl]="startDateCtrl">
            <mat-datepicker-toggle matIconSuffix [for]="startPicker"></mat-datepicker-toggle>
            <mat-datepicker #startPicker></mat-datepicker>
          </mat-form-field>

          <mat-form-field appearance="outline" class="date-field">
            <mat-label>End Date</mat-label>
            <input matInput [matDatepicker]="endPicker" [formControl]="endDateCtrl">
            <mat-datepicker-toggle matIconSuffix [for]="endPicker"></mat-datepicker-toggle>
            <mat-datepicker #endPicker></mat-datepicker>
          </mat-form-field>

          <button mat-flat-button color="primary" class="apply-btn" (click)="applyCustomRange()">Apply</button>
        </div>

        <div class="range-warning-badge" *ngIf="rangeValidationError()">
          <mat-icon>warning</mat-icon>
          <span>{{ rangeValidationError() }}</span>
        </div>

        <div class="toolbar-spacer"></div>

        <!-- Activity Location Badge in Timeline toolbar -->
        <div class="toolbar-location-badge" *ngIf="locationDisplay()">
          <mat-icon class="loc-pin-icon">location_on</mat-icon>
          <div class="loc-text-wrap">
            <span class="loc-dist-tag">{{ locationDistrict() || data.district || 'Punjab' }}</span>
            <span class="loc-sep" *ngIf="locationVillage()">•</span>
            <span class="loc-vill-tag" *ngIf="locationVillage()">{{ locationVillage() }}</span>
          </div>
        </div>

        <!-- Map Layer & Swath Toggles moved inside Timeline toolbar -->
        <div class="map-controls-group">
          <!-- Opens every tracker signal as its own graph -->
          <button class="graphs-btn" (click)="openGraphs()" [disabled]="currentPoints().length === 0"
                  title="Open a graph for each tracker signal (speed, vibration, tilt, satellites, power...)">
            <mat-icon>monitoring</mat-icon>
            <span>Signal Graphs</span>
          </button>

          <button class="map-ctrl-btn" *ngIf="isSeeding" [class.active]="fieldWorkOverlay()" (click)="toggleFieldWorkOverlay()"
                  title="Field work v2: only passes lying side by side count as seeding">
            <mat-icon>{{ fieldWorkOverlay() ? 'grid_on' : 'grid_off' }}</mat-icon>
            <span>Field Work v2</span>
          </button>

          <button class="map-ctrl-btn" [class.active]="showSwathPolygons()" (click)="toggleSwath()">
            <mat-icon>{{ showSwathPolygons() ? 'layers' : 'layers_clear' }}</mat-icon>
            <span>1990mm Swaths</span>
          </button>

          <button class="map-ctrl-btn" (click)="toggleBaseMap()">
            <mat-icon>{{ isSatellite() ? 'map' : 'satellite_alt' }}</mat-icon>
            <span>{{ isSatellite() ? 'Map View' : 'Satellite' }}</span>
          </button>
        </div>
      </div>

      <!-- Main Workspace: Split HUD (Left Intelligence & Control Panel, Right Map Viewport) -->
      <div class="workspace-grid" [class.sidebar-collapsed]="sidebarCollapsed()">
        
        <!-- LEFT INTELLIGENCE & CONTROL PANEL -->
        <aside class="intelligence-sidebar">

          <!-- Collapsed: slim rail; click anywhere to open the panel again -->
          <button class="sidebar-rail" *ngIf="sidebarCollapsed()" (click)="toggleSidebar()" title="Show the details panel">
            <mat-icon class="rail-open">keyboard_double_arrow_right</mat-icon>
            <span class="rail-label">Session details</span>
            <span class="rail-stat" *ngIf="currentRun()">
              <mat-icon>grass</mat-icon>
              {{ headerAcres() | number:'1.1-2' }}<small>Ac</small>
            </span>
            <span class="rail-stat grade" *ngIf="isSeeding && currentRun()?.qualityGrade">{{ currentRun()?.qualityGrade }}</span>
          </button>

          <ng-container *ngIf="!sidebarCollapsed()">
          <!-- Panel header: fold sections or hide the whole panel -->
          <div class="sidebar-topbar">
            <span class="stb-title"><mat-icon>dashboard</mat-icon> Session details</span>
            <button class="stb-btn" (click)="setAllSections(!allSectionsCollapsed())"
                    [title]="allSectionsCollapsed() ? 'Open every section' : 'Fold every section to its title'">
              <mat-icon>{{ allSectionsCollapsed() ? 'unfold_more' : 'unfold_less' }}</mat-icon>
              {{ allSectionsCollapsed() ? 'Expand all' : 'Collapse all' }}
            </button>
            <button class="stb-btn hide" (click)="toggleSidebar()" title="Hide the panel (more room for the map)">
              <mat-icon>keyboard_double_arrow_left</mat-icon> Hide
            </button>
          </div>

          <!-- Error state. Loading is shown once, by the overlay across the map. -->
          <div class="error-state-card" *ngIf="errorMessage()">
            <mat-icon>error_outline</mat-icon>
            <span>{{ errorMessage() }}</span>
          </div>

          <!-- Run Selector & Machine Meta -->
          <div class="panel-section run-selector-box" [class.collapsed]="isSectionCollapsed('run')" *ngIf="!isLoadingRuns() && availableRuns().length > 0">
            <div class="section-hdr" (click)="toggleSection('run')" [title]="isSectionCollapsed('run') ? 'Show this section' : 'Fold this section'">
              <mat-icon class="sec-chev">expand_more</mat-icon>
              <mat-icon>agriculture</mat-icon>
              <span>Selected Detected Operation</span>
              <span class="runs-count-pill">{{ availableRuns().length }} Runs Detected</span>
            </div>
            
            <div class="select-wrapper">
              <select class="custom-select" [ngModel]="selectedRunId()" (ngModelChange)="onSelectRun($event)">
                <ng-container *ngIf="!isSeeding">
                  <option *ngFor="let run of availableRuns()" [value]="run.id">
                    {{ run.id }} — {{ run.district }}: {{ run.locationName }} ({{ run.fieldAcresWorked }} Ac) - {{ run.date }}
                  </option>
                </ng-container>
                <ng-container *ngIf="isSeeding">
                  <option *ngFor="let run of availableRuns()" [value]="run.id">
                    {{ run.sessionName }} — {{ run.startTime | date:'dd MMM, h:mm a' }} to {{ run.endTime | date:'h:mm a' }}
                    ({{ runAcresText(run) }})
                    · {{ run.rentalBookingId ? 'Booking #' + run.rentalBookingId : 'Auto-detected (no booking)' }}{{ run.dataSource === 'APP' ? ' · operator device' : '' }}
                  </option>
                </ng-container>
              </select>
            </div>

            <div class="machine-details-grid" *ngIf="currentRun()">
              <div class="meta-item" *ngIf="isSeeding">
                <span class="k">Booking:</span>
                <span class="v" [class.highlight]="!!currentRun()!.rentalBookingId" [class.auto-detected]="!currentRun()!.rentalBookingId">
                  {{ currentRun()!.rentalBookingId
                      ? 'Booking #' + currentRun()!.rentalBookingId
                      : 'Auto-detected — no booking' }}
                </span>
              </div>
              <div class="meta-item">
                <span class="k">Super Seeder:</span>
                <span class="v highlight">{{ currentRun()!.machineName }}</span>
              </div>
              <div class="meta-item">
                <span class="k">Working Width:</span>
                <span class="v">{{ currentRun()!.workingWidthMm }} mm ({{ currentRun()!.workingWidthM }} m)</span>
              </div>
              <div class="meta-item">
                <span class="k">Operator:</span>
                <span class="v">{{ data.farmerName || currentRun()!.operatorName }}</span>
              </div>
              <div class="meta-item">
                <span class="k">Operation Date:</span>
                <span class="v">{{ currentRun()!.date }}</span>
              </div>
              <div class="meta-item">
                <span class="k">District:</span>
                <span class="v highlight">{{ locationDistrict() || data.district || currentRun()!.district || 'Punjab' }}</span>
              </div>
              <div class="meta-item" *ngIf="locationVillage()">
                <span class="k">Village / Mauza:</span>
                <span class="v highlight">{{ locationVillage() }}</span>
              </div>
            </div>
          </div>

          <!-- 4 Multi-Signal State Breakdown & Confidence Gauges -->
          <div class="panel-section classification-summary-box" [class.collapsed]="isSectionCollapsed('states')" *ngIf="currentRun() && currentPoints().length > 0">
            <div class="section-hdr" (click)="toggleSection('states')" [title]="isSectionCollapsed('states') ? 'Show this section' : 'Fold this section'">
              <mat-icon class="sec-chev">expand_more</mat-icon>
              <mat-icon>hub</mat-icon>
              <span>Multi-Signal Classification States</span>
              <span class="state-count-total">{{ currentPoints().length }} Points</span>
            </div>

            <!-- 4 State Distribution Bars -->
            <div class="state-pill-grid">
              <div class="state-pill field" [class.active]="filterState() === 'FIELD'" (click)="setFilterState('FIELD')">
                <div class="sp-hdr">
                  <span class="sp-dot"></span>
                  <span class="sp-name">FIELD</span>
                  <span class="sp-pct">{{ getPercent('field') }}%</span>
                </div>
                <div class="sp-sub">{{ currentRun()!.stateCounts.field || 0 }} pts • {{ headerAcres() | number:'1.2-2' }} Ac</div>
              </div>

              <div class="state-pill road" [class.active]="filterState() === 'ROAD'" (click)="setFilterState('ROAD')">
                <div class="sp-hdr">
                  <span class="sp-dot"></span>
                  <span class="sp-name">ROAD</span>
                  <span class="sp-pct">{{ getPercent('road') }}%</span>
                </div>
                <div class="sp-sub">{{ currentRun()!.stateCounts.road || 0 }} pts • Transit</div>
              </div>

              <div class="state-pill stopped" [class.active]="filterState() === 'STOPPED'" (click)="setFilterState('STOPPED')">
                <div class="sp-hdr">
                  <span class="sp-dot"></span>
                  <span class="sp-name">STOPPED</span>
                  <span class="sp-pct">{{ getPercent('stopped') }}%</span>
                </div>
                <div class="sp-sub">{{ currentRun()!.stateCounts.stopped || 0 }} pts • Yard/Idle</div>
              </div>

              <div class="state-pill unknown" [class.active]="filterState() === 'UNKNOWN'" (click)="setFilterState('UNKNOWN')">
                <div class="sp-hdr">
                  <span class="sp-dot"></span>
                  <span class="sp-name">UNKNOWN</span>
                  <span class="sp-pct">{{ getPercent('unknown') }}%</span>
                </div>
                <div class="sp-sub">{{ currentRun()!.stateCounts.unknown || 0 }} pts • Ambiguous</div>
              </div>
            </div>
            
            <div class="filter-reset-row" *ngIf="filterState() !== 'ALL'">
              <span>Filtered by <strong>{{ filterState() }}</strong></span>
              <button class="reset-btn" (click)="setFilterState('ALL')">Show All</button>
            </div>
          </div>

          <!-- Field work v2: side-by-side pass detection (separate API; v1 figures unchanged) -->
          <div class="panel-section fieldwork-box" [class.collapsed]="isSectionCollapsed('fieldwork')" *ngIf="isSeeding && selectedRunId()">
            <div class="section-hdr" (click)="toggleSection('fieldwork')" [title]="isSectionCollapsed('fieldwork') ? 'Show this section' : 'Fold this section'">
              <mat-icon class="sec-chev">expand_more</mat-icon>
              <mat-icon>grid_on</mat-icon>
              <span>Field Work v2</span>
              <span class="pt-seq" *ngIf="fieldWork() as fw">{{ (fw.analysis.verifiedAcres + fw.analysis.probableAcres) | number:'1.2-2' }} Ac</span>
            </div>
            <app-field-work-v2-panel
              [detail]="fieldWork()"
              [loading]="fieldWorkLoading()"
              [error]="fieldWorkError()"
              [overlayOn]="fieldWorkOverlay()"
              (toggleOverlay)="toggleFieldWorkOverlay()"
              (focusField)="focusFieldWork($event)"
              (retry)="retryFieldWork()">
            </app-field-work-v2-panel>
          </div>

          <!-- Satellite proof: only runs linked to a booking -->
          <div class="panel-section satellite-box" [class.collapsed]="isSectionCollapsed('satellite')"
               *ngIf="isSeeding && currentRun()?.rentalBookingId">
            <div class="section-hdr" (click)="toggleSection('satellite')" [title]="isSectionCollapsed('satellite') ? 'Show this section' : 'Fold this section'">
              <mat-icon class="sec-chev">expand_more</mat-icon>
              <mat-icon>satellite_alt</mat-icon>
              <span>Satellite Proof</span>
              <span class="pt-seq">BOOKING-{{ currentRun()?.rentalBookingId }}</span>
            </div>
            <app-satellite-panel [bookingId]="currentRun()?.rentalBookingId ?? null"></app-satellite-panel>
          </div>

          <!-- Current GPS Point Fusion Signals (7 Signals!) -->
          <div class="panel-section point-inspector-box" [class.collapsed]="isSectionCollapsed('signals')" *ngIf="activePoint()">
            <div class="section-hdr" (click)="toggleSection('signals')" [title]="isSectionCollapsed('signals') ? 'Show this section' : 'Fold this section'">
              <mat-icon class="sec-chev">expand_more</mat-icon>
              <mat-icon>sensors</mat-icon>
              <span>Current GPS Point Fusion Signals</span>
              <span class="pt-seq">#{{ (activePoint()?.index || 0) + 1 }} / {{ currentPoints().length }}</span>
            </div>

            <ng-container *ngIf="!isSeeding">
            <!-- Instant State & Confidence -->
            <div class="point-classification-badge" [ngClass]="(activePoint()?.state || 'FIELD').toLowerCase()">
              <div class="badge-left">
                <mat-icon *ngIf="activePoint()?.state === 'FIELD'">grass</mat-icon>
                <mat-icon *ngIf="activePoint()?.state === 'ROAD'">directions_car</mat-icon>
                <mat-icon *ngIf="activePoint()?.state === 'STOPPED'">pause_circle</mat-icon>
                <mat-icon *ngIf="activePoint()?.state === 'UNKNOWN'">help_outline</mat-icon>
                <div>
                  <div class="state-title">{{ activePoint()?.state }} WORK DETECTED</div>
                  <div class="state-sub">{{ activePoint()?.pattern }}</div>
                </div>
              </div>
              <div class="badge-right">
                <span class="cf-num">{{ activePoint()?.confidence | number:'1.0-0' }}%</span>
                <span class="cf-lbl">Confidence</span>
              </div>
            </div>

            <!-- Signal 1: Road Proximity -->
            <div class="signal-row">
              <div class="sig-header">
                <span class="sig-title">
                  <mat-icon class="sig-icon">alt_route</mat-icon>
                  Signal 1 — Road Proximity (Google Roads)
                </span>
                <span class="sig-val">{{ activePoint()?.distanceToRoad }} m</span>
              </div>
              <div class="sig-bar-track">
                <div class="sig-bar-fill road-prox" [style.width.%]="getRoadProximityBar(activePoint()?.distanceToRoad)"></div>
              </div>
              <div class="sig-caption">
                {{ (activePoint()?.distanceToRoad || 0) > 50 ? 'Far from road (> 50m) → Field Likelihood' : 'Close to road (≤ 50m) → Road/Transit' }}
              </div>
            </div>

            <!-- Signal 2: Land Cover / Crop Probability -->
            <div class="signal-row">
              <div class="sig-header">
                <span class="sig-title">
                  <mat-icon class="sig-icon">satellite_alt</mat-icon>
                  Signal 2 — Satellite Crop Probability
                </span>
                <span class="sig-val">{{ (activePoint()?.cropProbability || 0) * 100 | number:'1.0-0' }}%</span>
              </div>
              <div class="sig-bar-track">
                <div class="sig-bar-fill crop-prob" [style.width.%]="(activePoint()?.cropProbability || 0) * 100"></div>
              </div>
              <div class="sig-caption">
                Sentinel-2 NDVI & Paddy/Wheat land cover index
              </div>
            </div>

            <!-- Signal 3: Machine Speed -->
            <div class="signal-row">
              <div class="sig-header">
                <span class="sig-title">
                  <mat-icon class="sig-icon">speed</mat-icon>
                  Signal 3 — Seeder Operating Speed
                </span>
                <span class="sig-val">{{ activePoint()?.speed | number:'1.1-1' }} km/h</span>
              </div>
              <div class="sig-bar-track">
                <div class="sig-bar-fill speed-bar" [style.width.%]="getSpeedBar(activePoint()?.speed || 0)"></div>
              </div>
              <div class="sig-caption">
                Optimal Super Seeder Seeding Band: 3.0 – 6.0 km/h
              </div>
            </div>

            <!-- Signal 4: Parallel Passes & Swath Heading -->
            <div class="signal-row">
              <div class="sig-header">
                <span class="sig-title">
                  <mat-icon class="sig-icon">sync_alt</mat-icon>
                  Signal 4 — Parallel Passes & Swath
                </span>
                <span class="sig-val">{{ activePoint()?.heading | number:'1.0-0' }}° ({{ activePoint()?.isParallelPass ? '1.99m Swath' : 'Linear' }})</span>
              </div>
              <div class="sig-bar-track">
                <div class="sig-bar-fill pattern-bar" [style.width.%]="activePoint()?.isParallelPass ? 95 : 20"></div>
              </div>
              <div class="sig-caption">
                {{ activePoint()?.isParallelPass ? 'Consecutive parallel tracks matching 1990 mm implement' : 'Standard trajectory without parallel swaths' }}
              </div>
            </div>

            <!-- Signal 5: Altitude & Elevation -->
            <div class="signal-row">
              <div class="sig-header">
                <span class="sig-title">
                  <mat-icon class="sig-icon">filter_hdr</mat-icon>
                  Signal 5 — Altitude & Elevation
                </span>
                <span class="sig-val">{{ (activePoint()?.altitude || 214) | number:'1.0-0' }} m</span>
              </div>
              <div class="sig-bar-track">
                <div class="sig-bar-fill alt-bar" [style.width.%]="Math.min(100, Math.max(10, (((activePoint()?.altitude || 214)) / 400) * 100))"></div>
              </div>
              <div class="sig-caption">
                Topographical Elevation above Sea Level (ASL)
              </div>
            </div>

            <!-- Signal 6: GPS Satellites & Fix Quality -->
            <div class="signal-row">
              <div class="sig-header">
                <span class="sig-title">
                  <mat-icon class="sig-icon">satellite_alt</mat-icon>
                  Signal 6 — GPS Satellites & Fix Quality
                </span>
                <span class="sig-val">{{ activePoint()?.satellites || 14 }} Satellites (3D Fix)</span>
              </div>
              <div class="sig-bar-track">
                <div class="sig-bar-fill sat-bar" [style.width.%]="Math.min(100, (((activePoint()?.satellites || 14)) / 24) * 100)"></div>
              </div>
              <div class="sig-caption">
                Multi-Constellation GNSS Lock & Dilution of Precision
              </div>
            </div>

            <!-- Signal 7: Machine Angle & Orientation -->
            <div class="signal-row">
              <div class="sig-header">
                <span class="sig-title">
                  <mat-icon class="sig-icon">explore</mat-icon>
                  Signal 7 — Machine Angle & Heading
                </span>
                <span class="sig-val">{{ (activePoint()?.heading || 0) | number:'1.0-0' }}° {{ getCompassBearing(activePoint()?.heading || 0) }}</span>
              </div>
              <div class="sig-bar-track">
                <div class="sig-bar-fill angle-bar" [style.width.%]="(((activePoint()?.heading || 0) % 360) / 360) * 100"></div>
              </div>
              <div class="sig-caption">
                Continuous IoT Gyroscope & Compass Bearing
              </div>
            </div>
            </ng-container>

            <!-- Seeding source: only real, recorded signals -->
            <ng-container *ngIf="isSeeding">
              <div class="point-classification-badge" [ngClass]="(activePoint()?.state || 'FIELD').toLowerCase()">
                <div class="badge-left">
                  <mat-icon *ngIf="activePoint()?.state === 'FIELD'">grass</mat-icon>
                  <mat-icon *ngIf="activePoint()?.state === 'ROAD'">directions_car</mat-icon>
                  <mat-icon *ngIf="activePoint()?.state === 'STOPPED'">pause_circle</mat-icon>
                  <mat-icon *ngIf="activePoint()?.state === 'UNKNOWN'">help_outline</mat-icon>
                  <div>
                    <div class="state-title">{{ activePoint()?.state === 'FIELD' ? 'SEEDING' : activePoint()?.state }}</div>
                    <div class="state-sub">{{ activePoint()?.pattern }}</div>
                  </div>
                </div>
                <div class="badge-right">
                  <span class="cf-num">{{ activePoint()?.estimated ? 'EST.' : 'GPS' }}</span>
                  <span class="cf-lbl">{{ activePoint()?.estimated ? 'Estimated' : 'Measured' }}</span>
                </div>
              </div>

              <!-- Position source -->
              <div class="signal-row">
                <div class="sig-header">
                  <span class="sig-title">
                    <mat-icon class="sig-icon">gps_fixed</mat-icon>
                    Position Source
                  </span>
                  <span class="sig-val">{{ activePoint()?.estimated ? 'Estimated (GPS hold)' : 'Measured GPS' }}</span>
                </div>
                <div class="sig-caption" *ngIf="activePoint()?.estimated">
                  The GPS chip repeated {{ activePoint()?.rawLat | number:'1.6-6' }}, {{ activePoint()?.rawLng | number:'1.6-6' }}
                  while the machine crawled below ~3 km/h; this point is placed on the line to where the chip released the hold.
                  Acres count only the straight-line minimum.
                </div>
                <div class="sig-caption" *ngIf="!activePoint()?.estimated">
                  Position exactly as recorded by the tracker.
                </div>
              </div>

              <!-- Session phase -->
              <div class="signal-row">
                <div class="sig-header">
                  <span class="sig-title">
                    <mat-icon class="sig-icon">timeline</mat-icon>
                    Session Phase
                  </span>
                  <span class="sig-val">
                    {{ activePoint()?.phase === 'BEFORE' ? 'Approach' : activePoint()?.phase === 'AFTER' ? 'Departure' : 'Seeding session' }}
                  </span>
                </div>
                <div class="sig-caption">
                  {{ activePoint()?.phase === 'SESSION'
                      ? 'Inside the session: seeding-speed distance counts toward acres.'
                      : 'Shown for context (30 min before / 10 min after); never counted.' }}
                </div>
              </div>

              <!-- Speed -->
              <div class="signal-row">
                <div class="sig-header">
                  <span class="sig-title">
                    <mat-icon class="sig-icon">speed</mat-icon>
                    Recorded Speed
                  </span>
                  <span class="sig-val">{{ activePoint()?.speed | number:'1.1-1' }} km/h</span>
                </div>
                <div class="sig-bar-track">
                  <div class="sig-bar-fill speed-bar" [style.width.%]="getSpeedBar(activePoint()?.speed || 0)"></div>
                </div>
                <div class="sig-caption">
                  {{ activePoint()?.estimated ? 'Chip reports 0 km/h during a hold.' : 'Counted as seeding between 1 and 9 km/h; above 12 km/h is road travel.' }}
                </div>
              </div>

              <!-- Movement class -->
              <div class="signal-row">
                <div class="sig-header">
                  <span class="sig-title">
                    <mat-icon class="sig-icon">route</mat-icon>
                    Movement
                  </span>
                  <span class="sig-val">{{ activePoint()?.movement || '—' }}</span>
                </div>
              </div>

              <!-- Ignition -->
              <div class="signal-row">
                <div class="sig-header">
                  <span class="sig-title">
                    <mat-icon class="sig-icon">power_settings_new</mat-icon>
                    Ignition
                  </span>
                  <span class="sig-val">
                    {{ activePoint()?.ignition === 1 ? 'ON' : activePoint()?.ignition === 0 ? 'OFF' : '—' }}
                  </span>
                </div>
              </div>

              <!-- Satellites -->
              <div class="signal-row">
                <div class="sig-header">
                  <span class="sig-title">
                    <mat-icon class="sig-icon">satellite_alt</mat-icon>
                    GPS Satellites
                  </span>
                  <span class="sig-val">{{ activePoint()?.satellites || '—' }}</span>
                </div>
                <div class="sig-bar-track">
                  <div class="sig-bar-fill sat-bar" [style.width.%]="Math.min(100, ((activePoint()?.satellites || 0) / 24) * 100)"></div>
                </div>
              </div>

              <!-- Heading -->
              <div class="signal-row">
                <div class="sig-header">
                  <span class="sig-title">
                    <mat-icon class="sig-icon">explore</mat-icon>
                    Heading
                  </span>
                  <span class="sig-val">{{ (activePoint()?.heading || 0) | number:'1.0-0' }}° {{ getCompassBearing(activePoint()?.heading || 0) }}</span>
                </div>
              </div>

              <!-- Session evidence summary -->
              <div class="signal-row" *ngIf="seedingDetail()?.metrics as m">
                <div class="sig-header">
                  <span class="sig-title">
                    <mat-icon class="sig-icon">fact_check</mat-icon>
                    Session Evidence
                  </span>
                  <span class="sig-val">{{ m.dataSource === 'APP' ? 'Phone data' : 'Tracker data' }}</span>
                </div>
                <div class="sig-caption">
                  Measured {{ m.measuredDistanceM | number:'1.0-0' }} m + estimated {{ m.reconstructedDistanceMinM | number:'1.0-0' }} m
                  (max {{ m.reconstructedDistanceMaxM | number:'1.0-0' }} m) = {{ m.acresMin | number:'1.2-2' }} Ac
                  (upper bound {{ m.acresMax | number:'1.2-2' }} Ac) · {{ estimatedCount() }} of {{ currentPoints().length }} points estimated
                  · {{ seedingDetail()?.excludedRows || 0 }} duplicate/no-fix rows not drawn.
                  <span *ngIf="m.note"><br>{{ m.note }}</span>
                  <span *ngIf="seedingDetail()?.evidenceWarning"><br><strong>{{ seedingDetail()?.evidenceWarning }}</strong></span>
                </div>
              </div>
            </ng-container>

          </div>

          </ng-container>
        </aside>

        <!-- RIGHT MAP VIEWPORT -->
        <main class="map-viewport">

          
          <!-- Top HUD Overlay inside Map (Clean telemetry metrics without overlapping buttons) -->
          <div class="map-hud-overlay">
            <div class="hud-item location-hud" *ngIf="locationDisplay()">
              <mat-icon>location_on</mat-icon>
              <div class="hud-loc-wrap">
                <span class="hud-loc-dist">{{ locationDistrict() || data.district || 'Punjab' }}</span>
                <span class="hud-loc-sep" *ngIf="locationVillage()">•</span>
                <span class="hud-loc-vill" *ngIf="locationVillage()">{{ locationVillage() }}</span>
              </div>
            </div>

            <div class="hud-item state-hud" [ngClass]="(activePoint()?.state || 'FIELD').toLowerCase()">
              <span class="hud-dot"></span>
              <span>{{ activePoint()?.state || 'IDLE' }} ({{ activePoint()?.speed | number:'1.0-1' }} km/h)</span>
            </div>

            <div class="hud-item" *ngIf="activePoint()">
              <mat-icon>place</mat-icon>
              <span>{{ activePoint()?.lat | number:'1.5-5' }}, {{ activePoint()?.lng | number:'1.5-5' }}{{ activePoint()?.estimated ? ' (est.)' : '' }}</span>
            </div>

            <div class="hud-item">
              <mat-icon>crop_free</mat-icon>
              <span>Swath: 1,990 mm</span>
            </div>
          </div>

          <!-- Leaflet Map Canvas -->
          <div id="field-journey-map-dialog" class="map-canvas"></div>

          <!-- Telematics loading overlay: shows the real phases of the load -->
          <div class="telematics-loader" *ngIf="loaderVisible()">
            <div class="tl-card">
              <div class="tl-radar">
                <span class="ring r1"></span>
                <span class="ring r2"></span>
                <span class="ring r3"></span>
                <span class="sweep"></span>
                <span class="core">🚜</span>
              </div>

              <div class="tl-title">Fetching data</div>
              <div class="tl-sub">
                {{ data.machineName || 'Super Seeder' }} · IMEI {{ data.imei }}
              </div>

              <!-- What the wait is actually spent on: size of the GPS log download, then the
                   point count. Shown on the single-booking page, where the step list is hidden. -->
              <div class="tl-live" *ngIf="isSingleBooking && (downloadedBytes() > 0 || loadedPointCount() != null)">
                <span class="tl-live-item" *ngIf="downloadedBytes() > 0">
                  <mat-icon>satellite_alt</mat-icon>
                  {{ formatBytes(downloadedBytes()) }}{{ totalBytes() ? ' / ' + formatBytes(totalBytes()!) : '' }}
                </span>
                <span class="tl-live-item" *ngIf="loadedPointCount() != null">
                  <mat-icon>timeline</mat-icon>
                  {{ loadedPointCount() | number }} points
                </span>
              </div>

              <ul class="tl-steps" *ngIf="!isSingleBooking">
                <li *ngFor="let s of loadSteps" [ngClass]="stepState(s.key)">
                  <span class="st-icon">
                    <mat-icon *ngIf="stepState(s.key) === 'done'">check_circle</mat-icon>
                    <mat-icon *ngIf="stepState(s.key) !== 'done'">{{ s.icon }}</mat-icon>
                  </span>
                  <span class="st-label">{{ s.label }}</span>
                  <span class="st-meta" *ngIf="s.key === 'download' && stepState('download') !== 'todo' && downloadedBytes() > 0">
                    {{ formatBytes(downloadedBytes()) }}{{ totalBytes() ? ' / ' + formatBytes(totalBytes()!) : '' }}
                  </span>
                  <span class="st-meta" *ngIf="s.key === 'process' && loadedPointCount() != null">
                    {{ loadedPointCount() | number }} points
                  </span>
                </li>
              </ul>

              <div class="tl-bar" [class.indeterminate]="!(loadPhase() === 'download' && downloadPct() != null)">
                <div class="tl-bar-fill"
                     [style.width.%]="loadPhase() === 'download' && downloadPct() != null ? downloadPct() : null"></div>
              </div>
            </div>
          </div>

          <!-- Map Legend Bar (Positioned at bottom: 124px so Field Seeding is NEVER hidden!) -->
          <div class="map-legend-overlay" [class.raised]="photoMarkers().length > 0">
            <div class="leg-item"><span class="leg-line green"></span><span>Field Seeding (1990mm)</span></div>
            <div class="leg-item"><span class="leg-line blue"></span><span>Road Transit</span></div>
            <div class="leg-item"><span class="leg-line amber"></span><span>Stopped / Yard</span></div>
            <div class="leg-item"><span class="leg-line gray"></span><span>{{ isSeeding ? 'Approach / Departure (not counted)' : 'Unknown / Turn' }}</span></div>
            <div class="leg-item" *ngIf="isSeeding"><span class="leg-line estimated"></span><span>Estimated (GPS hold)</span></div>
            <div class="leg-item"><span class="leg-swath"></span><span>Swath Ribbon</span></div>
          </div>

          <!-- Playback & Scrubber Controls HUD -->
          <div class="map-playback-bar" *ngIf="currentPoints().length > 0">
            <div class="playback-actions">
              <!-- Play / Pause Button -->
              <button class="play-toggle-btn" (click)="togglePlayback()">
                <mat-icon>{{ isPlaying() ? 'pause' : 'play_arrow' }}</mat-icon>
              </button>

              <!-- Speed Factor Multipliers -->
              <div class="multiplier-group">
                <button class="mult-btn" [class.active]="playbackSpeed() === 1" (click)="setSpeed(1)">1x</button>
                <button class="mult-btn" [class.active]="playbackSpeed() === 3" (click)="setSpeed(3)">3x</button>
                <button class="mult-btn" [class.active]="playbackSpeed() === 8" (click)="setSpeed(8)">8x</button>
                <button *ngIf="isSeeding" class="mult-btn" [class.active]="playbackSpeed() === 32" (click)="setSpeed(32)">32x</button>
                <button *ngIf="isSeeding" class="mult-btn" [class.active]="playbackSpeed() === 96" (click)="setSpeed(96)">96x</button>
              </div>

              <!-- Time / Point Indicator (Date + Time + Location) -->
              <div class="playback-time-meta">
                <div class="time-and-loc">
                  <!-- Seeding timestamps are already Pakistan local time: show them as recorded, no zone conversion -->
                  <span class="pt-time">{{ activePoint()?.timestamp | date:'dd MMM yyyy, h:mm:ss a':(isSeeding ? undefined : '+0500') }}</span>
                  <span class="pt-loc" *ngIf="locationDisplay()">
                    <mat-icon class="loc-mini-icon">location_on</mat-icon>
                    <span>{{ locationDisplay() }}</span>
                  </span>
                </div>
                <span class="pt-index">Point {{ (activePoint()?.index || 0) + 1 }} of {{ currentPoints().length }}</span>
              </div>
            </div>

            <!-- Scrubber Slider -->
            <div class="scrubber-wrapper" [class.has-photos]="photoMarkers().length > 0">
              <!-- Booking start / end photos pinned at the moment they were taken -->
              <button
                *ngFor="let ph of photoMarkers()"
                class="timeline-photo"
                [class.end]="ph.kind === 'END'"
                [class.edge-left]="ph.pct < 12"
                [class.edge-right]="ph.pct > 88"
                [style.left.%]="ph.pct"
                (click)="openPhoto(ph)"
                [title]="ph.label + ' — ' + (ph.time | date:'dd MMM, h:mm:ss a') + ' (click to view)'">
                <img *ngIf="ph.url" [src]="ph.url" [alt]="ph.label" loading="lazy" />
                <mat-icon *ngIf="!ph.url">photo_camera</mat-icon>
                <span class="tp-label">{{ ph.kind === 'START' ? 'Start' : 'End' }} {{ ph.time | date:'h:mm a' }}</span>
              </button>
              <!-- Time under the mouse -->
              <div class="scrub-hover" *ngIf="hoverPct() !== null && hoverTime() as ht" [style.left.%]="hoverPct()">
                {{ ht | date:'h:mm:ss a':tz }}
              </div>
              <input
                type="range"
                [min]="0"
                [max]="currentPoints().length - 1"
                [value]="activePointIndex()"
                (input)="onScrub($event)"
                (mousemove)="onScrubHover($event)"
                (mouseleave)="hoverPct.set(null)"
                class="scrub-slider"
              />
              <!-- Clock marks along the bar (placed by GPS point, like the slider itself) -->
              <div class="scrub-ticks" *ngIf="timeTicks().length">
                <span class="tick" *ngFor="let t of timeTicks()" [style.left.%]="t.pct">
                  <i></i><b>{{ t.label }}</b>
                </span>
              </div>
              <div class="scrub-ends" *ngIf="currentPoints().length > 1">
                <span>{{ currentPoints()[0].timestamp | date:'d MMM, h:mm a':tz }}</span>
                <span>{{ currentPoints()[currentPoints().length - 1].timestamp | date:'d MMM, h:mm a':tz }}</span>
              </div>
            </div>
          </div>

        </main>

      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100vw;
      height: 100vh;
      overflow: hidden;
      font-family: 'Outfit', 'Inter', sans-serif;
    }

    .field-journey-root {
      display: flex;
      flex-direction: column;
      height: 100%;
      width: 100%;
      background: #090d16;
      color: #f8fafc;
      overflow: hidden;
    }

    /* Executive Top Bar */
    .executive-topbar {
      height: 72px;
      padding: 0 24px;
      background: #0f172a;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      z-index: 20;

      .brand-cluster {
        display: flex;
        align-items: center;
        gap: 16px;

        .logo-shield {
          width: 44px;
          height: 44px;
          border-radius: 12px;
          background: linear-gradient(135deg, #10b981 0%, #047857 100%);
          display: flex;
          align-items: center;
          justify-content: center;
          position: relative;
          box-shadow: 0 0 20px rgba(16, 185, 129, 0.4);

          .shield-icon {
            color: #ffffff;
            font-size: 26px;
            width: 26px;
            height: 26px;
          }

          .live-dot {
            position: absolute;
            top: -2px;
            right: -2px;
            width: 10px;
            height: 10px;
            border-radius: 50%;
            background: #22c55e;
            border: 2px solid #0f172a;
            animation: pulseDot 2s infinite;
          }
        }

        .title-meta-row {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 2px;

          .badge-world-bank {
            font-size: 9px;
            font-weight: 800;
            letter-spacing: 0.8px;
            background: rgba(56, 189, 248, 0.15);
            color: #38bdf8;
            border: 1px solid rgba(56, 189, 248, 0.3);
            padding: 2px 8px;
            border-radius: 4px;
          }

          .badge-seeder {
            font-size: 9px;
            font-weight: 800;
            letter-spacing: 0.8px;
            background: rgba(16, 185, 129, 0.15);
            color: #10b981;
            border: 1px solid rgba(16, 185, 129, 0.3);
            padding: 2px 8px;
            border-radius: 4px;
          }

          .badge-imei {
            font-size: 9px;
            font-weight: 800;
            background: rgba(255, 255, 255, 0.08);
            color: #cbd5e1;
            padding: 2px 8px;
            border-radius: 4px;
            font-family: 'JetBrains Mono', monospace;
          }
        }

        .topbar-title {
          font-size: 17px;
          font-weight: 800;
          color: #ffffff;
          margin: 0;
          letter-spacing: -0.3px;
        }
      }

      .topbar-actions {
        display: flex;
        align-items: center;
        gap: 12px;

        .stat-mini-pill {
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 10px;
          padding: 6px 14px;
          display: flex;
          flex-direction: column;
          align-items: center;

          .val {
            font-size: 15px;
            font-weight: 800;
            color: #38bdf8;
            line-height: 1.2;

            small { font-size: 10px; font-weight: 600; color: #94a3b8; }
          }

          .lbl {
            font-size: 9px;
            font-weight: 700;
            color: #64748b;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }

          &.emerald .val { color: #10b981; }
          &.purple .val { color: #c084fc; }
        }

        .close-dialog-btn {
          color: #94a3b8;
          &:hover { color: #ffffff; background: rgba(255, 255, 255, 0.1); }
        }
      }
    }

    /* Timeline Filter Toolbar */
    .timeline-filter-toolbar {
      background: #0d1322;
      padding: 10px 24px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      display: flex;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      box-sizing: border-box;
      max-width: 100%;
      overflow-x: clip;

      .active-dates-group {
        display: flex;
        align-items: center;
        gap: 10px;
        padding-right: 14px;
        border-right: 1px solid rgba(255, 255, 255, 0.1);

        .ad-label {
          font-size: 11px;
          font-weight: 700;
          color: #38bdf8;
          display: flex;
          align-items: center;
          gap: 5px;
          white-space: nowrap;

          mat-icon {
            font-size: 16px;
            width: 16px;
            height: 16px;
            color: #38bdf8;
          }
        }

        .ad-chips-row {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;

          .ad-chip {
            background: rgba(56, 189, 248, 0.08);
            border: 1px solid rgba(56, 189, 248, 0.25);
            color: #e2e8f0;
            font-size: 11px;
            font-weight: 700;
            padding: 5px 10px;
            border-radius: 8px;
            cursor: pointer;
            display: flex;
            align-items: center;
            gap: 6px;
            transition: all 0.2s;

            .ad-chip-icon {
              font-size: 14px;
              width: 14px;
              height: 14px;
              color: #10b981;
            }

            .ad-date {
              color: #f1f5f9;
            }

            .ad-pts {
              background: rgba(16, 185, 129, 0.2);
              color: #34d399;
              padding: 1px 6px;
              border-radius: 4px;
              font-size: 10px;
              font-family: 'JetBrains Mono', monospace;
            }

            &:hover {
              background: rgba(56, 189, 248, 0.18);
              border-color: rgba(56, 189, 248, 0.5);
              color: #ffffff;
            }

            &.active {
              background: #10b981;
              color: #ffffff;
              border-color: #34d399;
              box-shadow: 0 0 12px rgba(16, 185, 129, 0.5);

              .ad-chip-icon {
                color: #ffffff;
              }

              .ad-pts {
                background: rgba(255, 255, 255, 0.25);
                color: #ffffff;
              }
            }
          }
        }
      }

      .timeline-presets {
        display: flex;
        align-items: center;
        gap: 8px;

        .tf-label {
          font-size: 12px;
          font-weight: 700;
          color: #94a3b8;
          display: flex;
          align-items: center;
          gap: 6px;
          mat-icon { font-size: 16px; width: 16px; height: 16px; color: #38bdf8; }
        }

        .tf-btn {
          background: rgba(255, 255, 255, 0.05);
          border: 1px solid rgba(255, 255, 255, 0.08);
          color: #94a3b8;
          font-size: 11px;
          font-weight: 700;
          padding: 6px 12px;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.2s;

          &:hover { color: #ffffff; background: rgba(255, 255, 255, 0.1); }
          &.active {
            background: #3b82f6;
            color: #ffffff;
            border-color: #60a5fa;
            box-shadow: 0 0 10px rgba(59, 130, 246, 0.4);
          }
        }
      }

      .custom-range-form {
        display: flex;
        align-items: center;
        gap: 8px;

        .date-field {
          width: 140px;
          margin-bottom: -1.25em;
        }

        .apply-btn {
          height: 42px;
          border-radius: 8px;
          font-weight: 700;
        }
      }

      .range-warning-badge {
        display: flex;
        align-items: center;
        gap: 6px;
        color: #f59e0b;
        background: rgba(245, 158, 11, 0.1);
        border: 1px solid rgba(245, 158, 11, 0.3);
        padding: 4px 12px;
        border-radius: 6px;
        font-size: 11px;
        font-weight: 700;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
      }

      .toolbar-spacer {
        flex: 1 1 0;
        min-width: 0;
      }

      .toolbar-location-badge {
        display: flex;
        align-items: center;
        gap: 8px;
        flex: 0 1 auto;
        min-width: 0;
        background: rgba(56, 189, 248, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.3);
        padding: 5px 14px;
        border-radius: 8px;
        color: #e0f2fe;

        .loc-pin-icon {
          font-size: 17px;
          width: 17px;
          height: 17px;
          color: #38bdf8;
        }

        .loc-text-wrap {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;

          .loc-dist-tag {
            font-weight: 800;
            color: #ffffff;
            letter-spacing: 0.2px;
          }

          .loc-sep {
            color: #38bdf8;
            font-weight: 700;
          }

          .loc-vill-tag {
            font-weight: 700;
            color: #7dd3fc;
          }
        }
      }

      .map-controls-group {
        display: flex;
        align-items: center;
        gap: 8px;
        margin-left: auto;
        flex-wrap: wrap;
        justify-content: flex-end;
        max-width: 100%;

        .graphs-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          border: 0;
          cursor: pointer;
          font: inherit;
          font-size: 12px;
          font-weight: 800;
          color: #04140d;
          background: linear-gradient(135deg, #34d399, #10b981);
          box-shadow: 0 3px 12px rgba(16, 185, 129, 0.35);
          padding: 7px 14px;
          border-radius: 9px;
          margin-right: 4px;
          mat-icon { font-size: 17px; width: 17px; height: 17px; }
          &:hover:not([disabled]) { filter: brightness(1.08); transform: translateY(-1px); }
          &[disabled] { opacity: 0.4; cursor: not-allowed; }
        }

        .map-ctrl-btn {
          background: rgba(255, 255, 255, 0.06);
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #e2e8f0;
          font-size: 11px;
          font-weight: 700;
          padding: 6px 12px;
          border-radius: 8px;
          cursor: pointer;
          display: flex;
          align-items: center;
          gap: 6px;
          transition: all 0.2s;

          mat-icon {
            font-size: 15px;
            width: 15px;
            height: 15px;
            color: #38bdf8;
          }

          &:hover {
            background: rgba(255, 255, 255, 0.12);
            color: #ffffff;
          }

          &.active {
            background: rgba(16, 185, 129, 0.2);
            border-color: rgba(16, 185, 129, 0.5);
            color: #34d399;
            mat-icon {
              color: #34d399;
            }
          }
        }
      }
    }

    /* Main Workspace Grid */
    .workspace-grid {
      flex: 1;
      display: grid;
      grid-template-columns: 440px 1fr;
      min-height: 480px;
      overflow: hidden;
      transition: grid-template-columns 0.28s ease;

      &.sidebar-collapsed {
        grid-template-columns: 52px 1fr !important;
        .intelligence-sidebar { padding: 0; overflow: hidden; }
      }

      @media (max-width: 1400px) {
        grid-template-columns: 390px 1fr;
      }
    }

    /* Folded section: only its title stays */
    .panel-section.collapsed {
      > :not(.section-hdr) { display: none !important; }
      .section-hdr { margin-bottom: 0; }
      .section-hdr .sec-chev { transform: rotate(-90deg); }
    }

    /* Panel header and collapsed rail */
    .sidebar-topbar {
      display: flex;
      align-items: center;
      gap: 6px;
      padding-bottom: 2px;

      .stb-title {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        font-weight: 800;
        color: #e2e8f0;
        margin-right: auto;
        mat-icon { font-size: 17px; width: 17px; height: 17px; color: #38bdf8; }
      }

      .stb-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        border: 1px solid rgba(255, 255, 255, 0.12);
        background: rgba(255, 255, 255, 0.05);
        color: #cbd5e1;
        font: inherit;
        font-size: 11px;
        font-weight: 700;
        padding: 5px 9px;
        border-radius: 8px;
        cursor: pointer;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
        &:hover { background: rgba(56, 189, 248, 0.14); border-color: rgba(56, 189, 248, 0.4); color: #ffffff; }
        &.hide { color: #7dd3fc; }
      }
    }

    .sidebar-rail {
      width: 100%;
      height: 100%;
      border: 0;
      padding: 14px 0;
      background: #0c121e;
      color: #94a3b8;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 16px;
      font: inherit;
      transition: background 0.15s;

      &:hover { background: #111a2b; color: #ffffff; .rail-open { background: rgba(56, 189, 248, 0.3); } }

      .rail-open {
        width: 34px;
        height: 34px;
        font-size: 22px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #38bdf8;
        background: rgba(56, 189, 248, 0.14);
        border: 1px solid rgba(56, 189, 248, 0.4);
      }

      .rail-label {
        writing-mode: vertical-rl;
        transform: rotate(180deg);
        font-size: 12px;
        font-weight: 800;
        letter-spacing: 1.5px;
        text-transform: uppercase;
      }

      .rail-stat {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        font-size: 12px;
        font-weight: 800;
        color: #34d399;
        font-family: 'JetBrains Mono', monospace;
        small { font-size: 9px; color: #64748b; }
        mat-icon { font-size: 16px; width: 16px; height: 16px; color: #10b981; }

        &.grade {
          width: 28px;
          height: 28px;
          border-radius: 8px;
          justify-content: center;
          color: #c4b5fd;
          background: rgba(139, 92, 246, 0.15);
          border: 1px solid rgba(139, 92, 246, 0.4);
        }
      }
    }

    /* LEFT INTELLIGENCE SIDEBAR */
    .intelligence-sidebar {
      min-width: 0;
      background: #0c121e;
      border-right: 1px solid rgba(255, 255, 255, 0.08);
      padding: 16px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 16px;

      &::-webkit-scrollbar { width: 5px; }
      &::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.15); border-radius: 3px; }

      .loading-state-card, .error-state-card {
        padding: 24px;
        text-align: center;
        border-radius: 12px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 12px;
        font-size: 12px;
        font-weight: 600;
      }

      .loading-state-card { background: rgba(255, 255, 255, 0.03); color: #38bdf8; }
      .error-state-card { background: rgba(239, 68, 68, 0.1); color: #ef4444; border: 1px solid rgba(239, 68, 68, 0.3); }

      .panel-section {
        background: #111827;
        border: 1px solid rgba(255, 255, 255, 0.06);
        border-radius: 14px;
        padding: 14px;

        .section-hdr {
          display: flex;
          align-items: center;
          gap: 8px;
          font-size: 11px;
          font-weight: 800;
          color: #94a3b8;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin-bottom: 12px;
          cursor: pointer;
          user-select: none;
          border-radius: 8px;
          margin-left: -6px;
          margin-right: -6px;
          padding: 4px 6px;
          transition: background 0.15s;

          &:hover { background: rgba(255, 255, 255, 0.04); }
          .sec-chev { color: #64748b !important; transition: transform 0.2s ease; }

          mat-icon { font-size: 16px; width: 16px; height: 16px; color: #10b981; }
          .runs-count-pill { margin-left: auto; font-size: 10px; color: #38bdf8; font-family: 'JetBrains Mono'; }
          .state-count-total, .pt-seq { margin-left: auto; font-size: 10px; color: #cbd5e1; font-family: 'JetBrains Mono'; font-weight: 700; }
        }
      }

      /* Run Selector Box */
      .run-selector-box {
        .select-wrapper {
          margin-bottom: 12px;
          .custom-select {
            width: 100%;
            background: #090d16;
            border: 1px solid rgba(255, 255, 255, 0.12);
            color: #ffffff;
            font-size: 12px;
            font-weight: 700;
            padding: 10px 12px;
            border-radius: 8px;
            outline: none;
            cursor: pointer;
            &:focus { border-color: #3b82f6; }
          }
        }

        .machine-details-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
          background: rgba(0, 0, 0, 0.2);
          padding: 10px;
          border-radius: 8px;

          .meta-item {
            display: flex;
            flex-direction: column;
            gap: 2px;
            .k { font-size: 9px; font-weight: 700; color: #64748b; text-transform: uppercase; }
            .v { font-size: 11px; font-weight: 700; color: #e2e8f0; &.highlight { color: #10b981; } &.auto-detected { color: #f59e0b; } }
          }
        }
      }

      /* State Pills Grid */
      .classification-summary-box {
        .state-pill-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;

          .state-pill {
            background: rgba(255, 255, 255, 0.03);
            border: 1px solid rgba(255, 255, 255, 0.06);
            border-radius: 8px;
            padding: 10px;
            cursor: pointer;
            transition: all 0.2s;

            .sp-hdr {
              display: flex;
              align-items: center;
              gap: 6px;
              margin-bottom: 4px;

              .sp-dot { width: 8px; height: 8px; border-radius: 50%; }
              .sp-name { font-size: 11px; font-weight: 800; color: #ffffff; }
              .sp-pct { margin-left: auto; font-size: 11px; font-weight: 800; font-family: 'JetBrains Mono'; }
            }

            .sp-sub { font-size: 10px; color: #64748b; font-weight: 600; }

            &.field {
              .sp-dot { background: #10b981; }
              .sp-pct { color: #10b981; }
              &:hover, &.active { border-color: #10b981; background: rgba(16, 185, 129, 0.1); }
            }

            &.road {
              .sp-dot { background: #3b82f6; }
              .sp-pct { color: #3b82f6; }
              &:hover, &.active { border-color: #3b82f6; background: rgba(59, 130, 246, 0.1); }
            }

            &.stopped {
              .sp-dot { background: #f59e0b; }
              .sp-pct { color: #f59e0b; }
              &:hover, &.active { border-color: #f59e0b; background: rgba(245, 158, 11, 0.1); }
            }

            &.unknown {
              .sp-dot { background: #94a3b8; }
              .sp-pct { color: #94a3b8; }
              &:hover, &.active { border-color: #94a3b8; background: rgba(148, 163, 184, 0.1); }
            }
          }
        }

        .filter-reset-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-top: 10px;
          font-size: 11px;
          color: #94a3b8;
          .reset-btn { background: transparent; border: none; color: #38bdf8; font-weight: 700; cursor: pointer; }
        }
      }

      /* Point Inspector Box (7 Signals) */
      .point-inspector-box {
        .point-classification-badge {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 10px 14px;
          border-radius: 10px;
          margin-bottom: 12px;

          .badge-left {
            display: flex;
            align-items: center;
            gap: 10px;
            mat-icon { font-size: 24px; width: 24px; height: 24px; }
            .state-title { font-size: 12px; font-weight: 800; color: #ffffff; }
            .state-sub { font-size: 10px; color: #94a3b8; }
          }

          .badge-right {
            text-align: right;
            .cf-num { font-size: 15px; font-weight: 900; font-family: 'JetBrains Mono'; display: block; }
            .cf-lbl { font-size: 8px; text-transform: uppercase; color: #94a3b8; font-weight: 700; }
          }

          &.field { background: rgba(16, 185, 129, 0.15); border: 1px solid rgba(16, 185, 129, 0.4); mat-icon, .cf-num { color: #10b981; } }
          &.road { background: rgba(59, 130, 246, 0.15); border: 1px solid rgba(59, 130, 246, 0.4); mat-icon, .cf-num { color: #3b82f6; } }
          &.stopped { background: rgba(245, 158, 11, 0.15); border: 1px solid rgba(245, 158, 11, 0.4); mat-icon, .cf-num { color: #f59e0b; } }
          &.unknown { background: rgba(148, 163, 184, 0.15); border: 1px solid rgba(148, 163, 184, 0.4); mat-icon, .cf-num { color: #94a3b8; } }
        }

        .signal-row {
          margin-bottom: 10px;
          .sig-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            font-size: 11px;
            font-weight: 700;
            margin-bottom: 4px;
            .sig-title { display: flex; align-items: center; gap: 6px; color: #cbd5e1; mat-icon { font-size: 14px; width: 14px; height: 14px; color: #38bdf8; } }
            .sig-val { font-family: 'JetBrains Mono'; color: #ffffff; font-weight: 800; }
          }

          .sig-bar-track {
            height: 5px;
            background: rgba(255, 255, 255, 0.08);
            border-radius: 3px;
            overflow: hidden;
            margin-bottom: 3px;
            .sig-bar-fill {
              height: 100%;
              border-radius: 3px;
              transition: width 0.3s ease;
              &.road-prox { background: linear-gradient(90deg, #3b82f6, #60a5fa); }
              &.crop-prob { background: linear-gradient(90deg, #10b981, #34d399); }
              &.speed-bar { background: linear-gradient(90deg, #f59e0b, #fbbf24); }
              &.pattern-bar { background: linear-gradient(90deg, #8b5cf6, #a78bfa); }
              &.alt-bar { background: linear-gradient(90deg, #a855f7, #c084fc); }
              &.sat-bar { background: linear-gradient(90deg, #06b6d4, #22d3ee); }
              &.angle-bar { background: linear-gradient(90deg, #f97316, #fb923c); }
            }
          }

          .sig-caption { font-size: 10px; color: #64748b; font-weight: 500; }
        }
      }
    }

    /* RIGHT MAP VIEWPORT */
    .map-viewport {
      position: relative;
      background: #020617;
      overflow: hidden;
      min-width: 0;


      .map-canvas {
        width: 100%;
        height: 100%;
        position: absolute;
        top: 0; left: 0; right: 0; bottom: 0;
        z-index: 1;
      }

      /* Map Overlay Top HUD */
      .map-hud-overlay {
        position: absolute;
        top: 16px;
        left: 16px;
        right: 16px;
        z-index: 10;
        display: flex;
        align-items: center;
        gap: 10px;
        pointer-events: none;

        .hud-item {
          pointer-events: auto;
          background: rgba(15, 23, 42, 0.88);
          backdrop-filter: blur(12px);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 10px;
          padding: 6px 12px;
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 700;
          color: #ffffff;
          box-shadow: 0 4px 15px rgba(0, 0, 0, 0.4);

          mat-icon { font-size: 15px; width: 15px; height: 15px; color: #38bdf8; }

          &.state-hud {
            .hud-dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
            &.field { color: #10b981; }
            &.road { color: #3b82f6; }
            &.stopped { color: #f59e0b; }
            &.unknown { color: #94a3b8; }
          }
        }

        .hud-spacer { flex: 1; }

        .hud-btn {
          pointer-events: auto;
          background: rgba(15, 23, 42, 0.88);
          backdrop-filter: blur(12px);
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 10px;
          padding: 6px 12px;
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 11px;
          font-weight: 700;
          color: #e2e8f0;
          cursor: pointer;
          transition: all 0.2s;
          box-shadow: 0 4px 15px rgba(0, 0, 0, 0.4);
          mat-icon { font-size: 15px; width: 15px; height: 15px; color: #38bdf8; }

          &:hover { background: rgba(30, 41, 59, 0.95); color: #ffffff; }
          &.active {
            background: rgba(16, 185, 129, 0.2);
            border-color: rgba(16, 185, 129, 0.5);
            color: #34d399;
            mat-icon { color: #34d399; }
          }
        }
      }

      /* Map Legend Overlay - positioned at bottom: 124px so Field Seeding is NEVER hidden! */
      .map-legend-overlay {
        position: absolute;
        bottom: 124px;
        /* Timeline is taller when booking photos are pinned on it */
        &.raised { bottom: 158px; }
        left: 16px;
        z-index: 10;
        background: rgba(15, 23, 42, 0.88);
        backdrop-filter: blur(12px);
        border: 1px solid rgba(255, 255, 255, 0.1);
        border-radius: 10px;
        padding: 8px 14px;
        display: flex;
        align-items: center;
        gap: 16px;
        box-shadow: 0 4px 15px rgba(0, 0, 0, 0.4);

        .leg-item {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 11px;
          font-weight: 600;
          color: #cbd5e1;

          .leg-line {
            width: 16px;
            height: 4px;
            border-radius: 2px;
            &.green { background: #10b981; }
            &.blue { background: #3b82f6; }
            &.amber { background: #f59e0b; }
            &.gray { background: #64748b; }
            &.estimated {
              background: repeating-linear-gradient(90deg, #10b981 0 2px, transparent 2px 6px);
              opacity: 0.8;
            }
          }

          .leg-swath {
            width: 14px;
            height: 10px;
            background: rgba(16, 185, 129, 0.35);
            border: 1px solid #10b981;
            border-radius: 2px;
          }
        }
      }

      /* Playback & Scrubber Controls HUD */
      .map-playback-bar {
        position: absolute;
        bottom: 16px;
        left: 16px;
        right: 16px;
        z-index: 10;
        background: rgba(15, 23, 42, 0.92);
        backdrop-filter: blur(16px);
        border: 1px solid rgba(255, 255, 255, 0.12);
        border-radius: 14px;
        padding: 12px 18px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        box-shadow: 0 8px 25px rgba(0, 0, 0, 0.5);

        .playback-actions {
          display: flex;
          align-items: center;
          gap: 14px;

          .play-toggle-btn {
            width: 38px;
            height: 38px;
            border-radius: 10px;
            background: #10b981;
            border: none;
            color: #ffffff;
            display: flex;
            align-items: center;
            justify-content: center;
            cursor: pointer;
            transition: all 0.2s;
            &:hover { background: #059669; transform: scale(1.05); }
            mat-icon { font-size: 22px; width: 22px; height: 22px; }
          }

          .multiplier-group {
            display: flex;
            gap: 4px;
            background: rgba(255, 255, 255, 0.06);
            padding: 3px;
            border-radius: 8px;

            .mult-btn {
              background: transparent;
              border: none;
              color: #94a3b8;
              font-size: 11px;
              font-weight: 800;
              padding: 4px 8px;
              border-radius: 6px;
              cursor: pointer;
              &:hover { color: #ffffff; }
              &.active { background: #38bdf8; color: #0f172a; }
            }
          }

          .playback-time-meta {
            margin-left: auto;
            display: flex;
            align-items: center;
            gap: 16px;

            .time-and-loc {
              display: flex;
              flex-direction: column;
              align-items: flex-end;
              gap: 2px;
            }

            .pt-time {
              font-size: 12px;
              font-weight: 800;
              font-family: 'JetBrains Mono', monospace;
              color: #ffffff;
            }

            .pt-loc {
              display: flex;
              align-items: center;
              gap: 4px;
              font-size: 11px;
              font-weight: 700;
              color: #38bdf8;

              .loc-mini-icon {
                font-size: 13px;
                width: 13px;
                height: 13px;
                color: #38bdf8;
              }
            }

            .pt-index {
              font-size: 10px;
              font-weight: 600;
              color: #64748b;
            }
          }
        }

        .scrubber-wrapper {
          width: 100%;
          position: relative;

          &.has-photos { margin-top: 30px; }

          .timeline-photo {
            position: absolute;
            bottom: 12px;
            transform: translateX(-50%);
            display: flex;
            align-items: center;
            gap: 5px;
            padding: 2px 8px 2px 2px;
            border-radius: 16px;
            border: 1.5px solid #10b981;
            background: rgba(15, 23, 42, 0.95);
            color: #e2e8f0;
            font-size: 10px;
            font-weight: 700;
            white-space: nowrap;
            cursor: pointer;
            z-index: 2;

            &.end { border-color: #f59e0b; }
            &:hover { background: #1e293b; }
            /* Near the ends, grow inward so the chip never leaves the bar */
            &.edge-left { transform: translateX(-11px); }
            &.edge-right { transform: translateX(calc(-100% + 11px)); flex-direction: row-reverse; padding: 2px 2px 2px 8px; }

            img {
              width: 22px;
              height: 22px;
              border-radius: 50%;
              object-fit: cover;
            }
            mat-icon { font-size: 16px; width: 16px; height: 16px; }
          }
          .scrub-slider {
            -webkit-appearance: none;
            width: 100%;
            height: 6px;
            background: rgba(255, 255, 255, 0.12);
            border-radius: 3px;
            outline: none;
            cursor: pointer;

            &::-webkit-slider-thumb {
              -webkit-appearance: none;
              width: 16px;
              height: 16px;
              border-radius: 50%;
              background: #10b981;
              cursor: pointer;
              border: 2px solid white;
              box-shadow: 0 0 10px rgba(16, 185, 129, 0.6);
              transition: transform 0.1s;
            }

            &::-webkit-slider-thumb:hover { transform: scale(1.2); }
          }

          /* time under the mouse */
          .scrub-hover {
            position: absolute;
            bottom: 18px;
            transform: translateX(-50%);
            padding: 3px 8px;
            border-radius: 6px;
            background: #0ea5e9;
            color: #fff;
            font-size: 11px;
            font-weight: 800;
            white-space: nowrap;
            pointer-events: none;
            z-index: 3;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.35);
            &::after {
              content: '';
              position: absolute;
              left: 50%;
              bottom: -4px;
              transform: translateX(-50%) rotate(45deg);
              width: 8px;
              height: 8px;
              background: #0ea5e9;
            }
          }

          /* clock marks under the bar */
          .scrub-ticks {
            position: relative;
            height: 16px;
            margin-top: 2px;
            pointer-events: none;
            .tick {
              position: absolute;
              top: 0;
              transform: translateX(-50%);
              display: flex;
              flex-direction: column;
              align-items: center;
              i { width: 1px; height: 5px; background: rgba(255, 255, 255, 0.35); }
              b { font-size: 9.5px; font-weight: 700; color: #94a3b8; white-space: nowrap; margin-top: 1px; }
            }
          }

          /* first and last moment of the track */
          .scrub-ends {
            display: flex;
            justify-content: space-between;
            margin-top: 2px;
            font-size: 10.5px;
            font-weight: 700;
            color: #cbd5e1;
          }
        }
      }
    }

    @keyframes pulseDot {
      0% { transform: scale(0.9); opacity: 0.7; }
      50% { transform: scale(1.3); opacity: 1; }
      100% { transform: scale(0.9); opacity: 0.7; }
    }

    /* ---- Telematics loading overlay (top level on purpose: it sits inside .map-viewport) ---- */
    .telematics-loader {
      position: absolute;
      inset: 0;
      z-index: 1200; /* above Leaflet panes and controls */
      display: flex;
      align-items: center;
      justify-content: center;
      background: radial-gradient(circle at center, rgba(15, 23, 42, 0.72), rgba(2, 6, 23, 0.88));
      backdrop-filter: blur(6px);
      animation: tlFadeIn 0.25s ease-out;
    }

    .tl-card {
      width: min(420px, 90%);
      padding: 26px 26px 22px;
      border-radius: 18px;
      background: rgba(15, 23, 42, 0.92);
      border: 1px solid rgba(16, 185, 129, 0.25);
      box-shadow: 0 20px 60px rgba(0, 0, 0, 0.45), 0 0 40px rgba(16, 185, 129, 0.12);
      text-align: center;
      color: #e2e8f0;
      font-family: 'Outfit', 'Inter', sans-serif;
    }

    .tl-radar {
      position: relative;
      width: 110px;
      height: 110px;
      margin: 0 auto 16px;

      .ring {
        position: absolute;
        inset: 0;
        border-radius: 50%;
        border: 2px solid rgba(16, 185, 129, 0.55);
        animation: tlRing 2.4s ease-out infinite;
        opacity: 0;
      }
      .r2 { animation-delay: 0.8s; }
      .r3 { animation-delay: 1.6s; }

      .sweep {
        position: absolute;
        inset: 6px;
        border-radius: 50%;
        background: conic-gradient(from 0deg, rgba(16, 185, 129, 0.0) 0deg, rgba(16, 185, 129, 0.0) 270deg,
                                    rgba(16, 185, 129, 0.55) 360deg);
        animation: tlSweep 1.6s linear infinite;
      }

      .core {
        position: absolute;
        top: 50%;
        left: 50%;
        width: 46px;
        height: 46px;
        margin: -23px 0 0 -23px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 22px;
        background: #10b981;
        border: 2px solid #ffffff;
        box-shadow: 0 0 22px rgba(16, 185, 129, 0.8);
      }
    }

    .tl-title {
      font-size: 18px;
      font-weight: 800;
      letter-spacing: 0.01em;
      color: #ffffff;
    }

    .tl-sub {
      margin-top: 4px;
      font-size: 11.5px;
      color: #94a3b8;
      font-family: 'JetBrains Mono', monospace;
    }

    .tl-live {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
      margin-top: 10px;
      font-family: 'JetBrains Mono', monospace;
      font-size: 12px;
      color: #cbd5e1;

      .tl-live-item {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }

      mat-icon {
        font-size: 15px;
        width: 15px;
        height: 15px;
        color: #34d399;
      }
    }

    .tl-steps {
      list-style: none;
      margin: 18px 0 16px;
      padding: 0;
      text-align: left;

      li {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 7px 4px;
        font-size: 13px;
        color: #64748b;
        transition: color 0.2s ease;

        .st-icon {
          display: inline-flex;
          mat-icon { font-size: 18px; width: 18px; height: 18px; }
        }
        .st-meta {
          margin-left: auto;
          font-size: 11px;
          font-family: 'JetBrains Mono', monospace;
          color: #94a3b8;
        }

        &.done {
          color: #cbd5e1;
          .st-icon mat-icon { color: #10b981; }
        }
        &.active {
          color: #ffffff;
          font-weight: 700;
          .st-icon mat-icon { color: #34d399; animation: tlPulse 1s ease-in-out infinite; }
        }
      }
    }

    .tl-bar {
      position: relative;
      height: 6px;
      border-radius: 3px;
      overflow: hidden;
      background: rgba(255, 255, 255, 0.1);

      .tl-bar-fill {
        height: 100%;
        border-radius: 3px;
        background: linear-gradient(90deg, #10b981, #34d399);
        transition: width 0.2s ease;
      }

      &.indeterminate .tl-bar-fill {
        width: 35%;
        position: absolute;
        animation: tlSlide 1.2s ease-in-out infinite;
      }
    }

    @keyframes tlFadeIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes tlRing {
      0% { transform: scale(0.45); opacity: 0.9; }
      100% { transform: scale(1.15); opacity: 0; }
    }
    @keyframes tlSweep { to { transform: rotate(360deg); } }
    @keyframes tlPulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.5; transform: scale(0.85); }
    }
    @keyframes tlSlide {
      0% { left: -35%; }
      100% { left: 100%; }
    }
  `]
})
export class FieldJourneyDialogComponent implements OnInit, OnDestroy {
  Math = Math;
  private dialogRef = inject(MatDialogRef<FieldJourneyDialogComponent>);
  public data: FieldJourneyDialogData = inject(MAT_DIALOG_DATA);
  private telemetryService = inject(TelemetryJourneyService);
  private seedingService = inject(SeedingService);

  /** True when opened with source 'seeding' (Field Journey page). */
  readonly isSeeding = this.data?.source === 'seeding';
  /** Detail of the selected seeding session (figures recalculated by the server on request). */
  seedingDetail = signal<SeedingSessionDetail | null>(null);
  estimatedCount = computed(() => this.currentPoints().filter(p => p.estimated).length);

  // ---- Loading overlay: real phases of the load, not a timer ----
  /** sessions = finding sessions, download = fetching GPS logs, process = preparing points, render = drawing the map */
  loadPhase = signal<'sessions' | 'download' | 'process' | 'render' | null>(null);
  downloadedBytes = signal<number>(0);
  totalBytes = signal<number | null>(null);
  loadedPointCount = signal<number | null>(null);
  /**
   * Covers the map for the whole wait. The phases only start once a session is known, so without
   * the two fetch flags the map sat there bare while the sessions and dates were still loading.
   */
  loaderVisible = computed(() =>
    this.loadPhase() !== null || this.isLoadingRuns() || this.isLoadingDates());
  /** 0–100 when the server sent a size, otherwise null (indeterminate bar). */
  downloadPct = computed(() => {
    const total = this.totalBytes();
    return total ? Math.min(100, Math.round((this.downloadedBytes() / total) * 100)) : null;
  });
  readonly loadSteps: { key: 'sessions' | 'download' | 'process' | 'render'; label: string; icon: string }[] = [
    { key: 'sessions', label: 'Finding seeding sessions', icon: 'travel_explore' },
    { key: 'download', label: 'Downloading GPS logs', icon: 'satellite_alt' },
    { key: 'process', label: 'Reconstructing GPS holds', icon: 'auto_fix_high' },
    { key: 'render', label: 'Drawing the field map', icon: 'map' }
  ];
  private trackSub?: Subscription;

  stepState(key: string): 'done' | 'active' | 'todo' {
    const order = ['sessions', 'download', 'process', 'render'];
    const current = this.loadPhase();
    if (!current) return 'todo';
    const ci = order.indexOf(current);
    const ki = order.indexOf(key);
    return ki < ci ? 'done' : ki === ci ? 'active' : 'todo';
  }

  formatBytes(n: number): string {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  }

  /** Booking start / end photos of the selected session, pinned to the nearest point in time. */
  photoMarkers = computed<PhotoMarker[]>(() => {
    const booking = this.seedingDetail()?.booking;
    const points = this.currentPoints();
    if (!this.isSeeding || !booking || points.length === 0) return [];
    const make = (kind: 'START' | 'END', time: any, path: any, lat: any, lng: any): PhotoMarker | null => {
      if (!time) return null;
      const t = Date.parse(String(time));
      if (isNaN(t)) return null;
      let index = 0;
      let best = Infinity;
      for (let i = 0; i < points.length; i++) {
        const diff = Math.abs(Date.parse(points[i].timestamp) - t);
        if (diff < best) { best = diff; index = i; }
      }
      const p = points[index];
      const hasLoc = lat != null && lng != null && Number(lat) !== 0;
      return {
        kind,
        label: kind === 'START' ? 'Booking start photo' : 'Booking completion photo',
        url: path ? `${environment.apiUrl}${path}` : null,
        time: String(time),
        lat: hasLoc ? Number(lat) : null,
        lng: hasLoc ? Number(lng) : null,
        index,
        pct: points.length > 1 ? (index / (points.length - 1)) * 100 : 0,
        distanceToTrackM: hasLoc ? this.distanceM(Number(lat), Number(lng), p.lat, p.lng) : null
      };
    };
    return [
      make('START', booking['startPhotoTime'], booking['startPictureUrl'], booking['startPhotoLat'], booking['startPhotoLng']),
      make('END', booking['endPhotoTime'], booking['endPictureUrl'], booking['endPhotoLat'], booking['endPhotoLng'])
    ].filter((m): m is PhotoMarker => m !== null);
  });

  private photoDialog = inject(MatDialog);
  private photoLayers: L.Marker[] = [];

  /** Jump the playback to the moment the photo was taken and show it in a dialog. */
  openPhoto(ph: PhotoMarker) {
    this.stopPlayback();
    this.activePointIndex.set(ph.index);
    this.updateTractorMarker();
    const data: BookingPhotoDialogData = {
      kind: ph.kind,
      label: ph.label,
      url: ph.url,
      time: ph.time,
      lat: ph.lat,
      lng: ph.lng,
      distanceToTrackM: ph.distanceToTrackM
    };
    this.photoDialog.open(BookingPhotoDialogComponent, {
      data,
      width: '760px',
      maxWidth: '95vw',
      maxHeight: '95vh',
      autoFocus: false,
      panelClass: 'booking-photo-dialog-panel'
    });
  }

  private distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const r = 6371008.8;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const h = Math.sin(dLat / 2) ** 2
      + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
    return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  private renderPhotoMarkers() {
    for (const ph of this.photoMarkers()) {
      if (ph.lat == null || ph.lng == null) continue;
      const color = ph.kind === 'START' ? '#10b981' : '#f59e0b';
      const icon = L.divIcon({
        className: 'booking-photo-marker',
        html: `<div style="width:28px;height:28px;border-radius:50%;background:${color};border:2px solid white;
                 box-shadow:0 0 10px rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;
                 color:white;font-size:14px;">📷</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
      const marker = L.marker([ph.lat, ph.lng], { icon, title: ph.label })
        .addTo(this.map)
        .on('click', () => this.openPhoto(ph));
      this.photoLayers.push(marker);
    }
  }

  // Map References
  private map!: L.Map;
  private streetLayer!: L.TileLayer;
  private satelliteLayer!: L.TileLayer;
  private tractorMarker?: L.Marker;
  private pathPolylines: L.Polyline[] = [];
  private swathPolygons: L.Polygon[] = [];

  // Left details panel slides out to give the map the full width
  sidebarCollapsed = signal<boolean>(this.loadSidebarState());

  toggleSidebar() {
    const next = !this.sidebarCollapsed();
    this.sidebarCollapsed.set(next);
    try { localStorage.setItem('fj.sidebarCollapsed', next ? '1' : '0'); } catch { /* storage unavailable */ }
    // Leaflet must re-measure once the slide animation has finished
    setTimeout(() => this.map?.invalidateSize(), 320);
  }

  // Folded sections of the details panel (run / states / signals)
  private collapsedSections = signal<Set<string>>(this.loadSections());
  readonly sectionKeys = ['run', 'states', 'fieldwork', 'satellite', 'signals'];
  allSectionsCollapsed = computed(() => this.sectionKeys.every(k => this.collapsedSections().has(k)));

  isSectionCollapsed(key: string): boolean {
    return this.collapsedSections().has(key);
  }

  toggleSection(key: string) {
    const next = new Set(this.collapsedSections());
    if (next.has(key)) next.delete(key); else next.add(key);
    this.saveSections(next);
  }

  setAllSections(collapsed: boolean) {
    this.saveSections(new Set(collapsed ? this.sectionKeys : []));
  }

  private saveSections(next: Set<string>) {
    this.collapsedSections.set(next);
    try { localStorage.setItem('fj.collapsedSections', JSON.stringify([...next])); } catch { /* storage unavailable */ }
  }

  private loadSections(): Set<string> {
    try {
      const raw = localStorage.getItem('fj.collapsedSections');
      if (raw) return new Set(JSON.parse(raw) as string[]);
    } catch { /* storage unavailable */ }
    return new Set();
  }

  private loadSidebarState(): boolean {
    try { return localStorage.getItem('fj.sidebarCollapsed') === '1'; } catch { return false; }
  }

  /** One graph per tracker signal, in a large dialog that shares the playback with the map. */
  openGraphs() {
    const points = this.currentPoints();
    if (points.length === 0) return;
    const run = this.currentRun();
    const data: TelemetryGraphsDialogData = {
      title: run?.sessionName || run?.id || 'Journey',
      subtitle: run?.rentalBookingId ? `Booking #${run.rentalBookingId}` : (this.isSeeding ? 'Auto-detected — no booking' : undefined),
      points,
      markers: this.photoMarkers().map(m => ({ kind: m.kind, index: m.index, time: m.time })),
      booking: run?.rentalBookingId
        ? {
            id: run.rentalBookingId,
            start: this.seedingDetail()?.booking?.['workStart'] ?? run.startTime ?? null,
            end: this.seedingDetail()?.booking?.['workEnd'] ?? run.endTime ?? null
          }
        : null,
      activeIndex: this.activePointIndex,
      playing: this.isPlaying,
      seek: i => this.seekTo(i),
      togglePlayback: () => this.togglePlayback()
    };
    this.photoDialog.open(TelemetryGraphsDialogComponent, {
      data,
      width: '96vw',
      maxWidth: '96vw',
      height: '94vh',
      maxHeight: '94vh',
      autoFocus: false,
      panelClass: 'telemetry-graphs-panel'
    });
  }

  /** Graph click: move the playback (and the tractor on the map) to that record. */
  seekTo(index: number) {
    const last = this.currentPoints().length - 1;
    if (last < 0) return;
    this.activePointIndex.set(Math.max(0, Math.min(last, index)));
    this.updateTractorMarker();
  }

  // State Signals
  isSatellite = signal(true);
  showSwathPolygons = signal(true);

  // ---- Field work v2 (separate API /api/v3/field-work; the v1 figures and track are unchanged) ----
  private fieldWorkService = inject(FieldWorkService);
  fieldWork = signal<FieldWorkSessionDetail | null>(null);
  fieldWorkLoading = signal(false);
  fieldWorkError = signal<string | null>(null);
  /** v2 overlay on the map (on by default; remembered per browser). */
  fieldWorkOverlay = signal<boolean>(this.loadFieldWorkOverlayState());
  private fieldWorkSub?: Subscription;
  private fieldWorkLayer?: L.LayerGroup;
  private fieldWorkSwaths: L.Polyline[] = [];
  private fieldWorkDimmed = new Map<L.Path, number>();
  private fieldWorkZoomHandler?: () => void;

  /** Acres in the header: field work v2 (verified + probable) once loaded, else the v1 figure. */
  headerAcres = computed(() => {
    const fw = this.fieldWork();
    if (this.isSeeding && fw && v2Usable(fw.verdict)) {
      return fw.analysis.verifiedAcres + fw.analysis.probableAcres;
    }
    return this.currentRun()?.fieldAcresWorked ?? 0;
  });

  /**
   * v2 acres per session for the run list, so the list and the header show the same figure.
   * null = v2 cannot judge the session (the list then shows v1, as the header does).
   */
  private fieldWorkAcres = signal<Map<number, number | null>>(new Map());

  runAcresText(run: JourneyRun): string {
    const acres = run.sessionId != null ? this.fieldWorkAcres().get(run.sessionId) : undefined;
    if (acres === undefined) return 'calculating…';
    return `${(acres ?? run.fieldAcresWorked ?? 0).toFixed(2)} Ac`;
  }

  private setFieldWorkAcres(sessionId: number, verdict: FieldWorkVerdict, verified: number | null, probable: number | null) {
    this.fieldWorkAcres.update(m => new Map(m).set(sessionId,
      v2Usable(verdict) ? (verified ?? 0) + (probable ?? 0) : null));
  }

  headerAcresTitle = computed(() => {
    const fw = this.fieldWork();
    const v1 = this.currentRun()?.fieldAcresWorked ?? 0;
    if (!this.isSeeding || !fw || fw.verdict === 'NOT_VERIFIABLE' || fw.verdict === 'NO_DATA') {
      return `${v1.toFixed(2)} Ac`;
    }
    return `${fw.analysis.verifiedAcres.toFixed(2)} Ac verified + ${fw.analysis.probableAcres.toFixed(2)} Ac probable`;
  });

  private loadFieldWork(runId: string) {
    const run = this.availableRuns().find(r => r.id === runId);
    this.fieldWorkSub?.unsubscribe();
    this.fieldWork.set(null);
    this.fieldWorkError.set(null);
    this.clearFieldWorkOverlay();
    if (!run?.sessionId) {
      this.fieldWorkLoading.set(false);
      return;
    }
    this.fieldWorkLoading.set(true);
    this.fieldWorkSub = this.fieldWorkService.getSessionDetail(run.sessionId).subscribe({
      next: d => {
        if (this.selectedRunId() !== runId) return;
        this.fieldWork.set(d);
        this.setFieldWorkAcres(d.sessionId, d.verdict, d.analysis?.verifiedAcres ?? null, d.analysis?.probableAcres ?? null);
        this.fieldWorkLoading.set(false);
        this.renderFieldWorkOverlay();
      },
      error: err => {
        if (this.selectedRunId() !== runId) return;
        this.fieldWorkLoading.set(false);
        this.fieldWorkError.set(err.error?.message || 'Field work v2 could not be calculated for this session.');
        console.error('Failed to load field work v2', err);
      }
    });
  }

  retryFieldWork() {
    const id = this.selectedRunId();
    if (id) this.loadFieldWork(id);
  }

  toggleFieldWorkOverlay() {
    const next = !this.fieldWorkOverlay();
    this.fieldWorkOverlay.set(next);
    try { localStorage.setItem('fj.fieldWorkOverlay', next ? '1' : '0'); } catch { /* storage unavailable */ }
    this.renderFieldWorkOverlay();
  }

  private loadFieldWorkOverlayState(): boolean {
    try { return localStorage.getItem('fj.fieldWorkOverlay') !== '0'; } catch { return true; }
  }

  /** Zoom the map to one v2 field. */
  focusFieldWork(no: number) {
    const f = this.fieldWork()?.analysis.fields.find(x => x.no === no);
    if (!f || !this.map || f.outline.length < 2) return;
    if (!this.fieldWorkOverlay()) this.toggleFieldWorkOverlay();
    this.map.fitBounds(L.latLngBounds(f.outline as L.LatLngExpression[]), { padding: [60, 60], maxZoom: 19 });
  }

  /** Implement width (1.99 m) in screen pixels at the current zoom, so swaths are drawn true to size. */
  private fieldWorkSwathWeight(): number {
    const d = this.fieldWork();
    if (!this.map || !d) return 4;
    const lat = this.map.getCenter().lat;
    const metresPerPixel = 40075016.686 * Math.cos(lat * Math.PI / 180) / Math.pow(2, this.map.getZoom() + 8);
    return Math.max(3, Math.min(80, d.implementWidthM / metresPerPixel));
  }

  private clearFieldWorkOverlay() {
    if (this.fieldWorkLayer) {
      this.map?.removeLayer(this.fieldWorkLayer);
      this.fieldWorkLayer = undefined;
    }
    this.fieldWorkSwaths = [];
    if (this.fieldWorkZoomHandler) {
      this.map?.off('zoomend', this.fieldWorkZoomHandler);
      this.fieldWorkZoomHandler = undefined;
    }
    // give the v1 track and swaths back
    this.fieldWorkDimmed.forEach((opacity, layer) => layer.setStyle({ opacity }));
    this.fieldWorkDimmed.clear();
    if (this.map && this.showSwathPolygons()) {
      this.swathPolygons.forEach(p => { if (!this.map.hasLayer(p)) p.addTo(this.map); });
    }
  }

  /** v2 classes on top of the (dimmed) v1 track: true-width swaths, excluded lines, field outlines. */
  private renderFieldWorkOverlay() {
    this.clearFieldWorkOverlay();
    const d = this.fieldWork();
    if (!this.map || !d || !this.fieldWorkOverlay()) return;
    const a = d.analysis;
    if (!a.lines.length && !a.fields.length) return;

    this.pathPolylines.forEach(l => {
      this.fieldWorkDimmed.set(l, l.options.opacity ?? 0.9);
      l.setStyle({ opacity: 0.15 });
    });
    this.swathPolygons.forEach(p => this.map.removeLayer(p));

    const layer = L.layerGroup();
    const C = FIELD_WORK_COLORS;
    const clock = (t: string) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const names: Record<FieldWorkLineClass, string> = {
      VERIFIED: 'Verified seeding pass',
      PROBABLE: 'Probable seeding pass (side by side, but no regular turning pattern)',
      STRIP: 'Straight line, not part of a field: not counted',
      TRAVEL: 'Turn / short move: not counted',
      ROAD: 'Road speed: not counted',
      FROZEN: 'Position frozen (Static Navigation), reconstructed from the 10 m update: outside a field, not counted',
      UNRELIABLE: 'GPS jump (road speed in a short burst): unreliable, not counted',
      ARRIVE: 'Coming to the field (before the session): not counted',
      DEPART: 'Leaving (after the session): not counted'
    };
    const swathWeight = this.fieldWorkSwathWeight();
    // route to / from the field first, excluded lines next, seeding swaths on top
    const order: FieldWorkLineClass[] = ['ARRIVE', 'DEPART', 'TRAVEL', 'FROZEN', 'ROAD', 'UNRELIABLE', 'STRIP', 'PROBABLE', 'VERIFIED'];
    for (const cls of order) {
      for (const ln of a.lines) {
        if (ln.cls !== cls || ln.coords.length < 2) continue;
        const swath = cls === 'VERIFIED' || cls === 'PROBABLE';
        const pl = L.polyline(ln.coords as L.LatLngExpression[], {
          color: C[cls],
          weight: swath ? swathWeight : (cls === 'TRAVEL' ? 2 : cls === 'ARRIVE' || cls === 'DEPART' ? 4 : 3),
          opacity: swath ? 0.55 : (cls === 'ARRIVE' || cls === 'DEPART' ? 0.85 : 0.95),
          lineCap: swath ? 'butt' : 'round',
          lineJoin: 'round',
          dashArray: cls === 'STRIP' ? '7, 6' : cls === 'ROAD' ? '9, 6' : cls === 'TRAVEL' ? '2, 6'
            : cls === 'ARRIVE' || cls === 'DEPART' ? '12, 8' : cls === 'FROZEN' || cls === 'UNRELIABLE' ? '3, 5' : undefined
        }).bindTooltip(
          `<b>${names[cls]}</b>${ln.fieldNo ? ' · Field ' + ln.fieldNo : ''}<br>` +
          `${Math.round(ln.lengthM)} m · ${clock(ln.startTime)}–${clock(ln.endTime)}`,
          { sticky: true });
        if (swath) this.fieldWorkSwaths.push(pl);
        pl.addTo(layer);
      }
    }
    for (const f of a.fields) {
      if (f.outline.length >= 3) {
        L.polygon(f.outline as L.LatLngExpression[], {
          color: C.OUTLINE, weight: 1.5, dashArray: '6, 5', fillColor: C.VERIFIED, fillOpacity: 0.04, interactive: false
        }).addTo(layer);
      }
      const acres = (f.verifiedAcres + f.probableAcres).toFixed(2);
      L.marker([f.centerLat, f.centerLng], {
        interactive: false,
        icon: L.divIcon({
          className: '',
          iconSize: [0, 0],
          html: `<div style="transform:translate(-50%,-50%);white-space:nowrap;background:rgba(5,46,22,0.92);` +
            `border:1px solid #22c55e;color:#dcfce7;font:800 11px Outfit,sans-serif;padding:3px 9px;border-radius:999px;` +
            `box-shadow:0 2px 8px rgba(0,0,0,0.4)">Field ${f.no} · ${acres} Ac</div>`
        })
      }).addTo(layer);
    }
    layer.addTo(this.map);
    this.fieldWorkLayer = layer;
    this.fieldWorkZoomHandler = () => {
      const w = this.fieldWorkSwathWeight();
      this.fieldWorkSwaths.forEach(p => p.setStyle({ weight: w }));
    };
    this.map.on('zoomend', this.fieldWorkZoomHandler);
  }
  filterState = signal<'ALL' | 'FIELD' | 'ROAD' | 'STOPPED' | 'UNKNOWN'>('ALL');

  // Playback Signals
  isPlaying = signal(false);
  playbackSpeed = signal<number>(1);
  activePointIndex = signal(0);
  private playbackIntervalId: any = null;

  // Timeline Filter Signals
  activeTimeline = signal<'today' | '3days' | 'week' | '2weeks' | 'custom'>('week');
  showCustomRange = signal(false);
  rangeValidationError = signal<string | null>(null);

  // Dynamic Operation Dates Signals
  activeDates = signal<ActiveOperationDate[]>([]);
  /** True once the strip has been narrowed to a single booking's days. */
  datesAreBookingOnly = signal<boolean>(this.data?.restrictToBookingId != null);

  /** This view belongs to one booking: no range presets, no other runs. */
  get isSingleBooking(): boolean {
    return this.data?.restrictToBookingId != null;
  }
  selectedActiveDate = signal<string | null>(null);
  isLoadingDates = signal<boolean>(false);

  startDateCtrl = new FormControl<Date | null>(null);
  endDateCtrl = new FormControl<Date | null>(null);

  // Data Signals
  isLoadingRuns = signal(false);
  errorMessage = signal<string | null>(null);
  availableRuns = signal<JourneyRun[]>([]);
  selectedRunId = signal<string | null>(null);
  currentPoints = signal<JourneyPoint[]>([]);

  // Location Signals
  locationDistrict = signal<string>('');
  locationVillage = signal<string>('');
  locationDisplay = computed(() => {
    const dist = this.locationDistrict() || this.data?.district || this.currentRun()?.district || '';
    const vill = this.locationVillage() || (this.currentRun()?.locationName && this.currentRun()?.locationName !== 'Punjab Agricultural Zone' ? this.currentRun()?.locationName : '') || '';
    if (dist && vill && !vill.toLowerCase().includes(dist.toLowerCase())) {
      return `${dist} • ${vill}`;
    }
    return dist || vill || 'Punjab Agricultural Zone';
  });

  // Computed Current Run
  currentRun = computed(() => {
    const id = this.selectedRunId();
    return this.availableRuns().find(r => r.id === id) || this.availableRuns()[0] || null;
  });

  // Computed Active Point
  activePoint = computed(() => {
    const pts = this.currentPoints();
    if (!pts || pts.length === 0) return null;
    const idx = Math.min(this.activePointIndex(), pts.length - 1);
    return pts[idx] || pts[0];
  });

  ngOnInit() {
    setTimeout(() => {
      this.initMap();
      this.loadActiveDatesAndInitialRuns();
    }, 100);
  }

  ngOnDestroy() {
    this.stopPlayback();
    this.trackSub?.unsubscribe();
    this.fieldWorkSub?.unsubscribe();
    this.mapResizeObserver?.disconnect();
    if (this.mapResizeFrame !== null) cancelAnimationFrame(this.mapResizeFrame);
    if (this.map) {
      this.map.remove();
    }
  }

  closeDialog() {
    this.dialogRef.close();
  }

  private loadActiveDatesAndInitialRuns() {
    if (!this.data.imei) {
      this.loadRunsForPreset('week');
      return;
    }

    // Opened for one booking: the booking's own dates and its lookup by id are all that is needed. The
    // tracker's whole history (active-dates) is not asked for: it read every GPS row the tracker ever
    // sent, only to be replaced by the booking's dates (2026-11-21).
    if (this.isSeeding && this.data.focusBookingId) {
      const bookingDate = this.applyBookingDateFilter();
      this.openFocusedBooking(this.data.focusBookingId, () => {
        if (bookingDate) {
          this.selectActiveDate(bookingDate);
        } else if (!this.showBookingEmptyState()) {
          this.loadRunsForPreset('week');
        }
      });
      return;
    }

    this.isLoadingDates.set(true);
    this.telemetryService.getActiveDates(this.data.imei).subscribe({
      next: (dates) => {
        this.isLoadingDates.set(false);
        if (dates && dates.length > 0) {
          this.activeDates.set(dates);
          if (this.isSeeding && this.data.focusBookingId) {
            // Opened for one booking: show that booking's days, not the tracker's whole history.
            const bookingDate = this.applyBookingDateFilter();
            // Its session gives the exact day; without one, fall back to the booking's own date.
            this.openFocusedBooking(this.data.focusBookingId,
              () => this.selectActiveDate(bookingDate ?? this.activeDates()[0]?.date ?? dates[0].date));
            return;
          }
          // Automatically select and load the most recent active operating date!
          this.selectActiveDate(dates[0].date);
        } else if (!this.showBookingEmptyState()) {
          // Fallback to default preset if no specific dates detected
          this.loadRunsForPreset('week');
        }
      },
      error: (err) => {
        this.isLoadingDates.set(false);
        console.warn('Failed to fetch active dates:', err);
        if (!this.showBookingEmptyState()) {
          this.loadRunsForPreset('week');
        }
      }
    });
  }

  /**
   * On a single booking's page there is nothing to fall back to: show that booking's date and
   * say no seeding has been recorded. Returns true when it handled the situation.
   */
  private showBookingEmptyState(): boolean {
    const onlyBooking = this.data.restrictToBookingId ?? null;
    if (onlyBooking == null) return false;
    this.applyBookingDateFilter();
    this.availableRuns.set([]);
    this.selectedRunId.set(null);
    this.currentPoints.set([]);
    this.seedingDetail.set(null);
    this.isLoadingRuns.set(false);
    this.loadPhase.set(null);
    this.errorMessage.set(
      `No seeding found for Booking #${onlyBooking} till now. Please come again later.`);
    this.clearMapLayers();
    return true;
  }

  /**
   * Cuts the date strip down to the booking's own days. A day the tracker never reported still
   * gets a chip, showing no points, so the strip never comes back empty.
   * Returns the first of those days, or null when the caller gave none.
   */
  private applyBookingDateFilter(): string | null {
    const wanted = (this.data.bookingDates || []).filter(d => !!d);
    if (!wanted.length) return null;
    const known = this.activeDates();
    this.activeDates.set(wanted.map(d => known.find(k => k.date === d) ?? { date: d, pointsCount: 0 }));
    this.datesAreBookingOnly.set(true);
    return wanted[0];
  }

  /** Session to select once the runs of the focused booking's date arrive (used once). */
  private pendingFocus: { bookingId: number; sessionId: number | null } | null = null;

  /**
   * Finds the booking's first session on this tracker (field-work API) and opens its date with that
   * session selected. Any miss (no session on this tracker, no date, request error) runs fallback.
   */
  private openFocusedBooking(bookingId: number, fallback: () => void) {
    // Spinner while the booking is looked up; every outcome continues into fetchRuns, which clears it.
    this.isLoadingRuns.set(true);
    this.fieldWorkService.getBooking(bookingId).subscribe({
      next: (res) => {
        const sessions = (res?.sessions || [])
          .filter(s => !s.deviceImei || s.deviceImei === this.data.imei)
          .sort((a, b) => (a.startTime || '').localeCompare(b.startTime || ''));
        const first = sessions[0];
        const date = first?.sessionDate || first?.startTime?.substring(0, 10);
        if (!first || !date) {
          fallback();
          return;
        }
        // Opened for one booking: the date strip shows only the days that booking touched,
        // not every day the tracker worked.
        const bookingDates: string[] = [];
        for (const sn of sessions) {
          const d = sn.sessionDate || sn.startTime?.substring(0, 10);
          if (d && !bookingDates.includes(d)) bookingDates.push(d);
        }
        if (bookingDates.length) {
          const known = this.activeDates();
          this.activeDates.set(bookingDates.map(d =>
            known.find(k => k.date === d) ?? { date: d, pointsCount: 0 }));
          this.datesAreBookingOnly.set(true);
        }
        this.pendingFocus = { bookingId, sessionId: first.sessionId ?? null };
        this.selectActiveDate(date);
      },
      error: () => fallback()
    });
  }

  selectActiveDate(dateStr: string) {
    this.selectedActiveDate.set(dateStr);
    this.activeTimeline.set('custom');
    this.showCustomRange.set(false);

    const [year, month, day] = dateStr.split('-').map(num => parseInt(num, 10));
    const start = new Date(year, month - 1, day, 0, 0, 0);
    const end = new Date(year, month - 1, day, 23, 59, 59);

    this.startDateCtrl.setValue(start);
    this.endDateCtrl.setValue(end);
    this.fetchRuns(start, end);
  }

  /* Timeline Filter Controls */
  setTimeline(preset: 'today' | '3days' | 'week' | '2weeks') {
    this.selectedActiveDate.set(null);
    this.activeTimeline.set(preset);
    this.showCustomRange.set(false);
    this.rangeValidationError.set(null);
    this.loadRunsForPreset(preset);
  }

  toggleCustomRange() {
    this.showCustomRange.set(!this.showCustomRange());
    if (this.showCustomRange()) {
      this.activeTimeline.set('custom');
    }
  }

  applyCustomRange() {
    const s = this.startDateCtrl.value;
    const e = this.endDateCtrl.value;
    if (!s || !e) {
      this.rangeValidationError.set('Please select both start and end dates.');
      return;
    }

    // Strict 14-day / 2-week validation
    const diffDays = Math.ceil(Math.abs(e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays > 14) {
      this.rangeValidationError.set('Maximum time range is 14 days (2 weeks) to ensure optimal system performance.');
      return;
    }

    this.rangeValidationError.set(null);
    this.fetchRuns(s, e);
  }

  private loadRunsForPreset(preset: 'today' | '3days' | 'week' | '2weeks') {
    const end = new Date();
    const start = new Date();

    switch (preset) {
      case 'today': start.setHours(0, 0, 0, 0); break;
      case '3days': start.setDate(start.getDate() - 3); break;
      case 'week': start.setDate(start.getDate() - 7); break;
      case '2weeks': start.setDate(start.getDate() - 14); break;
    }

    this.fetchRuns(start, end);
  }

  private toLocalIso(d: Date): string {
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  private fetchRuns(start: Date, end: Date) {
    if (!this.data.imei) return;

    this.isLoadingRuns.set(true);
    this.errorMessage.set(null);
    this.stopPlayback();

    const startIso = this.toLocalIso(start);
    const endIso = this.toLocalIso(end);

    if (this.isSeeding) {
      this.fetchSeedingSessions(startIso, endIso);
      return;
    }

    this.telemetryService.getRunsForMachine(this.data.imei, startIso, endIso).subscribe({
      next: (runs) => {
        this.isLoadingRuns.set(false);
        if (runs && runs.length > 0) {
          this.availableRuns.set(runs);
          this.onSelectRun(runs[0].id);
        } else {
          this.availableRuns.set([]);
          this.selectedRunId.set(null);
          this.currentPoints.set([]);
          this.errorMessage.set('No field operations / journey runs detected in this timeframe.');
          this.clearMapLayers();
        }
      },
      error: (err) => {
        this.isLoadingRuns.set(false);
        this.errorMessage.set(err.error?.message || 'Failed to retrieve telemetry runs.');
        console.error(err);
      }
    });
  }

  onSelectRun(runId: string) {
    // Already showing this run with its points: nothing to fetch again
    if (this.selectedRunId() === runId && this.currentPoints().length > 0) {
      return;
    }
    this.selectedRunId.set(runId);
    this.stopPlayback();
    this.activePointIndex.set(0);

    if (this.isSeeding) {
      this.loadSeedingSession(runId);
      this.loadFieldWork(runId);
      return;
    }

    this.telemetryService.getRunDetails(runId).subscribe({
      next: (details) => {
        if (details && details.points) {
          this.currentPoints.set(details.points);
          this.resolveLocationFromPoints(details.points);
          this.renderJourneyOnMap();
        }
      },
      error: (err) => {
        console.error('Failed to load run details', err);
      }
    });
  }

  /* ---------------- Seeding source (Field Journey page) ---------------- */

  private fetchSeedingSessions(startIso: string, endIso: string) {
    // Several paths can land on the same day (focused booking, date chip, initial load);
    // listing it again would only repeat the request.
    const key = `${startIso}|${endIso}`;
    if (key === this.sessionsKey && (this.availableRuns().length > 0 || this.isLoadingRuns())) {
      return;
    }
    this.sessionsKey = key;
    this.trackSub?.unsubscribe();
    this.loadPhase.set('sessions');
    this.seedingService.listSessions(this.data.imei, startIso, endIso).subscribe({
      next: (sessions) => {
        this.isLoadingRuns.set(false);
        this.loadPhase.set(null);
        const focus = this.pendingFocus;
        this.pendingFocus = null;
        const onlyBooking = this.data.restrictToBookingId ?? null;
        let runs = (sessions || [])
          .filter(s => s.dataSource === 'TRACKER' || s.dataSource === 'APP')
          .sort((a, b) => b.startTime.localeCompare(a.startTime))
          .map(s => this.toJourneyRun(s));
        if (onlyBooking != null) {
          // One booking's page: its runs only. Another booking's work on the same tracker and
          // day is not this booking's, and selecting it would show the wrong journey.
          runs = runs.filter(r => r.rentalBookingId === onlyBooking);
        }
        if (runs.length > 0) {
          this.availableRuns.set(runs);
          this.loadFieldWorkAcres(runs, endIso);
          // A searched booking picks its own session; otherwise the latest run, as before.
          const focused = focus
            ? (runs.find(r => focus.sessionId != null && r.sessionId === focus.sessionId)
               ?? runs.find(r => r.rentalBookingId === focus.bookingId))
            : undefined;
          this.onSelectRun((focused ?? runs[0]).id);
        } else {
          this.availableRuns.set([]);
          this.selectedRunId.set(null);
          this.currentPoints.set([]);
          this.seedingDetail.set(null);
          this.errorMessage.set(onlyBooking != null
            ? `No seeding found for Booking #${onlyBooking} till now. Please come again later.`
            : 'No seeding sessions in this timeframe. New field work appears here within about 15 minutes of being recorded.');
          this.clearMapLayers();
        }
      },
      error: (err) => {
        this.isLoadingRuns.set(false);
        this.loadPhase.set(null);
        this.errorMessage.set(err.error?.message || 'Failed to retrieve seeding sessions.');
        console.error(err);
      }
    });
  }

  /** Stored v2 figures of the listed sessions (from the earliest listed start, so none is cut off). */
  private loadFieldWorkAcres(runs: JourneyRun[], endIso: string) {
    const from = runs.map(r => r.startTime).reduce((a, b) => (a < b ? a : b));
    const key = `${from}|${endIso}|${runs.length}`;
    if (key === this.fieldWorkAcresKey) return;
    this.fieldWorkAcresKey = key;
    this.fieldWorkAcres.set(new Map());
    this.fieldWorkService.listSessions(from, endIso, this.data.imei).subscribe({
      next: rows => (rows || []).forEach(r =>
        this.setFieldWorkAcres(r.sessionId, r.verdict, r.verifiedAcres, r.probableAcres)),
      error: err => console.error('Failed to load field work v2 figures', err)
    });
  }

  private loadSeedingSession(runId: string) {
    const run = this.availableRuns().find(r => r.id === runId);
    if (!run?.sessionId) return;
    this.trackSub?.unsubscribe();
    this.loadPhase.set('download');
    this.downloadedBytes.set(0);
    this.totalBytes.set(null);
    this.loadedPointCount.set(null);
    this.trackSub = this.seedingService.getSessionDetailWithProgress(run.sessionId).subscribe({
      next: (event) => {
        if (event.type === HttpEventType.DownloadProgress) {
          this.downloadedBytes.set(event.loaded);
          this.totalBytes.set(event.total ?? null);
          return;
        }
        if (event.type !== HttpEventType.Response) return;
        const detail = event.body;
        if (!detail || this.selectedRunId() !== runId) return; // user already picked another run
        this.loadPhase.set('process');
        this.loadedPointCount.set(detail.points?.length ?? 0);
        // Let the overlay update between phases; a full day is ~30,000 points
        setTimeout(() => this.applySeedingDetail(runId, run, detail), 30);
      },
      error: (err) => {
        this.loadPhase.set(null);
        this.errorMessage.set(err.error?.message || 'Failed to load the seeding session.');
        console.error('Failed to load seeding session', err);
      }
    });
  }

  private applySeedingDetail(runId: string, run: JourneyRun, detail: SeedingSessionDetail) {
    if (this.selectedRunId() !== runId) return;
    {
        this.seedingDetail.set(detail);
        const points = this.toJourneyPoints(detail.points);
        this.currentPoints.set(points);

        // Header and state pills use the figures recalculated from the raw rows
        const counts = { field: 0, road: 0, stopped: 0, unknown: 0 };
        for (const p of points) {
          counts[p.state.toLowerCase() as 'field' | 'road' | 'stopped' | 'unknown']++;
        }
        const acres = detail.metrics?.acresMin ?? run.fieldAcresWorked ?? 0;
        this.availableRuns.update(list => list.map(r => r.id !== runId ? r : {
          ...r,
          fieldAcresWorked: acres,
          acresUpperBound: detail.metrics?.acresMax ?? r.acresUpperBound,
          co2PreventedTons: Math.round(acres * 3.21 * 100) / 100,
          qualityGrade: detail.metrics?.qualityGrade ?? r.qualityGrade,
          fieldWorkHours: (detail.metrics?.workingSeconds ?? 0) / 3600,
          stateCounts: counts,
          totalPoints: points.length
        }));

        this.resolveLocationFromPoints(points);
        this.loadPhase.set('render');
        setTimeout(() => {
          if (this.selectedRunId() !== runId) return;
          this.renderJourneyOnMap();
          this.loadPhase.set(null);
        }, 30);
    }
  }

  private toJourneyRun(s: SeedingSession): JourneyRun {
    const acres = s.acresMin ?? 0;
    return {
      id: String(s.id),
      sessionId: s.id,
      sessionName: s.sessionName,
      qualityGrade: s.qualityGrade,
      acresUpperBound: s.acresMax,
      rentalBookingId: s.rentalBookingId,
      dataSource: s.dataSource,
      sessionSource: s.source,
      machineId: s.deviceImei || this.data.imei,
      machineName: this.data.machineName || 'Super Seeder (1,990 mm)',
      operatorName: this.data.farmerName || '',
      locationName: '',
      district: this.data.district || '',
      date: s.sessionDate,
      startTime: s.startTime,
      endTime: s.endTime,
      workingWidthMm: 1990,
      workingWidthM: 1.99,
      totalDistanceKm: (s.creditedDistanceMinM ?? 0) / 1000,
      fieldWorkHours: (s.workingSeconds ?? 0) / 3600,
      fieldAcresWorked: acres,
      co2PreventedTons: Math.round(acres * 3.21 * 100) / 100,
      overallConfidence: 0,
      stateCounts: { field: 0, road: 0, stopped: 0, unknown: 0 },
      totalPoints: 0
    };
  }

  /**
   * Every usable raw row becomes a map point, drawn at its display position (the raw position, or
   * the estimated one inside a GNSS hold). Rows the server excluded (duplicates, no GPS fix) are
   * not drawn. Only points inside the session can be FIELD; approach/departure are shown but never
   * counted.
   */
  private toJourneyPoints(rows: SeedingTrackPoint[]): JourneyPoint[] {
    // displayLatitude/Longitude come from the newer backend; fall back to raw if absent
    const usable = rows
      .map(r => ({
        ...r,
        displayLatitude: r.displayLatitude ?? r.latitude,
        displayLongitude: r.displayLongitude ?? r.longitude,
        estimated: !!r.estimated
      }))
      .filter(r => !r.excludedReason && r.displayLatitude != null && r.displayLongitude != null);
    const points: JourneyPoint[] = usable.map((r, i) => {
      const state = this.seedingState(r);
      const movementText = MOVEMENT_TEXT[r.movement || ''] || r.movement || '';
      const xyz = parseAxis(r.axis);
      const phaseText = r.phase === 'BEFORE' ? 'Approach (before session)'
        : r.phase === 'AFTER' ? 'Departure (after session)' : 'Seeding session';
      return {
        index: i,
        timestamp: r.timestamp,
        lat: r.displayLatitude as number,
        lng: r.displayLongitude as number,
        rawLat: r.latitude ?? undefined,
        rawLng: r.longitude ?? undefined,
        speed: r.speed ?? 0,
        heading: r.angle ?? 0,
        altitude: r.altitude ?? 0,
        satellites: r.satellites ?? 0,
        state,
        pattern: r.estimated
          ? `${phaseText} · Position estimated during GPS hold`
          : `${phaseText} · ${movementText}`,
        confidence: 0,
        distanceToRoad: 0,
        cropProbability: 0,
        isParallelPass: false,
        estimated: r.estimated,
        phase: r.phase,
        movement: r.movement,
        ignition: r.ignition,
        accuracyM: r.accuracyM,
        axisX: xyz ? xyz[0] : null,
        axisY: xyz ? xyz[1] : null,
        axisZ: xyz ? xyz[2] : null,
        batteryLevel: r.batteryLevel ?? null,
        batteryVoltageMv: r.batteryVoltageMv ?? null,
        externalVoltageMv: r.externalVoltageMv ?? null
      };
    });
    this.addSwaths(points);
    return points;
  }

  private seedingState(r: SeedingTrackPoint): 'FIELD' | 'ROAD' | 'STOPPED' | 'UNKNOWN' {
    const m = r.movement || '';
    if (m === 'TRANSIT') return 'ROAD';
    if (r.phase !== 'SESSION') {
      return (m === 'HOLD' || m === 'IDLE' || m === 'START' || m === 'RELEASE_STOP') ? 'STOPPED' : 'UNKNOWN';
    }
    if (r.estimated || m === 'WORK' || m === 'RELEASE_CRAWL' || m === 'RELEASE_STOP_THEN_CRAWL') return 'FIELD';
    if (m === 'HOLD' || m === 'IDLE' || m === 'START' || m === 'RELEASE_STOP') return 'STOPPED';
    return 'UNKNOWN';
  }

  /** 1,990 mm swath rectangles along FIELD segments (at most ~4,000 polygons for map performance). */
  private addSwaths(points: JourneyPoint[]) {
    const fieldCount = points.filter(p => p.state === 'FIELD').length;
    const stride = Math.max(1, Math.ceil(fieldCount / 4000));
    const halfWidth = 0.995;
    let n = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      if (b.state !== 'FIELD' || a.state !== 'FIELD') continue;
      if ((n++ % stride) !== 0) continue;
      const mPerDegLat = 111195;
      const mPerDegLng = 111195 * Math.cos(a.lat * Math.PI / 180);
      const dx = (b.lng - a.lng) * mPerDegLng;
      const dy = (b.lat - a.lat) * mPerDegLat;
      const len = Math.hypot(dx, dy);
      if (len < 0.3) continue;
      const nx = (-dy / len) * halfWidth / mPerDegLng;
      const ny = (dx / len) * halfWidth / mPerDegLat;
      b.swathCoordinates = [
        [a.lat + ny, a.lng + nx],
        [b.lat + ny, b.lng + nx],
        [b.lat - ny, b.lng - nx],
        [a.lat - ny, a.lng - nx]
      ];
    }
  }

  private resolveLocationFromPoints(points: TelemetryPoint[]) {
    if (!points || points.length === 0) return;
    if (this.data?.district && !this.locationDistrict()) {
      this.locationDistrict.set(this.data.district);
    }
    const fieldPt = points.find(p => p.state === 'FIELD' && p.lat && p.lng);
    const pt = fieldPt || points[Math.floor(points.length / 2)] || points[0];
    if (!pt || !pt.lat || !pt.lng) return;

    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${pt.lat}&lon=${pt.lng}&zoom=14&addressdetails=1&accept-language=en`;
    fetch(url, { headers: { 'User-Agent': 'AgriTrack-FieldJourney/1.0' } })
      .then(res => res.json())
      .then(data => {
        if (data && data.address) {
          const addr = data.address;
          const rawDistrict = addr.county || addr.district || addr.state_district || addr.city || this.data?.district || 'Punjab';
          const village = addr.village || addr.hamlet || addr.town || addr.suburb || addr.neighbourhood || addr.road || addr.locality || '';
          const cleanDistrict = rawDistrict.replace(/\s+District$/i, '').trim();
          this.locationDistrict.set(cleanDistrict);
          if (village && village.toLowerCase() !== cleanDistrict.toLowerCase()) {
            this.locationVillage.set(village);
          }
        }
      })
      .catch(err => {
        console.warn('Reverse geocoding error:', err);
        if (this.data?.district) {
          this.locationDistrict.set(this.data.district);
        }
      });
  }

  /* Map & Visualization Engine */
  private initMap() {
    const el = document.getElementById('field-journey-map-dialog');
    if (!el) return;

    this.map = L.map('field-journey-map-dialog', {
      center: [31.7131, 73.9783],
      zoom: 16,
      zoomControl: false,
      attributionControl: false
    });

    L.control.zoom({ position: 'topright' }).addTo(this.map);

    this.streetLayer = L.tileLayer('https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
      maxZoom: 20,
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3']
    });

    this.satelliteLayer = L.tileLayer('https://{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
      maxZoom: 20,
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3']
    });

    this.satelliteLayer.addTo(this.map);

    // On a page (rather than a full-screen dialog) the box settles after the map is built, and
    // Leaflet keeps the stale size until told otherwise - tiles then cover only part of the panel.
    this.map.invalidateSize();
    if (typeof ResizeObserver !== 'undefined') {
      this.mapResizeObserver = new ResizeObserver(() => {
        if (this.mapResizeFrame !== null) cancelAnimationFrame(this.mapResizeFrame);
        this.mapResizeFrame = requestAnimationFrame(() => {
          if (!this.map) return;
          this.map.invalidateSize();
          // Only while the layout settles: after that the view is the user's to pan and zoom
          if (this.needsRefit && this.lastFitBounds) {
            this.map.fitBounds(this.lastFitBounds, { padding: [50, 50], maxZoom: 16 });
            this.needsRefit = false;
          }
        });
      });
      this.mapResizeObserver.observe(el);
    }
  }

  private mapResizeObserver: ResizeObserver | null = null;
  private mapResizeFrame: number | null = null;
  /** Bounds of the track on screen, re-applied once the panel has finished sizing. */
  private lastFitBounds: L.LatLngBounds | null = null;
  private needsRefit = false;
  /** Guards against repeating a request the view has already made. */
  private sessionsKey: string | null = null;
  private fieldWorkAcresKey: string | null = null;

  toggleBaseMap() {
    if (!this.map || !this.streetLayer || !this.satelliteLayer) return;
    this.isSatellite.set(!this.isSatellite());
    if (this.isSatellite()) {
      this.map.removeLayer(this.streetLayer);
      this.satelliteLayer.addTo(this.map);
    } else {
      this.map.removeLayer(this.satelliteLayer);
      this.streetLayer.addTo(this.map);
    }
  }

  toggleSwath() {
    this.showSwathPolygons.set(!this.showSwathPolygons());
    this.swathPolygons.forEach(p => {
      if (this.showSwathPolygons()) {
        p.addTo(this.map);
      } else {
        this.map.removeLayer(p);
      }
    });
  }

  setFilterState(state: 'ALL' | 'FIELD' | 'ROAD' | 'STOPPED' | 'UNKNOWN') {
    this.filterState.set(state);
    this.renderJourneyOnMap();
  }

  private clearMapLayers() {
    this.pathPolylines.forEach(l => this.map?.removeLayer(l));
    this.pathPolylines = [];
    this.swathPolygons.forEach(p => this.map?.removeLayer(p));
    this.swathPolygons = [];
    this.photoLayers.forEach(m => this.map?.removeLayer(m));
    this.photoLayers = [];
    if (this.tractorMarker) {
      this.map?.removeLayer(this.tractorMarker);
      this.tractorMarker = undefined;
    }
  }

  private renderJourneyOnMap() {
    if (!this.map) return;
    this.clearMapLayers();

    const points = this.currentPoints();
    if (!points || points.length === 0) return;

    let currentSegment: L.LatLngExpression[] = [];
    let currentState = points[0].state;
    let currentEstimated = !!points[0].estimated;

    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const isFiltered = this.filterState() !== 'ALL' && pt.state !== this.filterState();
      const ptEstimated = !!pt.estimated;

      if (pt.state !== currentState || ptEstimated !== currentEstimated || i === points.length - 1) {
        if (i === points.length - 1) currentSegment.push([pt.lat, pt.lng]);
        if (currentSegment.length > 1) {
          const color = this.getStateColor(currentState);
          const polyline = L.polyline(currentSegment, {
            color: color,
            weight: currentState === 'FIELD' ? 4 : 3,
            opacity: isFiltered ? 0.2 : (currentEstimated ? 0.6 : 0.9),
            // Estimated (GPS hold) stretches are dashed so they are never mistaken for measured track
            dashArray: currentEstimated ? '2, 7' : (currentState === 'ROAD' ? '8, 6' : undefined)
          }).addTo(this.map);
          this.pathPolylines.push(polyline);
        }
        // Start the next segment at the last point so the line stays continuous
        const last = currentSegment.length > 0 ? currentSegment[currentSegment.length - 1] : null;
        currentSegment = last ? [last] : [];
        currentState = pt.state;
        currentEstimated = ptEstimated;
      }

      currentSegment.push([pt.lat, pt.lng]);

      // 1,990 mm Swath Polygons
      if (pt.swathCoordinates && pt.swathCoordinates.length === 4) {
        const polygon = L.polygon(pt.swathCoordinates as any, {
          color: '#10b981',
          fillColor: '#10b981',
          fillOpacity: isFiltered ? 0.05 : 0.35,
          weight: 1
        });
        if (this.showSwathPolygons()) polygon.addTo(this.map);
        this.swathPolygons.push(polygon);
      }
    }

    // Tractor Marker
    const startPt = points[this.activePointIndex()];
    const tractorIcon = L.divIcon({
      className: 'tractor-live-marker',
      html: `
        <div style="
          width: 32px; height: 32px; border-radius: 50%;
          background: #10b981; border: 2px solid white;
          box-shadow: 0 0 14px rgba(16,185,129,0.8);
          display: flex; align-items: center; justify-content: center;
          color: white; font-size: 16px;
        ">🚜</div>
      `,
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });

    this.tractorMarker = L.marker([startPt.lat, startPt.lng], { icon: tractorIcon }).addTo(this.map);

    if (this.isSeeding) {
      this.renderPhotoMarkers();
    }

    // Fit map bounds (Restricted to maxZoom 16 so it never over-zooms)
    const latLngs = points.map(p => [p.lat, p.lng] as [number, number]);
    if (latLngs.length > 0) {
      this.lastFitBounds = L.latLngBounds(latLngs);
      this.map.fitBounds(this.lastFitBounds, { padding: [50, 50], maxZoom: 16 });
      // The panel is still settling on first paint; frame it again once it has
      this.needsRefit = true;
    }
    this.renderFieldWorkOverlay();
  }

  private getStateColor(state: string): string {
    switch (state) {
      case 'FIELD': return '#10b981';
      case 'ROAD': return '#3b82f6';
      case 'STOPPED': return '#f59e0b';
      default: return '#94a3b8';
    }
  }

  /* Playback Engine */
  togglePlayback() {
    if (this.isPlaying()) {
      this.stopPlayback();
    } else {
      this.startPlayback();
    }
  }

  startPlayback() {
    this.isPlaying.set(true);

    // If at the end of trajectory, rewind to start
    if (this.activePointIndex() >= this.currentPoints().length - 1) {
      this.activePointIndex.set(0);
    }

    // Zoom in to tractor point with calibrated zoom level 16 (matching field + village overview)
    const pt = this.activePoint();
    if (pt && this.map) {
      this.map.flyTo([pt.lat, pt.lng], 16, { animate: true, duration: 1.0 });
    }

    const speedMs = Math.max(80, Math.floor(400 / this.playbackSpeed()));
    // Above 8x, skip ahead several points per tick (a full day at 1 point/second is ~28,000 points)
    const step = Math.max(1, Math.round(this.playbackSpeed() / 8));

    this.playbackIntervalId = setInterval(() => {
      const last = this.currentPoints().length - 1;
      if (this.activePointIndex() >= last) {
        this.stopPlayback();
        return;
      }
      const nextIdx = Math.min(last, this.activePointIndex() + step);
      this.activePointIndex.set(nextIdx);
      this.updateTractorMarker();
    }, speedMs);
  }

  stopPlayback() {
    this.isPlaying.set(false);
    if (this.playbackIntervalId) {
      clearInterval(this.playbackIntervalId);
      this.playbackIntervalId = null;
    }
  }

  setSpeed(speed: number) {
    this.playbackSpeed.set(speed);
    if (this.isPlaying()) {
      this.stopPlayback();
      this.startPlayback();
    }
  }

  onScrub(event: any) {
    const idx = parseInt(event.target.value, 10);
    this.activePointIndex.set(idx);
    this.updateTractorMarker();
  }

  /** Seeding timestamps are already Pakistan local time; other sources are shown in +0500 (same as the header). */
  get tz(): string | undefined {
    return this.isSeeding ? undefined : '+0500';
  }

  /** Mouse position over the timeline (percent), null when the mouse is elsewhere. */
  hoverPct = signal<number | null>(null);
  private hoverIndex = signal(0);

  /** Time of the GPS point under the mouse; the slider runs by point, so the thumb geometry is matched. */
  hoverTime = computed(() => this.currentPoints()[this.hoverIndex()]?.timestamp ?? null);

  onScrubHover(ev: MouseEvent) {
    const n = this.currentPoints().length;
    if (n < 2) return;
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const thumb = 16; // the thumb's centre runs from thumb/2 to width - thumb/2
    const frac = Math.min(1, Math.max(0, (ev.clientX - r.left - thumb / 2) / Math.max(1, r.width - thumb)));
    this.hoverIndex.set(Math.round(frac * (n - 1)));
    this.hoverPct.set(Math.min(100, Math.max(0, (ev.clientX - r.left) / r.width * 100)));
  }

  /**
   * Clock marks along the bar (every 30 min, 1 h, 2 h or 6 h, by the track's length). Each mark sits at
   * the first GPS point at or after that time, because the slider moves point by point, not by clock.
   * Marks too close to each other or to the bar's ends are dropped.
   */
  timeTicks = computed<{ pct: number; label: string }[]>(() => {
    const pts = this.currentPoints();
    const n = pts.length;
    if (n < 2) return [];
    const ms = pts.map(p => Date.parse(p.timestamp));
    const first = ms[0];
    const last = ms[n - 1];
    if (isNaN(first) || isNaN(last) || last <= first) return [];
    const span = last - first;
    const H = 3600_000;
    const step = span <= 3 * H ? H / 2 : span <= 8 * H ? H : span <= 24 * H ? 2 * H : 6 * H;
    // first boundary after the start, on the clock of the timestamps (whole half-hours / hours)
    const d = new Date(first);
    d.setMinutes(step < H && d.getMinutes() >= 30 ? 30 : 0, 0, 0);
    let b = d.getTime();
    while (b <= first) b += step;
    const out: { pct: number; label: string }[] = [];
    let i = 0;
    let lastPct = -100;
    for (; b < last && out.length < 40; b += step) {
      while (i < n && ms[i] < b) i++;
      if (i >= n) break;
      const pct = (i / (n - 1)) * 100;
      if (pct < 6 || pct > 94 || pct - lastPct < 7) continue;
      const t = new Date(b);
      const h = t.getHours() % 12 || 12;
      const label = t.getMinutes() ? `${h}:${String(t.getMinutes()).padStart(2, '0')}` : `${h} ${t.getHours() < 12 ? 'AM' : 'PM'}`;
      out.push({ pct, label });
      lastPct = pct;
    }
    return out;
  });

  private updateTractorMarker() {
    const pt = this.activePoint();
    if (!pt || !this.tractorMarker || !this.map) return;
    this.tractorMarker.setLatLng([pt.lat, pt.lng]);

    // Keep tractor centered/in-view smoothly as it travels
    if (!this.map.getBounds().contains([pt.lat, pt.lng])) {
      this.map.panTo([pt.lat, pt.lng], { animate: true, duration: 0.3 });
    }
  }

  /* Helpers */
  getPercent(state: 'field' | 'road' | 'stopped' | 'unknown'): number {
    const run = this.currentRun();
    if (!run || !run.stateCounts || !run.totalPoints || run.totalPoints === 0) return 0;
    const count = run.stateCounts[state] || 0;
    return Math.round((count / run.totalPoints) * 100);
  }

  getRoadProximityBar(meters?: number): number {
    if (meters == null) return 0;
    return Math.min(100, Math.max(10, (meters / 150) * 100));
  }

  getSpeedBar(kmh: number): number {
    return Math.min(100, (kmh / 35) * 100);
  }

  getCompassBearing(deg: number): string {
    const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
    const idx = Math.round(((deg % 360) + 360) % 360 / 22.5) % 16;
    return directions[idx];
  }
}
