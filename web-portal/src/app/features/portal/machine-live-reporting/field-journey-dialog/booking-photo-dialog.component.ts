import { Component, ElementRef, HostListener, ViewChild, inject } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

export interface BookingPhotoDialogData {
  kind: 'START' | 'END';
  label: string;
  url: string | null;
  time: string;
  lat: number | null;
  lng: number | null;
  distanceToTrackM: number | null;
}

/**
 * Shows a booking start / completion photo, fitted to the screen, with when and where it was taken.
 * Phone photos are often stored sideways: the photo can be turned in quarter turns (buttons or R / L keys).
 */
@Component({
  selector: 'app-booking-photo-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule],
  providers: [DatePipe, DecimalPipe],
  template: `
    <div class="bp-root">
      <div class="bp-hdr" [class.end]="data.kind === 'END'">
        <mat-icon>photo_camera</mat-icon>
        <div class="bp-title">
          <span class="t">{{ data.label }}</span>
          <span class="s">{{ data.time | date:'dd MMM yyyy, h:mm:ss a' }}</span>
        </div>
        <div class="bp-rotate" *ngIf="data.url && !failed">
          <button mat-icon-button (click)="rotate(-90)" title="Rotate left (L)" aria-label="Rotate left">
            <mat-icon>rotate_left</mat-icon>
          </button>
          <button mat-icon-button (click)="rotate(90)" title="Rotate right (R)" aria-label="Rotate right">
            <mat-icon>rotate_right</mat-icon>
          </button>
        </div>
        <button mat-icon-button class="bp-close" (click)="close()" aria-label="Close">
          <mat-icon>close</mat-icon>
        </button>
      </div>

      <div class="bp-body" #body [style.height.px]="boxHeight()">
        <img *ngIf="data.url && !failed" [src]="data.url" [alt]="data.label"
             (load)="onLoad($event)" (error)="failed = true"
             [class.sized]="natW > 0"
             [style.width.px]="natW > 0 ? natW * scale() : null"
             [style.height.px]="natW > 0 ? natH * scale() : null"
             [style.transform]="'rotate(' + angle + 'deg)'" />
        <div class="bp-empty" *ngIf="!data.url">
          <mat-icon>hide_image</mat-icon>
          <span>No photo file was uploaded for this step.</span>
        </div>
        <div class="bp-empty" *ngIf="data.url && failed">
          <mat-icon>broken_image</mat-icon>
          <span>The photo file could not be loaded.</span>
        </div>
      </div>

      <div class="bp-meta">
        <span *ngIf="data.lat != null && data.lng != null">
          <mat-icon>location_on</mat-icon>
          {{ data.lat | number:'1.6-6' }}, {{ data.lng | number:'1.6-6' }}
        </span>
        <span *ngIf="data.distanceToTrackM != null"
              [class.far]="data.distanceToTrackM > 100">
          <mat-icon>straighten</mat-icon>
          {{ data.distanceToTrackM | number:'1.0-0' }} m from the tracker at that moment
        </span>
        <a *ngIf="data.url && !failed" class="bp-open" [href]="data.url" target="_blank" rel="noopener">
          <mat-icon>open_in_new</mat-icon> Open original
        </a>
      </div>
    </div>
  `,
  styles: [`
    .bp-root {
      display: flex;
      flex-direction: column;
      background: #0f172a;
      color: #e2e8f0;
      font-family: 'Outfit', 'Inter', sans-serif;
      max-height: 90vh;
    }
    .bp-hdr {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 8px 10px 16px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
      > mat-icon { color: #10b981; }
      &.end > mat-icon { color: #f59e0b; }
      .bp-title {
        display: flex;
        flex-direction: column;
        .t { font-size: 14px; font-weight: 800; }
        .s { font-size: 12px; color: #94a3b8; }
      }
      .bp-rotate { margin-left: auto; display: flex; gap: 2px; button { color: #cbd5e1; } }
      .bp-close { margin-left: auto; color: #94a3b8; }
      .bp-rotate + .bp-close { margin-left: 4px; }
    }
    .bp-body {
      display: flex;
      align-items: center;
      justify-content: center;
      background: #020617;
      min-height: 200px;
      img {
        display: block;
        max-width: 100%;
        max-height: 70vh;
        width: auto;
        height: auto;
        object-fit: contain;
        transition: transform 0.2s ease;
        &.sized { max-width: none; max-height: none; flex: none; }
      }
    }
    .bp-empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      padding: 48px 24px;
      color: #94a3b8;
      font-size: 13px;
      mat-icon { font-size: 36px; width: 36px; height: 36px; }
    }
    .bp-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 16px;
      padding: 10px 16px;
      font-size: 12px;
      color: #94a3b8;
      span, a { display: inline-flex; align-items: center; gap: 4px; }
      mat-icon { font-size: 16px; width: 16px; height: 16px; }
      .far { color: #f59e0b; font-weight: 700; }
      .bp-open { margin-left: auto; color: #38bdf8; text-decoration: none; font-weight: 700; }
    }
  `]
})
export class BookingPhotoDialogComponent {
  data: BookingPhotoDialogData = inject(MAT_DIALOG_DATA);
  private dialogRef = inject(MatDialogRef<BookingPhotoDialogComponent>);
  failed = false;

  @ViewChild('body') private body?: ElementRef<HTMLElement>;
  /** Rotation in degrees (multiples of 90; not normalised, so the animation always turns the short way). */
  angle = 0;
  natW = 0;
  natH = 0;

  onLoad(e: Event) {
    const img = e.target as HTMLImageElement;
    this.natW = img.naturalWidth;
    this.natH = img.naturalHeight;
  }

  rotate(deg: number) {
    this.angle += deg;
  }

  private get quarterTurn(): boolean {
    return Math.abs(this.angle / 90) % 2 === 1;
  }

  /** Scale that fits the (possibly turned) photo into the dialog: full width, at most 70% of the screen high. */
  scale(): number {
    if (!this.natW || !this.natH) return 1;
    const availW = this.body?.nativeElement.clientWidth || window.innerWidth * 0.8;
    const availH = window.innerHeight * 0.7;
    const w = this.quarterTurn ? this.natH : this.natW;
    const h = this.quarterTurn ? this.natW : this.natH;
    return Math.min(availW / w, availH / h, 1);
  }

  /** Height of the photo area: the turned photo's visible height. */
  boxHeight(): number | null {
    if (!this.natW || !this.natH) return null;
    return Math.max(200, (this.quarterTurn ? this.natW : this.natH) * this.scale());
  }

  @HostListener('window:keydown', ['$event'])
  onKey(e: KeyboardEvent) {
    if (!this.data.url || this.failed || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'r' || e.key === 'R') this.rotate(90);
    else if (e.key === 'l' || e.key === 'L') this.rotate(-90);
  }

  @HostListener('window:resize')
  onResize() {
    // bindings re-read the available size on the next change detection
  }

  close() {
    this.dialogRef.close();
  }
}
