import { Component, computed, input, output } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { FieldWorkSessionDetail } from '../../../../core/services/field-work.service';

/** Map colours of the v2 track classes; shared with the map overlay in the Field Journey dialog. */
export const FIELD_WORK_COLORS = {
  VERIFIED: '#22c55e',
  PROBABLE: '#f59e0b',
  STRIP: '#f87171',
  TRAVEL: '#94a3b8',
  ROAD: '#60a5fa',
  FROZEN: '#fbbf24',
  UNRELIABLE: '#f43f5e',
  ARRIVE: '#38bdf8',
  DEPART: '#c084fc',
  OUTLINE: '#ffffff'
} as const;

/**
 * Field-work v2 figures of one seeding session for the Field Journey details panel: verdict,
 * verified / probable acres next to the v1 figure, fields, reasons and the map legend.
 */
@Component({
  selector: 'app-field-work-v2-panel',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatProgressSpinnerModule, DecimalPipe, DatePipe],
  template: `
    <div class="fw-loading" *ngIf="loading()">
      <mat-spinner diameter="22"></mat-spinner>
      <span>Looking for parallel passes…</span>
    </div>

    <div class="fw-error" *ngIf="!loading() && error()">
      <mat-icon>error_outline</mat-icon>
      <span>{{ error() }}</span>
      <button (click)="retry.emit()">Retry</button>
    </div>

    <ng-container *ngIf="!loading() && !error() && detail() as d">
      <div class="fw-verdict" [ngClass]="verdictClass()">
        <mat-icon>{{ verdictIcon() }}</mat-icon>
        <div>
          <div class="v-title">{{ verdictTitle() }}</div>
          <div class="v-sub">{{ verdictSub() }}</div>
        </div>
      </div>

      <div class="fw-acres" *ngIf="d.verdict !== 'NOT_VERIFIABLE' && d.verdict !== 'NO_DATA' && d.verdict !== 'ERROR'">
        <div class="ac verified">
          <span class="lbl">Verified</span>
          <span class="val">{{ d.analysis.verifiedAcres | number:'1.2-2' }}<small>Ac</small></span>
        </div>
        <div class="ac probable">
          <span class="lbl">Probable</span>
          <span class="val">{{ d.analysis.probableAcres | number:'1.2-2' }}<small>Ac</small></span>
        </div>
      </div>

      <div class="fw-split" *ngIf="d.analysis.fields.length"
           title="Measured = recorded movement (GPS holds reconstructed from their 10 m updates). Estimated = gaps between passes the frozen position did not record, bounded by the seeder's working time.">
        <span>Measured <b>{{ d.analysis.measuredAcres | number:'1.2-2' }}</b> Ac</span>
        <span *ngIf="d.analysis.estimatedAcres > 0">+ estimated <b>{{ d.analysis.estimatedAcres | number:'1.2-2' }}</b> Ac (frozen GPS)</span>
      </div>
      <div class="fw-gps" *ngIf="d.verdict !== 'NOT_VERIFIABLE' && d.verdict !== 'NO_DATA' && d.verdict !== 'ERROR'">
        <mat-icon>gps_fixed</mat-icon>
        <span>
          Seeder on {{ mins(d.analysis.seederOnSeconds) }} min
          · position frozen {{ mins(d.analysis.frozenSeconds) }} min
          · GPS unreliable {{ mins(d.analysis.gpsUnreliableSeconds) }} min
          <em *ngIf="d.analysis.holdProne">· tracker freezes at seeding speed (Static Navigation)</em>
        </span>
      </div>
      <div class="fw-stats" *ngIf="d.analysis.fields.length">
        <div><span>Fields</span><b>{{ d.analysis.fields.length }}</b></div>
        <div><span>Passes</span><b>{{ passes() }}</b></div>
        <div><span>Pass spacing</span><b>{{ d.analysis.medianSpacingM != null ? (d.analysis.medianSpacingM | number:'1.1-1') + ' m' : '—' }}</b></div>
        <div><span>Covered</span><b>{{ d.analysis.coveragePct != null ? (d.analysis.coveragePct | number:'1.0-0') + '%' : '—' }}</b></div>
        <div><span>Not counted</span><b>{{ (d.analysis.excludedTravelM / 1000) | number:'1.1-1' }} km</b></div>
        <div title="Supporting evidence only; the motion pattern decides"><span>Vibration</span><b>{{ d.analysis.vibrationAvailable ? 'Yes' : 'No data' }}</b></div>
      </div>

      <div class="fw-sat" *ngIf="d.rentalBookingId" [class.ok]="d.satelliteEligible">
        <mat-icon>{{ d.satelliteEligible ? 'satellite_alt' : 'block' }}</mat-icon>
        <span *ngIf="d.satelliteEligible">Eligible for satellite check (≥ {{ d.satelliteMinVerifiedAcres | number:'1.0-2' }} verified acre, completion photo present)</span>
        <span *ngIf="!d.satelliteEligible && !d.endPhotoPresent">No satellite check: booking has no completion photo</span>
        <span *ngIf="!d.satelliteEligible && d.endPhotoPresent">No satellite check: less than {{ d.satelliteMinVerifiedAcres | number:'1.0-2' }} verified acre</span>
      </div>

      <div class="fw-fields" *ngIf="d.analysis.fields.length">
        <button class="field-row" *ngFor="let f of d.analysis.fields" (click)="focusField.emit(f.no)" title="Zoom to this field">
          <span class="fno">{{ f.no }}</span>
          <span class="fmain">
            <b>{{ (f.verifiedAcres + f.probableAcres) | number:'1.2-2' }} Ac</b>
            <small *ngIf="f.probableAcres > 0 && f.verifiedAcres > 0"> ({{ f.verifiedAcres | number:'1.2-2' }} verified)</small>
            <small *ngIf="f.verifiedAcres === 0"> probable</small>
            <small *ngIf="f.estimatedAcres > 0" title="Gaps the frozen position did not record"> · {{ f.estimatedAcres | number:'1.2-2' }} est.</small>
            <span class="pat" [class.none]="f.verifiedAcres === 0">{{ patternLabel(f.pattern, f.verifiedAcres > 0) }}</span>
            <span class="fsub">{{ f.strips }} passes · {{ turnsLabel(f.uTurns, f.cornerTurns) }} · {{ f.medianSpacingM != null ? (f.medianSpacingM | number:'1.1-1') + ' m apart' : '' }}
              · {{ f.firstTime | date:'h:mm a' }}–{{ f.lastTime | date:'h:mm a' }}</span>
          </span>
          <mat-icon>center_focus_strong</mat-icon>
        </button>
      </div>

      <ul class="fw-reasons" *ngIf="d.analysis.reasons.length">
        <li *ngFor="let r of d.analysis.reasons">{{ r }}</li>
      </ul>

      <div class="fw-map" *ngIf="d.analysis.lines.length">
        <button class="overlay-btn" [class.on]="overlayOn()" (click)="toggleOverlay.emit()">
          <mat-icon>{{ overlayOn() ? 'visibility' : 'visibility_off' }}</mat-icon>
          {{ overlayOn() ? 'Showing v2 on map' : 'Show v2 on map' }}
        </button>
        <div class="legend">
          <span><i class="sw" [style.background]="c.VERIFIED"></i>Verified pass</span>
          <span><i class="sw" [style.background]="c.PROBABLE"></i>Probable pass</span>
          <span><i class="dash" [style.border-color]="c.STRIP"></i>Straight, not a field</span>
          <span><i class="dash dot" [style.border-color]="c.TRAVEL"></i>Turns / moves</span>
          <span><i class="dash" [style.border-color]="c.ROAD"></i>Road speed</span>
          <span><i class="dash dot" [style.border-color]="c.FROZEN"></i>Frozen position (reconstructed)</span>
          <span><i class="dash dot" [style.border-color]="c.UNRELIABLE"></i>GPS jump (unreliable)</span>
          <span><i class="box"></i>Field outline</span>
          <span><i class="dash wide" [style.border-color]="c.ARRIVE"></i>Coming to the field</span>
          <span><i class="dash wide" [style.border-color]="c.DEPART"></i>Leaving</span>
        </div>
      </div>
      <div class="fw-foot">{{ d.algorithmVersion }} · implement {{ d.implementWidthM | number:'1.2-2' }} m · {{ d.analysis.usedPointCount | number }} points</div>
    </ng-container>
  `,
  styles: [`
    :host { display: block; font-size: 12px; color: #e2e8f0; }
    .fw-loading, .fw-error { display: flex; align-items: center; gap: 10px; color: #94a3b8; padding: 6px 0; }
    .fw-error { color: #fca5a5; }
    .fw-error button { margin-left: auto; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.15);
      color: #e2e8f0; border-radius: 7px; padding: 3px 10px; cursor: pointer; font: inherit; }
    .fw-verdict { display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 10px; margin-bottom: 10px;
      border: 1px solid; }
    .fw-verdict mat-icon { font-size: 24px; width: 24px; height: 24px; }
    .fw-verdict .v-title { font-weight: 800; font-size: 13px; }
    .fw-verdict .v-sub { font-size: 11px; opacity: 0.85; margin-top: 2px; }
    .fw-verdict.ok { background: rgba(34,197,94,0.10); border-color: rgba(34,197,94,0.4); color: #bbf7d0; }
    .fw-verdict.ok mat-icon { color: #22c55e; }
    .fw-verdict.warn { background: rgba(245,158,11,0.10); border-color: rgba(245,158,11,0.4); color: #fde68a; }
    .fw-verdict.warn mat-icon { color: #f59e0b; }
    .fw-verdict.bad { background: rgba(239,68,68,0.10); border-color: rgba(239,68,68,0.4); color: #fecaca; }
    .fw-verdict.bad mat-icon { color: #ef4444; }
    .fw-verdict.na { background: rgba(148,163,184,0.08); border-color: rgba(148,163,184,0.3); color: #cbd5e1; }
    .fw-verdict.na mat-icon { color: #94a3b8; }
    .fw-acres { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; margin-bottom: 10px; }
    .ac { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); border-radius: 10px; padding: 8px;
      display: flex; flex-direction: column; gap: 2px; position: relative; }
    .ac .lbl { font-size: 10px; text-transform: uppercase; letter-spacing: 0.4px; color: #94a3b8; font-weight: 700; }
    .ac .val { font-size: 18px; font-weight: 800; font-family: 'JetBrains Mono', monospace; }
    .ac .val small { font-size: 10px; margin-left: 2px; color: #94a3b8; }
    .ac.verified .val { color: #4ade80; }
    .ac.probable .val { color: #fbbf24; }
    .fw-split { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11.5px; color: #cbd5e1; margin: -4px 0 8px; }
    .fw-split b { font-family: 'JetBrains Mono', monospace; color: #e2e8f0; }
    .fw-gps { display: flex; gap: 8px; align-items: flex-start; font-size: 11px; color: #94a3b8; margin-bottom: 10px; line-height: 1.4; }
    .fw-gps mat-icon { font-size: 16px; width: 16px; height: 16px; color: #64748b; flex: none; margin-top: 1px; }
    .fw-gps em { color: #fbbf24; font-style: normal; }
    .fw-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 10px; }
    .fw-stats div { background: rgba(255,255,255,0.03); border-radius: 8px; padding: 6px 8px; display: flex; flex-direction: column; }
    .fw-stats span { font-size: 10px; color: #94a3b8; }
    .fw-stats b { font-size: 13px; font-family: 'JetBrains Mono', monospace; }
    .fw-sat { display: flex; gap: 8px; align-items: center; font-size: 11px; color: #cbd5e1; padding: 7px 10px; border-radius: 8px;
      background: rgba(148,163,184,0.08); margin-bottom: 10px; }
    .fw-sat mat-icon { font-size: 17px; width: 17px; height: 17px; color: #94a3b8; }
    .fw-sat.ok { background: rgba(56,189,248,0.10); color: #bae6fd; }
    .fw-sat.ok mat-icon { color: #38bdf8; }
    .fw-fields { display: flex; flex-direction: column; gap: 5px; margin-bottom: 10px; }
    .field-row { display: flex; align-items: center; gap: 9px; text-align: left; width: 100%; cursor: pointer; font: inherit;
      color: inherit; background: rgba(34,197,94,0.06); border: 1px solid rgba(34,197,94,0.2); border-radius: 9px; padding: 7px 9px; }
    .field-row:hover { background: rgba(34,197,94,0.12); }
    .field-row .fno { width: 22px; height: 22px; border-radius: 50%; background: #22c55e; color: #052e16; font-weight: 800;
      display: inline-flex; align-items: center; justify-content: center; flex: none; }
    .field-row .fmain { display: flex; flex-direction: column; flex: 1; min-width: 0; }
    .field-row .fmain small { color: #94a3b8; font-weight: 600; }
    .field-row .fsub { font-size: 10.5px; color: #94a3b8; }
    .field-row .pat { align-self: flex-start; font-size: 10px; font-weight: 800; color: #bbf7d0; background: rgba(34,197,94,0.15);
      border: 1px solid rgba(34,197,94,0.4); border-radius: 999px; padding: 0 7px; margin: 2px 0; }
    .field-row .pat.none { color: #fde68a; background: rgba(245,158,11,0.12); border-color: rgba(245,158,11,0.4); }
    .field-row mat-icon { color: #64748b; font-size: 18px; width: 18px; height: 18px; }
    .fw-reasons { margin: 0 0 10px; padding-left: 16px; color: #cbd5e1; font-size: 11.5px; line-height: 1.45; }
    .fw-reasons li { margin-bottom: 3px; }
    .fw-map { border-top: 1px solid rgba(255,255,255,0.06); padding-top: 9px; }
    .overlay-btn { display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 11.5px; font-weight: 800;
      cursor: pointer; border-radius: 8px; padding: 6px 12px; border: 1px solid rgba(34,197,94,0.45);
      background: rgba(34,197,94,0.08); color: #bbf7d0; margin-bottom: 8px; }
    .overlay-btn.on { background: #22c55e; color: #052e16; }
    .overlay-btn mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .legend { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 10px; font-size: 10.5px; color: #cbd5e1; }
    .legend span { display: inline-flex; align-items: center; gap: 6px; }
    .legend .sw { width: 18px; height: 6px; border-radius: 2px; display: inline-block; }
    .legend .dash { width: 18px; border-top: 2px dashed; display: inline-block; }
    .legend .dash.dot { border-top-style: dotted; }
    .legend .dash.wide { border-top-width: 3px; }
    .legend .box { width: 14px; height: 10px; border: 1.5px dashed #fff; display: inline-block; }
    .fw-foot { margin-top: 8px; font-size: 10px; color: #64748b; font-family: 'JetBrains Mono', monospace; }
  `]
})
export class FieldWorkV2PanelComponent {
  detail = input<FieldWorkSessionDetail | null>(null);
  loading = input<boolean>(false);
  error = input<string | null>(null);
  overlayOn = input<boolean>(false);

