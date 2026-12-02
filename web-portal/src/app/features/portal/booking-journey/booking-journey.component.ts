import { Component, OnInit, inject, signal } from '@angular/core';
import { SubsidyEligibilityService, SubsidyScore } from '../../../core/services/subsidy-eligibility.service';
import { SubsidyReviewPanelComponent } from '../subsidy-review/subsidy-review-panel.component';
import { PhoneEvidencePanelComponent } from '../phone-evidence/phone-evidence-panel.component';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { FieldJourneyDialogComponent } from '../machine-live-reporting/field-journey-dialog/field-journey-dialog.component';
import { BookingJourneyContext } from './booking-journey.resolver';

/**
 * One booking's field journey on its own page, reached from the booking card.
 *
 * The journey view is the same component the dialog uses. It is given its data and a stand-in
 * dialog reference through the page's injector, so nothing in that component had to change:
 * closing it comes back here instead of dismissing a dialog.
 */
@Component({
  selector: 'app-booking-journey',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, FieldJourneyDialogComponent,
            SubsidyReviewPanelComponent, PhoneEvidencePanelComponent],
  providers: [
    {
      provide: MAT_DIALOG_DATA,
      useFactory: () => {
        const ctx = inject(ActivatedRoute).snapshot.data['booking'] as BookingJourneyContext | undefined;
        return ctx?.journey ?? { imei: '' };
      }
    },
    {
      provide: MatDialogRef,
      useFactory: () => {
        const router = inject(Router);
        const location = inject(Location);
        const route = inject(ActivatedRoute);
        // The journey view calls close() on its X button; on a page that means going back
        return { close: () => goBack(router, location, route) } as unknown as MatDialogRef<unknown>;
      }
    }
  ],
  template: `
    <div class="booking-journey-page">
      <div class="bj-bar">
        <button mat-button class="bj-back" (click)="back()">
          <mat-icon>arrow_back</mat-icon>
          <span>{{ backLabel }}</span>
        </button>

        <div class="bj-title">
          <span class="bj-id">Booking #FL-{{ ctx.bookingId }}</span>
          <span class="bj-sub" *ngIf="ctx.farmerName || ctx.providerName">
            <ng-container *ngIf="ctx.farmerName">{{ ctx.farmerName }}</ng-container>
            <ng-container *ngIf="ctx.farmerName && ctx.providerName"> &middot; </ng-container>
            <ng-container *ngIf="ctx.providerName">{{ ctx.providerName }}</ng-container>
          </span>
        </div>

        <div class="bj-chips">
          <span class="bj-chip" *ngIf="ctx.acres != null">{{ ctx.acres }} Ac. requested</span>
          <span class="bj-chip" *ngIf="ctx.numberOfHours != null">{{ ctx.numberOfHours }} Hr. requested</span>
          <span class="bj-chip status" *ngIf="ctx.status">{{ ctx.status }}</span>
          <!-- Subsidy verdict + review (finished bookings) -->
          <ng-container *ngIf="isFinished()">
            <span class="bj-verdict" [ngClass]="vClass(score()?.verdict)"
                  [title]="score()?.blockReason || (score()?.reviewAction ? 'Reviewed by ' + score()?.reviewedBy : 'System verdict')">
              <mat-icon>{{ score()?.reviewAction ? 'verified_user' : vIcon(score()?.verdict) }}</mat-icon>
              {{ vShort(score()?.verdict) }}<b *ngIf="score()?.score != null"> · {{ score()!.score }}</b>
            </span>
            <button type="button" class="bj-review" [class.on]="reviewOpen()" (click)="reviewOpen.set(!reviewOpen())">
              <mat-icon>{{ reviewOpen() ? 'close' : 'edit_note' }}</mat-icon>
              {{ reviewOpen() ? 'Close review' : 'Review' }}
              <span class="hist-count" *ngIf="!reviewOpen() && (score()?.reviewCount ?? 0) > 0">{{ score()!.reviewCount }}</span>
            </button>
          </ng-container>
        </div>
      </div>

      <!-- District Officer review: system vs officer marks, form, history -->
      <div class="bj-review-pane" *ngIf="reviewOpen()">
        <app-subsidy-review-panel [bookingId]="ctx.bookingId" mode="full" theme="dark"
                                  (saved)="onSaved($event)"></app-subsidy-review-panel>
      </div>

      <!-- Phone evidence: only bookings whose tracker recorded nothing; renders nothing otherwise -->
      <app-phone-evidence-panel *ngIf="isFinished()" [bookingId]="ctx.bookingId"
                                (evidence)="phoneOnly.set($event)"></app-phone-evidence-panel>

      <!-- Tracker journey: not for phone-only bookings (the tracker recorded nothing); waits for that check -->
      <ng-container *ngIf="phoneOnly() === false">
        <div class="bj-body" *ngIf="ctx.journey; else noTracker">
          <app-field-journey-dialog></app-field-journey-dialog>
        </div>
      </ng-container>

      <ng-template #noTracker>
        <div class="bj-empty">
          <mat-icon>location_disabled</mat-icon>
          <h3>No tracker on this booking</h3>
          <p>
            Booking #FL-{{ ctx.bookingId }} has no tracker on its machine, and the service provider
            has none registered either, so there is no journey to draw.
          </p>
          <p class="bj-addr" *ngIf="ctx.address">{{ ctx.address }}</p>
          <button mat-flat-button class="bj-cta" (click)="back()">Back to Farming Operations</button>
        </div>
      </ng-template>
    </div>
  `,
  styles: [`
    /* Sits inside the portal shell, so it claims a tall slot rather than the whole viewport */
    .booking-journey-page {
      display: flex;
      flex-direction: column;
      background: #0b1220;
      border-radius: 14px;
    }

    /* Stays put while the details column scrolls past */
    .bj-bar {
      position: sticky;
      top: 0;
      z-index: 30;
    }

    .bj-bar {
      display: flex;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      padding: 10px 16px;
      background: #0f172a;
      border-bottom: 1px solid #1e293b;
      flex-shrink: 0;

      .bj-back {
        color: #e2e8f0;
        font-weight: 600;
        mat-icon { font-size: 18px; width: 18px; height: 18px; margin-right: 4px; }
      }

      .bj-title {
        display: flex;
        flex-direction: column;
        line-height: 1.25;

        .bj-id { font-size: 15px; font-weight: 800; color: #f8fafc; }
        .bj-sub { font-size: 11.5px; font-weight: 600; color: #94a3b8; }
      }

      .bj-chips {
        margin-left: auto;
        display: flex;
        gap: 8px;
        flex-wrap: wrap;
      }

      .bj-chip {
        font-size: 11px;
        font-weight: 700;
        padding: 5px 10px;
        border-radius: 999px;
        color: #a7f3d0;
        background: #064e3b;
        border: 1px solid #065f46;

        &.status { color: #fcd34d; background: #422006; border-color: #713f12; }
      }

      .bj-verdict {
        display: inline-flex; align-items: center; gap: 4px;
        font-size: 11.5px; font-weight: 800; padding: 4px 11px; border-radius: 999px; white-space: nowrap;
        mat-icon { font-size: 15px; width: 15px; height: 15px; }
        &.v-qualified { background: #dcfce7; color: #166534; }
        &.v-officer { background: #fef3c7; color: #92400e; }
        &.v-disq { background: #fee2e2; color: #991b1b; }
        &.v-under { background: #334155; color: #e2e8f0; }
      }

      .bj-review {
        display: inline-flex; align-items: center; gap: 5px; cursor: pointer;
        font: inherit; font-size: 11.5px; font-weight: 800; padding: 5px 12px; border-radius: 999px;
        color: #e0e7ff; background: #312e81; border: 1px solid #4338ca;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
        &:hover { background: #3730a3; }
        &.on { background: #1e293b; border-color: #475569; color: #e2e8f0; }
        .hist-count { background: #a5b4fc; color: #1e1b4b; border-radius: 999px; padding: 0 6px; font-size: 10.5px; }
      }
    }

    .bj-review-pane {
      padding: 12px 16px;
      background: #0b1220;
      border-bottom: 1px solid #1e293b;
    }

    /*
     * Two independent panes. The details column scrolls with the page; the map keeps a fixed
     * height and sticks to the top, so its controls are on screen whatever the page does.
     */
    .bj-body {
      flex: 1;
      min-height: 0;

      ::ng-deep app-field-journey-dialog {
        display: block;
        width: 100%;
        height: auto;
        overflow: visible;

        .field-journey-root {
          height: auto;
          overflow: visible;
        }

        /* Sticky needs a non-clipping chain, so nothing here may hide its overflow */
        .workspace-grid {
          height: auto;
          min-height: 0;
          overflow: visible;
          align-items: start;
        }

        .intelligence-sidebar {
          height: auto;
          max-height: none;
          overflow: visible;
        }

        .map-viewport {
          position: sticky;
          top: 8px;
          height: 72vh;
          min-height: 420px;
          border-radius: 10px;
        }
      }
    }

    .bj-empty {
      flex: 1;
      min-height: 420px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 40px;
      text-align: center;
      color: #cbd5e1;

      mat-icon { font-size: 44px; width: 44px; height: 44px; color: #64748b; }
      h3 { margin: 0; font-size: 18px; font-weight: 800; color: #f1f5f9; }
      p { margin: 0; max-width: 520px; font-size: 13px; line-height: 1.6; color: #94a3b8; }
      .bj-addr { color: #7dd3fc; font-weight: 600; }
      .bj-cta { margin-top: 10px; background: #10b981; color: #ffffff; border-radius: 10px; font-weight: 700; }
    }
  `]
})
export class BookingJourneyComponent implements OnInit {
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private subsidy = inject(SubsidyEligibilityService);
  ctx: BookingJourneyContext = this.route.snapshot.data['booking']
    ?? { bookingId: 0, journey: null };

