import {
  AfterViewInit, Component, ElementRef, OnDestroy, Signal, computed, effect, inject, input, output, signal, viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';

// ====================================================================== data model

/** One tracker row as the graphs need it (a JourneyPoint satisfies this). */
export interface TelemetryChartPoint {
  timestamp: string;
  speed: number;
  heading: number;
  satellites: number;
  ignition?: number | null;
  phase?: 'BEFORE' | 'SESSION' | 'AFTER';
  movement?: string | null;
  estimated?: boolean;
  axisX?: number | null;
  axisY?: number | null;
  axisZ?: number | null;
  altitude?: number | null;
  batteryLevel?: number | null;
  batteryVoltageMv?: number | null;
  externalVoltageMv?: number | null;
  /** Position drawn on the map (estimated inside GPS holds). */
  lat?: number | null;
  lng?: number | null;
}

/** Booking photo pinned on the time axis. */
export interface TelemetryChartMarker {
  kind: 'START' | 'END';
  index: number;
  time: string;
}

export interface TelemetryGraphsDialogData {
  title: string;
  subtitle?: string;
  points: TelemetryChartPoint[];
  markers: TelemetryChartMarker[];
  /** Playback position of the journey viewer (shared, so map and graphs stay in step). */
  activeIndex: Signal<number>;
  playing: Signal<boolean>;
  seek: (index: number) => void;
  togglePlayback: () => void;
  /** Booking of the session: its start / end are drawn on every graph. */
  booking?: { id: number; start: string | null; end: string | null } | null;
}

interface Series {
  n: number;
  t: Float64Array;
  speed: Float32Array;
  heading: Float32Array;
  sats: Float32Array;
  ign: Float32Array;
  phase: Uint8Array;
  move: Uint8Array;
  ax: Float32Array; ay: Float32Array; az: Float32Array;
  ox: Float32Array; oy: Float32Array; oz: Float32Array;
  vib: Float32Array;
  vibLevel: Float32Array;
  alt: Float32Array;
  extV: Float32Array;
  batV: Float32Array;
  batPct: Float32Array;
  /** 0 stopped, 1 along the field line, 2 the opposite way, 3 turning / other, 4 road speed. */
  dir: Uint8Array;
  /** Pass number (1, 2, ...) for rows inside a pass, otherwise 0. */
  passNo: Int32Array;
  passes: { a: number; b: number; dir: 1 | 2; no: number }[];
  /** Main line of the field in degrees [0, 180), from the back-and-forth working movement. */
  axisDeg: number | null;
  /** 0..1, how strongly the movement follows one line (1 = perfect back-and-forth). */
  axisStrength: number;
  /** Path sketch: position rotated so the field line is horizontal (metres along / across the line). */
  pu: Float32Array;
  pv: Float32Array;
  /** Path-based classification: 0 stopped/unknown, 1 pass one way, 2 pass the other way, 3 other, 4 road. */
  pathCls: Uint8Array;
  pathPassNo: Int32Array;
  pathPasses: { a: number; b: number; dir: 1 | 2; no: number; lengthM: number; v: number; spacingM: number | null }[];
  uTurns: { a: number; b: number }[];
  /** Field line from the path itself (degrees clockwise from north, 0..180), null without enough movement. */
  pathAxisDeg: number | null;
  /** Step length in metres from the previous row (NaN without a position). */
  stepM: Float32Array;
  hasAxis: boolean;
  restMagnitude: number | null;
  sessionStart: number | null;
  sessionEnd: number | null;
}

interface LineSpec {
  label: string;
  color: string;
  width: number;
  get: (s: Series) => Float32Array;
  bars?: boolean;
  alpha?: number;
}

interface ChartSpec {
  key: string;
  title: string;
  icon: string;
  unit: string;
  help: string;
  kind: 'line' | 'step' | 'dots' | 'activity' | 'direction' | 'sketch';
  lines: LineSpec[];
  decimals: number;
  wide?: boolean;
  /** Card height in px (normal / enlarged); defaults 250 / 420. */
  height?: number;
  tallHeight?: number;
  range?: (s: Series, i0: number, i1: number) => [number, number];
  ticks?: { v: number; label: string }[];
  bands?: { lo: number; hi: number; color: string; label: string }[];
  refs?: { v: number; color: string; label: string }[];
  available: (s: Series) => boolean;
}

const GAP_MS = 15_000;
const PAD = { l: 64, r: 16, t: 12, b: 24 };

const MOVE_CLASSES: { label: string; color: string }[] = [
  { label: 'Other', color: '#334155' },
  { label: 'Seeding movement', color: '#10b981' },
  { label: 'Estimated (GPS hold)', color: '#2dd4bf' },
  { label: 'Stopped / GPS hold', color: '#f59e0b' },
  { label: 'Too slow / fast', color: '#64748b' },
  { label: 'Road', color: '#3b82f6' },
  { label: 'Anomaly / gap', color: '#ef4444' }
];

const hasAny = (a: Float32Array) => a.some(v => !isNaN(v));

/** Lane colours: stopped, along the field line, opposite way, turning, road. */
const DIR_COLORS = ['#475569', '#38bdf8', '#f472b6', '#f59e0b', '#6366f1'];

const SPECS: ChartSpec[] = [
  {
    key: 'activity', title: 'Activity timeline', icon: 'view_timeline', unit: '', kind: 'activity', lines: [], decimals: 0, wide: true,
    help: 'Session phase, the movement class given by the detector, and ignition, second by second.',
    available: s => s.n > 0
  },
  {
    key: 'sketch', title: 'Path sketch', icon: 'gesture', unit: 'to scale', kind: 'sketch', lines: [], decimals: 0,
    wide: true, height: 470, tallHeight: 720,
    help: 'The real path, turned so the field line runs left to right. Blue and pink lines are passes in each direction '
      + '(numbered), amber are U-turns at the headlands, grey is other movement. The light band under each pass is the '
      + '1.99 m seeder width to scale, so gaps and overlaps between passes are visible. Passes and turns are measured '
      + 'from the positions (direction over every 6 m travelled), not from the heading value. Shows the time window '
      + 'selected on the other graphs.',
    available: s => s.pathPasses.length > 0 || s.pathAxisDeg != null
  },
  {
    key: 'speed', title: 'Speed', icon: 'speed', unit: 'km/h', kind: 'line', decimals: 0,
    lines: [{ label: 'Speed', color: '#e2e8f0', width: 1.5, get: s => s.speed }],
    range: (s, i0, i1) => [0, Math.max(15, maxOf(s.speed, i0, i1) * 1.1)],
    bands: [{ lo: 1, hi: 9, color: 'rgba(16,185,129,0.12)', label: 'Seeding speed' }],
    refs: [{ v: 12, color: 'rgba(59,130,246,0.8)', label: 'Road 12' }],
    help: 'GPS speed. Green band: seeding speed 1–9 km/h. Blue line: road speed. The GPS chip reports 0 while it holds a position.',
    available: s => s.n > 0
  },
  {
    key: 'vibration', title: 'Vibration', icon: 'vibration', unit: 'shake', kind: 'line', decimals: 0,
    lines: [
      { label: 'Each second', color: 'rgba(167,139,250,0.55)', width: 1, get: s => s.vib, bars: true },
      { label: '60-s level', color: '#f0abfc', width: 2.2, get: s => s.vibLevel }
    ],
    range: (s, i0, i1) => [0, Math.max(100, percentile(s.vib, i0, i1, 0.98) * 1.15)],
    help: 'Distance of each accelerometer sample from the resting reading (31-s rolling median). Blades in soil keep it high; '
      + 'road driving gives short spikes; the engine idling with the implement off stays low.',
    available: s => s.hasAxis
  },
  ...(['X', 'Y', 'Z'] as const).map((axis, k): ChartSpec => ({
    key: 'axis' + axis, title: `Accelerometer ${axis}`, icon: 'screen_rotation', unit: 'raw', kind: 'line', decimals: 0,
    lines: [
      { label: 'Raw', color: ['#f472b6', '#38bdf8', '#a3e635'][k], width: 1, alpha: 0.55, get: s => [s.ax, s.ay, s.az][k] },
      { label: 'Tilt (31-s median)', color: ['#fbcfe8', '#bae6fd', '#d9f99d'][k], width: 2.2, get: s => [s.ox, s.oy, s.oz][k] }
    ],
    range: (s, i0, i1) => rangeOf([[s.ax, s.ay, s.az][k], [s.ox, s.oy, s.oz][k]], i0, i1, 0.005, 0.995),
    help: `Thin line: raw ${axis} as recorded. Bright line: rolling median = tilt of the tracker along ${axis}. `
      + 'A step in the bright line while the speed is 0 usually means the seeder was raised or lowered (needs the gravity filter OFF).',
    available: s => s.hasAxis
  })),
  {
    key: 'heading', title: 'Driving direction & passes', icon: 'swap_horiz', unit: '', kind: 'direction', decimals: 0,
    lines: [], wide: true,
    help: 'The main line of the field is found from the working movement. Every second is placed in a lane: driving one way '
      + 'along that line, the other way, turning, road speed, or stopped. Seeding shows as a zig-zag between the top two lanes; '
      + 'each block is one pass. The compass on the right shows how long the machine drove in each direction (field work = two '
      + 'opposite petals). Short GPS holds inside a pass are counted as part of the pass.',
    available: s => s.n > 0
  },
  {
    key: 'satellites', title: 'GPS satellites', icon: 'satellite_alt', unit: 'sats', kind: 'step', decimals: 0,
    lines: [{ label: 'Satellites', color: '#a78bfa', width: 1.8, get: s => s.sats }],
    range: (s, i0, i1) => [0, Math.max(16, maxOf(s.sats, i0, i1) + 2)],
    refs: [{ v: 7, color: 'rgba(239,68,68,0.7)', label: 'Weak below 7' }],
    help: 'Satellites in use. Below about 7 the position becomes unreliable.',
    available: s => s.n > 0
  },
  {
    key: 'altitude', title: 'Altitude', icon: 'filter_hdr', unit: 'm', kind: 'line', decimals: 0,
    lines: [{ label: 'Altitude', color: '#fb923c', width: 1.6, get: s => s.alt }],
    range: (s, i0, i1) => rangeOf([s.alt], i0, i1, 0, 1),
    help: 'GPS altitude in whole metres. Vertical GPS error is several metres, so it cannot show blade depth.',
    available: s => hasAny(s.alt)
  },
  {
    key: 'extV', title: 'External power', icon: 'power', unit: 'V', kind: 'line', decimals: 2,
    lines: [{ label: 'External', color: '#fbbf24', width: 1.6, get: s => s.extV }],
    range: (s, i0, i1) => { const [lo, hi] = rangeOf([s.extV], i0, i1, 0, 1); return [Math.min(0, lo), Math.max(hi, 1)]; },
    help: 'Vehicle supply voltage at the tracker. 0 V means the tracker is running on its own battery (not wired, or wire cut).',
    available: s => hasAny(s.extV)
  },
  {
    key: 'batV', title: 'Tracker battery', icon: 'battery_charging_full', unit: 'V', kind: 'line', decimals: 2,
    lines: [{ label: 'Battery', color: '#60a5fa', width: 1.6, get: s => s.batV }],
    range: (s, i0, i1) => rangeOf([s.batV], i0, i1, 0, 1),
    help: 'Internal battery voltage of the tracker.',
    available: s => hasAny(s.batV)
  },
  {
    key: 'batPct', title: 'Battery level', icon: 'battery_std', unit: '%', kind: 'step', decimals: 0,
    lines: [{ label: 'Battery', color: '#34d399', width: 1.6, get: s => s.batPct }],
    range: () => [0, 100],
    help: 'Battery level reported by the tracker.',
    available: s => hasAny(s.batPct)
  },
  {
    key: 'ignition', title: 'Ignition', icon: 'power_settings_new', unit: '', kind: 'step', decimals: 0,
    lines: [{ label: 'Ignition', color: '#22c55e', width: 2, get: s => s.ign }],
    range: () => [-0.15, 1.15],
    ticks: [{ v: 0, label: 'OFF' }, { v: 1, label: 'ON' }],
    help: 'Ignition as reported by the tracker. On these trackers it may be derived from the accelerometer, so it can flicker while parked.',
    available: s => hasAny(s.ign)
  }
];

// ====================================================================== shared view state

/** Zoom window, hover and playback shared by every graph card. */
class GraphController {
  readonly t0 = signal(0);
  readonly t1 = signal(1);
  readonly hover = signal<number | null>(null);

  /** Booking start / end in ms (local), when the session belongs to a booking. */
  readonly booking: { id: number; startMs: number | null; endMs: number | null } | null;

  constructor(readonly series: Series, readonly active: Signal<number>, readonly markers: TelemetryChartMarker[],
              readonly seek: (i: number) => void,
              booking?: { id: number; start: string | null; end: string | null } | null) {
    const ms = (v: string | null) => { const x = v ? Date.parse(v) : NaN; return isNaN(x) ? null : x; };
    this.booking = booking?.id ? { id: booking.id, startMs: ms(booking.start), endMs: ms(booking.end) } : null;
    this.fitAll();
  }

  /** Booking start / end as labelled lines (null fields are skipped). */
  bookingLines(): { t: number; label: string; color: string; fill: string; text: string }[] {
    const b = this.booking;
    if (!b) return [];
    const out: { t: number; label: string; color: string; fill: string; text: string }[] = [];
    if (b.startMs != null) out.push({ t: b.startMs, label: `▶ Booking #${b.id} start ${fmtClock(b.startMs, false)}`, color: '#22c55e', fill: 'rgba(20,83,45,0.95)', text: '#bbf7d0' });
    if (b.endMs != null) out.push({ t: b.endMs, label: `■ Booking end ${fmtClock(b.endMs, false)}`, color: '#ef4444', fill: 'rgba(127,29,29,0.95)', text: '#fecaca' });
    return out;
  }

  get first(): number { return this.series.n ? this.series.t[0] : 0; }
  get last(): number { return this.series.n ? this.series.t[this.series.n - 1] : 1; }

  setView(a: number, b: number) {
    if (this.series.n === 0) return;
    const minSpan = 20_000;
    const lo = this.first, hi = this.last;
    let span = Math.min(Math.max(minSpan, b - a), Math.max(minSpan, hi - lo));
    let v0 = a, v1 = a + span;
    if (v0 < lo) { v0 = lo; v1 = lo + span; }
    if (v1 > hi) { v1 = hi; v0 = Math.max(lo, hi - span); }
    this.t0.set(v0);
    this.t1.set(v1);
  }

  fitAll() { this.setView(this.first, this.last); }

  zoomToSession() {
    const s = this.series;
    if (s.sessionStart == null || s.sessionEnd == null) return;
    const pad = Math.max(30_000, (s.sessionEnd - s.sessionStart) * 0.03);
    this.setView(s.sessionStart - pad, s.sessionEnd + pad);
  }

  zoomBy(factor: number, center?: number) {
    const v0 = this.t0(), v1 = this.t1();
    const c = center ?? (v0 + v1) / 2;
    this.setView(c - (c - v0) * factor, c + (v1 - c) * factor);
  }

  pan(deltaMs: number) { this.setView(this.t0() + deltaMs, this.t1() + deltaMs); }

  indexAt(t: number): number | null {
    const s = this.series;
    if (s.n === 0) return null;
    let i = lowerBound(s.t, t);
    if (i >= s.n) i = s.n - 1;
    if (i > 0 && Math.abs(s.t[i - 1] - t) < Math.abs(s.t[i] - t)) i--;
    return i;
  }
}

// ====================================================================== one chart card

@Component({
  selector: 'app-telemetry-chart-card',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  template: `
    <div class="card" [class.tall]="tall()" [style.height.px]="tall() ? (spec().tallHeight ?? 420) : (spec().height ?? 250)">
      <div class="card-head">
        <mat-icon class="ci">{{ spec().icon }}</mat-icon>
        <span class="ct">{{ spec().title }}</span>
        <span class="cu" *ngIf="spec().unit">{{ spec().unit }}</span>
        <span class="cspacer"></span>
        <ng-container *ngIf="spec().kind !== 'activity' && spec().kind !== 'direction' && spec().kind !== 'sketch'">
          <span class="cv" *ngFor="let r of readouts()">
            <i [style.background]="r.color"></i><small>{{ r.label }}</small><b>{{ r.value }}</b>
          </span>
        </ng-container>
        <ng-container *ngIf="spec().kind === 'activity' || spec().kind === 'direction' || spec().kind === 'sketch'">
          <span class="cv" *ngFor="let r of (spec().kind === 'activity' ? activityReadout() : spec().kind === 'sketch' ? sketchReadout() : directionReadout())">
            <small>{{ r[0] }}</small><b>{{ r[1] }}</b>
          </span>
        </ng-container>
        <mat-icon class="chelp" [title]="spec().help">info_outline</mat-icon>
        <button class="cexp" (click)="expand.emit()" [title]="tall() ? 'Make smaller' : 'Make larger'">
          <mat-icon>{{ tall() ? 'close_fullscreen' : 'open_in_full' }}</mat-icon>
        </button>
      </div>
      <div class="card-plot" #plot>
        <canvas #data></canvas>
        <canvas #overlay class="ov" (mousemove)="onMove($event)" (mouseleave)="onLeave()" (mousedown)="onDown($event)"
                (dblclick)="ctrl().fitAll()" (wheel)="onWheel($event)"></canvas>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .card { display: flex; flex-direction: column; height: 250px; background: #0f172a; border: 1px solid rgba(255,255,255,0.08);
      border-radius: 14px; overflow: hidden; transition: height .2s ease; }
    .card.tall { height: 420px; }
    .card-head { display: flex; align-items: center; gap: 8px; padding: 9px 12px 6px; min-height: 26px; flex-wrap: wrap; }
    .ci { font-size: 18px; width: 18px; height: 18px; color: #38bdf8; }
    .ct { font-size: 13.5px; font-weight: 800; color: #f8fafc; }
    .cu { font-size: 10.5px; font-weight: 700; color: #94a3b8; padding: 1px 7px; border-radius: 999px; background: rgba(255,255,255,0.06); }
    .cspacer { flex: 1; }
    .cv { display: inline-flex; align-items: baseline; gap: 5px; font-size: 11px; color: #94a3b8; }
    .cv i { width: 9px; height: 9px; border-radius: 2px; display: inline-block; align-self: center; }
    .cv b { color: #fff; font-size: 13px; font-family: 'JetBrains Mono', monospace; }
    .chelp { font-size: 17px; width: 17px; height: 17px; color: #475569; cursor: help; }
    .cexp { border: 0; background: transparent; color: #64748b; cursor: pointer; padding: 2px; display: flex; border-radius: 6px; }
    .cexp:hover { color: #e2e8f0; background: rgba(255,255,255,0.06); }
    .cexp mat-icon { font-size: 17px; width: 17px; height: 17px; }
    .card-plot { position: relative; flex: 1; min-height: 0; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    canvas.ov { cursor: crosshair; }
  `]
})
export class TelemetryChartCardComponent implements AfterViewInit, OnDestroy {
  spec = input.required<ChartSpec>();
  ctrl = input.required<GraphController>();
  tall = input<boolean>(false);
  expand = output<void>();

