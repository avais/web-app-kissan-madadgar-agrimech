import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { OtpLookupResult, OtpVerificationService } from '../../../core/services/otp-verification.service';

/** Dialog: enter a mobile number (03XXXXXXXXX) and see the last OTP sent to it. */
@Component({
  selector: 'app-otp-lookup-dialog',
  standalone: true,
  imports: [CommonModule, FormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  template: `
    <div class="otp-dialog">
      <div class="head">
        <div class="head-icon"><mat-icon>sms</mat-icon></div>
        <div class="head-text">
          <h2>OTP Verification</h2>
          <p>Last OTP sent to a mobile number</p>
        </div>
        <button mat-icon-button class="close" (click)="close()" aria-label="Close"><mat-icon>close</mat-icon></button>
      </div>

      <form class="search" (ngSubmit)="lookup()">
        <label for="otp-phone">Mobile number</label>
        <div class="row">
          <input id="otp-phone" name="phone" type="tel" inputmode="numeric" autocomplete="off"
                 maxlength="24" placeholder="03XXXXXXXXX or +92 3XX XXXXXXX"
                 [ngModel]="phone()" (ngModelChange)="onPhoneChange($event)" />
          <button mat-flat-button color="primary" type="submit" [disabled]="loading()">
            <mat-icon *ngIf="!loading()">search</mat-icon>
            <mat-progress-spinner *ngIf="loading()" mode="indeterminate" diameter="18"></mat-progress-spinner>
            Fetch
          </button>
        </div>
        <span class="hint" [class.err]="!!formatError()">{{ formatError() || 'Format: 03XXXXXXXXX or WhatsApp style +92 3XX XXXXXXX' }}</span>
      </form>

      <div class="msg err" *ngIf="error()"><mat-icon>error_outline</mat-icon>{{ error() }}</div>

      <ng-container *ngIf="result() as r">
        <div class="result empty" *ngIf="!r.found">
          <mat-icon>info</mat-icon>
          <div>No OTP has been sent to <strong>{{ r.phone }}</strong>.</div>
        </div>

        <div class="result verified" *ngIf="r.found && r.verified">
          <mat-icon>verified</mat-icon>
          <div>
            <div class="title">Last OTP is already verified</div>
            <div class="meta">Sent {{ r.sentAt | date:'medium' }} to {{ r.phone }}. No pending OTP.</div>
          </div>
        </div>

        <div class="result pending" *ngIf="r.found && !r.verified">
          <div class="code-label">Last OTP (not verified)</div>
          <div class="code-row">
            <span class="code mono">{{ r.code }}</span>
            <button mat-stroked-button type="button" (click)="copy(r.code)" [disabled]="!r.code">
              <mat-icon>{{ copied() ? 'check' : 'content_copy' }}</mat-icon>{{ copied() ? 'Copied' : 'Copy' }}
            </button>
          </div>
          <div class="grid">
            <span class="k">Mobile</span><span class="v">{{ r.phone }}</span>
            <span class="k">Sent</span><span class="v">{{ r.sentAt ? (r.sentAt | date:'medium') : 'N/A' }}</span>
            <span class="k">Expires</span>
            <span class="v">
              {{ r.expiryTime ? (r.expiryTime | date:'medium') : 'N/A' }}
              <span class="badge" [class.bad]="r.expired" [class.good]="!r.expired">{{ r.expired ? 'Expired' : 'Valid' }}</span>
            </span>
            <span class="k">Type</span><span class="v">{{ r.type || 'N/A' }}</span>
          </div>
        </div>
      </ng-container>
    </div>
  `,
  styles: [`
    .otp-dialog { padding: 20px 22px 22px; width: min(440px, calc(100vw - 32px)); box-sizing: border-box; font-family: inherit; }
    .head { display: flex; align-items: center; gap: 12px; margin-bottom: 18px; }
    .head-icon { width: 42px; height: 42px; border-radius: 12px; background: #ecfdf5; color: #059669;
                 display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .head-text { flex: 1; min-width: 0; }
    .head-text h2 { margin: 0; font-size: 18px; font-weight: 800; color: #0f172a; }
    .head-text p { margin: 2px 0 0; font-size: 13px; color: #64748b; }
    .close { color: #64748b; }
    .search label { display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 6px; }
    .search .row { display: flex; gap: 8px; }
    .search input { flex: 1; min-width: 0; height: 44px; padding: 0 12px; border: 1.5px solid #cbd5e1; border-radius: 10px;
                    font-size: 16px; letter-spacing: 0.5px; outline: none; color: #0f172a; background: #fff; }
    .search input:focus { border-color: #059669; }
    .search button { height: 44px; border-radius: 10px; display: inline-flex; align-items: center; gap: 6px; }
    .search mat-progress-spinner { display: inline-block; }
    .hint { display: block; margin-top: 6px; font-size: 12px; color: #94a3b8; }
    .hint.err { color: #dc2626; }
    .msg { display: flex; align-items: center; gap: 8px; margin-top: 14px; padding: 10px 12px; border-radius: 10px; font-size: 13px; }
    .msg.err { background: #fef2f2; color: #b91c1c; }
    .result { margin-top: 16px; padding: 14px 16px; border-radius: 12px; font-size: 14px; color: #0f172a; }
    .result.empty, .result.verified { display: flex; gap: 10px; align-items: flex-start; }
    .result.empty { background: #f8fafc; border: 1px solid #e2e8f0; }
    .result.empty mat-icon { color: #64748b; }
    .result.verified { background: #f0fdf4; border: 1px solid #bbf7d0; }
    .result.verified mat-icon { color: #16a34a; }
    .result .title { font-weight: 700; }
    .result .meta { font-size: 13px; color: #475569; margin-top: 2px; }
    .result.pending { background: #fffbeb; border: 1px solid #fde68a; }
    .code-label { font-size: 12px; font-weight: 700; color: #92400e; text-transform: uppercase; letter-spacing: 0.5px; }
    .code-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 6px 0 12px; }
    .code { font-size: 32px; font-weight: 800; letter-spacing: 6px; color: #0f172a; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
    .grid { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; font-size: 13px; }
    .grid .k { color: #64748b; font-weight: 600; }
    .grid .v { color: #0f172a; font-weight: 600; word-break: break-word; }
    .badge { display: inline-block; margin-left: 6px; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    .badge.good { background: #dcfce7; color: #166534; }
    .badge.bad { background: #fee2e2; color: #991b1b; }
  `]
})
export class OtpLookupDialogComponent {
  private dialogRef = inject(MatDialogRef<OtpLookupDialogComponent>);
  private otpService = inject(OtpVerificationService);

  phone = signal('');
  loading = signal(false);
  formatError = signal<string | null>(null);
  error = signal<string | null>(null);
  result = signal<OtpLookupResult | null>(null);
  copied = signal(false);

  onPhoneChange(value: string) {
    this.phone.set(value ?? '');
    this.formatError.set(null);
  }

  /** Any usual way of writing a Pakistani mobile -> 03XXXXXXXXX; null if it is not one. */
  static toLocalMobile(input: string): string | null {
    let d = (input || '').replace(/[^0-9]/g, '');
    if (d.length === 14 && d.startsWith('0092')) d = '0' + d.substring(4);       // 0092 3XX XXXXXXX
    else if (d.length === 12 && d.startsWith('92')) d = '0' + d.substring(2);   // +92 3XX XXXXXXX (WhatsApp)
    else if (d.length === 10 && d.startsWith('3')) d = '0' + d;                 // 3XX XXXXXXX
    return /^03\d{9}$/.test(d) ? d : null;
  }

  lookup() {
    const digits = OtpLookupDialogComponent.toLocalMobile(this.phone());
    if (!digits) {
      this.formatError.set('Enter a mobile number as 03XXXXXXXXX or +92 3XX XXXXXXX.');
      return;
    }
    this.formatError.set(null);
    this.error.set(null);
    this.result.set(null);
    this.copied.set(false);
    this.loading.set(true);
    this.otpService.lastOtp(digits).subscribe({
      next: (r) => {
        this.loading.set(false);
        this.result.set(r);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.status === 403
          ? 'You do not have access to OTP verification.'
          : (err?.error?.message || 'Could not fetch the OTP. Please try again.'));
      }
    });
  }

  copy(code: string | null | undefined) {
    if (!code || !navigator.clipboard) return;
    navigator.clipboard.writeText(code).then(() => this.copied.set(true)).catch(() => { });
  }

  close() {
    this.dialogRef.close();
  }
}
