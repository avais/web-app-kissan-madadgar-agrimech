import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import {
  SubsidyEligibilityService, SubsidyReviewData, SubsidyReviewEntry, SubsidyScore, SubsidyReviewRequest
} from '../../../core/services/subsidy-eligibility.service';

type Action = 'APPROVE' | 'REJECT' | 'ADJUST' | 'RESET';

/**
 * District Officer review of a booking's Subsidy Eligibility.
 *  mode 'full':    marks table (system vs officer), review form, collapsible history
 *  mode 'history': the history table only (booking cards)
 * theme 'dark' for the booking journey page, 'light' for the cards.
 */
@Component({
  selector: 'app-subsidy-review-panel',
  standalone: true,
  imports: [CommonModule, FormsModule, MatIconModule, MatButtonModule, MatSnackBarModule],
  template: `
    <div class="srp" [class.dark]="theme === 'dark'" [class.compact]="mode === 'history'">
      <div class="srp-loading" *ngIf="loading()">Loading review…</div>

      <ng-container *ngIf="!loading() && data() as d">
        <!-- ===== Marks: system vs officer ===== -->
        <ng-container *ngIf="mode === 'full'">
          <div class="srp-head">
            <div class="srp-title"><mat-icon>fact_check</mat-icon> Subsidy Review</div>
            <ng-container *ngIf="d.score as s">
              <span class="vbadge" [ngClass]="vClass(s.verdict)">{{ vLabel(s.verdict) }}<b *ngIf="s.score != null"> · {{ s.score }}</b></span>
              <span class="reviewed" *ngIf="s.reviewAction">
                <mat-icon>verified_user</mat-icon>{{ actionLabel(s.reviewAction) }} by {{ s.reviewedBy }}
                <span class="dim">· {{ s.reviewedAt | date:'d MMM y, h:mm a' }}</span></span>
            </ng-container>
          </div>

          <div class="srp-note" *ngIf="!d.score">This booking has no score yet. You can still approve or reject it.</div>

          <table class="marks" *ngIf="d.score as s">
            <thead>
              <tr><th>Check</th><th class="num">System</th><th class="num">Officer</th><th class="num">Out of</th></tr>
            </thead>
            <tbody>
              <tr [class.changed]="changedTracker(s)">
                <td>{{ (s.trackerPattern || '').startsWith('GNSS_') ? 'GNSS' : 'Tracker' }} <span class="dim">· {{ trackerShort(s) }}</span></td>
                <td class="num">{{ pts(s.autoTrackerPoints) }}</td>
                <td class="num officer">{{ changedTracker(s) ? s.trackerPoints : '—' }}</td>
                <td class="num dim">60</td>
              </tr>
              <tr><td>Start photo <span class="dim">· {{ s.startPhotoNote || '—' }}</span></td>
                  <td class="num">{{ pts(s.startPhotoPoints) }}</td><td class="num">—</td><td class="num dim">10</td></tr>
              <tr><td>End photo <span class="dim">· {{ s.endPhotoNote || '—' }}</span></td>
                  <td class="num">{{ pts(s.endPhotoPoints) }}</td><td class="num">—</td><td class="num dim">10</td></tr>
              <tr><td>Time <span class="dim">· {{ timeShort(s) }}</span></td>
                  <td class="num">{{ pts(s.timePoints) }}</td><td class="num">—</td><td class="num dim">10</td></tr>
              <tr><td>Farmer <span class="dim">· {{ s.farmerPoints ? 'Approved' : 'Not yet' }}</span></td>
                  <td class="num">{{ pts(s.farmerPoints) }}</td><td class="num">—</td><td class="num dim">10</td></tr>
              <tr class="total">
                <td>Score / Verdict</td>
                <td class="num">{{ s.autoScore ?? '—' }} <span class="vmini" [ngClass]="vClass(s.autoVerdict)">{{ vShort(s.autoVerdict) }}</span></td>
                <td class="num officer">
                  <ng-container *ngIf="s.reviewAction; else noOfficer">{{ s.score ?? '—' }}
                    <span class="vmini" [ngClass]="vClass(s.verdict)">{{ vShort(s.verdict) }}</span></ng-container>
                  <ng-template #noOfficer>—</ng-template>
                </td>
                <td class="num dim">100</td>
              </tr>
              <tr [class.changed]="changedAcres(s)">
                <td>Acres for subsidy</td>
                <td class="num">{{ acres(s.autoEligibleAcres) }}</td>
                <td class="num officer">{{ changedAcres(s) ? acres(s.eligibleAcres) : '—' }}</td>
                <td class="num dim">{{ d.booking?.bookedAcres != null ? d.booking!.bookedAcres + ' booked' : '' }}</td>
              </tr>
            </tbody>
          </table>

          <!-- Same CNIC on both sides: never eligible; Approve / Adjust are not offered (the server refuses them too) -->
          <div class="srp-block" *ngIf="d.blockReason">
            <mat-icon>block</mat-icon>
            <span><b>{{ d.blockReason }}.</b> This booking cannot be approved for subsidy.</span>
          </div>

          <!-- ===== Review form ===== -->
          <div class="form" *ngIf="d.canReview">
            <div class="actions">
              <button type="button" class="act approve" [class.on]="action === 'APPROVE'" (click)="pick('APPROVE')"
                      *ngIf="!d.blockReason">
                <mat-icon>check_circle</mat-icon> Approve</button>
              <button type="button" class="act adjust" [class.on]="action === 'ADJUST'" (click)="pick('ADJUST')"
                      *ngIf="!d.blockReason">
                <mat-icon>tune</mat-icon> Adjust marks</button>
              <button type="button" class="act reject" [class.on]="action === 'REJECT'" (click)="pick('REJECT')">
                <mat-icon>cancel</mat-icon> Reject</button>
              <button type="button" class="act reset" [class.on]="action === 'RESET'" (click)="pick('RESET')"
                      *ngIf="d.score?.reviewAction" title="Remove the officer's changes; the system's marks apply again">
                <mat-icon>restart_alt</mat-icon> Reset</button>
            </div>

            <div class="fields" *ngIf="action && action !== 'RESET'">
              <label class="field">
                <span>Tracker points (0–60)</span>
                <div class="pts-row">
                  <input type="number" min="0" max="60" step="1" [(ngModel)]="trackerPoints" placeholder="keep">
                  <button type="button" class="quick" *ngFor="let p of [0, 30, 45, 60]" (click)="trackerPoints = p"
                          [class.on]="trackerPoints === p">{{ p }}</button>
                </div>
                <small>Raise it when the map shows real sowing the system missed (e.g. GPS gaps). Empty = keep {{ pts(d.score?.autoTrackerPoints ?? null) }}.</small>
              </label>
              <label class="field">
                <span>Acres for subsidy</span>
                <input type="number" min="0" [max]="d.booking?.bookedAcres ?? null" step="0.01" [(ngModel)]="acresInput" placeholder="keep">
                <small>At most the {{ d.booking?.bookedAcres ?? '—' }} acres booked. Empty = keep {{ acres(d.score?.autoEligibleAcres ?? null) }}.</small>
              </label>
            </div>

            <label class="field remarks" *ngIf="action">
              <span>Remarks <b class="req">*</b></span>
              <textarea rows="2" [(ngModel)]="remarks" maxlength="2000"
                        placeholder="What did you check? e.g. Field Work v2 map shows full rows on 1.3 ac; GPS hold hid the turns."></textarea>
            </label>

            <div class="preview" *ngIf="action && action !== 'RESET' && d.score as s">
              New score: <b>{{ previewScore(s) }}</b> →
              <span class="vmini" [ngClass]="vClass(previewVerdict(s))">{{ vLabel(previewVerdict(s)) }}</span>
            </div>

            <div class="save-row" *ngIf="action">
              <button mat-stroked-button type="button" (click)="cancel()">Cancel</button>
              <button mat-flat-button type="button" class="save" [disabled]="saving() || remarks.trim().length < 5" (click)="save()">
                <mat-icon>save</mat-icon> {{ saving() ? 'Saving…' : 'Save review' }}</button>
            </div>
          </div>
          <div class="srp-note" *ngIf="!d.canReview">Only completed bookings can be reviewed.</div>
        </ng-container>

        <!-- ===== History (collapsible, only when there is any) ===== -->
        <div class="history" *ngIf="d.history.length">
          <button type="button" class="hist-toggle" (click)="historyOpen.set(!historyOpen())">
            <mat-icon>history</mat-icon> Review history ({{ d.history.length }})
            <mat-icon class="chev">{{ historyOpen() ? 'expand_less' : 'expand_more' }}</mat-icon>
          </button>
          <div class="hist-scroll" *ngIf="historyOpen()">
            <table class="hist">
              <thead>
                <tr><th>When</th><th>Who</th><th>Action</th><th class="num">Tracker</th><th class="num">Acres</th>
                    <th>Score / Verdict</th><th>Remarks</th></tr>
              </thead>
              <tbody>
                <tr *ngFor="let h of d.history">
                  <td class="nowrap">{{ h.createdAt | date:'d MMM y' }}<br><span class="dim">{{ h.createdAt | date:'h:mm a' }}</span></td>
                  <td>{{ h.reviewer }}<br><span class="dim small">{{ h.reviewerRole }}</span></td>
                  <td><span class="abadge" [ngClass]="'a-' + h.action">{{ actionLabel(h.action) }}</span></td>
                  <td class="num nowrap">{{ change(h.trackerPointsBefore, h.trackerPoints, h.action) }}</td>
                  <td class="num nowrap">{{ changeAcres(h.acresBefore, h.acres, h.action) }}</td>
                  <td class="nowrap">
                    <span class="old">{{ h.scoreBefore ?? '—' }} {{ vShort(h.verdictBefore) }}</span>
                    <mat-icon class="arrow">arrow_forward</mat-icon>
                    <span class="vmini" [ngClass]="vClass(h.verdictAfter)">{{ h.scoreAfter ?? '—' }} · {{ vShort(h.verdictAfter) }}</span>
                  </td>
                  <td class="remarks-cell">{{ h.remarks }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
        <div class="srp-note" *ngIf="mode === 'history' && !d.history.length">No reviews yet.</div>
      </ng-container>
    </div>
  `,
  styles: [`
    .srp { --bg: #ffffff; --bd: #e2e8f0; --tx: #0f172a; --mut: #64748b; --soft: #f8fafc; --row: #f1f5f9;
           background: var(--bg); color: var(--tx); border: 1px solid var(--bd); border-radius: 14px; padding: 14px 16px;
           font-size: 12.5px; display: flex; flex-direction: column; gap: 12px; }
    .srp.dark { --bg: #0f172a; --bd: #1e293b; --tx: #e2e8f0; --mut: #94a3b8; --soft: #111c33; --row: #1e293b; }
    .srp.compact { padding: 10px 12px; gap: 8px; }
    .dim { color: var(--mut); font-weight: 500; }
    .small { font-size: 10.5px; }
    .nowrap { white-space: nowrap; }
    .srp-loading, .srp-note { color: var(--mut); font-size: 12.5px; }

    .srp-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .srp-title { display: inline-flex; align-items: center; gap: 6px; font-weight: 800; font-size: 13px; letter-spacing: 0.3px;
      mat-icon { font-size: 18px; width: 18px; height: 18px; color: #10b981; } }
    .reviewed { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; color: #4f46e5;
      mat-icon { font-size: 16px; width: 16px; height: 16px; } }
    .dark .reviewed { color: #a5b4fc; }

    .vbadge, .vmini { border-radius: 999px; font-weight: 800; white-space: nowrap; }
    .vbadge { padding: 4px 12px; font-size: 12px; }
    .vmini { padding: 1px 8px; font-size: 10.5px; margin-left: 4px; }
    .v-qualified { background: #dcfce7; color: #166534; }
    .v-officer { background: #fef3c7; color: #92400e; }
    .v-disq { background: #fee2e2; color: #991b1b; }
    .v-under { background: #e2e8f0; color: #475569; }

    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; font-size: 10px; text-transform: uppercase; letter-spacing: 0.4px; color: var(--mut);
         font-weight: 700; padding: 6px 8px; border-bottom: 1px solid var(--bd); }
    td { padding: 6px 8px; border-bottom: 1px solid var(--row); vertical-align: middle; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .marks td:first-child { font-weight: 700; }
    .marks td.officer { color: #4f46e5; font-weight: 800; }
    .dark .marks td.officer { color: #a5b4fc; }
    .marks tr.changed td { background: rgba(79, 70, 229, 0.06); }
    .marks tr.total td { font-weight: 800; border-top: 1px solid var(--bd); }

    .form { display: flex; flex-direction: column; gap: 10px; border-top: 1px dashed var(--bd); padding-top: 12px; }
    .srp-block { display: flex; align-items: flex-start; gap: 8px; margin: 10px 0; padding: 9px 12px; border-radius: 10px;
      background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; font-size: 12.5px; line-height: 1.45;
      mat-icon { font-size: 18px; width: 18px; height: 18px; flex-shrink: 0; } }
    .actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .act { display: inline-flex; align-items: center; gap: 6px; border-radius: 10px; padding: 7px 12px; font: inherit;
           font-weight: 800; cursor: pointer; border: 1px solid var(--bd); background: var(--soft); color: var(--tx);
      mat-icon { font-size: 17px; width: 17px; height: 17px; } }
    .act.approve.on { background: #dcfce7; color: #166534; border-color: #16a34a; }
    .act.adjust.on { background: #e0e7ff; color: #3730a3; border-color: #4f46e5; }
    .act.reject.on { background: #fee2e2; color: #991b1b; border-color: #dc2626; }
    .act.reset.on { background: #f1f5f9; color: #334155; border-color: #64748b; }
    .fields { display: flex; gap: 14px; flex-wrap: wrap; }
    .field { display: flex; flex-direction: column; gap: 4px; min-width: 220px; flex: 1;
      > span { font-weight: 700; font-size: 12px; }
      small { color: var(--mut); font-size: 11px; }
      input, textarea { font: inherit; padding: 7px 10px; border-radius: 8px; border: 1px solid var(--bd);
                        background: var(--soft); color: var(--tx); }
      input:focus, textarea:focus { outline: 2px solid #10b981; outline-offset: 0; } }
    .remarks { width: 100%; }
    .req { color: #dc2626; }
    .pts-row { display: flex; gap: 6px; align-items: center;
      input { width: 80px; }
      .quick { font: inherit; font-weight: 700; border: 1px solid var(--bd); background: var(--soft); color: var(--tx);
               border-radius: 8px; padding: 5px 9px; cursor: pointer; }
      .quick.on { border-color: #4f46e5; color: #4f46e5; } }
    .preview { font-size: 12.5px; color: var(--mut); b { color: var(--tx); font-size: 14px; } }
    .save-row { display: flex; justify-content: flex-end; gap: 8px; }
    .save { background: #059669; color: #fff; }
    .save[disabled] { opacity: 0.5; }

    .history { display: flex; flex-direction: column; gap: 6px; }
    .hist-toggle { align-self: flex-start; display: inline-flex; align-items: center; gap: 6px; font: inherit; font-weight: 800;
                   background: transparent; border: none; color: var(--tx); cursor: pointer; padding: 2px 0;
      mat-icon { font-size: 18px; width: 18px; height: 18px; color: #4f46e5; }
      .chev { color: var(--mut); } }
    .hist-scroll { overflow-x: auto; border: 1px solid var(--bd); border-radius: 10px; }
    .hist { min-width: 760px; font-size: 12px;
      th { background: var(--soft); }
      .old { color: var(--mut); text-decoration: line-through; }
      .arrow { font-size: 14px; width: 14px; height: 14px; vertical-align: middle; color: var(--mut); margin: 0 2px; }
      .remarks-cell { max-width: 320px; white-space: pre-wrap; } }
    .abadge { border-radius: 6px; padding: 2px 8px; font-size: 10.5px; font-weight: 800; white-space: nowrap; }
    .a-APPROVE { background: #dcfce7; color: #166534; }
    .a-REJECT { background: #fee2e2; color: #991b1b; }
    .a-ADJUST { background: #e0e7ff; color: #3730a3; }
    .a-RESET { background: #f1f5f9; color: #334155; }
  `]
})
export class SubsidyReviewPanelComponent implements OnChanges {
  @Input({ required: true }) bookingId!: number;
  @Input() mode: 'full' | 'history' = 'full';
  @Input() theme: 'dark' | 'light' = 'light';
  /** Open the history table at once (cards). */
  @Input() historyOpenInitially = false;
  /** Fires with the new score after a save, so the page can update its badge. */
  @Output() saved = new EventEmitter<SubsidyScore | null>();