  private plot = viewChild<ElementRef<HTMLDivElement>>('plot');
  private dataCanvas = viewChild<ElementRef<HTMLCanvasElement>>('data');
  private overlayCanvas = viewChild<ElementRef<HTMLCanvasElement>>('overlay');
  private size = signal({ w: 0, h: 0 });
  private sel = signal<{ x0: number; x1: number } | null>(null);
  private resizeObs?: ResizeObserver;
  private yLo = 0;
  private yHi = 1;
  private dragging = false;
  private moved = false;
  private startX = 0;
  private readonly onWinMove = (e: MouseEvent) => {
    const x = this.localX(e);
    if (Math.abs(x - this.startX) > 4) this.moved = true;
    if (this.moved) this.sel.set({ x0: this.startX, x1: x });
  };
  private readonly onWinUp = () => {
    window.removeEventListener('mousemove', this.onWinMove);
    window.removeEventListener('mouseup', this.onWinUp);
    const sel = this.sel();
    if (this.moved && sel && Math.abs(sel.x1 - sel.x0) > 8) {
      this.ctrl().setView(this.tAtX(Math.min(sel.x0, sel.x1)), this.tAtX(Math.max(sel.x0, sel.x1)));
    } else if (!this.moved) {
      const i = this.ctrl().indexAt(this.tAtX(this.startX));
      if (i != null) this.ctrl().seek(i);
    }
    this.sel.set(null);
    this.dragging = false;
  };

  private readIdx = computed(() => {
    const c = this.ctrl();
    const n = c.series.n;
    if (!n) return -1;
    return Math.min(n - 1, Math.max(0, c.hover() ?? c.active()));
  });

  readouts = computed(() => {
    const i = this.readIdx();
    const s = this.ctrl().series;
    const sp = this.spec();
    return sp.lines.map(l => {
      const v = i < 0 ? NaN : l.get(s)[i];
      let value = isNaN(v) ? '—' : v.toFixed(sp.decimals);
      if (sp.key === 'heading' && !isNaN(v)) value = `${v.toFixed(0)}° ${compass(v)}`;
      if (sp.key === 'ignition' && !isNaN(v)) value = v >= 0.5 ? 'ON' : 'OFF';
      return { label: sp.lines.length > 1 ? l.label : '', value, color: l.color };
    });
  });

  sketchReadout = computed<[string, string][]>(() => {
    const i = this.readIdx();
    const s = this.ctrl().series;
    const out: [string, string][] = [];
    const passes = s.pathPasses;
    out.push(['Passes', String(passes.length)]);
    out.push(['U-turns', String(s.uTurns.length)]);
    if (passes.length) out.push(['Avg pass', `${Math.round(passes.reduce((a, p) => a + p.lengthM, 0) / passes.length)} m`]);
    const sp = passes.map(p => p.spacingM).filter((v): v is number => v != null);
    if (sp.length) out.push(['Spacing', `~${median(sp).toFixed(1)} m`]);
    if (i >= 0) {
      const no = s.pathPassNo[i];
      const inTurn = s.uTurns.some(u => i > u.a && i < u.b);
      const p = no ? passes[no - 1] : null;
      out.push(['Now', p ? `Pass ${no} · ${Math.round(p.lengthM)} m` : inTurn ? 'U-turn' : s.pathCls[i] === 4 ? 'Road' : s.pathCls[i] === 0 ? 'Stopped' : 'Other movement']);
    }
    return out;
  });

  directionReadout = computed<[string, string][]>(() => {
    const i = this.readIdx();
    const s = this.ctrl().series;
    if (i < 0) return [];
    const out: [string, string][] = [];
    if (s.axisDeg != null) {
      out.push(['Field line', `${compass16(s.axisDeg)} ↔ ${compass16(s.axisDeg + 180)}`]);
      const durs = s.passes.map(p => (s.t[p.b] - s.t[p.a]) / 60000);
      out.push(['Passes', `${s.passes.length}${durs.length ? ` · median ${median(durs).toFixed(1)} min` : ''}`]);
    } else {
      out.push(['Field line', 'not enough movement']);
    }
    const d = s.dir[i];
    const hd = `${s.heading[i].toFixed(0)}° ${compass16(s.heading[i])}`;
    const now = d === 1 || d === 2 ? `Pass ${s.passNo[i] || '–'} ${arrowFor(s.heading[i])} ${hd}`
      : d === 3 ? `Turning · ${hd}` : d === 4 ? `Road · ${hd}` : 'Stopped';
    out.push(['Now', now]);
    return out;
  });

  activityReadout = computed<[string, string][]>(() => {
    const i = this.readIdx();
    const s = this.ctrl().series;
    if (i < 0) return [];
    const phase = ['Approach', 'Session', 'Departure'][s.phase[i]];
    return [['Phase', phase], ['Movement', MOVE_CLASSES[s.move[i]].label]];
  });

  constructor() {
    effect(() => {
      const c = this.ctrl();
      c.t0(); c.t1(); this.size(); this.spec(); this.dataCanvas();
      queueMicrotask(() => this.drawData());
    });
    effect(() => {
      const c = this.ctrl();
      c.t0(); c.t1(); c.hover(); c.active(); this.sel(); this.size();
      queueMicrotask(() => this.drawOverlay());
    });
  }

  ngAfterViewInit() {
    const el = this.plot()?.nativeElement;
    if (!el) return;
    this.resizeObs = new ResizeObserver(() => this.size.set({ w: el.clientWidth, h: el.clientHeight }));
    this.resizeObs.observe(el);
    this.size.set({ w: el.clientWidth, h: el.clientHeight });
  }

