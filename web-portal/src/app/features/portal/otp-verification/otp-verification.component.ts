import { AfterViewInit, Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { OtpLookupDialogComponent } from './otp-lookup-dialog.component';

/**
 * /portal/machines/otp-verification: opens the OTP lookup dialog as soon as the page is shown;
 * the button reopens it after it is closed.
 */
@Component({
  selector: 'app-otp-verification',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <div class="otp-page">
      <div class="card">
        <div class="icon"><mat-icon>sms</mat-icon></div>
        <div class="text">
          <h1>OTP Verification</h1>
          <p>Look up the last OTP sent to a farmer's or service provider's mobile number.</p>
        </div>
        <button mat-flat-button color="primary" (click)="openLookup()">
          <mat-icon>search</mat-icon> Look up OTP
        </button>
      </div>
    </div>
  `,
  styles: [`
    .otp-page { padding: 24px 16px; }
    .card { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; max-width: 960px; padding: 20px 22px;
            background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; }
    .icon { width: 48px; height: 48px; border-radius: 14px; background: #ecfdf5; color: #059669;
            display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .text { flex: 1; min-width: 220px; }
    .text h1 { margin: 0; font-size: 20px; font-weight: 800; color: #0f172a; }
    .text p { margin: 4px 0 0; font-size: 14px; color: #64748b; }
    button { border-radius: 10px; }
  `]
})
export class OtpVerificationComponent implements AfterViewInit {
  private dialog = inject(MatDialog);

  ngAfterViewInit() {
    // Opened after the first render so the dialog does not change state during change detection.
    setTimeout(() => this.openLookup());
  }

  openLookup() {
    if (this.dialog.openDialogs.some(d => d.componentInstance instanceof OtpLookupDialogComponent)) return;
    this.dialog.open(OtpLookupDialogComponent, { autoFocus: 'first-tabbable', maxWidth: 'calc(100vw - 32px)' });
  }
}