  private api = inject(SubsidyEligibilityService);
  private snack = inject(MatSnackBar);

  data = signal<SubsidyReviewData | null>(null);
  loading = signal(false);
  saving = signal(false);
  historyOpen = signal(false);

  action: Action | null = null;
  trackerPoints: number | null = null;
  acresInput: number | null = null;
  remarks = '';

  ngOnChanges(ch: SimpleChanges) {
    if (ch['bookingId'] && this.bookingId) this.load();
    if (ch['historyOpenInitially']) this.historyOpen.set(this.historyOpenInitially);
  }

  load() {
    this.loading.set(true);
    this.api.getReview(this.bookingId).subscribe({
      next: d => { this.data.set(d); this.loading.set(false); },
      error: () => { this.loading.set(false); this.snack.open('Could not load the review.', 'Dismiss', { duration: 4000 }); }
    });
  }

  pick(a: Action) {
    this.action = this.action === a ? null : a;
    const s = this.data()?.score;
    // start from what the officer set last time, so a change of mind edits it
    this.trackerPoints = s?.reviewAction && s.trackerPoints !== s.autoTrackerPoints ? s.trackerPoints : null;
    this.acresInput = s?.reviewAction && s.eligibleAcres !== s.autoEligibleAcres ? s.eligibleAcres : null;
  }

