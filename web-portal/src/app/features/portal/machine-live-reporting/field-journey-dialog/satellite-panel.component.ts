import { Component, OnDestroy, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Subscription } from 'rxjs';
import { SatelliteCheck, SatelliteService, SatelliteSlot } from '../../../../core/services/satellite.service';

/**
 * Sentinel-2 satellite proof of a booking in the Field Journey panel: verdict and confidence, the
 * five pictures (before seeding, then +15..+60 days) with the worked fields outlined, greenness
 * (NDVI) inside the fields vs around them, and a small greenness trend.
 */
@Component({
  selector: 'app-satellite-panel',
  standalone: true,
  imports: [CommonModule, MatIconModule, MatProgressSpinnerModule, DecimalPipe, DatePipe],
  template: `
    <div class="sp-loading" *ngIf="loading()">
      <mat-spinner diameter="22"></mat-spinner><span>Loading satellite check…</span>
    </div>
    <div class="sp-error" *ngIf="!loading() && error()">
      <mat-icon>error_outline</mat-icon><span>{{ error() }}</span>
    </div>

    <ng-container *ngIf="!loading() && !error() && check() as c">
      <div class="sp-none" *ngIf="!c.exists">
        <mat-icon>satellite_alt</mat-icon><span>{{ c.reason }}</span>
      </div>

      <ng-container *ngIf="c.exists">
        <div class="sp-verdict" [ngClass]="verdictClass()">
          <mat-icon>{{ verdictIcon() }}</mat-icon>
          <div class="v-body">
            <div class="v-title">{{ verdictTitle() }}
              <span class="v-conf" *ngIf="c.confidence != null">{{ c.confidence }}% confidence</span>
            </div>
            <div class="v-text">{{ c.resultText }}</div>
            <div class="v-scores" *ngIf="c.confidence != null">
              Tracker {{ c.trackerScore }}/40 · Satellite {{ c.satelliteScore }}/60
            </div>
          </div>
        </div>

        <div class="sp-toggle">
          <button [class.on]="kind() === 'true-color'" (click)="kind.set('true-color')">True colour</button>
          <button [class.on]="kind() === 'ndvi'" (click)="kind.set('ndvi')">Greenness (NDVI)</button>
        </div>

        <div class="sp-grid">
          <div class="sp-tile" *ngFor="let s of c.images">
            <div class="t-head">
              <b>{{ slotTitle(s.slot) }}</b>
              <span *ngIf="s.sceneDate">{{ s.sceneDate | date:'d MMM' }}</span>
            </div>
            <div class="t-img" *ngIf="s.status === 'FETCHED'; else noImg">
              <img *ngIf="urlOf(s) as u" [src]="u" alt="" />
              <svg *ngIf="urlOf(s)" class="t-outline" viewBox="0 0 100 100" preserveAspectRatio="none">
                <polygon *ngFor="let p of outlinePoints()" [attr.points]="p" />
              </svg>
              <mat-spinner *ngIf="!urlOf(s)" diameter="18"></mat-spinner>
            </div>
            <ng-template #noImg>
              <div class="t-img empty">
                <mat-icon>{{ s.status === 'WAITING' ? 'schedule' : s.status === 'ERROR' ? 'error_outline' : 'cloud' }}</mat-icon>
                <span>{{ slotStatus(s) }}</span>
              </div>
            </ng-template>
            <div class="t-meta" *ngIf="s.status === 'FETCHED'">
              <span title="Greenness inside the worked fields">In {{ s.ndviInside | number:'1.2-2' }}</span>
              <span *ngIf="s.ndviRing != null" title="Greenness of the land around them">Around {{ s.ndviRing | number:'1.2-2' }}</span>
              <span *ngIf="s.clearFraction != null" title="Share of the field free of cloud">{{ (s.clearFraction * 100) | number:'1.0-0' }}% clear</span>
            </div>
            <div class="t-note" *ngIf="s.status === 'FETCHED' && s.message">{{ s.message }}</div>
          </div>
        </div>

        <div class="sp-trend" *ngIf="trend().length >= 2">
          <span class="tr-title">Greenness of the worked fields</span>
          <svg viewBox="0 0 300 70" preserveAspectRatio="none">
            <polyline [attr.points]="trendLine()" class="in" />
            <polyline *ngIf="ringLine()" [attr.points]="ringLine()" class="ring" />
            <g *ngFor="let p of trend()">
              <circle [attr.cx]="p.x" [attr.cy]="p.y" r="2.6" />
              <text [attr.x]="p.x" y="68" text-anchor="middle">{{ p.label }}</text>
            </g>
          </svg>
          <div class="tr-legend"><i class="in"></i>Worked fields <i class="ring"></i>Around</div>
        </div>
      </ng-container>
    </ng-container>
  `,
  styles: [`
    :host { display: block; font-size: 12px; color: #e2e8f0; }
    .sp-loading, .sp-error, .sp-none { display: flex; align-items: center; gap: 10px; color: #94a3b8; padding: 6px 0; }
    .sp-error { color: #fca5a5; }
    .sp-none mat-icon { color: #64748b; }
    .sp-verdict { display: flex; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1px solid; margin-bottom: 10px; }
    .sp-verdict mat-icon { font-size: 24px; width: 24px; height: 24px; flex: none; }
    .sp-verdict .v-title { font-weight: 800; font-size: 13px; display: flex; gap: 8px; align-items: baseline; flex-wrap: wrap; }
    .sp-verdict .v-conf { font-size: 11px; font-weight: 700; opacity: 0.9; }
    .sp-verdict .v-text { font-size: 11.5px; margin-top: 3px; line-height: 1.45; opacity: 0.92; }
    .sp-verdict .v-scores { font-size: 10.5px; margin-top: 4px; opacity: 0.75; font-family: 'JetBrains Mono', monospace; }
    .sp-verdict.ok { background: rgba(34,197,94,0.10); border-color: rgba(34,197,94,0.4); color: #bbf7d0; }
    .sp-verdict.ok mat-icon { color: #22c55e; }
    .sp-verdict.warn { background: rgba(245,158,11,0.10); border-color: rgba(245,158,11,0.4); color: #fde68a; }
    .sp-verdict.warn mat-icon { color: #f59e0b; }
    .sp-verdict.bad { background: rgba(239,68,68,0.10); border-color: rgba(239,68,68,0.4); color: #fecaca; }
    .sp-verdict.bad mat-icon { color: #ef4444; }
    .sp-verdict.wait { background: rgba(56,189,248,0.08); border-color: rgba(56,189,248,0.35); color: #bae6fd; }
    .sp-verdict.wait mat-icon { color: #38bdf8; }
    .sp-toggle { display: inline-flex; background: rgba(255,255,255,0.05); border-radius: 8px; padding: 2px; margin-bottom: 8px; }
    .sp-toggle button { font: inherit; font-size: 11px; font-weight: 700; color: #94a3b8; background: none; border: 0;
      padding: 5px 10px; border-radius: 6px; cursor: pointer; }
    .sp-toggle button.on { background: #0ea5e9; color: #021422; }
    .sp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; }
    .sp-tile { background: rgba(255,255,255,0.03); border: 1px solid rgba(255,255,255,0.07); border-radius: 9px; overflow: hidden; }
    .t-head { display: flex; justify-content: space-between; padding: 5px 8px; font-size: 11px; color: #cbd5e1; }
    .t-head span { color: #94a3b8; }
    .t-img { position: relative; aspect-ratio: 1 / 1; background: #020617; display: flex; align-items: center; justify-content: center; }
    .t-img img { width: 100%; height: 100%; object-fit: fill; image-rendering: pixelated; }
    .t-outline { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    .t-outline polygon { fill: none; stroke: #facc15; stroke-width: 0.8; vector-effect: non-scaling-stroke; stroke-dasharray: 3 2; }
    .t-img.empty { flex-direction: column; gap: 4px; color: #64748b; font-size: 10.5px; text-align: center; padding: 6px; }
    .t-img.empty mat-icon { font-size: 22px; width: 22px; height: 22px; }
    .t-meta { display: flex; flex-wrap: wrap; gap: 4px 8px; padding: 5px 8px; font-size: 10.5px; color: #cbd5e1; font-family: 'JetBrains Mono', monospace; }
    .t-note { padding: 0 8px 6px; font-size: 10px; color: #fbbf24; line-height: 1.35; }
    .sp-trend { margin-top: 10px; }
    .sp-trend .tr-title { font-size: 10.5px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.4px; font-weight: 700; }
    .sp-trend svg { width: 100%; height: 80px; display: block; }
    .sp-trend polyline { fill: none; stroke-width: 2; vector-effect: non-scaling-stroke; }
    .sp-trend polyline.in { stroke: #22c55e; }
    .sp-trend polyline.ring { stroke: #94a3b8; stroke-dasharray: 4 3; }
    .sp-trend circle { fill: #22c55e; }
    .sp-trend text { fill: #94a3b8; font-size: 8px; }
    .tr-legend { display: flex; gap: 12px; align-items: center; font-size: 10.5px; color: #94a3b8; }
    .tr-legend i { display: inline-block; width: 14px; border-top: 2px solid; margin-right: 4px; }
    .tr-legend i.in { border-color: #22c55e; }
    .tr-legend i.ring { border-color: #94a3b8; border-top-style: dashed; }
  `]
})
export class SatellitePanelComponent implements OnDestroy {
  bookingId = input<number | null>(null);