  ngOnDestroy() {
    this.resizeObs?.disconnect();
    window.removeEventListener('mousemove', this.onWinMove);
    window.removeEventListener('mouseup', this.onWinUp);
  }

  // ---------------------------------------------------------------- mouse

  onMove(e: MouseEvent) {
    if (this.spec().kind === 'sketch') {
      this.ctrl().hover.set(this.sketchPick(e));
      return;
    }
    if (this.dragging) return;
    const x = this.localX(e);
    if (x < PAD.l || x > this.size().w - this.padR) { this.ctrl().hover.set(null); return; }
    this.ctrl().hover.set(this.ctrl().indexAt(this.tAtX(x)));
  }

  onLeave() {
    if (!this.dragging) this.ctrl().hover.set(null);
  }

  onDown(e: MouseEvent) {
    if (e.button !== 0) return;
    e.preventDefault();
    if (this.spec().kind === 'sketch') {
      const i = this.sketchPick(e);
      if (i != null) this.ctrl().seek(i);
      return;
    }
    this.dragging = true;
    this.moved = false;
    this.startX = this.localX(e);
    window.addEventListener('mousemove', this.onWinMove);
    window.addEventListener('mouseup', this.onWinUp);
  }

  onWheel(e: WheelEvent) {
    if (this.spec().kind === 'sketch') return;
    const c = this.ctrl();
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      c.zoomBy(e.deltaY > 0 ? 1.25 : 0.8, this.tAtX(this.localX(e)));
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      e.preventDefault();
      const pw = Math.max(1, this.size().w - PAD.l - this.padR);
      c.pan(((e.shiftKey ? e.deltaY : e.deltaX) / pw) * (c.t1() - c.t0()));
    }
  }

  /** Screen positions of the points drawn on the sketch, for hover / click. */
  private sk: { idx: Int32Array; x: Float32Array; y: Float32Array; n: number; scale: number; cx: number; cy: number;
                uMid: number; vMid: number } | null = null;

  private sketchPick(e: MouseEvent): number | null {
    const el = this.overlayCanvas()?.nativeElement;
    const sk = this.sk;
    if (!el || !sk || sk.n === 0) return null;
    const r = el.getBoundingClientRect();
    const mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = -1, bestD = 22 * 22;
    for (let k = 0; k < sk.n; k++) {
      const dx = sk.x[k] - mx, dy = sk.y[k] - my;
      const d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = sk.idx[k]; }
    }
    return best >= 0 ? best : null;
  }

  /** Right margin: the direction card keeps room for its compass rose. */
  private get padR(): number {
    return this.spec().kind === 'direction' ? Math.min(230, Math.max(150, this.size().h * 0.95)) : PAD.r;
  }

  private localX(e: MouseEvent): number {
    const el = this.overlayCanvas()?.nativeElement;
    return el ? e.clientX - el.getBoundingClientRect().left : 0;
  }

  private tAtX(x: number): number {
    const c = this.ctrl();
    const pw = Math.max(1, this.size().w - PAD.l - this.padR);
    return c.t0() + ((x - PAD.l) / pw) * (c.t1() - c.t0());
  }

  private xOf(t: number): number {
    const c = this.ctrl();
    const pw = this.size().w - PAD.l - this.padR;
    return PAD.l + ((t - c.t0()) / (c.t1() - c.t0())) * pw;
  }

  // ---------------------------------------------------------------- drawing

  private drawData() {
    const canvas = this.dataCanvas()?.nativeElement;
    if (!canvas) return;
    const ctx = prepCanvas(canvas);
    if (!ctx) return;
    const c = this.ctrl();
    const s = c.series;
    const sp = this.spec();
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (sp.kind === 'sketch') { this.drawSketch(ctx, W, H); return; }
    const px = PAD.l, py = PAD.t, pw = W - PAD.l - this.padR, ph = H - PAD.t - PAD.b;
    if (s.n === 0 || pw < 20 || ph < 20) return;
    const v0 = c.t0(), v1 = c.t1();
    const i0 = Math.max(0, lowerBound(s.t, v0) - 1);
    const i1 = Math.min(s.n - 1, lowerBound(s.t, v1) + 1);
    const xOf = (t: number) => this.xOf(t);

    ctx.fillStyle = '#0b1324';
    ctx.fillRect(px, py, pw, ph);

    // Session shading
    if (s.sessionStart != null && s.sessionEnd != null) {
      const a = Math.max(px, xOf(s.sessionStart)), b = Math.min(px + pw, xOf(s.sessionEnd));
      if (b > a) {
        ctx.fillStyle = 'rgba(16,185,129,0.07)';
        ctx.fillRect(a, py, b - a, ph);
      }
    }

    // Time grid and labels
    ctx.font = '600 10px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    for (const tk of timeTicks(v0, v1, pw)) {
      const x = Math.round(xOf(tk.t)) + 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.05)';
      ctx.beginPath(); ctx.moveTo(x, py); ctx.lineTo(x, py + ph); ctx.stroke();
      ctx.fillStyle = '#64748b';
      ctx.fillText(tk.label, x, H - 7);
    }

    if (sp.kind === 'activity') {
      this.drawActivity(ctx, s, i0, i1, px, py, pw, ph);
    } else if (sp.kind === 'direction') {
      this.drawDirection(ctx, s, i0, i1, px, py, pw, ph, W);
    } else {
      let [lo, hi] = sp.range ? sp.range(s, i0, i1) : [0, 1];
      if (!(hi > lo)) hi = lo + 1;
      const ticks = sp.ticks ?? niceTicks(lo, hi, ph > 300 ? 8 : 5);
      if (!sp.ticks) { lo = Math.min(lo, ticks[0].v); hi = Math.max(hi, ticks[ticks.length - 1].v); }
      this.yLo = lo; this.yHi = hi;
      const yOf = (v: number) => py + ph - ((v - lo) / (hi - lo)) * ph;

      for (const b of sp.bands ?? []) {
        const ya = yOf(Math.min(b.hi, hi)), yb = yOf(Math.max(b.lo, lo));
        if (yb > ya) { ctx.fillStyle = b.color; ctx.fillRect(px, ya, pw, yb - ya); }
      }
      ctx.textAlign = 'right';
      for (const tk of ticks) {
        if (tk.v < lo - 1e-9 || tk.v > hi + 1e-9) continue;
        const y = Math.round(yOf(tk.v)) + 0.5;
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px + pw, y); ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(tk.label, px - 8, y + 3.5);
      }
      for (const r of sp.refs ?? []) {
        if (r.v < lo || r.v > hi) continue;
        const y = Math.round(yOf(r.v)) + 0.5;
        ctx.strokeStyle = r.color;
        ctx.setLineDash([6, 4]);
        ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px + pw, y); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = r.color;
        ctx.textAlign = 'right';
        ctx.fillText(r.label, px + pw - 4, y - 4);
      }

      ctx.save();
      ctx.beginPath(); ctx.rect(px, py, pw, ph); ctx.clip();
      for (const l of sp.lines) {
        const arr = l.get(s);
        if (sp.kind === 'dots') {
          ctx.fillStyle = l.color;
          const step = Math.max(1, Math.floor((i1 - i0) / 8000));
          for (let i = i0; i <= i1; i += step) {
            if (s.speed[i] <= 0 || isNaN(arr[i])) continue; // heading means nothing while standing
            ctx.fillRect(xOf(s.t[i]) - 1.25, yOf(arr[i]) - 1.25, 2.5, 2.5);
          }
        } else if (l.bars) {
          plotBars(ctx, s.t, arr, i0, i1, xOf, yOf, py + ph, l.color, pw);
        } else {
          plotLine(ctx, s.t, arr, i0, i1, xOf, yOf, l.color, l.width, pw, l.alpha ?? 1, sp.kind === 'step');
        }
      }
      ctx.restore();
    }

    // Booking start / end: solid labelled lines on every time graph
    const bLines = c.bookingLines();
    for (const bl of bLines) {
      const x = Math.round(xOf(bl.t)) + 0.5;
      if (x < px || x > px + pw) continue;
      ctx.strokeStyle = bl.color;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(x, py); ctx.lineTo(x, py + ph); ctx.stroke();
      ctx.lineWidth = 1;
      ctx.font = '800 10px Outfit, sans-serif';
      const tw = ctx.measureText(bl.label).width + 10;
      const lx = Math.min(px + pw - tw, Math.max(px, x + 4));
      ctx.fillStyle = bl.fill;
      ctx.fillRect(lx, py + 2, tw, 15);
      ctx.fillStyle = bl.text;
      ctx.textAlign = 'left';
      ctx.fillText(bl.label, lx + 5, py + 13);
    }

    // Booking photos (second label row, so they never cover the booking labels)
    for (const m of c.markers) {
      if (m.index < 0 || m.index >= s.n) continue;
      const x = Math.round(xOf(s.t[m.index])) + 0.5;
      if (x < px || x > px + pw) continue;
      ctx.strokeStyle = 'rgba(251,191,36,0.85)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(x, py); ctx.lineTo(x, py + ph); ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      ctx.font = '700 10px Outfit, sans-serif';
      const label = `📷 ${m.kind === 'START' ? 'Start' : 'End'} photo ${fmtClock(Date.parse(m.time), false)}`;
      const tw = ctx.measureText(label).width + 10;
      const lx = Math.min(px + pw - tw, x + 4);
      const ly = bLines.length ? py + 20 : py + 2;
      ctx.fillStyle = 'rgba(120,53,15,0.9)';
      ctx.fillRect(lx, ly, tw, 15);
      ctx.fillStyle = '#fde68a';
      ctx.textAlign = 'left';
      ctx.fillText(label, lx + 5, ly + 11);
    }

    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
  }

  private drawDirection(ctx: CanvasRenderingContext2D, s: Series, i0: number, i1: number,
                        px: number, py: number, pw: number, ph: number, W: number) {
    const a = s.axisDeg;
    const lanes = [
      { c: 1, label: a == null ? 'One way' : `${arrowFor(a)} ${compass16(a)}`, color: DIR_COLORS[1] },
      { c: 2, label: a == null ? 'Other way' : `${arrowFor(a + 180)} ${compass16(a + 180)}`, color: DIR_COLORS[2] },
      { c: 3, label: 'Turning', color: DIR_COLORS[3] },
      { c: 4, label: 'Road', color: DIR_COLORS[4] },
      { c: 0, label: 'Stopped', color: DIR_COLORS[0] }
    ];
    const laneH = ph / lanes.length;
    const barH = Math.max(6, Math.min(26, laneH * 0.62));
    const laneY = (c: number) => py + lanes.findIndex(l => l.c === c) * laneH + (laneH - barH) / 2;

    ctx.font = '700 10.5px Outfit, sans-serif';
    ctx.textAlign = 'right';
    lanes.forEach((l, k) => {
      const y = py + k * laneH;
      ctx.fillStyle = k % 2 ? 'rgba(255,255,255,0.015)' : 'rgba(255,255,255,0.035)';
      ctx.fillRect(px, y, pw, laneH);
      ctx.fillStyle = l.color;
      ctx.fillText(l.label, px - 8, y + laneH / 2 + 3.5);
    });

    // Runs of the same class, drawn in their lane
    let start = i0;
    for (let i = i0 + 1; i <= i1 + 1; i++) {
      if (i <= i1 && s.dir[i] === s.dir[start] && s.t[i] - s.t[i - 1] <= GAP_MS) continue;
      const c = s.dir[start];
      const endT = i <= i1 && s.t[i] - s.t[i - 1] <= GAP_MS ? s.t[i] : s.t[i - 1] + 1000;
      const xa = Math.max(px, this.xOf(s.t[start]));
      const xb = Math.min(px + pw, Math.max(xa + 1, this.xOf(endT)));
      if (xb > xa) {
        ctx.fillStyle = DIR_COLORS[c];
        ctx.globalAlpha = c === 0 ? 0.55 : 1;
        ctx.fillRect(xa, laneY(c), xb - xa, barH);
        ctx.globalAlpha = 1;
      }
      start = i;
    }

    // Zig-zag connector between consecutive passes + pass numbers
    ctx.strokeStyle = 'rgba(226,232,240,0.25)';
    ctx.lineWidth = 1;
    let prev: { x: number; y: number } | null = null;
    ctx.textAlign = 'center';
    ctx.font = '800 10px JetBrains Mono, monospace';
    for (const p of s.passes) {
      if (p.b < i0 || p.a > i1) { prev = null; continue; }
      const xa = this.xOf(s.t[p.a]), xb = this.xOf(s.t[p.b]);
      const y = laneY(p.dir) + barH / 2;
      if (prev) { ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(xa, y); ctx.stroke(); }
      prev = { x: xb, y };
      if (xb - xa >= 16 && xa >= px - 1 && xb <= px + pw + 1) {
        ctx.fillStyle = '#04111d';
        ctx.fillText(String(p.no), (xa + xb) / 2, y + 3.5);
      }
    }
    ctx.textAlign = 'left';

    this.drawRose(ctx, s, i0, i1, px + pw, py, W - (px + pw), ph);
  }

  /** Time spent driving in each of 16 directions within the visible window. */
  private drawRose(ctx: CanvasRenderingContext2D, s: Series, i0: number, i1: number,
                   x0: number, py: number, w: number, ph: number) {
    const bins = new Float64Array(16);
    for (let i = Math.max(i0, 1); i <= i1; i++) {
      if (s.speed[i] < 1 || s.speed[i] > 12) continue; // field movement only, not road travel
      const dt = Math.min(5000, s.t[i] - s.t[i - 1]);
      bins[Math.round((((s.heading[i] % 360) + 360) % 360) / 22.5) % 16] += dt;
    }
    const max = Math.max(...bins);
    const cx = x0 + w / 2 + 4, cy = py + ph / 2;
    const r = Math.max(20, Math.min(w / 2 - 16, ph / 2 - 12));

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (const k of [0.33, 0.66, 1]) { ctx.beginPath(); ctx.arc(cx, cy, r * k, 0, Math.PI * 2); ctx.stroke(); }
    ctx.beginPath();
    ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r);
    ctx.stroke();

    if (max > 0) {
      for (let k = 0; k < 16; k++) {
        if (!bins[k]) continue;
        const deg = k * 22.5;
        const len = r * Math.sqrt(bins[k] / max);
        const a0 = ((deg - 11.25 - 90) * Math.PI) / 180, a1 = ((deg + 11.25 - 90) * Math.PI) / 180;
        const cls = s.axisDeg == null ? 3 : angDiff(deg, s.axisDeg) <= 35 ? 1 : angDiff(deg, s.axisDeg + 180) <= 35 ? 2 : 3;
        ctx.fillStyle = DIR_COLORS[cls];
        ctx.globalAlpha = 0.85;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, len, a0, a1); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    if (s.axisDeg != null) {
      const ar = ((s.axisDeg - 90) * Math.PI) / 180;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(cx - Math.cos(ar) * r, cy - Math.sin(ar) * r);
      ctx.lineTo(cx + Math.cos(ar) * r, cy + Math.sin(ar) * r);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.font = '800 10px Outfit, sans-serif';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy - r - 3);
    ctx.fillText('S', cx, cy + r + 10);
    ctx.textAlign = 'left';
    ctx.fillText('E', cx + r + 3, cy + 3.5);
    ctx.textAlign = 'right';
    ctx.fillText('W', cx - r - 3, cy + 3.5);
    ctx.textAlign = 'left';
  }

  private drawActivity(ctx: CanvasRenderingContext2D, s: Series, i0: number, i1: number,
                       px: number, py: number, pw: number, ph: number) {
    const rows = [
      { label: 'Phase', h: ph * 0.26, cat: (i: number) => s.phase[i], color: (c: number) => ['rgba(148,163,184,0.5)', '#10b981', 'rgba(148,163,184,0.5)'][c] },
      { label: 'Movement', h: ph * 0.44, cat: (i: number) => s.move[i], color: (c: number) => MOVE_CLASSES[c].color },
      { label: 'Ignition', h: ph * 0.18, cat: (i: number) => (isNaN(s.ign[i]) ? -1 : s.ign[i]), color: (c: number) => (c === 1 ? '#22c55e' : c === 0 ? '#ef4444' : null) }
    ];
    const gap = (ph - rows.reduce((a, r) => a + r.h, 0)) / (rows.length + 1);
    let y = py + gap;
    ctx.font = '700 10.5px Outfit, sans-serif';
    for (const r of rows) {
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.fillText(r.label, px - 8, y + r.h / 2 + 3.5);
      let start = i0;
      for (let i = i0 + 1; i <= i1 + 1; i++) {
        if (i <= i1 && r.cat(i) === r.cat(start) && s.t[i] - s.t[i - 1] <= GAP_MS) continue;
        const color = r.color(r.cat(start));
        if (color) {
          const endT = i <= i1 && s.t[i] - s.t[i - 1] <= GAP_MS ? s.t[i] : s.t[i - 1] + 1000;
          const xa = Math.max(px, this.xOf(s.t[start]));
          const xb = Math.min(px + pw, Math.max(xa + 1, this.xOf(endT)));
          if (xb > xa) { ctx.fillStyle = color; ctx.fillRect(xa, y, xb - xa, r.h); }
        }
        start = i;
      }
      y += r.h + gap;
    }
    ctx.textAlign = 'left';
  }

  private drawSketch(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const c = this.ctrl();
    const s = c.series;
    this.sk = null;
    if (s.n === 0 || W < 60 || H < 60) return;
    const i0 = Math.max(0, lowerBound(s.t, c.t0()));
    const i1 = Math.min(s.n - 1, lowerBound(s.t, c.t1()));
    if (i1 <= i0) return;

    // Fit the field work: passes in the window, else session movement, else field-speed movement, else
    // everything (approach roads far away would otherwise shrink the field to a dot)
    let uMin = Infinity, uMax = -Infinity, vMin = Infinity, vMax = -Infinity;
    const take = (use: (i: number) => boolean) => {
      for (let i = i0; i <= i1; i++) {
        if (isNaN(s.pu[i]) || !use(i)) continue;
        if (s.pu[i] < uMin) uMin = s.pu[i]; if (s.pu[i] > uMax) uMax = s.pu[i];
        if (s.pv[i] < vMin) vMin = s.pv[i]; if (s.pv[i] > vMax) vMax = s.pv[i];
      }
    };
    take(i => s.pathPassNo[i] > 0);
    if (!isFinite(uMin)) take(i => s.phase[i] === 1 && s.speed[i] <= 12);
    if (!isFinite(uMin)) take(i => s.speed[i] <= 12);
    if (!isFinite(uMin)) take(() => true);
    if (!isFinite(uMin)) return;
    // a little room around the passes
    const room = Math.max(8, Math.max(uMax - uMin, vMax - vMin) * 0.08);
    uMin -= room; uMax += room; vMin -= room; vMax += room;
    const pad = 18, legendH = 26;
    const pw = W - 2 * pad, ph = H - 2 * pad - legendH;
    const spanU = Math.max(20, uMax - uMin), spanV = Math.max(20, vMax - vMin);
    const scale = Math.min(pw / spanU, ph / spanV) * 0.94;
    const uMid = (uMin + uMax) / 2, vMid = (vMin + vMax) / 2;
    const cx = pad + pw / 2, cy = pad + ph / 2;
    const X = (u: number) => cx + (u - uMid) * scale;
    const Y = (v: number) => cy - (v - vMid) * scale;

    ctx.fillStyle = '#0b1324';
    ctx.fillRect(0, 0, W, H);

    // Metre grid in the rotated frame
    const gridSteps = [2, 5, 10, 20, 50, 100, 200, 500, 1000];
    const g = gridSteps.find(m => m * scale >= 45) ?? 1000;
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let u = Math.floor((uMid - W / 2 / scale) / g) * g; X(u) <= W; u += g) { const x = Math.round(X(u)) + 0.5; ctx.moveTo(x, 0); ctx.lineTo(x, H); }
    for (let v = Math.floor((vMid - H / 2 / scale) / g) * g; Y(v) >= 0; v += g) { const y = Math.round(Y(v)) + 0.5; ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();

    // 1.99 m swath under every pass, to scale (overlaps look darker, gaps stay dark)
    const swathPx = Math.max(2, 1.99 * scale);
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    for (const p of s.pathPasses) {
      if (p.b < i0 || p.a > i1) continue;
      ctx.strokeStyle = p.dir === 1 ? 'rgba(56,189,248,0.22)' : 'rgba(244,114,182,0.22)';
      ctx.lineWidth = swathPx;
      ctx.beginPath();
      let started = false;
      for (let i = Math.max(p.a, i0); i <= Math.min(p.b, i1); i++) {
        if (isNaN(s.pu[i])) continue;
        if (started && !(s.stepM[i] > 60)) ctx.lineTo(X(s.pu[i]), Y(s.pv[i]));
        else { ctx.moveTo(X(s.pu[i]), Y(s.pv[i])); started = true; }
      }
      ctx.stroke();
    }

    // Path, coloured by what the machine was doing
    const turnMark = new Uint8Array(s.n);
    for (const u of s.uTurns) for (let i = u.a; i <= u.b; i++) turnMark[i] = 1;
    const colorOf = (i: number): string => {
      const outside = s.phase[i] !== 1;
      if (s.pathCls[i] === 4) return outside ? 'rgba(99,102,241,0.45)' : '#6366f1';
      if (s.pathPassNo[i]) {
        const d = s.pathPasses[s.pathPassNo[i] - 1].dir;
        return d === 1 ? (outside ? 'rgba(56,189,248,0.5)' : '#38bdf8') : (outside ? 'rgba(244,114,182,0.5)' : '#f472b6');
      }
      if (turnMark[i]) return outside ? 'rgba(245,158,11,0.5)' : '#f59e0b';
      return outside ? 'rgba(148,163,184,0.28)' : 'rgba(148,163,184,0.6)';
    };
    const widthOf = (i: number) => (s.pathPassNo[i] ? 2.2 : turnMark[i] ? 2.4 : 1.4);
    let cur = '', curW = 0;
    ctx.lineCap = 'round';
    for (let i = i0 + 1; i <= i1; i++) {
      if (isNaN(s.pu[i]) || isNaN(s.pu[i - 1])) continue;
      if (s.t[i] - s.t[i - 1] > GAP_MS || s.stepM[i] > 60) continue; // data gap or GPS jump
      const col = colorOf(i), w = widthOf(i);
      if (col !== cur || w !== curW) {
        if (cur) ctx.stroke();
        cur = col; curW = w;
        ctx.strokeStyle = col;
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(X(s.pu[i - 1]), Y(s.pv[i - 1]));
      }
      ctx.lineTo(X(s.pu[i]), Y(s.pv[i]));
    }
    if (cur) ctx.stroke();

    // Pass numbers: every pass gets one. Try spots along the pass (middle first) and take the first one
    // clear of other labels; if all are crowded, use the least crowded spot.
    ctx.font = '800 10px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    const placed: { x: number; y: number }[] = [];
    const clearance = (x: number, y: number) =>
      placed.reduce((d, q) => Math.min(d, Math.hypot(q.x - x, q.y - y)), Infinity);
    for (const p of s.pathPasses) {
      if (p.b < i0 || p.a > i1) continue;
      const a = Math.max(p.a, i0), b = Math.min(p.b, i1);
      let best: { x: number; y: number; d: number } | null = null;
      for (const f of [0.5, 0.3, 0.7, 0.15, 0.85, 0.05, 0.95]) {
        const m = Math.round(a + (b - a) * f);
        if (isNaN(s.pu[m])) continue;
        const x = X(s.pu[m]), y = Y(s.pv[m]);
        const d = clearance(x, y);
        if (!best || d > best.d) best = { x, y, d };
        if (d >= 18) { best = { x, y, d }; break; }
      }
      if (!best) continue;
      const x = best.x, y = best.y;
      placed.push({ x, y });
      ctx.fillStyle = p.dir === 1 ? '#0c4a6e' : '#831843';
      ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = p.dir === 1 ? '#38bdf8' : '#f472b6';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText(String(p.no), x, y + 3.5);
    }

    // Start / end of the window, booking photos
    let first = -1, last = -1;
    for (let i = i0; i <= i1; i++) if (!isNaN(s.pu[i])) { if (first < 0) first = i; last = i; }
    const pin = (i: number, color: string, label: string) => {
      const x = X(s.pu[i]), y = Y(s.pv[i]);
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0b1324'; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = '700 10.5px Outfit, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillStyle = color;
      ctx.fillText(label, x + 9, y + 4);
    };
    const hasBooking = c.bookingLines().length > 0;
    if (first >= 0) pin(first, hasBooking ? '#64748b' : '#22c55e', hasBooking ? 'First point' : 'Start');
    if (last > first) pin(last, hasBooking ? '#64748b' : '#ef4444', hasBooking ? 'Last point' : 'End');
    for (const bl of c.bookingLines()) {
      const i = c.indexAt(bl.t);
      if (i == null || i < i0 || i > i1 || isNaN(s.pu[i])) continue;
      pin(i, bl.color, bl.label);
    }
    for (const m of c.markers) {
      if (m.index < i0 || m.index > i1 || isNaN(s.pu[m.index])) continue;
      pin(m.index, '#fbbf24', `📷 ${m.kind === 'START' ? 'Start' : 'End'} photo`);
    }

    // North arrow (the sketch is turned, so north is rarely up)
    const ax = s.pathAxisDeg ?? 0;
    const nr = (ax * Math.PI) / 180;
    const nx = W - 34, ny = 34, L = 16;
    const dx = Math.cos(nr), dy = -Math.sin(nr);
    ctx.strokeStyle = '#94a3b8'; ctx.fillStyle = '#e2e8f0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(nx - dx * L, ny - dy * L); ctx.lineTo(nx + dx * L, ny + dy * L); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(nx + dx * (L + 6), ny + dy * (L + 6));
    ctx.lineTo(nx + dx * L - dy * 5, ny + dy * L + dx * 5);
    ctx.lineTo(nx + dx * L + dy * 5, ny + dy * L - dx * 5);
    ctx.closePath(); ctx.fill();
    ctx.font = '800 10px Outfit, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('N', nx + dx * (L + 14), ny + dy * (L + 14) + 3.5);

    // Scale bar and legend along the bottom
    // scale bar top-left, legend along the bottom
    const sb = gridSteps.find(m => m * scale >= 70) ?? g;
    const sy = 22;
    ctx.strokeStyle = '#e2e8f0'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(pad, sy - 4); ctx.lineTo(pad, sy); ctx.lineTo(pad + sb * scale, sy); ctx.lineTo(pad + sb * scale, sy - 4); ctx.stroke();
    ctx.font = '700 10px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(`${sb} m`, pad + sb * scale + 6, sy + 3);
    const by = H - 14;

    const items: [string, string][] = [['#38bdf8', 'Pass →'], ['#f472b6', 'Pass ←'], ['#f59e0b', 'U-turn'],
      ['rgba(148,163,184,0.7)', 'Other movement'], ['#6366f1', 'Road'], ['rgba(56,189,248,0.35)', '1.99 m swath']];
    ctx.font = '600 10.5px Outfit, sans-serif';
    let lx = W - pad;
    for (let k = items.length - 1; k >= 0; k--) {
      const [col, label] = items[k];
      const tw = ctx.measureText(label).width;
      lx -= tw;
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(label, lx, by + 3);
      lx -= 18;
      ctx.fillStyle = col;
      ctx.fillRect(lx, by - 3, 14, k === items.length - 1 ? 8 : 3);
      lx -= 14;
    }

    // Remember screen positions for hover / click
    const cnt = i1 - i0 + 1;
    const idx = new Int32Array(cnt), xs = new Float32Array(cnt), ys = new Float32Array(cnt);
    let k = 0;
    for (let i = i0; i <= i1; i++) {
      if (isNaN(s.pu[i])) continue;
      idx[k] = i; xs[k] = X(s.pu[i]); ys[k] = Y(s.pv[i]); k++;
    }
    this.sk = { idx, x: xs, y: ys, n: k, scale, cx, cy, uMid, vMid };
  }

  private drawSketchOverlay(ctx: CanvasRenderingContext2D) {
    const c = this.ctrl();
    const s = c.series;
    const sk = this.sk;
    if (!sk || s.n === 0) return;
    const X = (u: number) => sk.cx + (u - sk.uMid) * sk.scale;
    const Y = (v: number) => sk.cy - (v - sk.vMid) * sk.scale;
    const dot = (i: number, fill: string, ring: string, r: number) => {
      if (i < 0 || i >= s.n || isNaN(s.pu[i])) return;
      const x = X(s.pu[i]), y = Y(s.pv[i]);
      ctx.fillStyle = ring;
      ctx.beginPath(); ctx.arc(x, y, r + 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = fill;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0b1324'; ctx.lineWidth = 2; ctx.stroke();
    };
    dot(Math.min(s.n - 1, Math.max(0, c.active())), '#22d3ee', 'rgba(34,211,238,0.25)', 6);
    const h = c.hover();
    if (h != null) {
      dot(h, '#ffffff', 'rgba(255,255,255,0.18)', 4.5);
      if (!isNaN(s.pu[h])) {
        const no = s.pathPassNo[h];
        const inTurn = s.uTurns.some(u => h > u.a && h < u.b);
        const label = `${fmtClock(s.t[h], true)} · ${no ? `Pass ${no}` : inTurn ? 'U-turn' : s.pathCls[h] === 4 ? 'Road' : s.pathCls[h] === 0 ? 'Stopped' : 'Other'}`;
        ctx.font = '700 10.5px JetBrains Mono, monospace';
        const tw = ctx.measureText(label).width + 12;
        const x = Math.min(X(s.pu[h]) + 12, ctx.canvas.clientWidth - tw - 4), y = Y(s.pv[h]) - 26;
        ctx.fillStyle = 'rgba(2,6,23,0.92)';
        ctx.fillRect(x, y, tw, 18);
        ctx.fillStyle = '#e2e8f0';
        ctx.textAlign = 'left';
        ctx.fillText(label, x + 6, y + 12.5);
      }
    }
  }

  private drawOverlay() {
    const canvas = this.overlayCanvas()?.nativeElement;
    if (!canvas) return;
    const ctx = prepCanvas(canvas);
    if (!ctx) return;
    const c = this.ctrl();
    const s = c.series;
    const sp = this.spec();
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (sp.kind === 'sketch') { this.drawSketchOverlay(ctx); return; }
    const px = PAD.l, py = PAD.t, pw = W - PAD.l - this.padR, ph = H - PAD.t - PAD.b;
    if (s.n === 0 || pw < 20) return;

    const sel = this.sel();
    if (sel) {
      const a = Math.max(px, Math.min(sel.x0, sel.x1)), b = Math.min(px + pw, Math.max(sel.x0, sel.x1));
      ctx.fillStyle = 'rgba(56,189,248,0.14)';
      ctx.fillRect(a, py, b - a, ph);
      ctx.strokeStyle = 'rgba(56,189,248,0.8)';
      ctx.strokeRect(a + 0.5, py + 0.5, b - a, ph - 1);
    }

    const ai = Math.min(s.n - 1, Math.max(0, c.active()));
    const ax = this.xOf(s.t[ai]);
    if (ax >= px && ax <= px + pw) {
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(Math.round(ax) + 0.5, py); ctx.lineTo(Math.round(ax) + 0.5, py + ph); ctx.stroke();
      ctx.fillStyle = '#22d3ee';
      ctx.beginPath(); ctx.moveTo(ax - 5, py); ctx.lineTo(ax + 5, py); ctx.lineTo(ax, py + 7); ctx.closePath(); ctx.fill();
    }

    const hi = c.hover();
    if (hi == null || sel) return;
    const hx = Math.round(this.xOf(s.t[hi])) + 0.5;
    if (hx < px || hx > px + pw) return;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(hx, py); ctx.lineTo(hx, py + ph); ctx.stroke();
    ctx.setLineDash([]);

    // Time label on the axis
    const tl = fmtClock(s.t[hi], true);
    ctx.font = '700 10px JetBrains Mono, monospace';
    const tw = ctx.measureText(tl).width + 10;
    const tx = Math.min(px + pw - tw, Math.max(px, hx - tw / 2));
    ctx.fillStyle = '#0ea5e9';
    ctx.fillRect(tx, H - PAD.b + 3, tw, 16);
    ctx.fillStyle = '#04111d';
    ctx.textAlign = 'left';
    ctx.fillText(tl, tx + 5, H - PAD.b + 15);

    if (sp.kind === 'activity' || sp.kind === 'direction') return;
    const yOf = (v: number) => py + ph - ((v - this.yLo) / (this.yHi - this.yLo)) * ph;
    for (const l of sp.lines) {
      const v = l.get(s)[hi];
      if (isNaN(v) || l.bars) continue;
      const y = yOf(v);
      if (y < py || y > py + ph) continue;
      ctx.fillStyle = '#0b1324';
      ctx.beginPath(); ctx.arc(hx, y, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = l.color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }
}

// ====================================================================== the dialog

@Component({
  selector: 'app-telemetry-graphs-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatIconModule, TelemetryChartCardComponent],
  template: `
    <div class="tg-root">
      <header class="tg-head">
        <div class="tg-brand">
          <div class="tg-logo"><mat-icon>monitoring</mat-icon></div>
          <div>
            <h2>Tracker signal graphs</h2>
            <div class="tg-sub">{{ data.title }}<span *ngIf="data.subtitle"> · {{ data.subtitle }}</span> · {{ series.n | number }} records</div>
            <div class="tg-booking" *ngIf="ctrl.booking as b">
              <span class="bk-start" *ngIf="b.startMs != null">▶ Booking start {{ clock(b.startMs) }}</span>
              <span class="bk-end" *ngIf="b.endMs != null">■ Booking end {{ clock(b.endMs) }}</span>
              <span class="bk-dur" *ngIf="b.startMs != null && b.endMs != null">{{ duration(b.endMs - b.startMs) }}</span>
            </div>
          </div>
        </div>

        <div class="tg-insight" *ngIf="phaseStats().length > 0" title="Median vibration in each part of the window">
          <span class="ins-k"><mat-icon>vibration</mat-icon> Vibration</span>
          <span class="ins-chip" *ngFor="let p of phaseStats()" [class.session]="p.label === 'Session'">
            {{ p.label }} <b>{{ p.median | number:'1.0-0' }}</b>
          </span>
          <span class="ins-ratio" *ngIf="vibRatio() as r">Session ×{{ r | number:'1.1-1' }} of approach</span>
        </div>

        <span class="tg-gravity" *ngIf="series.hasAxis" [class.ok]="gravityIncluded"
              [title]="'Median resting reading length ≈ ' + (series.restMagnitude | number:'1.0-0')">
          <mat-icon>{{ gravityIncluded ? 'check_circle' : 'info' }}</mat-icon>
          {{ gravityIncluded ? 'Tilt available (gravity filter OFF)' : 'Gravity filter ON: no tilt' }}
        </span>

        <button class="tg-close" (click)="close()" title="Close (Esc)"><mat-icon>close</mat-icon></button>
      </header>

      <div class="tg-tools">
        <button class="tg-play" (click)="data.togglePlayback()" [title]="data.playing() ? 'Pause' : 'Play'">
          <mat-icon>{{ data.playing() ? 'pause' : 'play_arrow' }}</mat-icon>
        </button>
        <div class="tg-time">
          <span class="lbl">{{ ctrl.hover() != null ? 'Pointer' : 'Playback' }}</span>
          <b>{{ readTime() }}</b>
          <span class="ph" [class.session]="readPhase() === 'Session'">{{ readPhase() }}</span>
        </div>

        <span class="tg-spacer"></span>

        <span class="tg-range">{{ viewLabel() }}</span>
        <div class="tg-zoom">
          <button *ngIf="series.sessionStart != null" (click)="ctrl.zoomToSession()" title="Show only the seeding session">
            <mat-icon>crop_free</mat-icon>Session
          </button>
          <button (click)="ctrl.fitAll()" title="Show everything (double-click a graph)"><mat-icon>fit_screen</mat-icon>All</button>
          <button class="ic" (click)="ctrl.zoomBy(0.5)" title="Zoom in"><mat-icon>zoom_in</mat-icon></button>
          <button class="ic" (click)="ctrl.zoomBy(2)" title="Zoom out"><mat-icon>zoom_out</mat-icon></button>
          <button class="ic" (click)="ctrl.pan(-(ctrl.t1() - ctrl.t0()) * 0.5)" title="Earlier"><mat-icon>chevron_left</mat-icon></button>
          <button class="ic" (click)="ctrl.pan((ctrl.t1() - ctrl.t0()) * 0.5)" title="Later"><mat-icon>chevron_right</mat-icon></button>
        </div>
      </div>

      <div class="tg-hint">
        <mat-icon>touch_app</mat-icon>
        Click a graph to move the playback · drag to zoom · Ctrl + wheel to zoom · Shift + wheel to scroll · double-click to show all ·
        <mat-icon class="inl">open_in_full</mat-icon> enlarges a graph
      </div>

      <div class="tg-grid">
        <div *ngFor="let sp of specs" class="tg-cell" [class.wide]="sp.wide || expanded().has(sp.key)">
          <app-telemetry-chart-card [spec]="sp" [ctrl]="ctrl" [tall]="expanded().has(sp.key)" (expand)="toggleExpand(sp.key)">
          </app-telemetry-chart-card>
        </div>
      </div>

      <footer class="tg-foot">
        <span class="nav-lbl"><mat-icon>linear_scale</mat-icon>Overview</span>
        <div class="nav-wrap" #navWrap><canvas #nav (mousedown)="onNavDown($event)"></canvas></div>
        <div class="tg-legend">
          <span *ngFor="let m of legend"><i [style.background]="m.color"></i>{{ m.label }}</span>
          <span><i class="sess"></i>Seeding session</span>
          <span><i class="cur"></i>Playback</span>
          <span><i class="pho"></i>Booking photo</span>
        </div>
      </footer>
    </div>
  `,
  styles: [`
    :host { display: block; height: 100%; }
    ::ng-deep .telemetry-graphs-panel .mat-mdc-dialog-surface {
      background: #070c18 !important; border-radius: 18px !important; overflow: hidden;
      border: 1px solid rgba(56,189,248,0.18);
    }
    .tg-root { height: 100%; display: flex; flex-direction: column; background: #070c18; color: #e2e8f0;
      font-family: 'Outfit', 'Inter', sans-serif; }
    .tg-head { display: flex; align-items: center; gap: 16px; padding: 14px 20px; background: #0d1426;
      border-bottom: 1px solid rgba(255,255,255,0.07); flex-wrap: wrap; }
    .tg-brand { display: flex; align-items: center; gap: 12px; }
    .tg-logo { width: 38px; height: 38px; border-radius: 11px; display: flex; align-items: center; justify-content: center;
      background: linear-gradient(135deg, rgba(16,185,129,0.25), rgba(56,189,248,0.2)); border: 1px solid rgba(16,185,129,0.4); }
    .tg-logo mat-icon { color: #34d399; }
    h2 { margin: 0; font-size: 17px; font-weight: 800; color: #fff; }
    .tg-sub { font-size: 11.5px; color: #94a3b8; margin-top: 2px; }
    .tg-booking { display: flex; gap: 8px; margin-top: 5px; font-size: 11px; font-weight: 800; }
    .tg-booking span { padding: 2px 9px; border-radius: 999px; }
    .tg-booking .bk-start { color: #bbf7d0; background: rgba(34,197,94,0.15); border: 1px solid rgba(34,197,94,0.45); }
    .tg-booking .bk-end { color: #fecaca; background: rgba(239,68,68,0.15); border: 1px solid rgba(239,68,68,0.45); }
    .tg-booking .bk-dur { color: #cbd5e1; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); }
    .tg-insight { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11.5px; margin-left: 8px; }
    .ins-k { display: inline-flex; align-items: center; gap: 4px; color: #c4b5fd; font-weight: 700; }
    .ins-k mat-icon { font-size: 16px; width: 16px; height: 16px; }
    .ins-chip { padding: 3px 10px; border-radius: 999px; background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1); color: #94a3b8; }
    .ins-chip b { color: #fff; font-family: 'JetBrains Mono', monospace; margin-left: 3px; }
    .ins-chip.session { border-color: rgba(16,185,129,0.5); background: rgba(16,185,129,0.12); }
    .ins-ratio { color: #34d399; font-weight: 800; }
    .tg-gravity { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 700; color: #fbbf24;
      padding: 4px 10px; border-radius: 8px; background: rgba(245,158,11,0.1); border: 1px solid rgba(245,158,11,0.3); }
    .tg-gravity.ok { color: #34d399; background: rgba(16,185,129,0.08); border-color: rgba(16,185,129,0.3); }
    .tg-gravity mat-icon { font-size: 15px; width: 15px; height: 15px; }
    .tg-close { margin-left: auto; border: 0; cursor: pointer; width: 36px; height: 36px; border-radius: 10px;
      background: rgba(255,255,255,0.06); color: #e2e8f0; display: flex; align-items: center; justify-content: center; }
    .tg-close:hover { background: rgba(239,68,68,0.2); color: #fecaca; }

    .tg-tools { display: flex; align-items: center; gap: 12px; padding: 10px 20px; border-bottom: 1px solid rgba(255,255,255,0.05); flex-wrap: wrap; }
    .tg-play { width: 38px; height: 38px; border-radius: 11px; border: 0; cursor: pointer; display: flex; align-items: center; justify-content: center;
      background: linear-gradient(135deg, #34d399, #10b981); color: #04140d; box-shadow: 0 4px 14px rgba(16,185,129,0.35); }
    .tg-time { display: flex; align-items: baseline; gap: 8px; }
    .tg-time .lbl { font-size: 10.5px; text-transform: uppercase; letter-spacing: .6px; color: #64748b; font-weight: 700; }
    .tg-time b { font-family: 'JetBrains Mono', monospace; font-size: 15px; color: #fff; }
    .tg-time .ph { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgba(148,163,184,0.15); color: #cbd5e1; }
    .tg-time .ph.session { background: rgba(16,185,129,0.18); color: #6ee7b7; }
    .tg-spacer { flex: 1; }
    .tg-range { font-size: 11px; color: #64748b; font-family: 'JetBrains Mono', monospace; }
    .tg-zoom { display: flex; gap: 6px; }
    .tg-zoom button { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; font: inherit; font-size: 12px; font-weight: 700;
      color: #e2e8f0; background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); border-radius: 9px; padding: 6px 11px; }
    .tg-zoom button.ic { padding: 6px 7px; }
    .tg-zoom button:hover { background: rgba(56,189,248,0.15); border-color: rgba(56,189,248,0.45); }
    .tg-zoom mat-icon { font-size: 17px; width: 17px; height: 17px; }
    .tg-hint { display: flex; align-items: center; gap: 6px; padding: 7px 20px; font-size: 11px; color: #64748b; }
    .tg-hint mat-icon { font-size: 15px; width: 15px; height: 15px; }
    .tg-hint .inl { font-size: 13px; width: 13px; height: 13px; }

    .tg-grid { flex: 1; min-height: 0; overflow-y: auto; padding: 6px 20px 16px; display: grid; gap: 14px;
      grid-template-columns: repeat(auto-fill, minmax(560px, 1fr)); align-content: start; }
    .tg-grid::-webkit-scrollbar { width: 8px; }
    .tg-grid::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.15); border-radius: 4px; }
    .tg-cell.wide { grid-column: 1 / -1; }

    .tg-foot { border-top: 1px solid rgba(255,255,255,0.07); background: #0b1222; padding: 8px 20px 10px;
      display: grid; grid-template-columns: 110px 1fr; row-gap: 6px; align-items: center; }
    .nav-lbl { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; color: #94a3b8; }
    .nav-lbl mat-icon { font-size: 15px; width: 15px; height: 15px; }
    .nav-wrap { position: relative; height: 40px; }
    .nav-wrap canvas { position: absolute; inset: 0; width: 100%; height: 100%; cursor: grab; border-radius: 6px; }
    .tg-legend { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: 14px; font-size: 11px; color: #94a3b8; }
    .tg-legend span { display: inline-flex; align-items: center; gap: 5px; }
    .tg-legend i { width: 14px; height: 8px; border-radius: 2px; display: inline-block; }
    .tg-legend i.sess { background: rgba(16,185,129,0.25); border: 1px solid rgba(16,185,129,0.6); }
    .tg-legend i.cur { width: 3px; height: 12px; background: #22d3ee; }
    .tg-legend i.pho { width: 3px; height: 12px; background: #fbbf24; }
  `]
})
export class TelemetryGraphsDialogComponent implements AfterViewInit, OnDestroy {
  readonly data: TelemetryGraphsDialogData = inject(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<TelemetryGraphsDialogComponent>);

  readonly series = buildSeries(this.data.points || []);
  readonly ctrl = new GraphController(this.series, this.data.activeIndex, this.data.markers || [], i => this.data.seek(i),
                                      this.data.booking);

  clock(ms: number): string { return fmtClock(ms, false); }

  duration(ms: number): string {
    const m = Math.round(ms / 60000);
    return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`;
  }
  readonly specs = SPECS.filter(sp => sp.available(this.series));
  readonly legend = MOVE_CLASSES.slice(1);
  readonly gravityIncluded = this.series.restMagnitude != null && this.series.restMagnitude > 500;
  expanded = signal<Set<string>>(new Set());

  private nav = viewChild<ElementRef<HTMLCanvasElement>>('nav');
  private navWrap = viewChild<ElementRef<HTMLDivElement>>('navWrap');
  private navWidth = signal(0);
  private resizeObs?: ResizeObserver;
  private navGrab = 0;
  private readonly onNavMove = (e: MouseEvent) => this.navMoveTo(e);
  private readonly onNavUp = () => {
    window.removeEventListener('mousemove', this.onNavMove);
    window.removeEventListener('mouseup', this.onNavUp);
  };

  readonly phaseStats = computed(() => {
    const s = this.series;
    if (!s.hasAxis) return [];
    const buckets: number[][] = [[], [], []];
    for (let i = 0; i < s.n; i++) if (!isNaN(s.vib[i])) buckets[s.phase[i]].push(s.vib[i]);
    return ['Approach', 'Session', 'Departure']
      .map((label, k) => ({ label, median: buckets[k].length ? median(buckets[k]) : null }))
      .filter(p => p.median != null);
  });

  readonly vibRatio = computed(() => {
    const st = this.phaseStats();
    const a = st.find(p => p.label === 'Approach')?.median;
    const b = st.find(p => p.label === 'Session')?.median;
    return a && b ? b / a : null;
  });

  private readIdx = computed(() => {
    const n = this.series.n;
    if (!n) return -1;
    return Math.min(n - 1, Math.max(0, this.ctrl.hover() ?? this.data.activeIndex()));
  });

  readonly readTime = computed(() => {
    const i = this.readIdx();
    return i < 0 ? '—' : fmtClock(this.series.t[i], true);
  });

  readonly readPhase = computed(() => {
    const i = this.readIdx();
    return i < 0 ? '' : ['Approach', 'Session', 'Departure'][this.series.phase[i]];
  });

  readonly viewLabel = computed(() => {
    const span = (this.ctrl.t1() - this.ctrl.t0()) / 1000;
    const m = Math.floor(span / 60);
    const shown = m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min ${Math.round(span % 60)} s`;
    return `${fmtClock(this.ctrl.t0(), false)} – ${fmtClock(this.ctrl.t1(), false)} · ${shown}`;
  });

  constructor() {
    effect(() => {
      this.ctrl.t0(); this.ctrl.t1(); this.data.activeIndex(); this.navWidth(); this.nav();
      queueMicrotask(() => this.drawNav());
    });
    // Keep the playback position in view while playing
    effect(() => {
      const idx = this.data.activeIndex();
      if (!this.data.playing() || idx < 0 || idx >= this.series.n) return;
      const t = this.series.t[idx];
      const v0 = this.ctrl.t0(), v1 = this.ctrl.t1();
      if (t < v0 || t > v1) {
        const span = v1 - v0;
        this.ctrl.setView(t - span * 0.1, t + span * 0.9);
      }
    });
  }

  ngAfterViewInit() {
    const el = this.navWrap()?.nativeElement;
    if (!el) return;
    this.resizeObs = new ResizeObserver(() => this.navWidth.set(el.clientWidth));
    this.resizeObs.observe(el);
    this.navWidth.set(el.clientWidth);
  }

  ngOnDestroy() {
    this.resizeObs?.disconnect();
    this.onNavUp();
  }

  close() { this.ref.close(); }

  toggleExpand(key: string) {
    const next = new Set(this.expanded());
    if (next.has(key)) next.delete(key); else next.add(key);
    this.expanded.set(next);
  }

  onNavDown(e: MouseEvent) {
    if (e.button !== 0 || this.series.n < 2) return;
    e.preventDefault();
    const t = this.navTime(e);
    const v0 = this.ctrl.t0(), v1 = this.ctrl.t1();
    if (t < v0 || t > v1) {
      const span = v1 - v0;
      this.ctrl.setView(t - span / 2, t + span / 2);
      this.navGrab = 0;
    } else {
      this.navGrab = t - (v0 + v1) / 2;
    }
    window.addEventListener('mousemove', this.onNavMove);
    window.addEventListener('mouseup', this.onNavUp);
  }

  private navMoveTo(e: MouseEvent) {
    const c = this.navTime(e) - this.navGrab;
    const span = this.ctrl.t1() - this.ctrl.t0();
    this.ctrl.setView(c - span / 2, c + span / 2);
  }

  private navTime(e: MouseEvent): number {
    const el = this.nav()?.nativeElement;
    if (!el) return 0;
    const x = e.clientX - el.getBoundingClientRect().left;
    return this.ctrl.first + (x / Math.max(1, el.clientWidth)) * (this.ctrl.last - this.ctrl.first);
  }

  private drawNav() {
    const canvas = this.nav()?.nativeElement;
    if (!canvas) return;
    const ctx = prepCanvas(canvas);
    if (!ctx) return;
    const s = this.series;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    if (s.n < 2) return;
    const t0 = this.ctrl.first, t1 = this.ctrl.last;
    const xOf = (t: number) => ((t - t0) / (t1 - t0)) * W;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, W, H);
    if (s.sessionStart != null && s.sessionEnd != null) {
      ctx.fillStyle = 'rgba(16,185,129,0.2)';
      ctx.fillRect(xOf(s.sessionStart), 0, xOf(s.sessionEnd) - xOf(s.sessionStart), H);
    }
    const sh = Math.max(15, maxOf(s.speed, 0, s.n - 1));
    plotLine(ctx, s.t, s.speed, 0, s.n - 1, xOf, v => H - 3 - (v / sh) * (H - 6), 'rgba(226,232,240,0.55)', 1, W);
    if (s.hasAxis) {
      const vh = Math.max(100, percentile(s.vibLevel, 0, s.n - 1, 0.99));
      plotLine(ctx, s.t, s.vibLevel, 0, s.n - 1, xOf, v => H - 3 - (Math.min(v, vh) / vh) * (H - 6), 'rgba(240,171,252,0.8)', 1.2, W);
    }
    const a = xOf(this.ctrl.t0()), b = xOf(this.ctrl.t1());
    ctx.fillStyle = 'rgba(2,6,23,0.6)';
    ctx.fillRect(0, 0, a, H);
    ctx.fillRect(b, 0, W - b, H);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(a + 0.75, 0.75, Math.max(2, b - a - 1.5), H - 1.5);
    for (const bl of this.ctrl.bookingLines()) {
      ctx.fillStyle = bl.color;
      ctx.fillRect(Math.round(xOf(bl.t)) - 1, 0, 2, H);
    }
    const ai = Math.min(s.n - 1, Math.max(0, this.data.activeIndex()));
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(Math.round(xOf(s.t[ai])) - 1, 0, 2, H);
  }
}