  cancel() {
    this.action = null;
    this.trackerPoints = null;
    this.acresInput = null;
    this.remarks = '';
  }

  save() {
    if (!this.action) return;
    const body: SubsidyReviewRequest = {
      action: this.action,
      trackerPoints: this.action === 'RESET' || this.trackerPoints === null || (this.trackerPoints as any) === '' ? null : Number(this.trackerPoints),
      acres: this.action === 'RESET' || this.acresInput === null || (this.acresInput as any) === '' ? null : Number(this.acresInput),
      remarks: this.remarks.trim()
    };
    this.saving.set(true);
    this.api.saveReview(this.bookingId, body).subscribe({
      next: d => {
        this.data.set(d);
        this.saving.set(false);
        this.cancel();
        this.historyOpen.set(true);
        this.saved.emit(d.score);
        this.snack.open('Review saved.', 'OK', { duration: 3000 });
      },
      error: err => {
        this.saving.set(false);
        this.snack.open(err?.error?.message || 'Could not save the review.', 'Dismiss', { duration: 5000 });
      }
    });
  }

  // ---------------------------------------------------------------- preview of the new verdict

  previewScore(s: SubsidyScore): number {
    const tracker = this.trackerPoints !== null && (this.trackerPoints as any) !== '' ? Number(this.trackerPoints) : (s.autoTrackerPoints ?? 0);
    return tracker + (s.startPhotoPoints ?? 0) + (s.endPhotoPoints ?? 0) + (s.timePoints ?? 0) + (s.farmerPoints ?? 0);
  }