  toggleOverlay = output<void>();
  focusField = output<number>();
  retry = output<void>();

  readonly c = FIELD_WORK_COLORS;

  mins(sec: number | null | undefined): number {
    return Math.round((sec || 0) / 60);
  }

  patternLabel(p: string, verified: boolean): string {
    if (!verified) return 'No regular pattern';
    switch (p) {
      case 'ROWS': return 'Back-and-forth rows';
      case 'ROUNDS': return 'Round-and-round laps';
      default: return 'Rows + laps';
    }
  }

  turnsLabel(u: number, c: number): string {
    const parts: string[] = [];
    if (u) parts.push(`${u} U-turn${u === 1 ? '' : 's'}`);
    if (c) parts.push(`${c} corner${c === 1 ? '' : 's'}`);
    return parts.length ? parts.join(', ') : 'no regular turns';
  }

  passes = computed(() => (this.detail()?.analysis.fields ?? []).reduce((n, f) => n + f.strips, 0));

  verdictClass = computed(() => {
    switch (this.detail()?.verdict) {
      case 'FIELD_WORK_VERIFIED': return 'ok';
      case 'FIELD_WORK_PROBABLE': return 'warn';
      case 'NO_FIELD_WORK': return 'bad';
      case 'UNVERIFIED': return 'warn';
      case 'SUSPICIOUS': return 'bad';
      default: return 'na';
    }
  });