  /** Stored subsidy score of this booking (null until loaded / not scored). */
  score = signal<SubsidyScore | null>(null);
  /** Review pane; opened at once with ?review=1 (the card's Review link). */
  reviewOpen = signal(false);
  /**
   * True = phone-only booking (phone evidence shown, tracker recorded nothing): the tracker journey is not
   * shown. Null while the phone evidence check runs (finished bookings only); false = show the journey.
   */
  phoneOnly = signal<boolean | null>(null);

  ngOnInit() {
    if (!this.isFinished()) this.phoneOnly.set(false);
    if (this.isFinished()) {
      this.reviewOpen.set(this.route.snapshot.queryParamMap.get('review') === '1');
      this.subsidy.getBookingScores([this.ctx.bookingId]).subscribe({
        next: map => this.score.set(map?.[this.ctx.bookingId] ?? null),
        error: () => this.score.set(null)
      });
    }
  }

  /** ctx.status is the status label or code; finished = Completed or Completed & Approved. */
  isFinished(): boolean {
    const s = (this.ctx.status || '').toUpperCase().replace(/[^A-Z]/g, '');
    return s === 'COMPLETED' || s === 'COMPLETEDAPPROVED' || s === 'COMPLETEDANDAPPROVED';
  }

  onSaved(s: SubsidyScore | null) {
    this.score.set(s);
  }