  previewVerdict(s: SubsidyScore): string {
    if (this.action === 'APPROVE') return 'QUALIFIED';
    if (this.action === 'REJECT') return 'DISQUALIFIED';
    const score = this.previewScore(s);
    return score >= s.rules.qualifiedMin ? 'QUALIFIED' : score >= s.rules.reviewMin ? 'DISTRICT_OFFICER_APPROVAL' : 'DISQUALIFIED';
  }

  // ---------------------------------------------------------------- display helpers

  changedTracker(s: SubsidyScore): boolean {
    return !!s.reviewAction && s.trackerPoints !== s.autoTrackerPoints;
  }

  changedAcres(s: SubsidyScore): boolean {
    return !!s.reviewAction && s.eligibleAcres !== s.autoEligibleAcres;
  }

  change(before: number | null, after: number | null, action: string): string {
    if (action === 'RESET') return 'system';
    if (after == null) return before == null ? '—' : `${before} (kept)`;
    return `${before ?? '—'} → ${after}`;
  }

  changeAcres(before: number | null, after: number | null, action: string): string {
    if (action === 'RESET') return 'system';
    const f = (v: number | null) => v == null ? '—' : (Math.round(v * 100) / 100).toString();
    if (after == null) return before == null ? '—' : `${f(before)} (kept)`;
    return `${f(before)} → ${f(after)}`;
  }

