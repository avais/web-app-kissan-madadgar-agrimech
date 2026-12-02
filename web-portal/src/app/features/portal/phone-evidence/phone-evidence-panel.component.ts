import {
  Component, ElementRef, EventEmitter, Input, NgZone, OnDestroy, OnInit, Output, ViewChild, computed, inject, signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import * as L from 'leaflet';
import {
  LatLng, PhoneEvidence, PhoneEvidenceField, PhoneEvidenceService, PhonePass
} from '../../../core/services/phone-evidence.service';

/** One recorded pass on the replay timeline. */
interface ReplayPass {
  pass: PhonePass;
  field: number;
  t0: number;          // real time, ms
  t1: number;
  start: number;       // replay time, ms of real time (work clock: gaps capped)
  dur: number;
  acres: number;       // strip area of this pass
  line: L.Polyline;
  strip: L.Polygon;
}

const C_FWD = '#38bdf8';
const C_BACK = '#fb923c';
const C_FIELD = '#4ade80';
const C_EXP = '#f472b6';
const C_TURN = '#facc15';
const ACRE_M2 = 4046.856;
/** Pauses between passes longer than this are shortened in the replay (turning, breaks). */
const MAX_GAP_MS = 20_000;

/**
 * GNSS Field Verification for the District Officer: bookings whose machine tracker recorded nothing, judged
 * from the operator device's GNSS track (API and table keep the name phone-evidence). Shows the field found from the recorded passes on satellite imagery, a replay of the passes
 * in the order they were driven, the photos and where they were taken, the timer check and the verdict with
 * its reasons. Passes are drawn straightened from the recorded points; the raw GPS can be shown underneath.
 * Renders nothing for bookings without phone evidence.
 */
@Component({
  selector: 'app-phone-evidence-panel',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  template: `
    <section class="pe" *ngIf="ev() as e">
      <!-- ============ header ============ -->
      <header class="pe-head" (click)="open.set(!open())">
        <div class="pe-title">
          <span class="pe-ico"><mat-icon>satellite_alt</mat-icon></span>
          <div>
            <b>GNSS Field Verification</b>
          </div>
        </div>

        <span class="pe-verdict" [ngClass]="vClass(e.verdict)">
          <mat-icon>{{ vIcon(e.verdict) }}</mat-icon>{{ vLabel(e.verdict) }}
        </span>

        <div class="pe-kpis">
          <div class="kpi">
            <span class="k">Field found</span>
            <span class="v">{{ e.fieldAcres | number:'1.2-2' }} <i>ac</i></span>
            <span class="s">booked {{ e.bookedAcres }} ac</span>
          </div>
          <div class="kpi">
            <span class="k">Passes</span>
            <span class="v">{{ e.passes ?? 0 }}</span>
            <span class="s">{{ e.turns ?? 0 }} turns</span>
          </div>
          <div class="kpi">
            <span class="k">Device timer</span>
            <span class="v">{{ hm(e.timerMinutes) }}</span>
            <span class="s" [class.ok]="timerOk()" [class.bad]="!timerOk()">
              {{ timerOk() ? 'over ' + e.minTimerMinutes + ' min' : 'under ' + e.minTimerMinutes + ' min' }}
            </span>
          </div>
          <div class="kpi">
            <span class="k">Photos</span>
            <span class="v">{{ photosAtField() }}<i>/{{ photoCount() }}</i></span>
            <span class="s" [class.ok]="photosAtField() > 0" [class.warn]="photoCount() > 0 && photosAtField() === 0">
              at the field
            </span>
          </div>
        </div>

        <button type="button" class="pe-toggle" [attr.aria-label]="open() ? 'Collapse' : 'Expand'">
          <mat-icon>{{ open() ? 'expand_less' : 'expand_more' }}</mat-icon>
        </button>
      </header>

      <div class="pe-tracker-now" *ngIf="e.trackerNowAvailable">
        <mat-icon>info</mat-icon>
        The tracker's data for this booking has arrived since; the tracker journey below is now the main evidence.
      </div>

      <!-- ============ body ============ -->
      <div class="pe-body" *ngIf="open()">
        <div class="pe-map-wrap">
          <div #mapEl class="pe-map"></div>

          <!-- layer switches -->
          <div class="pe-layers">
            <button type="button" [class.on]="showExpected()" (click)="toggle('expected')" *ngIf="hasExpected()">
              <i class="sw dash" [style.border-color]="C_EXP"></i>0.65 × booked
            </button>
            <button type="button" [class.on]="showRejected()" (click)="toggle('rejected')" *ngIf="(e.geometry?.rejected?.length ?? 0) > 0">
              <i class="sw dash grey"></i>Not counted
            </button>
            <button type="button" [class.on]="showRaw()" (click)="toggle('raw')">
              <i class="sw raw"></i>{{ rawLoading() ? 'Loading…' : 'Raw GNSS' }}
            </button>
          </div>

          <!-- legend -->
          <div class="pe-legend">
            <div><i class="ln" [style.background]="C_FWD"></i>Pass, one way</div>
            <div><i class="ln" [style.background]="C_BACK"></i>Pass, other way</div>
            <div><i class="fill"></i>Strip seeded (2.1 m)</div>
            <div><i class="dot"></i>Turn</div>
            <div><i class="box"></i>Field from passes</div>
            <div><i class="pin s">S</i>Start photo <i class="pin e">E</i>End</div>
          </div>

          <!-- replay -->
          <div class="pe-player" *ngIf="replay.length > 0">
            <button type="button" class="play" (click)="togglePlay()" [attr.aria-label]="playing() ? 'Pause' : 'Play'">
              <mat-icon>{{ playing() ? 'pause' : (atEnd() ? 'replay' : 'play_arrow') }}</mat-icon>
            </button>
            <div class="pl-main">
              <div class="pl-top">
                <span class="pl-clock">{{ clock() }}</span>
                <span class="pl-pass">Pass {{ curPass() }} of {{ replay.length }}</span>
                <span class="pl-acres"><mat-icon>grass</mat-icon>{{ seededAc() | number:'1.2-2' }} ac seeded</span>
              </div>
              <input type="range" min="0" [max]="totalMs" [value]="pos()" step="100"
                     (input)="seek(+$any($event.target).value)">
            </div>
            <div class="pl-speed">
              <button type="button" *ngFor="let s of speeds" [class.on]="speed() === s" (click)="speed.set(s)">{{ s }}×</button>
            </div>
          </div>

          <div class="pe-note">
            Lines are the passes recorded by the operator device's GNSS, drawn straight between where each pass
            began and ended. "Raw GNSS" shows every recorded fix.
          </div>
        </div>

        <!-- ============ side ============ -->
        <aside class="pe-side">
          <div class="pe-photos">
            <a *ngFor="let p of photos()" class="ph" [href]="p.url" target="_blank" rel="noopener"
               [class.missing]="!p.url">
              <img *ngIf="p.url" [src]="p.url" loading="lazy" alt="">
              <div class="ph-missing" *ngIf="!p.url"><mat-icon>no_photography</mat-icon>No photo</div>
              <span class="ph-tag" [ngClass]="p.which">{{ p.which === 'start' ? 'S' : 'E' }}</span>
              <div class="ph-cap">
                <b>{{ p.which === 'start' ? 'Start' : 'End' }} · {{ p.time | date:'dd MMM, HH:mm' }}</b>
                <span class="ph-where" [ngClass]="p.whereClass">{{ p.where }}</span>
                <span class="ph-ai" *ngIf="p.ai" [class.bad]="p.aiBad">AI: {{ p.ai }}</span>
              </div>
            </a>
          </div>

          <div class="pe-why" [ngClass]="vClass(e.verdict)">
            <h4><mat-icon>{{ vIcon(e.verdict) }}</mat-icon>Why "{{ vLabel(e.verdict) }}"</h4>
            <ul><li *ngFor="let r of e.reasons">{{ r }}</li></ul>
          </div>

          <table class="pe-facts">
            <tr><td>Booked</td><td>{{ e.bookedAcres }} ac</td></tr>
            <tr><td>Fields counted</td><td>{{ e.fields ?? 0 }}<span *ngIf="(e.notCounted ?? 0) > 0" class="muted"> · {{ e.notCounted }} not counted</span></td></tr>
            <tr><td>Passes × 2.1 m width</td><td>{{ e.coveredAcres | number:'1.2-2' }} ac</td></tr>
            <tr><td>Time on passes</td><td>{{ e.passMinutes | number:'1.0-0' }} min<span *ngIf="e.workingSpeedKmh" class="muted"> · {{ e.workingSpeedKmh }} km/h</span></td></tr>
            <tr><td>Photos taken</td><td>{{ e.startPhotoTime | date:'dd MMM HH:mm' }} → {{ e.endPhotoTime | date:'dd MMM HH:mm' }}</td></tr>
            <tr><td>GNSS fixes</td><td>{{ e.pointsInWindow ?? 0 | number }} in booking time</td></tr>
            <tr><td>GNSS accuracy / mock location</td><td>{{ e.medianAccuracyM ?? '-' }} m / {{ e.mockPoints ?? 0 }}</td></tr>
          </table>

          <div class="pe-actions">
            <a class="nav" *ngIf="e.fieldLat != null" target="_blank" rel="noopener"
               [href]="'https://www.google.com/maps/dir/?api=1&destination=' + e.fieldLat + ',' + e.fieldLng">
              <mat-icon>navigation</mat-icon>Navigate to field
            </a>
            <button type="button" class="rejudge" (click)="rejudge()" [disabled]="rejudging()">
              <mat-icon>refresh</mat-icon>{{ rejudging() ? 'Judging…' : 'Re-judge' }}
            </button>
          </div>
          <div class="pe-meta">Judged {{ e.computedAt | date:'dd MMM yyyy, HH:mm' }} · {{ e.algorithmVersion }}</div>
        </aside>
      </div>
    </section>
  `,
  styles: [`
    :host { display: block; }
    .pe {
      margin: 12px 16px; border-radius: 14px; overflow: hidden;
      background: linear-gradient(180deg, #0f172a 0%, #0b1220 100%);
      border: 1px solid #1e293b; color: #e2e8f0;
      box-shadow: 0 8px 30px rgba(2, 6, 23, .45);
    }

    /* ---- header ---- */
    .pe-head {
      display: flex; align-items: center; gap: 14px; flex-wrap: wrap; padding: 12px 16px; cursor: pointer;
      border-bottom: 1px solid #1e293b;
    }
    .pe-title { display: flex; align-items: center; gap: 10px; min-width: 230px;
      b { display: block; font-size: 14.5px; font-weight: 800; color: #f8fafc; }
      small { display: block; font-size: 11px; color: #94a3b8; }
    }
    .pe-ico { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center;
      background: linear-gradient(135deg, #0ea5e9, #6366f1);
      mat-icon { color: #fff; font-size: 19px; width: 19px; height: 19px; }
    }
    .pe-verdict {
      display: inline-flex; align-items: center; gap: 5px; padding: 5px 12px; border-radius: 999px;
      font-size: 12px; font-weight: 800; white-space: nowrap;
      mat-icon { font-size: 16px; width: 16px; height: 16px; }
    }
    .v-strong { background: #14532d; color: #bbf7d0; border: 1px solid #16a34a; }
    .v-possible { background: #451a03; color: #fde68a; border: 1px solid #d97706; }
    .v-weak { background: #450a0a; color: #fecaca; border: 1px solid #dc2626; }
    .v-fail { background: #3b0a0a; color: #fecaca; border: 1px solid #991b1b; }
    .v-none { background: #1e293b; color: #cbd5e1; border: 1px solid #334155; }

    .pe-kpis { display: flex; gap: 8px; margin-left: auto; flex-wrap: wrap; }
    .kpi {
      display: flex; flex-direction: column; min-width: 108px; padding: 6px 11px; border-radius: 10px;
      background: #111c33; border: 1px solid #1e2a44;
      .k { font-size: 10px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: .04em; }
      .v { font-size: 17px; font-weight: 800; color: #f8fafc; line-height: 1.25;
        i { font-style: normal; font-size: 11px; color: #94a3b8; font-weight: 700; } }
      .s { font-size: 10.5px; color: #94a3b8; font-weight: 600;
        &.ok { color: #4ade80; } &.warn { color: #fbbf24; } &.bad { color: #f87171; } }
    }
    .pe-toggle { background: none; border: 0; color: #94a3b8; cursor: pointer; display: grid; place-items: center; }

    .pe-tracker-now {
      display: flex; align-items: center; gap: 8px; padding: 8px 16px; font-size: 12px; color: #bae6fd;
      background: #082f49; border-bottom: 1px solid #0c4a6e;
      mat-icon { font-size: 17px; width: 17px; height: 17px; }
    }

    /* ---- body ---- */
    .pe-body { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 0; }
    .pe-map-wrap { position: relative; min-height: 560px; border-right: 1px solid #1e293b; }
    .pe-map { position: absolute; inset: 0; background: #0b1220; }

    .pe-layers {
      position: absolute; top: 12px; left: 12px; z-index: 500; display: flex; gap: 6px; flex-wrap: wrap;
      button {
        display: inline-flex; align-items: center; gap: 6px; font: inherit; font-size: 11.5px; font-weight: 700;
        padding: 5px 10px; border-radius: 999px; cursor: pointer; color: #cbd5e1;
        background: rgba(15, 23, 42, .82); border: 1px solid #334155; backdrop-filter: blur(4px);
        &.on { color: #f8fafc; border-color: #38bdf8; background: rgba(12, 74, 110, .85); }
      }
      .sw { display: inline-block; width: 16px; height: 0; border-top: 2px solid #e2e8f0;
        &.dash { border-top-style: dashed; } &.grey { border-color: #94a3b8; }
        &.raw { border-top: 1.5px solid rgba(255,255,255,.8); } }
    }

    .pe-legend {
      position: absolute; top: 12px; right: 12px; z-index: 500; padding: 8px 11px; border-radius: 10px;
      background: rgba(15, 23, 42, .82); border: 1px solid #334155; backdrop-filter: blur(4px);
      font-size: 11px; color: #e2e8f0; display: grid; gap: 4px;
      div { display: flex; align-items: center; gap: 7px; }
      .ln { width: 18px; height: 3px; border-radius: 2px; display: inline-block; }
      .fill { width: 18px; height: 9px; border-radius: 2px; background: rgba(74, 222, 128, .45); display: inline-block; }
      .dot { width: 8px; height: 8px; border-radius: 50%; background: ${'#facc15'}; border: 1px solid #000; display: inline-block; margin: 0 5px; }
      .box { width: 16px; height: 10px; border: 2px solid ${'#4ade80'}; display: inline-block; }
      .pin { width: 16px; height: 16px; border-radius: 50%; background: #fff; display: inline-grid; place-items: center;
        font-size: 9px; font-weight: 900; font-style: normal;
        &.s { color: #16a34a; border: 2px solid #22c55e; } &.e { color: #dc2626; border: 2px solid #ef4444; margin-left: 4px; } }
    }

    .pe-player {
      position: absolute; left: 12px; right: 58px; bottom: 34px; z-index: 500;
      display: flex; align-items: center; gap: 12px; padding: 9px 12px; border-radius: 12px;
      background: rgba(15, 23, 42, .88); border: 1px solid #334155; backdrop-filter: blur(6px);
      .play { width: 40px; height: 40px; border-radius: 50%; border: 0; cursor: pointer; flex-shrink: 0;
        background: linear-gradient(135deg, #22c55e, #059669); color: #fff; display: grid; place-items: center;
        box-shadow: 0 0 16px rgba(34, 197, 94, .45); }
      .pl-main { flex: 1; min-width: 0; }
      .pl-top { display: flex; align-items: center; gap: 12px; font-size: 12px; margin-bottom: 4px; flex-wrap: wrap; }
      .pl-clock { font-weight: 800; color: #f8fafc; font-variant-numeric: tabular-nums; }
      .pl-pass { color: #94a3b8; font-weight: 700; }
      .pl-acres { margin-left: auto; display: inline-flex; align-items: center; gap: 4px; color: #4ade80; font-weight: 800;
        mat-icon { font-size: 15px; width: 15px; height: 15px; } }
      input[type=range] { width: 100%; accent-color: #22c55e; cursor: pointer; }
      .pl-speed { display: flex; gap: 4px;
        button { font: inherit; font-size: 11px; font-weight: 800; padding: 4px 8px; border-radius: 8px; cursor: pointer;
          color: #94a3b8; background: #1e293b; border: 1px solid #334155;
          &.on { color: #052e16; background: #4ade80; border-color: #4ade80; } } }
    }

    .pe-note {
      position: absolute; left: 12px; bottom: 8px; z-index: 500; font-size: 10.5px; color: #cbd5e1;
      text-shadow: 0 1px 2px #000;
    }

    /* ---- side ---- */
    .pe-side { padding: 14px; display: flex; flex-direction: column; gap: 12px; background: #0b1220; }
    .pe-photos { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .ph {
      position: relative; display: block; border-radius: 10px; overflow: hidden; background: #111c33;
      border: 1px solid #1e2a44; text-decoration: none; color: inherit; aspect-ratio: 3 / 4;
      img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform .25s; }
      &:hover img { transform: scale(1.04); }
      .ph-missing { height: 100%; display: grid; place-items: center; align-content: center; gap: 4px; color: #64748b; font-size: 11px; }
      .ph-tag { position: absolute; top: 7px; left: 7px; width: 22px; height: 22px; border-radius: 50%; background: #fff;
        display: grid; place-items: center; font-size: 11px; font-weight: 900;
        &.start { color: #16a34a; border: 2px solid #22c55e; } &.end { color: #dc2626; border: 2px solid #ef4444; } }
      .ph-cap { position: absolute; left: 0; right: 0; bottom: 0; padding: 18px 8px 7px; display: grid; gap: 2px;
        background: linear-gradient(180deg, transparent, rgba(2, 6, 23, .92)); font-size: 10.5px;
        b { color: #f8fafc; font-size: 11px; } }
      .ph-where { font-weight: 700; &.ok { color: #4ade80; } &.warn { color: #fbbf24; } &.muted { color: #94a3b8; } }
      .ph-ai { color: #cbd5e1; &.bad { color: #f87171; } }
    }

    .pe-why {
      border-radius: 10px; padding: 10px 12px; background: #111c33; border: 1px solid #1e2a44;
      border-left-width: 4px;
      h4 { margin: 0 0 6px; display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 800;
        mat-icon { font-size: 17px; width: 17px; height: 17px; } }
      ul { margin: 0; padding-left: 16px; display: grid; gap: 4px; }
      li { font-size: 11.8px; line-height: 1.45; color: #cbd5e1; }
      &.v-strong { border-left-color: #16a34a; h4 { color: #4ade80; } }
      &.v-possible { border-left-color: #d97706; h4 { color: #fbbf24; } }
      &.v-weak, &.v-fail { border-left-color: #dc2626; h4 { color: #f87171; } }
      &.v-none { border-left-color: #475569; }
    }

    .pe-facts { width: 100%; border-collapse: collapse; font-size: 11.8px;
      td { padding: 5px 2px; border-bottom: 1px solid #1e293b; }
      td:first-child { color: #94a3b8; }
      td:last-child { text-align: right; font-weight: 700; color: #f1f5f9; }
      .muted { color: #94a3b8; font-weight: 600; }
    }

    .pe-actions { display: flex; gap: 8px;
      .nav, .rejudge { display: inline-flex; align-items: center; justify-content: center; gap: 6px; font: inherit;
        font-size: 12px; font-weight: 800; padding: 8px 12px; border-radius: 10px; cursor: pointer; text-decoration: none;
        mat-icon { font-size: 17px; width: 17px; height: 17px; } }
      .nav { flex: 1; color: #fff; background: linear-gradient(135deg, #2563eb, #4f46e5); border: 0; }
      .rejudge { color: #cbd5e1; background: #1e293b; border: 1px solid #334155; &:disabled { opacity: .6; } }
    }
    .pe-meta { font-size: 10.5px; color: #64748b; }

    @media (max-width: 1100px) {
      .pe-body { grid-template-columns: 1fr; }
      .pe-map-wrap { min-height: 460px; border-right: 0; border-bottom: 1px solid #1e293b; }
      .pe-kpis { margin-left: 0; }
    }

    /* map markers (rendered by Leaflet outside the template) */
    :host ::ng-deep {
      .pe-photo-pin { width: 26px; height: 26px; border-radius: 50%; background: #fff; display: grid; place-items: center;
        font: 900 12px/1 system-ui, sans-serif; box-shadow: 0 2px 8px rgba(0,0,0,.6); }
      .pe-photo-pin.s { color: #16a34a; border: 3px solid #22c55e; }
      .pe-photo-pin.e { color: #dc2626; border: 3px solid #ef4444; }
      .pe-photo-pin.p { color: #7e22ce; border: 3px solid #a855f7; width: 20px; height: 20px; font-size: 10px; }
      .pe-tractor { width: 30px; height: 30px; border-radius: 50%; background: #10b981; border: 2px solid #fff;
        display: grid; place-items: center; font-size: 16px; box-shadow: 0 0 16px rgba(16,185,129,.9); }
      .leaflet-tooltip.pe-field-label { background: rgba(20, 83, 45, .92); color: #fff; border: 1px solid ${'#4ade80'};
        font-weight: 800; font-size: 11.5px; border-radius: 8px; padding: 3px 8px; box-shadow: none; }
      .leaflet-tooltip.pe-field-label::before { display: none; }
      .leaflet-tooltip.pe-dist { background: #0f172a; color: #fff; border: 0; font-weight: 800; font-size: 11px;
        padding: 2px 6px; border-radius: 6px; box-shadow: none; }
      .leaflet-tooltip.pe-dist::before { display: none; }
      .leaflet-tooltip.pe-exp { background: rgba(15,23,42,.85); color: ${'#f472b6'}; border: 1px solid ${'#f472b6'};
        font-weight: 800; font-size: 11px; border-radius: 6px; box-shadow: none; }
      .leaflet-tooltip.pe-exp::before { display: none; }
    }
  `]
})
export class PhoneEvidencePanelComponent implements OnInit, OnDestroy {
  @Input({ required: true }) bookingId!: number;
  /** After loading: true when this is a phone-only booking (the page then leaves out the tracker journey). */
  @Output() evidence = new EventEmitter<boolean>();

  private api = inject(PhoneEvidenceService);
  private zone = inject(NgZone);

  readonly C_EXP = C_EXP;
  readonly C_FWD = C_FWD;
  readonly C_BACK = C_BACK;
  readonly speeds = [30, 60, 120, 300];

  ev = signal<PhoneEvidence | null>(null);
  open = signal(true);
  showExpected = signal(true);
  showRejected = signal(true);
  showRaw = signal(false);
  rawLoading = signal(false);
  rejudging = signal(false);

  playing = signal(false);
  speed = signal(120);
  pos = signal(0);
  totalMs = 0;
  replay: ReplayPass[] = [];

  private map?: L.Map;
  private layers: Record<string, L.LayerGroup> = {};
  private rawLoaded = false;
  private tractor?: L.Marker;
  private curLine?: L.Polyline;
  private curStrip?: L.Polygon;
  private raf = 0;
  private lastFrame = 0;
  /** Replay position (ms of work clock); the pos signal follows it at most 10 times a second. */
  private p = 0;
  private lastUi = 0;
  private shownUpTo = -2;

  @ViewChild('mapEl') set mapEl(el: ElementRef<HTMLDivElement> | undefined) {
    if (el && !this.map) setTimeout(() => this.buildMap(el.nativeElement));
    if (!el && this.map) this.destroyMap();
  }

  // ---------------------------------------------------------------- derived

  timerOk = computed(() => (this.ev()?.timerMinutes ?? 0) >= (this.ev()?.minTimerMinutes ?? 45));
  photoCount = computed(() => {
    const e = this.ev();
    return (e?.startPhotoLat != null ? 1 : 0) + (e?.endPhotoLat != null ? 1 : 0);
  });
  photosAtField = computed(() => {
    const e = this.ev();
    if (!e) return 0;
    const lim = e.photoAtFieldM ?? 100;
    return [e.startPhotoFieldM, e.endPhotoFieldM].filter(m => m != null && m <= lim).length;
  });
  hasExpected = computed(() => !!this.ev()?.geometry?.fields?.some(f => !!f.expectedRect));

  photos = computed(() => {
    const e = this.ev();
    if (!e) return [];
    const lim = e.photoAtFieldM ?? 100;
    return (['start', 'end'] as const).map(which => {
      const lat = which === 'start' ? e.startPhotoLat : e.endPhotoLat;
      const m = which === 'start' ? e.startPhotoFieldM : e.endPhotoFieldM;
      const lab = e.photoLabels?.[which]?.label;
      let where = 'No location recorded', whereClass = 'muted';
      if (lat != null && m == null) { where = 'No field to compare'; }
      else if (m != null && m < 1) { where = 'Inside the field'; whereClass = 'ok'; }
      else if (m != null) { where = `${Math.round(m).toLocaleString()} m from the field`; whereClass = m <= lim ? 'ok' : 'warn'; }
      return {
        which,
        url: this.api.photoUrl(which === 'start' ? e.startPicture : e.endPicture),
        time: which === 'start' ? e.startPhotoTime : e.endPhotoTime,
        where, whereClass,
        ai: lab ? lab.replace(/_/g, ' ') : null,
        aiBad: lab === 'not_field' || lab === 'too_dark'
      };
    });
  });

  atEnd = computed(() => this.totalMs > 0 && this.pos() >= this.totalMs);
  curIndex = computed(() => this.indexAt(this.pos()));
  curPass = computed(() => Math.min(this.replay.length, Math.max(1, this.curIndex() + 1)));
  seededAc = computed(() => {
    const p = this.pos();
    if (p >= this.totalMs || (!this.playing() && p === 0)) return this.replay.reduce((s, r) => s + r.acres, 0);
    const i = this.indexAt(p);
    let s = 0;
    for (let k = 0; k < i; k++) s += this.replay[k].acres;
    const r = this.replay[i];
    if (r) s += r.acres * Math.min(1, Math.max(0, (p - r.start) / Math.max(r.dur, 1)));
    return s;
  });
  clock = computed(() => {
    const p = this.pos();
    if (!this.replay.length) return '';
    const i = this.indexAt(p);
    const r = this.replay[Math.min(i, this.replay.length - 1)];
    const f = Math.min(1, Math.max(0, (p - r.start) / Math.max(r.dur, 1)));
    const t = new Date(r.t0 + (r.t1 - r.t0) * f);
    return t.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  });

  // ---------------------------------------------------------------- lifecycle

  ngOnInit() {
    this.load();
  }

  ngOnDestroy() {
    this.stop();
    this.destroyMap();
  }

  private load() {
    this.api.get(this.bookingId).subscribe({
      next: e => {
        const shown = e && e.verdict !== 'TRACKER_DATA' ? e : null;
        this.ev.set(shown);
        // phone-only = evidence shown and the tracker's data has not arrived since
        this.evidence.emit(!!shown && !shown.trackerNowAvailable);
      },
      error: () => {
        this.ev.set(null);
        this.evidence.emit(false);
      }
    });
  }

  rejudge() {
    this.rejudging.set(true);
    this.api.recalculate(this.bookingId).subscribe({
      next: e => {
        this.rejudging.set(false);
        this.stop();
        this.destroyMap();
        this.rawLoaded = false;
        const shown = e && e.verdict !== 'TRACKER_DATA' ? e : null;
        this.ev.set(shown);
        this.evidence.emit(!!shown && !shown.trackerNowAvailable);
        // the map element stays; rebuild on it
        const el = document.querySelector<HTMLDivElement>(`[data-pe="${this.bookingId}"]`);
        if (el) this.buildMap(el);
      },
      error: () => this.rejudging.set(false)
    });
  }

  toggle(which: 'expected' | 'rejected' | 'raw') {
    if (which === 'expected') { this.showExpected.set(!this.showExpected()); this.setLayer('expected', this.showExpected()); }
    if (which === 'rejected') { this.showRejected.set(!this.showRejected()); this.setLayer('rejected', this.showRejected()); }
    if (which === 'raw') {
      this.showRaw.set(!this.showRaw());
      if (this.showRaw() && !this.rawLoaded) this.loadRaw();
      else this.setLayer('raw', this.showRaw());
    }
  }

  // ---------------------------------------------------------------- map

  private buildMap(el: HTMLDivElement) {
    const e = this.ev();
    const g = e?.geometry;
    if (!e || !g) return;
    el.setAttribute('data-pe', String(this.bookingId));

    this.zone.runOutsideAngular(() => {
      const map = L.map(el, { zoomControl: false, attributionControl: false, preferCanvas: false, maxZoom: 21 });
      this.map = map;
      L.control.zoom({ position: 'bottomright' }).addTo(map);
      L.tileLayer('https://{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
        maxZoom: 21, maxNativeZoom: 20, subdomains: ['mt0', 'mt1', 'mt2', 'mt3']
      }).addTo(map);

      for (const k of ['raw', 'rejected', 'expected', 'fields', 'strips', 'passes', 'turns', 'photos', 'replay']) {
        this.layers[k] = L.layerGroup().addTo(map);
      }

      // not-counted blocks
      for (const f of g.rejected ?? []) {
        L.polygon(f.rect, { color: '#cbd5e1', weight: 1.5, dashArray: '4 4', fill: false, opacity: .8 })
          .bindTooltip(`Not counted: ${f.reason ?? ''}`, { sticky: true })
          .addTo(this.layers['rejected']);
        for (const p of f.passes) {
          L.polyline([[p[0], p[1]], [p[2], p[3]]], { color: '#e2e8f0', weight: 1.4, opacity: .55 })
            .addTo(this.layers['rejected']);
        }
      }

      // expected area (0.65 x booked) and counted fields
      for (const f of g.fields) {
        if (f.expectedRect) {
          L.polygon(f.expectedRect, { color: C_EXP, weight: 2, dashArray: '8 6', fill: false })
            .addTo(this.layers['expected']);
          const top = [...f.expectedRect].sort((a, b) => b[0] - a[0])[0];
          L.tooltip({ permanent: true, direction: 'top', className: 'pe-exp', offset: [0, -4] })
            .setLatLng(top).setContent(`Expected 0.65 × ${e.bookedAcres} ac = ${(e.expectedAcres ?? 0).toFixed(2)} ac`)
            .addTo(this.layers['expected']);
        }
        L.polygon(f.rect, { color: C_FIELD, weight: 3, fill: true, fillOpacity: .06 })
          .bindTooltip(`Field ${f.n} · ${f.areaAc.toFixed(2)} ac · ${f.lengthM} × ${f.widthM} m`, { sticky: true })
          .addTo(this.layers['fields']);
        const full = `Field ${f.n} · ${f.areaAc.toFixed(2)} ac · ${f.lengthM} × ${f.widthM} m`;
        if (g.fields.length === 1) {
          const bottom = [...f.rect].sort((a, b) => a[0] - b[0])[0];
          L.tooltip({ permanent: true, direction: 'bottom', className: 'pe-field-label', offset: [0, 6] })
            .setLatLng(bottom).setContent(full).addTo(this.layers['fields']);
        } else {
          L.tooltip({ permanent: true, direction: 'center', className: 'pe-field-label' })
            .setLatLng(f.center).setContent(`${f.n} · ${f.areaAc.toFixed(2)} ac`).addTo(this.layers['fields']);
        }
        for (const t of f.turns) {
          L.circleMarker(t, { radius: 3.2, color: '#000', weight: 1, fillColor: C_TURN, fillOpacity: 1 })
            .addTo(this.layers['turns']);
        }
      }

      // passes + strips, in the order they were driven (also the replay timeline)
      this.buildReplay(g.fields, e.swathM || 2.1);

      // photos and booking pin
      this.addPhotos(e, g.fields);

      // view: counted fields (else everything, else the photos)
      const pts: L.LatLngExpression[] = [];
      g.fields.forEach(f => pts.push(...f.rect, ...(f.expectedRect ?? [])));
      if (!pts.length) (g.rejected ?? []).forEach(f => pts.push(...f.rect));
      for (const [la, lo] of [[e.startPhotoLat, e.startPhotoLng], [e.endPhotoLat, e.endPhotoLng]]) {
        if (la == null || lo == null) continue;
        if (!pts.length || this.near(pts, [la, lo], 450)) pts.push([la, lo]);
      }
      if (pts.length) {
        map.fitBounds(L.latLngBounds(pts), { paddingTopLeft: [60, 60], paddingBottomRight: [60, 120], maxZoom: 19 });
      }
      else if (g.center) map.setView(g.center, 17);
      setTimeout(() => map.invalidateSize(), 50);
    });
  }

  private destroyMap() {
    this.stop();
    this.map?.remove();
    this.map = undefined;
    this.layers = {};
    this.replay = [];
    this.tractor = undefined;
    this.curLine = this.curStrip = undefined;
    this.shownUpTo = -2;
  }

  private setLayer(k: string, on: boolean) {
    const m = this.map, l = this.layers[k];
    if (!m || !l) return;
    if (on && !m.hasLayer(l)) l.addTo(m);
    if (!on && m.hasLayer(l)) m.removeLayer(l);
  }

  private loadRaw() {
    this.rawLoading.set(true);
    this.api.track(this.bookingId).subscribe({
      next: pts => {
        this.rawLoading.set(false);
        this.rawLoaded = true;
        const layer = this.layers['raw'];
        if (!layer) return;
        const renderer = L.canvas({ padding: 0.5 });
        const used = pts.filter(p => p[2] === 1).map(p => [p[0], p[1]] as L.LatLngTuple);
        L.polyline(used, { color: '#ffffff', weight: 1.1, opacity: .7, renderer }).addTo(layer);
        for (const p of pts) {
          if (p[2] === 1) continue;
          L.circleMarker([p[0], p[1]], { radius: 1.6, color: '#f87171', weight: 0, fillOpacity: .7, renderer }).addTo(layer);
        }
        this.setLayer('raw', this.showRaw());
      },
      error: () => { this.rawLoading.set(false); this.showRaw.set(false); }
    });
  }

  private addPhotos(e: PhoneEvidence, fields: PhoneEvidenceField[]) {
    const layer = this.layers['photos'];
    const pins: [string, number | null, number | null, string, number | null][] = [
      ['S', e.startPhotoLat, e.startPhotoLng, 's', e.startPhotoFieldM],
      ['E', e.endPhotoLat, e.endPhotoLng, 'e', e.endPhotoFieldM],
      ['P', e.pinLat, e.pinLng, 'p', null]
    ];
    for (const [lab, la, lo, cls, dist] of pins) {
      if (la == null || lo == null) continue;
      if (lab !== 'P' && dist != null && dist >= 50 && fields.length) {
        const near = this.nearestOnFields([la, lo], fields);
        if (near) {
          const color = cls === 's' ? '#22c55e' : '#ef4444';
          L.polyline([[la, lo], near], { color, weight: 2, dashArray: '3 5', opacity: .95 }).addTo(layer)
            .bindTooltip(`${Math.round(dist).toLocaleString()} m`, { permanent: true, className: 'pe-dist', direction: 'center' });
        }
      }
      const size = cls === 'p' ? 20 : 26;
      L.marker([la, lo], {
        icon: L.divIcon({ className: '', html: `<div class="pe-photo-pin ${cls}">${lab}</div>`, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }),
        title: lab === 'S' ? 'Start photo' : lab === 'E' ? 'End photo' : 'Booking pin',
        zIndexOffset: 1000
      }).addTo(layer);
    }
  }

  // ---------------------------------------------------------------- replay

  private buildReplay(fields: PhoneEvidenceField[], swath: number) {
    const items: { pass: PhonePass; field: number }[] = [];
    fields.forEach(f => f.passes.forEach(p => items.push({ pass: p, field: f.n ?? 0 })));
    items.sort((a, b) => Date.parse(a.pass[5]) - Date.parse(b.pass[5]));

    let clock = 0, prevEnd: number | null = null;
    this.replay = items.map(({ pass, field }) => {
      const t0 = Date.parse(pass[5]), t1 = Math.max(Date.parse(pass[6]), t0 + 1000);
      if (prevEnd != null) clock += Math.min(Math.max(0, t0 - prevEnd), MAX_GAP_MS);
      const start = clock;
      const dur = t1 - t0;
      clock += dur;
      prevEnd = t1;
      const color = pass[4] > 0 ? C_FWD : C_BACK;
      const strip = L.polygon(this.stripOf(pass[0], pass[1], pass[2], pass[3], swath),
        { stroke: false, fillColor: C_FIELD, fillOpacity: .42 }).addTo(this.layers['strips']);
      const line = L.polyline([[pass[0], pass[1]], [pass[2], pass[3]]],
        { color, weight: 2.6, opacity: .95, lineCap: 'butt' }).addTo(this.layers['passes']);
      const len = this.dist([pass[0], pass[1]], [pass[2], pass[3]]);
      return { pass, field, t0, t1, start, dur, acres: len * swath / ACRE_M2, line, strip };
    });
    this.totalMs = clock;
    this.p = this.totalMs;               // full picture until Play is pressed
    this.zone.run(() => this.pos.set(this.p));
  }

  togglePlay() {
    if (this.playing()) { this.stop(); return; }
    if (this.p >= this.totalMs) { this.p = 0; this.pos.set(0); }
    this.playing.set(true);
    this.lastFrame = 0;
    this.zone.runOutsideAngular(() => { this.raf = requestAnimationFrame(t => this.frame(t)); });
  }

  seek(v: number) {
    this.p = Math.min(this.totalMs, Math.max(0, v));
    this.pos.set(this.p);
    this.render();
  }

  private stop() {
    this.playing.set(false);
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private frame(t: number) {
    if (!this.playing()) return;
    const dt = this.lastFrame ? t - this.lastFrame : 0;
    this.lastFrame = t;
    const next = Math.min(this.totalMs, this.p + dt * this.speed());
    this.p = next;
    this.render();
    if (t - this.lastUi > 100 || next >= this.totalMs) {
      this.lastUi = t;
      this.zone.run(() => this.pos.set(next));
    }
    if (next >= this.totalMs) { this.zone.run(() => this.stop()); return; }
    this.raf = requestAnimationFrame(x => this.frame(x));
  }

  private indexAt(p: number): number {
    const r = this.replay;
    if (!r.length) return 0;
    let lo = 0, hi = r.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (r[mid].start <= p) lo = mid; else hi = mid - 1;
    }
    return lo;
  }

  /** Passes before the current one are drawn in full, the current one up to the tractor, later ones hidden. */
  private render() {
    if (!this.map || !this.replay.length) return;
    const p = this.p;
    const done = p >= this.totalMs;
    const i = done ? this.replay.length : this.indexAt(p);
    const visibleUpTo = done ? this.replay.length - 1 : i - 1;

    if (visibleUpTo !== this.shownUpTo) {
      this.replay.forEach((r, k) => {
        const on = k <= visibleUpTo;
        r.line.setStyle({ opacity: on ? .95 : 0 });
        r.strip.setStyle({ fillOpacity: on ? .42 : 0 });
      });
      this.shownUpTo = visibleUpTo;
      this.layers['turns'] && this.setLayer('turns', done);
    }

    const layer = this.layers['replay'];
    if (done) {
      layer.clearLayers();
      this.tractor = this.curLine = this.curStrip = undefined;
      return;
    }
    const r = this.replay[i];
    const f = Math.min(1, Math.max(0, (p - r.start) / Math.max(r.dur, 1)));
    const a: LatLng = [r.pass[0], r.pass[1]];
    const b: LatLng = [r.pass[0] + (r.pass[2] - r.pass[0]) * f, r.pass[1] + (r.pass[3] - r.pass[1]) * f];
    const color = r.pass[4] > 0 ? C_FWD : C_BACK;
    const swath = this.ev()?.swathM || 2.1;
    if (!this.curLine) {
      this.curLine = L.polyline([a, b], { color, weight: 3, opacity: 1, lineCap: 'butt' }).addTo(layer);
      this.curStrip = L.polygon(this.stripOf(a[0], a[1], b[0], b[1], swath),
        { stroke: false, fillColor: C_FIELD, fillOpacity: .55 }).addTo(layer);
      this.tractor = L.marker(b, {
        icon: L.divIcon({ className: '', html: '<div class="pe-tractor">🚜</div>', iconSize: [30, 30], iconAnchor: [15, 15] }),
        zIndexOffset: 2000
      }).addTo(layer);
    } else {
      this.curLine.setLatLngs([a, b]).setStyle({ color });
      this.curStrip!.setLatLngs(this.stripOf(a[0], a[1], b[0], b[1], swath));
      this.tractor!.setLatLng(b);
    }
  }

  // ---------------------------------------------------------------- geometry helpers

  /** Rectangle of the machine width around a straight pass. */
  private stripOf(la0: number, lo0: number, la1: number, lo1: number, width: number): LatLng[] {
    const kx = 111320 * Math.cos(la0 * Math.PI / 180), ky = 110574;
    const dx = (lo1 - lo0) * kx, dy = (la1 - la0) * ky;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len * width / 2, ny = dx / len * width / 2;
    const off = (la: number, lo: number, sx: number, sy: number): LatLng => [la + sy / ky, lo + sx / kx];
    return [off(la0, lo0, nx, ny), off(la1, lo1, nx, ny), off(la1, lo1, -nx, -ny), off(la0, lo0, -nx, -ny)];
  }

  private dist(a: LatLng, b: LatLng): number {
    const kx = 111320 * Math.cos(a[0] * Math.PI / 180);
    return Math.hypot((b[1] - a[1]) * kx, (b[0] - a[0]) * 110574);
  }

  private near(pts: L.LatLngExpression[], p: LatLng, m: number): boolean {
    return pts.some(q => {
      const ll = L.latLng(q as L.LatLngExpression);
      return this.dist([ll.lat, ll.lng], p) <= m;
    });
  }

  /** Closest point on the edges of the counted fields. */
  private nearestOnFields(p: LatLng, fields: PhoneEvidenceField[]): LatLng | null {
    let best: LatLng | null = null, bestD = Infinity;
    const kx = 111320 * Math.cos(p[0] * Math.PI / 180), ky = 110574;
    for (const f of fields) {
      for (let i = 0; i < f.rect.length; i++) {
        const a = f.rect[i], b = f.rect[(i + 1) % f.rect.length];
        const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky, bx = (b[1] - p[1]) * kx, by = (b[0] - p[0]) * ky;
        const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        const t = l2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0;
        const cx = ax + t * dx, cy = ay + t * dy, d = Math.hypot(cx, cy);
        if (d < bestD) { bestD = d; best = [p[0] + cy / ky, p[1] + cx / kx]; }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- labels

  hm(min: number | null | undefined): string {
    if (min == null) return '-';
    if (min < 60) return `${Math.round(min)} min`;
    const h = Math.floor(min / 60), m = Math.round(min % 60);
    return `${h} h ${String(m).padStart(2, '0')} m`;
  }

  vLabel(v: string): string {
    switch (v) {
      case 'STRONG': return 'Strong evidence';
      case 'POSSIBLE': return 'Possible · less land than booked';
      case 'WEAK': return 'Weak evidence';
      case 'NO_FIELD_PATTERN': return 'No field pattern';
      case 'SHORT_TIMER': return 'Timer under 45 min';
      case 'OUTSIDE_BOOKING_TIME': return 'Track outside booking time';
      case 'NO_PHONE_TRACK': return 'No GNSS track';
      default: return 'Could not be judged';
    }
  }

  vIcon(v: string): string {
    switch (v) {
      case 'STRONG': return 'verified';
      case 'POSSIBLE': return 'rule';
      case 'WEAK': return 'report';
      case 'SHORT_TIMER': return 'timer_off';
      case 'OUTSIDE_BOOKING_TIME': return 'event_busy';
      case 'NO_FIELD_PATTERN': return 'wrong_location';
      default: return 'help_outline';
    }
  }

  vClass(v: string): string {
    switch (v) {
      case 'STRONG': return 'v-strong';
      case 'POSSIBLE': return 'v-possible';
      case 'WEAK': return 'v-weak';
      case 'NO_FIELD_PATTERN': case 'SHORT_TIMER': case 'OUTSIDE_BOOKING_TIME': return 'v-fail';
      default: return 'v-none';
    }
  }
}
