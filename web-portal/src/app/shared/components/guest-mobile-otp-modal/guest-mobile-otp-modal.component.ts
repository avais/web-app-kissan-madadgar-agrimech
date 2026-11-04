import { Component, inject, signal, ElementRef, ViewChild, AfterViewInit, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { AuthService } from '../../../core/services/auth.service';

@Component({
  selector: 'app-guest-mobile-otp-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule
  ],
  template: `
    <div class="guest-modal-wrapper" dir="rtl">
      <!-- Modal Header -->
      <div class="modal-header">
        <div class="header-brand">
          <div class="brand-icon">
            <mat-icon>agriculture</mat-icon>
          </div>
          <div class="brand-text">
            <h3>پنجاب کلین ائیر پروگرام</h3>
            <span class="sub-text">بکنگ لاگ ان / او ٹی پی تصدیق</span>
          </div>
        </div>
        <button class="close-btn" (click)="close()">
          <mat-icon>close</mat-icon>
        </button>
      </div>

      <!-- Step 1: Mobile Number & Captcha Input -->
      <div class="modal-body" *ngIf="currentStep() === 1">
        <div class="instruction-box">
          <mat-icon class="info-icon">phonelink_ring</mat-icon>
          <div class="text-content">
            <h4>مشین بک کرنے کے لیے اپنا موبائل نمبر فراہم کریں</h4>
            <p>ہم آپ کے موبائل نمبر پر ایک بار کا پاس ورڈ (OTP) بھیجیں گے۔</p>
          </div>
        </div>

        <!-- Phone Input -->
        <div class="form-group">
          <label class="input-label">
            <span>موبائل نمبر</span>
            <span class="req-star">*</span>
          </label>
          <div class="phone-input-wrapper" [class.has-error]="phoneTouched() && !isPhoneValid()">
            <div class="country-prefix">
              <span class="flag">🇵🇰</span>
              <span class="code">+92</span>
            </div>
            <input 
              type="tel" 
              class="custom-phone-input" 
              [(ngModel)]="phone" 
              (ngModelChange)="onPhoneChange($event)"
              placeholder="03001234567"
              maxlength="11"
              dir="ltr"
              inputmode="numeric"
            >
          </div>
          <span class="field-hint" *ngIf="phoneTouched() && !isPhoneValid()">
            برائے مہربانی 11 ہندسوں پر مشتمل درست موبائل نمبر درج کریں (مثلاً 03001234567)
          </span>
        </div>

        <!-- CAPTCHA Section -->
        <div class="form-group captcha-group">
          <label class="input-label">
            <span>کیپچا کوڈ کی تصدیق کریں</span>
            <span class="req-star">*</span>
          </label>
          
          <div class="captcha-box-container">
            <canvas #captchaCanvas width="190" height="52" class="captcha-canvas"></canvas>
            
            <div class="captcha-actions">
              <button type="button" class="captcha-action-btn" (click)="generateCaptcha()" title="نیا کوڈ حاصل کریں">
                <mat-icon>refresh</mat-icon>
              </button>
              <button type="button" class="captcha-action-btn" (click)="speakCaptcha()" title="کوشش سنیں">
                <mat-icon>volume_up</mat-icon>
              </button>
            </div>
          </div>

          <div class="captcha-input-wrapper" [class.has-error]="captchaTouched() && !userCaptchaInput">
            <input 
              type="text" 
              class="custom-captcha-input" 
              [(ngModel)]="userCaptchaInput" 
              placeholder="اوپر دکھایا گیا کیپچا کوڈ درج کریں"
              maxlength="6"
              (keyup.enter)="onSendOtp()"
            >
          </div>
        </div>

        <!-- Error Message Banner -->
        <div class="error-banner" *ngIf="errorMessage()">
          <mat-icon>error_outline</mat-icon>
          <span>{{ errorMessage() }}</span>
        </div>

        <!-- Action Button -->
        <button 
          mat-flat-button 
          color="primary" 
          class="submit-action-btn" 
          [disabled]="isSendingOtp() || !phone || !userCaptchaInput" 
          (click)="onSendOtp()"
        >
          <mat-spinner diameter="22" *ngIf="isSendingOtp()"></mat-spinner>
          <span *ngIf="!isSendingOtp()">
            او ٹی پی حاصل کریں
            <mat-icon class="btn-icon">arrow_back</mat-icon>
          </span>
        </button>
      </div>

      <!-- Step 2: OTP Verification Input -->
      <div class="modal-body" *ngIf="currentStep() === 2">
        <div class="instruction-box success-accent">
          <mat-icon class="info-icon green">mark_email_read</mat-icon>
          <div class="text-content">
            <h4>او ٹی پی تصدیقی کوڈ درج کریں</h4>
            <p>کوڈ درج ذیل نمبر پر بھیجا گیا ہے: <strong dir="ltr">{{ formattedPhoneDisplay() }}</strong></p>
            <button class="edit-phone-link" (click)="goToStep1()">
              <mat-icon>edit</mat-icon>
              <span>نمبر تبدیل کریں</span>
            </button>
          </div>
        </div>

        <!-- OTP Input -->
        <div class="form-group">
          <label class="input-label center-text">
            <span>4 ہندسوں کا او ٹی پی کوڈ</span>
            <span class="req-star">*</span>
          </label>

          <div class="otp-boxes-wrapper" dir="ltr">
            <input 
              type="tel" 
              class="otp-digit-input" 
              [(ngModel)]="otpDigits[0]" 
              (keyup)="onOtpDigitKeyUp($event, 0)" 
              id="otp-digit-0" 
              maxlength="1"
              inputmode="numeric"
            >
            <input 
              type="tel" 
              class="otp-digit-input" 
              [(ngModel)]="otpDigits[1]" 
              (keyup)="onOtpDigitKeyUp($event, 1)" 
              id="otp-digit-1" 
              maxlength="1"
              inputmode="numeric"
            >
            <input 
              type="tel" 
              class="otp-digit-input" 
              [(ngModel)]="otpDigits[2]" 
              (keyup)="onOtpDigitKeyUp($event, 2)" 
              id="otp-digit-2" 
              maxlength="1"
              inputmode="numeric"
            >
            <input 
              type="tel" 
              class="otp-digit-input" 
              [(ngModel)]="otpDigits[3]" 
              (keyup)="onOtpDigitKeyUp($event, 3)" 
              id="otp-digit-3" 
              maxlength="1"
              inputmode="numeric"
            >
          </div>
        </div>

        <!-- Resend Timer -->
        <div class="resend-row">
          <span *ngIf="resendTimer() > 0" class="timer-text">
            دوبارہ کوڈ منگوائیں: <strong>00:{{ resendTimer() < 10 ? '0' + resendTimer() : resendTimer() }}</strong>
          </span>
          <button 
            *ngIf="resendTimer() === 0" 
            class="resend-btn" 
            (click)="onResendOtp()" 
            [disabled]="isSendingOtp()"
          >
            <mat-icon>replay</mat-icon>
            <span>دوبارہ او ٹی پی بھیجیں</span>
          </button>
        </div>

        <!-- Error Banner -->
        <div class="error-banner" *ngIf="errorMessage()">
          <mat-icon>error_outline</mat-icon>
          <span>{{ errorMessage() }}</span>
        </div>

        <!-- Submit Button -->
        <button 
          mat-flat-button 
          color="primary" 
          class="submit-action-btn" 
          [disabled]="isVerifyingOtp() || getEnteredOtp().length < 4" 
          (click)="onVerifyOtp()"
        >
          <mat-spinner diameter="22" *ngIf="isVerifyingOtp()"></mat-spinner>
          <span *ngIf="!isVerifyingOtp()">
            تصدیق کریں اور بکنگ جاری رکھیں
            <mat-icon class="btn-icon">check_circle</mat-icon>
          </span>
        </button>
      </div>
    </div>
  `,
  styles: [`
    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;600;700;800&display=swap');

    .guest-modal-wrapper {
      font-family: 'Noto Sans Arabic', sans-serif;
      padding: 0;
      background: #ffffff;
      border-radius: 16px;
      overflow: hidden;
      direction: rtl;
      color: #1a202c;
    }

    .modal-header {
      background: linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%);
      color: white;
      padding: 20px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }

    .header-brand {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .brand-icon {
      width: 44px;
      height: 44px;
      background: rgba(255, 255, 255, 0.18);
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      backdrop-filter: blur(4px);
      mat-icon { font-size: 26px; width: 26px; height: 26px; color: #ffffff; }
    }

    .brand-text {
      h3 { margin: 0; font-size: 17px; font-weight: 700; color: #ffffff; }
      .sub-text { font-size: 13px; opacity: 0.9; font-weight: 400; }
    }

    .close-btn {
      background: rgba(255, 255, 255, 0.15);
      border: none;
      color: white;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.2s ease;
      &:hover { background: rgba(255, 255, 255, 0.3); }
      mat-icon { font-size: 20px; width: 20px; height: 20px; }
    }

    .modal-body {
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .instruction-box {
      background: #f1f8e9;
      border: 1px solid #c8e6c9;
      border-radius: 12px;
      padding: 16px;
      display: flex;
      gap: 14px;
      align-items: flex-start;

      &.success-accent {
        background: #e8f5e9;
        border-color: #a5d6a7;
      }

      .info-icon {
        color: #2e7d32;
        font-size: 24px;
        width: 24px;
        height: 24px;
        margin-top: 2px;
        &.green { color: #1b5e20; }
      }

      .text-content {
        flex: 1;
        h4 { margin: 0 0 4px; font-size: 15px; font-weight: 700; color: #1b5e20; }
        p { margin: 0; font-size: 13px; color: #37474f; line-height: 1.5; }
      }
    }

    .edit-phone-link {
      background: none;
      border: none;
      color: #2e7d32;
      font-weight: 700;
      font-size: 13px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      cursor: pointer;
      margin-top: 8px;
      padding: 0;
      font-family: inherit;
      &:hover { text-decoration: underline; }
      mat-icon { font-size: 16px; width: 16px; height: 16px; }
    }

    .form-group {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .input-label {
      font-size: 14px;
      font-weight: 700;
      color: #2d3748;
      display: flex;
      gap: 4px;
      &.center-text { justify-content: center; }
      .req-star { color: #e53e3e; }
    }

    .phone-input-wrapper {
      display: flex;
      align-items: center;
      border: 2px solid #e2e8f0;
      border-radius: 12px;
      overflow: hidden;
      transition: all 0.2s ease;
      background: #f8fafc;

      &:focus-within {
        border-color: #2e7d32;
        box-shadow: 0 0 0 3px rgba(46, 125, 50, 0.15);
        background: #ffffff;
      }

      &.has-error {
        border-color: #e53e3e;
      }
    }

    .country-prefix {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 0 14px;
      background: #edf2f7;
      border-left: 1px solid #cbd5e0;
      height: 48px;
      font-weight: 700;
      color: #2d3748;
      font-size: 14px;
    }

    .custom-phone-input {
      flex: 1;
      height: 48px;
      border: none;
      outline: none;
      padding: 0 16px;
      font-size: 16px;
      font-weight: 600;
      letter-spacing: 1px;
      color: #1a202c;
      background: transparent;
      font-family: inherit;
    }

    .field-hint {
      font-size: 12px;
      color: #e53e3e;
      font-weight: 600;
    }

    /* Captcha Section */
    .captcha-group {
      background: #fafafa;
      padding: 16px;
      border-radius: 12px;
      border: 1px dashed #cbd5e0;
    }

    .captcha-box-container {
      display: flex;
      align-items: center;
      gap: 12px;
      justify-content: space-between;
    }

    .captcha-canvas {
      border: 1px solid #c8e6c9;
      border-radius: 8px;
      background: #ffffff;
      box-shadow: inset 0 1px 3px rgba(0,0,0,0.05);
    }

    .captcha-actions {
      display: flex;
      gap: 6px;
    }

    .captcha-action-btn {
      width: 40px;
      height: 40px;
      border-radius: 8px;
      border: 1px solid #cbd5e0;
      background: #ffffff;
      color: #2e7d32;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.2s ease;
      &:hover { background: #e8f5e9; border-color: #2e7d32; }
      mat-icon { font-size: 20px; width: 20px; height: 20px; }
    }

    .captcha-input-wrapper {
      margin-top: 10px;
      .custom-captcha-input {
        width: 100%;
        height: 44px;
        border: 2px solid #e2e8f0;
        border-radius: 8px;
        padding: 0 14px;
        font-size: 15px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 2px;
        outline: none;
        box-sizing: border-box;
        transition: all 0.2s ease;
        font-family: inherit;
        &:focus { border-color: #2e7d32; box-shadow: 0 0 0 3px rgba(46, 125, 50, 0.12); }
      }
      &.has-error .custom-captcha-input { border-color: #e53e3e; }
    }

    /* OTP Inputs */
    .otp-boxes-wrapper {
      display: flex;
      gap: 12px;
      justify-content: center;
      margin-top: 8px;
    }

    .otp-digit-input {
      width: 52px;
      height: 58px;
      border: 2px solid #cbd5e0;
      border-radius: 12px;
      text-align: center;
      font-size: 24px;
      font-weight: 800;
      color: #1b5e20;
      outline: none;
      transition: all 0.2s ease;
      background: #f8fafc;

      &:focus {
        border-color: #2e7d32;
        box-shadow: 0 0 0 3px rgba(46, 125, 50, 0.2);
        background: #ffffff;
      }
    }

    .resend-row {
      display: flex;
      justify-content: center;
      align-items: center;
      min-height: 32px;
    }

    .timer-text {
      font-size: 13px;
      color: #718096;
      strong { color: #2e7d32; font-weight: 700; }
    }

    .resend-btn {
      background: none;
      border: none;
      color: #2e7d32;
      font-weight: 700;
      font-size: 14px;
      display: flex;
      align-items: center;
      gap: 6px;
      cursor: pointer;
      font-family: inherit;
      &:hover { text-decoration: underline; }
      mat-icon { font-size: 18px; width: 18px; height: 18px; }
    }

    .error-banner {
      background: #fff5f5;
      border: 1px solid #feb2b2;
      border-radius: 10px;
      padding: 12px 14px;
      color: #c53030;
      font-size: 13px;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 8px;
      mat-icon { font-size: 20px; width: 20px; height: 20px; flex-shrink: 0; }
    }

    .submit-action-btn {
      height: 52px;
      border-radius: 12px;
      background: #2e7d32 !important;
      color: white !important;
      font-size: 16px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      margin-top: 8px;
      width: 100%;
      font-family: inherit;

      .btn-icon { font-size: 20px; width: 20px; height: 20px; }

      &:disabled {
        background: #a0aec0 !important;
        color: #edf2f7 !important;
        cursor: not-allowed;
      }
    }
  `]
})
export class GuestMobileOtpModalComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('captchaCanvas') captchaCanvas!: ElementRef<HTMLCanvasElement>;

  private authService = inject(AuthService);
  private dialogRef = inject(MatDialogRef<GuestMobileOtpModalComponent>);
  public data = inject(MAT_DIALOG_DATA, { optional: true });

  currentStep = signal<1 | 2>(1);
  phone = '';
  phoneTouched = signal(false);
  
  userCaptchaInput = '';
  captchaTouched = signal(false);
  captchaCode = signal('');

  otpDigits = ['', '', '', ''];
  
  isSendingOtp = signal(false);
  isVerifyingOtp = signal(false);
  errorMessage = signal('');

  resendTimer = signal(60);
  private timerInterval: any = null;

  ngOnInit() {}

  ngAfterViewInit() {
    setTimeout(() => this.generateCaptcha(), 150);
  }

  ngOnDestroy() {
    this.clearTimer();
  }

  close() {
    this.dialogRef.close();
  }

  onPhoneChange(val: string) {
    this.phoneTouched.set(true);
    this.errorMessage.set('');
  }

  isPhoneValid(): boolean {
    if (!this.phone) return false;
    const clean = this.phone.replace(/\D/g, '');
    return clean.length >= 10 && clean.length <= 11;
  }

  formattedPhoneDisplay(): string {
    const clean = this.phone.replace(/\D/g, '');
    if (clean.length === 11 && clean.startsWith('0')) {
      return clean.substring(0, 4) + '-' + clean.substring(4);
    }
    return this.phone;
  }

  generateCaptcha() {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    this.captchaCode.set(code);
    this.drawCaptcha(code);
  }

  private drawCaptcha(code: string) {
    if (!this.captchaCanvas) return;
    const canvas = this.captchaCanvas.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // 1. Background Gradient
    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#f1f8e9');
    grad.addColorStop(1, '#e8f5e9');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 2. Background Noise Dots
    for (let i = 0; i < 30; i++) {
      ctx.fillStyle = `rgba(46, 125, 50, ${Math.random() * 0.25})`;
      ctx.beginPath();
      ctx.arc(Math.random() * canvas.width, Math.random() * canvas.height, Math.random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Random Curved Noise Lines
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = `rgba(27, 94, 32, ${0.2 + Math.random() * 0.3})`;
      ctx.lineWidth = 1 + Math.random() * 2;
      ctx.beginPath();
      ctx.moveTo(Math.random() * canvas.width, Math.random() * canvas.height);
      ctx.bezierCurveTo(
        Math.random() * canvas.width, Math.random() * canvas.height,
        Math.random() * canvas.width, Math.random() * canvas.height,
        Math.random() * canvas.width, Math.random() * canvas.height
      );
      ctx.stroke();
    }

    // 4. Render Characters
    const colors = ['#1b5e20', '#2e7d32', '#004d40', '#33691e', '#0d47a1'];
    const charSpacing = canvas.width / (code.length + 1);

    for (let i = 0; i < code.length; i++) {
      const char = code[i];
      ctx.save();

      const x = (i + 1) * charSpacing;
      const y = canvas.height / 2 + 6 + (Math.random() * 4 - 2);
      const angle = (Math.random() - 0.5) * 0.4; // -10 to +10 degrees

      ctx.translate(x, y);
      ctx.rotate(angle);

      ctx.font = `bold ${22 + Math.floor(Math.random() * 4)}px 'Noto Sans Arabic', 'Roboto', sans-serif`;
      ctx.fillStyle = colors[i % colors.length];
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.15)';
      ctx.shadowBlur = 2;

      ctx.fillText(char, 0, 0);
      ctx.restore();
    }
  }

  speakCaptcha() {
    if ('speechSynthesis' in window) {
      const codeSpoken = this.captchaCode().split('').join(' ');
      const msg = new SpeechSynthesisUtterance(codeSpoken);
      msg.rate = 0.8;
      window.speechSynthesis.speak(msg);
    }
  }

  onSendOtp() {
    this.phoneTouched.set(true);
    this.captchaTouched.set(true);
    this.errorMessage.set('');

    if (!this.isPhoneValid()) {
      this.errorMessage.set('برائے مہربانی درست 11 ہندسوں کا موبائل نمبر درج کریں۔');
      return;
    }

    if (!this.userCaptchaInput || this.userCaptchaInput.trim().toUpperCase() !== this.captchaCode().toUpperCase()) {
      this.errorMessage.set('کیپچا کوڈ غلط ہے۔ برائے مہربانی درست کوڈ درج کریں۔');
      this.generateCaptcha();
      this.userCaptchaInput = '';
      return;
    }

    this.isSendingOtp.set(true);
    this.authService.sendOtp(this.phone).subscribe({
      next: (res) => {
        this.isSendingOtp.set(false);
        this.currentStep.set(2);
        this.startResendTimer();
        setTimeout(() => document.getElementById('otp-digit-0')?.focus(), 200);
      },
      error: (err) => {
        this.isSendingOtp.set(false);
        this.errorMessage.set(err?.error?.message || 'او ٹی پی بھیجنے میں ناکامی۔ بعد میں دوبارہ کوشش کریں۔');
      }
    });
  }

  onOtpDigitKeyUp(event: any, index: number) {
    const val = event.target.value;
    if (event.key === 'Backspace' && !val && index > 0) {
      document.getElementById(`otp-digit-${index - 1}`)?.focus();
    } else if (val && index < 3) {
      document.getElementById(`otp-digit-${index + 1}`)?.focus();
    }
  }

  getEnteredOtp(): string {
    return this.otpDigits.join('');
  }

  onVerifyOtp() {
    const otp = this.getEnteredOtp();
    if (otp.length < 4) {
      this.errorMessage.set('برائے مہربانی 4 ہندسوں پر مشتمل پورا او ٹی پی کوڈ درج کریں۔');
      return;
    }

    this.errorMessage.set('');
    this.isVerifyingOtp.set(true);

    this.authService.verifyOtp(this.phone, otp).subscribe({
      next: (res) => {
        this.isVerifyingOtp.set(false);
        this.dialogRef.close({ success: true, machine: this.data?.machine });
      },
      error: (err) => {
        this.isVerifyingOtp.set(false);
        this.errorMessage.set(err?.error?.message || 'غلط او ٹی پی کوڈ۔ برائے مہربانی دوبارہ کوشش کریں۔');
      }
    });
  }

  onResendOtp() {
    this.errorMessage.set('');
    this.isSendingOtp.set(true);
    this.authService.sendOtp(this.phone).subscribe({
      next: () => {
        this.isSendingOtp.set(false);
        this.startResendTimer();
      },
      error: (err) => {
        this.isSendingOtp.set(false);
        this.errorMessage.set(err?.error?.message || 'او ٹی پی بھیجنے میں ناکامی۔');
      }
    });
  }

  goToStep1() {
    this.clearTimer();
    this.currentStep.set(1);
    this.userCaptchaInput = '';
    this.otpDigits = ['', '', '', ''];
    this.errorMessage.set('');
    setTimeout(() => this.generateCaptcha(), 100);
  }

  private startResendTimer() {
    this.clearTimer();
    this.resendTimer.set(60);
    this.timerInterval = setInterval(() => {
      if (this.resendTimer() > 0) {
        this.resendTimer.update(v => v - 1);
      } else {
        this.clearTimer();
      }
    }, 1000);
  }

  private clearTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }
}
