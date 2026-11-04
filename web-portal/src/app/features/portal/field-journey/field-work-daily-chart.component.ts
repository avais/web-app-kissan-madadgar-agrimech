import {
  AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, computed, inject, input, signal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { catchError, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';
import { FieldWorkDaily, FieldWorkDailyPoint, FieldWorkService } from '../../../core/services/field-work.service';
import { SeedingLeaderboardQuery } from '../../../core/services/seeding.service';

/** Series colours (validated: lightness band, chroma, CVD separation; probable needs labels/table). */
const VERIFIED = '#15803d';
const PROBABLE = '#4fbf6c';

const H = 240;
const M = { top: 14, right: 12, bottom: 30, left: 46 };

interface Bar {
  i: number;
  day: FieldWorkDailyPoint;
  x: number;           // left of the column
  w: number;           // column width
  bandX: number;       // left of the hover band
  bandW: number;
  verifiedPath: string | null;
  probablePath: string | null;
}

/**
 * Field Journey: field-work v2 acres per day (verified + probable, stacked) under the page's filters.
 * Fetches on filter changes only (paging/sorting the table does not refetch).
 */
@Component({
  selector: 'app-field-work-daily-chart',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="fwc-card">
      <div class="fwc-head">
        <div class="fwc-titles">
          <h3>Acres worked per day</h3>
          <p *ngIf="focusDay() as f">
            <strong>Today: {{ (f.verifiedAcres + f.probableAcres) | number:'1.0-1' }} ac</strong>
            ({{ f.verifiedAcres | number:'1.0-1' }} verified + {{ f.probableAcres | number:'1.0-1' }} probable) &middot; last 7 days shown for comparison
          </p>
          <p *ngIf="!focusDay() && data() as d">
            <strong>{{ (d.totalVerifiedAcres + d.totalProbableAcres) | number:'1.0-1' }} ac</strong> in this period:
            {{ d.totalVerifiedAcres | number:'1.0-1' }} verified + {{ d.totalProbableAcres | number:'1.0-1' }} probable
          </p>
        </div>
        <div class="fwc-tools">
          <div class="fwc-legend" aria-hidden="true">
            <span><i class="sw" [style.background]="verifiedColor"></i>Verified</span>
            <span><i class="sw" [style.background]="probableColor"></i>Probable</span>
          </div>
          <div class="fwc-toggle" role="tablist">
            <button type="button" role="tab" [class.on]="view() === 'chart'" [attr.aria-selected]="view() === 'chart'" (click)="view.set('chart')">Chart</button>
            <button type="button" role="tab" [class.on]="view() === 'table'" [attr.aria-selected]="view() === 'table'" (click)="view.set('table')">Table</button>
          </div>
        </div>
      </div>

      <div class="fwc-note" *ngIf="data()?.calculating">Data is being calculated&hellip; recent days may still grow.</div>
      <div class="fwc-note err" *ngIf="error()">{{ error() }}</div>

      <div #plot class="fwc-plot" [class.loading]="loading() && !!data()" [hidden]="view() !== 'chart'">
        <div class="fwc-empty" *ngIf="!data() && loading()">Loading&hellip;</div>
        <div class="fwc-empty" *ngIf="data() && !hasWork()">No field work in this period.</div>

        <svg *ngIf="data() && hasWork()" [attr.width]="width()" [attr.height]="height" role="img"
             [attr.aria-label]="ariaLabel()">
          <!-- gridlines + y ticks -->
          <g *ngFor="let t of yTicks()">
            <line [attr.x1]="m.left" [attr.x2]="width() - m.right" [attr.y1]="y(t)" [attr.y2]="y(t)" class="grid"></line>
            <text [attr.x]="m.left - 8" [attr.y]="y(t)" class="ytick" text-anchor="end" dominant-baseline="middle">{{ t | number:'1.0-1' }}</text>
          </g>
          <text [attr.x]="4" [attr.y]="m.top - 2" class="yunit">ac</text>

          <!-- hovered band wash (behind the columns) -->
          <rect *ngIf="hovered() as hb" [attr.x]="hb.bandX" [attr.y]="m.top" [attr.width]="hb.bandW"
                [attr.height]="plotH()" class="hoverwash"></rect>

          <!-- columns: verified at the baseline, probable on top, 2px surface gap, 4px rounded top -->
          <g *ngFor="let b of bars()" [attr.opacity]="dimmed(b) ? 0.35 : null">
            <path *ngIf="b.verifiedPath" [attr.d]="b.verifiedPath" [attr.fill]="verifiedColor"></path>
            <path *ngIf="b.probablePath" [attr.d]="b.probablePath" [attr.fill]="probableColor"></path>
          </g>

          <!-- baseline -->
          <line [attr.x1]="m.left" [attr.x2]="width() - m.right" [attr.y1]="y(0)" [attr.y2]="y(0)" class="axis"></line>

          <!-- x labels -->
          <text *ngFor="let l of xLabels()" [attr.x]="l.x" [attr.y]="height - 10" class="xtick" [class.focus]="l.focus" text-anchor="middle">{{ l.text }}</text>

          <!-- hit targets: the whole day band, larger than the column -->
          <rect *ngFor="let b of bars()" [attr.x]="b.bandX" [attr.y]="m.top" [attr.width]="b.bandW" [attr.height]="plotH()"
                class="hit" tabindex="0" [attr.aria-label]="dayLabel(b.day)"
                (mouseenter)="hover.set(b.i)" (focus)="hover.set(b.i)" (mouseleave)="hover.set(null)" (blur)="hover.set(null)"></rect>
        </svg>

        <div class="fwc-tip" *ngIf="hovered() as hb" [style.left.px]="tipLeft(hb)">
          <div class="tip-date">{{ hb.day.date | date:'EEE d MMM y' }}</div>
          <div class="tip-row"><i class="key" [style.background]="verifiedColor"></i><strong>{{ hb.day.verifiedAcres | number:'1.0-2' }} ac</strong><span>Verified</span></div>
          <div class="tip-row"><i class="key" [style.background]="probableColor"></i><strong>{{ hb.day.probableAcres | number:'1.0-2' }} ac</strong><span>Probable</span></div>
          <div class="tip-row total"><i class="key blank"></i><strong>{{ (hb.day.verifiedAcres + hb.day.probableAcres) | number:'1.0-2' }} ac</strong><span>Total</span></div>
          <div class="tip-meta">{{ hb.day.fieldHours | number:'1.0-1' }} h in fields &middot; {{ hb.day.machines }} machine{{ hb.day.machines === 1 ? '' : 's' }}</div>
        </div>
      </div>

      <div class="fwc-table" *ngIf="view() === 'table'">
        <div class="fwc-empty" *ngIf="workDays().length === 0">No field work in this period.</div>
        <table *ngIf="workDays().length > 0">
          <thead>
            <tr><th>Date</th><th>Verified (ac)</th><th>Probable (ac)</th><th>Total (ac)</th><th>Hours in fields</th><th>Machines</th></tr>
          </thead>
          <tbody>
            <tr *ngFor="let d of workDays()">
              <td>{{ d.date | date:'EEE d MMM y' }}</td>
              <td>{{ d.verifiedAcres | number:'1.0-2' }}</td>
              <td>{{ d.probableAcres | number:'1.0-2' }}</td>
              <td><strong>{{ (d.verifiedAcres + d.probableAcres) | number:'1.0-2' }}</strong></td>
              <td>{{ d.fieldHours | number:'1.0-1' }}</td>
              <td>{{ d.machines }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .fwc-card { background: #fff; border: 1px solid #e5e7eb; border-radius: 16px; padding: 18px 20px 14px; margin-bottom: 20px; }
    .fwc-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; }
    .fwc-titles h3 { margin: 0; font-size: 16px; font-weight: 800; color: #0f172a; }
    .fwc-titles p { margin: 4px 0 0; font-size: 13px; color: #475569; }
    .fwc-titles p strong { color: #0f172a; }
    .fwc-tools { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
    .fwc-legend { display: flex; gap: 14px; font-size: 13px; color: #334155; font-weight: 600; }
    .fwc-legend span { display: inline-flex; align-items: center; gap: 6px; }
    .sw { display: inline-block; width: 12px; height: 12px; border-radius: 3px; }
    .fwc-toggle { display: inline-flex; background: #f1f5f9; border-radius: 10px; padding: 3px; }
    .fwc-toggle button { border: 0; background: transparent; padding: 5px 12px; border-radius: 8px; font-size: 13px; font-weight: 600; color: #475569; cursor: pointer; }
    .fwc-toggle button.on { background: #fff; color: #0f172a; box-shadow: 0 1px 2px rgba(15,23,42,.08); }
    .fwc-note { margin-top: 10px; font-size: 12px; color: #92400e; background: #fffbeb; border-radius: 8px; padding: 6px 10px; }
    .fwc-note.err { color: #991b1b; background: #fef2f2; }
    .fwc-plot { position: relative; margin-top: 12px; min-height: 240px; transition: opacity .2s; }
    .fwc-plot.loading { opacity: .45; }
    .fwc-empty { height: 240px; display: flex; align-items: center; justify-content: center; color: #64748b; font-size: 14px; }
    svg { display: block; overflow: visible; }
    .grid { stroke: #eceeec; stroke-width: 1; }
    .axis { stroke: #d6dad6; stroke-width: 1; }
    .ytick, .xtick { fill: #64748b; font-size: 11px; font-variant-numeric: tabular-nums; }
    .xtick.focus { fill: #0f172a; font-weight: 700; }
    .yunit { fill: #94a3b8; font-size: 11px; }
    .hoverwash { fill: #f1f5f2; }
    .hit { fill: transparent; cursor: default; outline: none; }
    .fwc-tip { position: absolute; top: 6px; pointer-events: none; background: #0f172a; color: #e2e8f0; border-radius: 10px;
               padding: 8px 10px; font-size: 12px; min-width: 170px; box-shadow: 0 6px 18px rgba(15,23,42,.18); z-index: 2; }
    .tip-date { color: #94a3b8; font-weight: 600; margin-bottom: 4px; }
    .tip-row { display: flex; align-items: center; gap: 6px; line-height: 1.6; }
    .tip-row strong { color: #fff; font-variant-numeric: tabular-nums; min-width: 62px; }
    .tip-row span { color: #94a3b8; }
    .tip-row.total { border-top: 1px solid #334155; margin-top: 2px; padding-top: 2px; }
    .key { display: inline-block; width: 10px; height: 2px; border-radius: 1px; }
    .key.blank { background: transparent; }
    .tip-meta { margin-top: 4px; color: #94a3b8; }
    .fwc-table { margin-top: 12px; max-height: 320px; overflow: auto; }
    .fwc-table table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .fwc-table th { text-align: left; color: #64748b; font-weight: 700; padding: 6px 8px; border-bottom: 1px solid #e5e7eb; position: sticky; top: 0; background: #fff; }
    .fwc-table td { padding: 6px 8px; border-bottom: 1px solid #f1f5f9; color: #0f172a; font-variant-numeric: tabular-nums; }
  `]
})
export class FieldWorkDailyChartComponent implements AfterViewInit, OnDestroy {
  /** The page's current filters (page / sort excluded). Null = nothing to load yet. */
  query = input<SeedingLeaderboardQuery | null>(null);
  /** yyyy-MM-dd shown in full colour with its own total; the other days are dimmed context. Null = no focus. */
  focusDate = input<string | null>(null);

  private fieldWork = inject(FieldWorkService);

  readonly verifiedColor = VERIFIED;
  readonly probableColor = PROBABLE;
  readonly height = H;
  readonly m = M;

  data = signal<FieldWorkDaily | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  view = signal<'chart' | 'table'>('chart');
  width = signal(800);
  hover = signal<number | null>(null);

  @ViewChild('plot', { static: true }) plotRef!: ElementRef<HTMLDivElement>;
  private resizeObserver?: ResizeObserver;

  constructor() {
    toObservable(this.query).pipe(
      map(q => (q ? JSON.stringify(q) : '')),
      distinctUntilChanged(),
      tap(() => { this.loading.set(true); this.error.set(null); this.hover.set(null); }),
      switchMap(key => !key ? of(null) : this.fieldWork.getLeaderboardDaily(JSON.parse(key)).pipe(
        catchError(err => {
          this.error.set(err?.error?.message || 'Could not load acres per day.');
          return of(null);
        })
      )),
      takeUntilDestroyed()
    ).subscribe(res => {
      this.loading.set(false);
      if (res) this.data.set(res);
    });
  }

  ngAfterViewInit() {
    const el = this.plotRef.nativeElement;
    const apply = () => { const w = Math.floor(el.clientWidth); if (w > 0) this.width.set(w); };
    apply();
    this.resizeObserver = new ResizeObserver(() => apply());
    this.resizeObserver.observe(el);
  }

  ngOnDestroy() {
    this.resizeObserver?.disconnect();
  }

  days = computed(() => this.data()?.days ?? []);
  workDays = computed(() => this.days().filter(d => d.verifiedAcres + d.probableAcres > 0));
  hasWork = computed(() => this.workDays().length > 0);
  focusDay = computed(() => {
    const f = this.focusDate();
    return f ? this.days().find(d => d.date === f) ?? null : null;
  });

  dimmed(b: Bar): boolean {
    return !!this.focusDay() && b.day.date !== this.focusDate();
  }

  plotW = computed(() => Math.max(40, this.width() - M.left - M.right));
  plotH = computed(() => H - M.top - M.bottom);

  /** Clean y scale: about four steps of 1 / 2 / 2.5 / 5 × 10^k. */
  private scale = computed(() => {
    const max = Math.max(0, ...this.days().map(d => d.verifiedAcres + d.probableAcres));
    if (max <= 0) return { max: 1, step: 0.25 };
    const raw = max / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(f => f * mag).find(s => s >= raw) ?? 10 * mag;
    return { max: Math.ceil(max / step) * step, step };
  });

  yTicks = computed(() => {
    const { max, step } = this.scale();
    const ticks: number[] = [];
    for (let v = 0; v <= max + step / 1000; v += step) ticks.push(Math.round(v * 1000) / 1000);
    return ticks;
  });

  y(v: number): number {
    return M.top + this.plotH() - (v / this.scale().max) * this.plotH();
  }

  bars = computed<Bar[]>(() => {
    const days = this.days();
    const n = Math.max(1, days.length);
    const band = this.plotW() / n;
    const w = Math.min(24, Math.max(1, band * 0.7));
    const base = this.y(0);
    return days.map((day, i) => {
      const x = M.left + i * band + (band - w) / 2;
      const yVer = this.y(day.verifiedAcres);
      const yTot = this.y(day.verifiedAcres + day.probableAcres);
      const hasV = day.verifiedAcres > 0;
      const hasP = day.probableAcres > 0;
      let verifiedPath: string | null = null;
      let probablePath: string | null = null;
      if (hasV) verifiedPath = this.column(x, yVer, w, base - yVer, !hasP);
      if (hasP) {
        // 2px surface gap between the stacked parts; never less than a 1px sliver for probable
        const bottom = hasV ? yVer - 2 : base;
        const top = Math.min(yTot, bottom - 1);
        probablePath = this.column(x, top, w, bottom - top, true);
      }
      return { i, day, x, w, bandX: M.left + i * band, bandW: band, verifiedPath, probablePath };
    });
  });

  /** Column from yTop down to yTop + h; 4px rounded data-end when it is the top of the stack. */
  private column(x: number, yTop: number, w: number, h: number, roundTop: boolean): string {
    if (h <= 0) return '';
    const r = roundTop ? Math.min(4, w / 2, h) : 0;
    const yb = yTop + h;
    if (r <= 0) return `M${x},${yb}V${yTop}H${x + w}V${yb}Z`;
    return `M${x},${yb}V${yTop + r}Q${x},${yTop} ${x + r},${yTop}H${x + w - r}Q${x + w},${yTop} ${x + w},${yTop + r}V${yb}Z`;
  }

  /** About one date label per 70px, evenly spaced, always including the first day. */
  xLabels = computed(() => {
    const days = this.days();
    if (days.length === 0) return [];
    const band = this.plotW() / days.length;
    const every = Math.max(1, Math.ceil(70 / band));
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const focus = this.focusDay() ? this.focusDate() : null;
    const out: { x: number; text: string; focus: boolean }[] = [];
    for (let i = 0; i < days.length; i += every) {
      // "18 Oct" straight from the yyyy-MM-dd string: no timezone shift, no locale "Sept"
      const [, mm, dd] = days[i].date.split('-');
      const isFocus = days[i].date === focus;
      out.push({ x: M.left + i * band + band / 2, text: isFocus ? 'Today' : `${Number(dd)} ${months[Number(mm) - 1]}`, focus: isFocus });
    }
    return out;
  });

  hovered = computed(() => {
    const i = this.hover();
    return i == null ? null : this.bars()[i] ?? null;
  });

  tipLeft(b: Bar): number {
    const tipW = 190;
    const centre = b.bandX + b.bandW / 2;
    const left = centre + 14 + tipW > this.width() ? centre - 14 - tipW : centre + 14;
    return Math.max(0, left);
  }

  dayLabel(d: FieldWorkDailyPoint): string {
    return `${d.date}: ${(d.verifiedAcres + d.probableAcres).toFixed(2)} acres (${d.verifiedAcres.toFixed(2)} verified, ${d.probableAcres.toFixed(2)} probable)`;
  }

  ariaLabel = computed(() => {
    const d = this.data();
    if (!d) return 'Acres worked per day';
    return `Acres worked per day: ${(d.totalVerifiedAcres + d.totalProbableAcres).toFixed(1)} acres in total, ${d.totalVerifiedAcres.toFixed(1)} verified and ${d.totalProbableAcres.toFixed(1)} probable, over ${this.days().length} days.`;
  });
}