  private service = inject(SatelliteService);
  check = signal<SatelliteCheck | null>(null);
  loading = signal(false);
  error = signal<string | null>(null);
  kind = signal<'true-color' | 'ndvi'>('true-color');
  /** imageId:kind -> object URL */
  private urls = signal<Record<string, string>>({});
  private subs: Subscription[] = [];

  constructor() {
    // Only the booking id is tracked here. reset() and load() read and write other signals; if
    // those were tracked, every picture that arrives would re-run this effect and reload the
    // booking, which reloads the pictures: an endless loop that hangs the browser.
    effect(() => {
      const id = this.bookingId();
      untracked(() => {
        this.reset();
        if (id) this.load(id);
      });
    });
    // Pictures are requested when the check or the view kind changes; the URL map itself is not
    // tracked, so storing a picture does not re-run this effect.
    effect(() => {
      const c = this.check();
      const k = this.kind();
      untracked(() => {
        for (const s of c?.images ?? []) {
          // a key present with '' means the request is already on its way
          if (s.status === 'FETCHED' && !((s.id + ':' + k) in this.urls())) this.loadPicture(s.id, k);
        }
      });
    });
  }

  private load(id: number) {
    this.loading.set(true);
    this.subs.push(this.service.getBooking(id).subscribe({
      next: c => { this.check.set(c); this.loading.set(false); },
      error: err => { this.error.set(err?.error?.message || 'Could not load the satellite check.'); this.loading.set(false); }
    }));
  }