  verdictIcon = computed(() => {
    switch (this.detail()?.verdict) {
      case 'FIELD_WORK_VERIFIED': return 'verified';
      case 'FIELD_WORK_PROBABLE': return 'help';
      case 'NO_FIELD_WORK': return 'cancel';
      case 'UNVERIFIED': return 'gps_off';
      case 'SUSPICIOUS': return 'report';
      default: return 'info';
    }
  });

  verdictTitle = computed(() => {
    switch (this.detail()?.verdict) {
      case 'FIELD_WORK_VERIFIED': return 'Seeding pattern found';
      case 'FIELD_WORK_PROBABLE': return 'Passes found, but no regular pattern';
      case 'NO_FIELD_WORK': return 'No seeding pattern found';
      case 'UNVERIFIED': return 'Data unverified: GPS too poor to measure';
      case 'SUSPICIOUS': return 'Suspicious data: tracker may not be on the seeder';
      case 'NO_DATA': return 'Too little tracker data';
      case 'NOT_VERIFIABLE': return 'Cannot be verified';
      default: return '';
    }
  });

  verdictSub = computed(() => {
    switch (this.detail()?.verdict) {
      case 'FIELD_WORK_VERIFIED': return 'Side-by-side passes joined by regular turns: back-and-forth rows or round-and-round laps.';
      case 'FIELD_WORK_PROBABLE': return 'Side-by-side passes, but the turns between them are not a regular rows / rounds pattern.';
      case 'NO_FIELD_WORK': return 'The machine moved, but never in side-by-side passes.';
      case 'UNVERIFIED': return 'The position jumped at road speed for much of the work, so the area could not be measured. Not counted.';
      case 'SUSPICIOUS': return this.detail()?.analysis.suspiciousReason || 'Seeder off most of the time and movement at walking pace. Not counted.';
      case 'NO_DATA': return 'Not enough usable GPS points in the session window.';
      case 'NOT_VERIFIABLE': return 'Only an operator device track (or no track) exists for this session.';
      default: return '';
    }
  });
}