// ====================================================================== series preparation

function buildSeries(pts: TelemetryChartPoint[]): Series {
  const n = pts.length;
  const t = new Float64Array(n);
  const f = () => new Float32Array(n);
  const speed = f(), heading = f(), sats = f(), ign = f();
  const phase = new Uint8Array(n), move = new Uint8Array(n);
  const ax = f(), ay = f(), az = f(), alt = f(), extV = f(), batV = f(), batPct = f();
  const lat = new Float64Array(n), lng = new Float64Array(n);
  let hasAxis = false;
  let sessionStart: number | null = null, sessionEnd: number | null = null;

  for (let i = 0; i < n; i++) {
    const p = pts[i];
    t[i] = Date.parse(p.timestamp);
    speed[i] = p.speed ?? 0;
    heading[i] = p.heading ?? 0;
    sats[i] = p.satellites ?? 0;
    ign[i] = p.ignition === 1 ? 1 : p.ignition === 0 ? 0 : NaN;
    phase[i] = p.phase === 'BEFORE' ? 0 : p.phase === 'AFTER' ? 2 : 1;
    move[i] = moveClass(p.movement, !!p.estimated);
    ax[i] = numOrNaN(p.axisX); ay[i] = numOrNaN(p.axisY); az[i] = numOrNaN(p.axisZ);
    if (!isNaN(ax[i])) hasAxis = true;
    alt[i] = p.altitude != null && p.altitude !== 0 ? p.altitude : NaN;
    extV[i] = p.externalVoltageMv != null ? p.externalVoltageMv / 1000 : NaN;
    batV[i] = p.batteryVoltageMv != null ? p.batteryVoltageMv / 1000 : NaN;
    batPct[i] = numOrNaN(p.batteryLevel);
    lat[i] = numOrNaN(p.lat);
    lng[i] = numOrNaN(p.lng);
    if (p.phase === 'SESSION') {
      if (sessionStart == null) sessionStart = t[i];
      sessionEnd = t[i];
    }
  }

  // Tilt = rolling median (31 samples); vibration = distance from it; level = 60-s RMS.
  const ox = rollingMedian(ax, 15), oy = rollingMedian(ay, 15), oz = rollingMedian(az, 15);
  const vib = f();
  for (let i = 0; i < n; i++) {
    vib[i] = isNaN(ax[i]) || isNaN(ox[i])
      ? NaN
      : Math.sqrt((ax[i] - ox[i]) ** 2 + (ay[i] - oy[i]) ** 2 + (az[i] - oz[i]) ** 2);
  }
  const vibLevel = rollingRms(vib, 30);

  let restMagnitude: number | null = null;
  if (hasAxis) {
    const mags: number[] = [];
    const stride = Math.max(1, Math.floor(n / 4000));
    for (let i = 0; i < n; i += stride) {
      if (!isNaN(ox[i])) mags.push(Math.sqrt(ox[i] ** 2 + oy[i] ** 2 + oz[i] ** 2));
    }
    restMagnitude = mags.length ? median(mags) : null;
  }

  const direction = analyseDirection(t, speed, heading, phase);
  const path = analysePath(t, speed, phase, lat, lng);

  return {
    n, t, speed, heading, sats, ign, phase, move, ax, ay, az, ox, oy, oz, vib, vibLevel, alt, extV, batV, batPct,
    ...direction,
    ...path,
    hasAxis, restMagnitude, sessionStart, sessionEnd
  };
}