  trackerShort(s: SubsidyScore): string {
    const ac = s.trackerAcres != null ? ` ${s.trackerAcres.toFixed(2)} ac` : '';
    switch (s.trackerPattern) {
      case 'VERIFIED': return 'Verified' + ac;
      case 'PROBABLE': return 'Probable' + ac;
      case 'ENGINE_HOURS': return 'Engine hours (GPS had no fix), DO to verify' + ac;
      case 'GNSS_STRONG': return 'GNSS strong' + ac;
      case 'GNSS_POSSIBLE': return 'GNSS possible' + ac;
      case 'GNSS_WEAK': return 'GNSS weak' + ac;
      case 'GNSS_SHORT_TIMER': return 'GNSS · timer under 45 min';
      case 'GNSS_NO_FIELD_PATTERN': return 'GNSS · no field pattern';
      case 'GNSS_OUTSIDE_BOOKING_TIME': return 'GNSS · outside booking time';
      case 'GNSS_NO_PHONE_TRACK': return 'GNSS · no track';
      case 'NONE': return 'No field work';
      default: return 'Pending';
    }
  }

  timeShort(s: SubsidyScore): string {
    const m = (v: number | null) => {
      if (v == null) return '—';
      const h = Math.floor(v / 60), r = v % 60;
      return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`;
    };
    if (s.workMinutes == null) return 'No stop time';
    return s.neededMinutes == null ? m(s.workMinutes) : `${m(s.workMinutes)} (need ${m(s.neededMinutes)})`;
  }

  pts(v: number | null | undefined): string {
    return v == null ? '—' : String(v);
  }

  acres(v: number | null | undefined): string {
    return v == null ? '—' : `${(Math.round(v * 100) / 100)} ac`;
  }

  actionLabel(a: string | null): string {
    switch (a) {
      case 'APPROVE': return 'Approved';
      case 'REJECT': return 'Rejected';
      case 'ADJUST': return 'Marks adjusted';
      case 'RESET': return 'Reset to system';
      default: return a || '';
    }
  }

  vLabel(v: string | null | undefined): string {
    switch (v) {
      case 'QUALIFIED': return 'Qualified for Subsidy';
      case 'DISTRICT_OFFICER_APPROVAL': return 'Needs DO Approval';
      case 'DISQUALIFIED': return 'Disqualified';
      default: return 'Under Calculation';
    }
  }

  vShort(v: string | null | undefined): string {
    switch (v) {
      case 'QUALIFIED': return 'Qualified';
      case 'DISTRICT_OFFICER_APPROVAL': return 'DO';
      case 'DISQUALIFIED': return 'Disq.';
      case null: case undefined: return '';
      default: return 'Under Calc.';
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
}