  private loadPicture(imageId: number, kind: 'true-color' | 'ndvi') {
    const key = imageId + ':' + kind;
    this.urls.update(u => ({ ...u, [key]: '' }));
    this.subs.push(this.service.getPicture(imageId, kind).subscribe({
      next: blob => this.urls.update(u => ({ ...u, [key]: URL.createObjectURL(blob) })),
      error: () => { /* tile shows the spinner; nothing else to do */ }
    }));
  }

  urlOf(s: SatelliteSlot): string | null {
    return this.urls()[s.id + ':' + this.kind()] || null;
  }

  /** Field outlines as SVG polygon points in the picture's 0..100 box. */
  outlinePoints = computed(() => {
    const c = this.check();
    if (!c?.bbox || !c.fields) return [];
    const [x0, y0, x1, y1] = c.bbox;
    return c.fields.coordinates.map(poly => poly[0]
      .map(([lng, lat]) => `${((lng - x0) / (x1 - x0) * 100).toFixed(2)},${((y1 - lat) / (y1 - y0) * 100).toFixed(2)}`)
      .join(' '));
  });

  trend = computed(() => {
    const pts = (this.check()?.images ?? []).filter(s => s.status === 'FETCHED' && s.ndviInside != null);
    if (pts.length < 2) return [];
    return pts.map((s, i) => ({
      x: 12 + i * (276 / Math.max(1, pts.length - 1)),
      y: this.y(s.ndviInside!),
      ring: s.ndviRing != null ? this.y(s.ndviRing) : null,
      label: this.slotTitle(s.slot)
    }));
  });

  trendLine = computed(() => this.trend().map(p => `${p.x},${p.y}`).join(' '));
  ringLine = computed(() => {
    const t = this.trend();
    return t.every(p => p.ring != null) ? t.map(p => `${p.x},${p.ring}`).join(' ') : '';
  });

  /** NDVI -0.1..0.9 onto the 4..56 px band of the trend chart. */
  private y(ndvi: number): number {
    const v = Math.max(-0.1, Math.min(0.9, ndvi));
    return 56 - ((v + 0.1) / 1.0) * 52;
  }

  slotTitle(slot: string): string {
    return slot === 'BEFORE' ? 'Before' : '+' + slot.substring(1) + ' days';
  }

  slotStatus(s: SatelliteSlot): string {
    switch (s.status) {
      case 'WAITING': return 'Expected after ' + s.expectedAfter;
      case 'NO_CLEAR_IMAGE': return s.message || 'No clear picture (clouds)';
      case 'ERROR': return 'Will retry';
      default: return s.status;
    }
  }

  verdictClass = computed(() => {
    switch (this.check()?.verdict) {
      case 'CONFIRMED': case 'LIKELY': return 'ok';
      case 'UNCERTAIN': return 'warn';
      case 'NOT_CONFIRMED': return 'bad';
      default: return 'wait';
    }
  });

  verdictIcon = computed(() => {
    switch (this.check()?.verdict) {
      case 'CONFIRMED': return 'verified';
      case 'LIKELY': return 'thumb_up';
      case 'UNCERTAIN': return 'help';
      case 'NOT_CONFIRMED': return 'cancel';
      default: return 'schedule';
    }
  });

  verdictTitle = computed(() => {
    switch (this.check()?.verdict) {
      case 'CONFIRMED': return 'Confirmed by satellite';
      case 'LIKELY': return 'Likely: satellite supports the tracker';
      case 'UNCERTAIN': return 'Uncertain';
      case 'NOT_CONFIRMED': return 'Not confirmed by satellite';
      default: return 'Waiting for satellite pictures';
    }
  });

  private reset() {
    this.subs.forEach(s => s.unsubscribe());
    this.subs = [];
    Object.values(this.urls()).forEach(u => u && URL.revokeObjectURL(u));
    this.urls.set({});
    this.check.set(null);
    this.error.set(null);
  }

  ngOnDestroy() {
    this.reset();
  }
}