/**
 * Field line = mean of the doubled heading angles of working-speed movement (so 100° and 280° count as the
 * same line). Each row is then: along the line, the opposite way, turning, road, or stopped. Short GPS holds
 * and short wobbles inside a pass are folded into the pass; a pass is at least 15 s in one direction.
 */
function analyseDirection(t: Float64Array, speed: Float32Array, heading: Float32Array, phase: Uint8Array) {
  const n = t.length;
  const axisFrom = (sessionOnly: boolean) => {
    let sx = 0, sy = 0, c = 0;
    for (let i = 0; i < n; i++) {
      if (speed[i] < 1 || speed[i] > 9 || (sessionOnly && phase[i] !== 1)) continue;
      const a = (heading[i] * 2 * Math.PI) / 180;
      sx += Math.cos(a); sy += Math.sin(a); c++;
    }
    return { sx, sy, c };
  };
  let acc = axisFrom(true);
  if (acc.c < 30) acc = axisFrom(false);
  let axisDeg: number | null = null;
  let axisStrength = 0;
  if (acc.c >= 10) {
    axisDeg = ((((Math.atan2(acc.sy, acc.sx) * 180) / Math.PI) / 2) + 180) % 180;
    axisStrength = Math.hypot(acc.sx, acc.sy) / acc.c;
  }

  const TOL = 35;
  const dir = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (speed[i] > 12) dir[i] = 4;
    else if (speed[i] >= 1) {
      if (axisDeg == null) dir[i] = 3;
      else if (angDiff(heading[i], axisDeg) <= TOL) dir[i] = 1;
      else if (angDiff(heading[i], axisDeg + 180) <= TOL) dir[i] = 2;
      else dir[i] = 3;
    } else dir[i] = 0;
  }

  // Fold a short run of `cls` into the pass around it when both neighbours go the same way.
  const fold = (cls: number, maxMs: number) => {
    const runs = runsOf(dir, t);
    for (let k = 1; k < runs.length - 1; k++) {
      const r = runs[k], before = runs[k - 1], after = runs[k + 1];
      if (r.c !== cls || before.c !== after.c || (before.c !== 1 && before.c !== 2)) continue;
      if (t[r.b] - t[r.a] + 1000 > maxMs) continue;
      if (t[r.a] - t[before.b] > GAP_MS || t[after.a] - t[r.b] > GAP_MS) continue;
      for (let i = r.a; i <= r.b; i++) dir[i] = before.c;
    }
  };
  fold(0, 60_000); // GPS holds while crawling
  fold(3, 5_000);  // a few wobbly seconds
  // A few seconds "along the line" in the middle of a turn are part of the turn.
  for (const r of runsOf(dir, t)) {
    if ((r.c === 1 || r.c === 2) && t[r.b] - t[r.a] + 1000 < 8_000) for (let i = r.a; i <= r.b; i++) dir[i] = 3;
  }

  const passNo = new Int32Array(n);
  const passes: { a: number; b: number; dir: 1 | 2; no: number }[] = [];
  for (const r of runsOf(dir, t)) {
    if ((r.c !== 1 && r.c !== 2) || t[r.b] - t[r.a] + 1000 < 15_000) continue;
    const no = passes.length + 1;
    passes.push({ a: r.a, b: r.b, dir: r.c as 1 | 2, no });
    for (let i = r.a; i <= r.b; i++) passNo[i] = no;
  }
  return { dir, passNo, passes, axisDeg, axisStrength };
}