  vShort(v: string | null | undefined): string {
    switch (v) {
      case 'QUALIFIED': return 'Qualified';
      case 'DISTRICT_OFFICER_APPROVAL': return 'DO Approval';
      case 'DISQUALIFIED': return 'Disqualified';
      default: return 'Under Calc.';
    }
  }

  vIcon(v: string | null | undefined): string {
    switch (v) {
      case 'QUALIFIED': return 'verified';
      case 'DISTRICT_OFFICER_APPROVAL': return 'pending_actions';
      case 'DISQUALIFIED': return 'cancel';
      default: return 'hourglass_top';
    }
  }

  vClass(v: string | null | undefined): string {
    switch (v) {
      case 'QUALIFIED': return 'v-qualified';
      case 'DISTRICT_OFFICER_APPROVAL': return 'v-officer';
      case 'DISQUALIFIED': return 'v-disq';
      default: return 'v-under';
    }
  }

  private location = inject(Location);

  /** Where Back goes: the page that opened this one (?from=farmer-wise), else Farming Operations. */
  readonly backLabel = this.route.snapshot.queryParamMap.get('from') === 'farmer-wise'
    ? 'Farmer-wise Acres' : 'Farming Operations';

  back() {
    goBack(this.router, this.location, this.route);
  }
}

/**
 * Back to the page that opened the booking, through the browser history when the user came from inside
 * the portal (so that page keeps its filters, open farmer and scroll), else to the page named by ?from.
 */
function goBack(router: Router, location: Location, route: ActivatedRoute) {
  const state = location.getState() as { navigationId?: number } | null;
  if (state?.navigationId && state.navigationId > 1) {
    location.back();
    return;
  }
  const from = route.snapshot.queryParamMap.get('from');
  router.navigate([from === 'farmer-wise' ? '/portal/machines/farmer-wise-acres' : '/portal/machines/farming']);
}