/**
 * Passes and U-turns from the positions themselves (the heading value is too noisy at seeding speed):
 * direction = bearing to the point ~6 m further along the path; field line = doubled-angle mean of those
 * bearings during the session; a pass = at least 20 m within ±22° of the line (one way or the other);
 * a U-turn = the stretch between two consecutive passes in opposite directions, within 150 s and 80 m.
 * Spacing = sideways distance to the nearest earlier pass that runs alongside (≥30% overlap).
 */
function analysePath(t: Float64Array, speed: Float32Array, phase: Uint8Array, lat: Float64Array, lng: Float64Array) {
  const n = t.length;
  const ex = new Float64Array(n).fill(NaN), ny = new Float64Array(n).fill(NaN);
  let lat0 = NaN, lng0 = NaN;
  for (let i = 0; i < n; i++) if (!isNaN(lat[i]) && !isNaN(lng[i])) { lat0 = lat[i]; lng0 = lng[i]; break; }
  const kx = Math.cos((lat0 * Math.PI) / 180) * 111320, ky = 110540;
  for (let i = 0; i < n; i++) {
    if (isNaN(lat[i]) || isNaN(lng[i])) continue;
    ex[i] = (lng[i] - lng0) * kx;
    ny[i] = (lat[i] - lat0) * ky;
  }
  const stepM = new Float32Array(n).fill(NaN);
  const cum = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(ex[i] - ex[i - 1], ny[i] - ny[i - 1]);
    stepM[i] = d;
    cum[i] = cum[i - 1] + (isNaN(d) || d > 60 ? 0 : d);
  }

  // Bearing towards the point ~6 m ahead (within 60 s)
  const brg = new Float32Array(n).fill(NaN);
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (isNaN(ex[i]) || speed[i] > 12) continue;
    if (j <= i) j = i + 1;
    while (j < n && cum[j] - cum[i] < 6) j++;
    if (j < n && t[j] - t[i] <= 60_000 && !isNaN(ex[j])) {
      brg[i] = ((Math.atan2(ex[j] - ex[i], ny[j] - ny[i]) * 180) / Math.PI + 360) % 360;
    }
  }

  // Field line
  const axisFrom = (sessionOnly: boolean) => {
    let sx = 0, sy = 0, c = 0;
    for (let i = 0; i < n; i++) {
      if (isNaN(brg[i]) || speed[i] > 9 || (sessionOnly && phase[i] !== 1)) continue;
      const a = (brg[i] * 2 * Math.PI) / 180;
      sx += Math.cos(a); sy += Math.sin(a); c++;
    }
    return { sx, sy, c };
  };
  let acc = axisFrom(true);
  if (acc.c < 30) acc = axisFrom(false);
  const pathAxisDeg = acc.c >= 10 ? ((((Math.atan2(acc.sy, acc.sx) * 180) / Math.PI) / 2) + 180) % 180 : null;

  const pathCls = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (speed[i] > 12) pathCls[i] = 4;
    else if (isNaN(brg[i]) || pathAxisDeg == null) pathCls[i] = 0;
    else if (angDiff(brg[i], pathAxisDeg) <= 22) pathCls[i] = 1;
    else if (angDiff(brg[i], pathAxisDeg + 180) <= 22) pathCls[i] = 2;
    else pathCls[i] = 3;
  }
  // Fold stops (GPS holds) and short wobbles into the pass around them
  const fold = (cls: number, ok: (r: { a: number; b: number }) => boolean) => {
    const runs = runsOf(pathCls, t);
    for (let k = 1; k < runs.length - 1; k++) {
      const r = runs[k], before = runs[k - 1], after = runs[k + 1];
      if (r.c !== cls || before.c !== after.c || (before.c !== 1 && before.c !== 2) || !ok(r)) continue;
      for (let i = r.a; i <= r.b; i++) pathCls[i] = before.c;
    }
  };
  fold(0, r => t[r.b] - t[r.a] <= 90_000);
  fold(3, r => cum[r.b] - cum[r.a] < 8);
  for (let i = 1; i < n; i++) if (stepM[i] > 60) pathCls[i] = 5; // GPS jump: breaks any pass

  // Rotate so the field line is horizontal: u along the line, v across it
  const th = ((pathAxisDeg ?? 90) * Math.PI) / 180;
  const pu = new Float32Array(n).fill(NaN), pv = new Float32Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (isNaN(ex[i])) continue;
    pu[i] = ex[i] * Math.sin(th) + ny[i] * Math.cos(th);
    pv[i] = -ex[i] * Math.cos(th) + ny[i] * Math.sin(th);
  }

  const pathPassNo = new Int32Array(n);
  const pathPasses: { a: number; b: number; dir: 1 | 2; no: number; lengthM: number; v: number; spacingM: number | null;
                      u0: number; u1: number }[] = [];
  for (const r of runsOf(pathCls, t)) {
    if (r.c !== 1 && r.c !== 2) continue;
    const lengthM = cum[r.b] - cum[r.a];
    if (lengthM < 20) continue;
    const vs: number[] = [];
    let u0 = Infinity, u1 = -Infinity;
    for (let i = r.a; i <= r.b; i++) {
      if (isNaN(pu[i])) continue;
      vs.push(pv[i]);
      if (pu[i] < u0) u0 = pu[i];
      if (pu[i] > u1) u1 = pu[i];
    }
    if (!vs.length) continue;
    const no = pathPasses.length + 1;
    pathPasses.push({ a: r.a, b: r.b, dir: r.c as 1 | 2, no, lengthM, v: median(vs), spacingM: null, u0, u1 });
    for (let i = r.a; i <= r.b; i++) pathPassNo[i] = no;
  }
  for (let k = 1; k < pathPasses.length; k++) {
    const p = pathPasses[k];
    let best: number | null = null;
    for (let q = 0; q < k; q++) {
      const o = pathPasses[q];
      const overlap = Math.min(p.u1, o.u1) - Math.max(p.u0, o.u0);
      if (overlap < 0.3 * Math.min(p.u1 - p.u0, o.u1 - o.u0)) continue;
      const d = Math.abs(p.v - o.v);
      if (best == null || d < best) best = d;
    }
    p.spacingM = best;
  }
  const uTurns: { a: number; b: number }[] = [];
  for (let k = 1; k < pathPasses.length; k++) {
    const p = pathPasses[k - 1], q = pathPasses[k];
    if (p.dir !== q.dir && t[q.a] - t[p.b] <= 150_000 && cum[q.a] - cum[p.b] <= 80) uTurns.push({ a: p.b, b: q.a });
  }

  return {
    pu, pv, pathCls, pathPassNo, pathAxisDeg, uTurns, stepM,
    pathPasses: pathPasses.map(({ u0, u1, ...rest }) => rest)
  };
}

/** Consecutive rows with the same class (a data gap also ends a run). */
function runsOf(cls: Uint8Array, t: Float64Array): { c: number; a: number; b: number }[] {
  const out: { c: number; a: number; b: number }[] = [];
  let a = 0;
  for (let i = 1; i <= cls.length; i++) {
    if (i < cls.length && cls[i] === cls[a] && t[i] - t[i - 1] <= GAP_MS) continue;
    if (cls.length) out.push({ c: cls[a], a, b: i - 1 });
    a = i;
  }
  return out;
}

function angDiff(a: number, b: number): number {
  return Math.abs(((((a - b) % 360) + 540) % 360) - 180);
}

function compass16(deg: number): string {
  const d = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return d[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
}

function arrowFor(deg: number): string {
  return ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function numOrNaN(v: number | null | undefined): number {
  return v == null || isNaN(v as number) ? NaN : (v as number);
}

function moveClass(m: string | null | undefined, estimated: boolean): number {
  if (estimated) return 2;
  switch (m) {
    case 'WORK': case 'RELEASE_CRAWL': case 'RELEASE_STOP_THEN_CRAWL': return 1;
    case 'HOLD': case 'RELEASE_STOP': case 'START': return 3;
    case 'IDLE': return 4;
    case 'TRANSIT': return 5;
    case 'RELEASE_ANOMALY': case 'GLITCH': case 'GAP': case 'BREAK': return 6;
    default: return 0;
  }
}

function lowerBound(a: Float64Array, v: number): number {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < v) lo = mid + 1; else hi = mid;
  }
  return lo;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function rollingMedian(a: Float32Array, half: number): Float32Array {
  const n = a.length;
  const out = new Float32Array(n).fill(NaN);
  const buf: number[] = [];
  for (let i = 0; i < n; i++) {
    if (isNaN(a[i])) continue;
    buf.length = 0;
    for (let j = Math.max(0, i - half); j <= Math.min(n - 1, i + half); j++) if (!isNaN(a[j])) buf.push(a[j]);
    buf.sort((x, y) => x - y);
    const m = buf.length >> 1;
    out[i] = buf.length % 2 ? buf[m] : (buf[m - 1] + buf[m]) / 2;
  }
  return out;
}

function rollingRms(a: Float32Array, half: number): Float32Array {
  const n = a.length;
  const sum = new Float64Array(n + 1), cnt = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const ok = !isNaN(a[i]);
    sum[i + 1] = sum[i] + (ok ? a[i] * a[i] : 0);
    cnt[i + 1] = cnt[i] + (ok ? 1 : 0);
  }
  const out = new Float32Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    const lo = Math.max(0, i - half), hi = Math.min(n, i + half + 1);
    const c = cnt[hi] - cnt[lo];
    if (c > 0) out[i] = Math.sqrt((sum[hi] - sum[lo]) / c);
  }
  return out;
}

function maxOf(a: Float32Array, i0: number, i1: number): number {
  let m = 0;
  for (let i = i0; i <= i1; i++) if (!isNaN(a[i]) && a[i] > m) m = a[i];
  return m;
}

function percentile(a: Float32Array, i0: number, i1: number, q: number): number {
  const vals: number[] = [];
  const stride = Math.max(1, Math.floor((i1 - i0 + 1) / 5000));
  for (let i = i0; i <= i1; i += stride) if (!isNaN(a[i])) vals.push(a[i]);
  if (!vals.length) return 0;
  vals.sort((x, y) => x - y);
  return vals[Math.min(vals.length - 1, Math.floor(q * (vals.length - 1)))];
}

function rangeOf(arrs: Float32Array[], i0: number, i1: number, qLo: number, qHi: number): [number, number] {
  const vals: number[] = [];
  const stride = Math.max(1, Math.floor((i1 - i0 + 1) / 4000));
  for (const a of arrs) for (let i = i0; i <= i1; i += stride) if (!isNaN(a[i])) vals.push(a[i]);
  if (!vals.length) return [0, 1];
  vals.sort((x, y) => x - y);
  const lo = vals[Math.floor(qLo * (vals.length - 1))];
  const hi = vals[Math.ceil(qHi * (vals.length - 1))];
  const pad = Math.max(0.5, (hi - lo) * 0.06);
  return [lo - pad, hi + pad];
}

/** About `count` round-number ticks covering [lo, hi]. */
function niceTicks(lo: number, hi: number, count: number): { v: number; label: string }[] {
  const span = hi - lo;
  const raw = span / Math.max(1, count);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const start = Math.floor(lo / step) * step;
  const end = Math.ceil(hi / step) * step;
  const decimals = step < 1 ? Math.min(3, Math.ceil(-Math.log10(step))) : 0;
  const out: { v: number; label: string }[] = [];
  for (let v = start; v <= end + step / 2; v += step) {
    out.push({ v, label: Number(v.toFixed(decimals)).toLocaleString(undefined, { maximumFractionDigits: decimals }) });
  }
  return out;
}

function timeTicks(v0: number, v1: number, width: number): { t: number; label: string }[] {
  if (v1 <= v0) return [];
  const spanS = (v1 - v0) / 1000;
  const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600];
  const target = spanS / Math.max(2, width / 95);
  const step = (steps.find(x => x >= target) ?? 21600) * 1000;
  const tzOff = new Date(v0).getTimezoneOffset() * 60_000;
  const out: { t: number; label: string }[] = [];
  for (let t = Math.ceil((v0 - tzOff) / step) * step + tzOff; t <= v1; t += step) {
    out.push({ t, label: fmtClock(t, step < 60_000) });
  }
  return out;
}

function prepCanvas(c: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const w = c.clientWidth, h = c.clientHeight;
  if (w <= 0 || h <= 0) return null;
  const dpr = window.devicePixelRatio || 1;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return ctx;
}

/** Line with min/max decimation per pixel column; breaks at data gaps and missing values. */
function plotLine(ctx: CanvasRenderingContext2D, t: Float64Array, a: Float32Array, i0: number, i1: number,
                  xOf: (t: number) => number, yOf: (v: number) => number, color: string, width: number,
                  W: number, alpha = 1, step = false) {
  const dense = i1 - i0 > W * 2;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let started = false;
  let prevY = 0;
  let col = -1, cmin = 0, cmax = 0, cfirst = 0, clast = 0;
  const flush = () => {
    if (col < 0) return;
    if (!started) { ctx.moveTo(col, cfirst); started = true; } else ctx.lineTo(col, cfirst);
    if (cmax - cmin > 0.5) { ctx.lineTo(col, cmin); ctx.lineTo(col, cmax); ctx.lineTo(col, clast); }
    col = -1;
  };
  for (let i = i0; i <= i1; i++) {
    const v = a[i];
    const gap = i > i0 && t[i] - t[i - 1] > GAP_MS;
    if (isNaN(v) || gap) {
      if (dense) flush();
      started = false;
      if (isNaN(v)) continue;
    }
    const x = xOf(t[i]);
    const y = yOf(v);
    if (!dense) {
      if (started) {
        if (step) ctx.lineTo(x, prevY);
        ctx.lineTo(x, y);
      } else { ctx.moveTo(x, y); started = true; }
      prevY = y;
    } else {
      const c = Math.round(x);
      if (c !== col) { flush(); col = c; cmin = cmax = cfirst = clast = y; }
      else { if (y < cmin) cmin = y; if (y > cmax) cmax = y; clast = y; }
    }
  }
  if (dense) flush();
  ctx.stroke();
  ctx.restore();
}

/** Vertical bars from the baseline, the tallest value per pixel column. */
function plotBars(ctx: CanvasRenderingContext2D, t: Float64Array, a: Float32Array, i0: number, i1: number,
                  xOf: (t: number) => number, yOf: (v: number) => number, base: number, color: string, W: number) {
  const pxPerPt = (i1 - i0) > 0 ? W / (i1 - i0) : W;
  const bw = Math.max(1, Math.min(4, pxPerPt * 0.7));
  ctx.fillStyle = color;
  let col = -9999, cmax = -1;
  const flush = () => { if (cmax >= 0) { const y = yOf(cmax); ctx.fillRect(col - bw / 2, y, bw, base - y); } };
  for (let i = i0; i <= i1; i++) {
    const v = a[i];
    if (isNaN(v)) continue;
    const c = Math.round(xOf(t[i]));
    if (c !== col) { flush(); col = c; cmax = v; } else if (v > cmax) cmax = v;
  }
  flush();
}

function fmtClock(ms: number, seconds: boolean): string {
  const d = new Date(ms);
  let h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return seconds ? `${h}:${mm}:${ss} ${ampm}` : `${h}:${mm} ${ampm}`;
}

function compass(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}
