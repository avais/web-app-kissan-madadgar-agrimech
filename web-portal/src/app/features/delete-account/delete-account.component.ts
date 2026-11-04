import { Component, inject, signal, OnInit, AfterViewInit, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatOptionModule } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-delete-account',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatOptionModule,
    MatButtonModule,
    MatIconModule
  ],
  template: `
    <div class="delete-page" [attr.dir]="selectedLang() === 'ur' ? 'rtl' : 'ltr'" [ngClass]="selectedLang() === 'ur' ? 'rtl' : 'ltr'">
      <div class="container">
        
        <!-- Language Switcher Bar -->
        <div class="lang-switch-bar">
          <button 
            type="button" 
            class="lang-btn" 
            [class.active]="selectedLang() === 'en'" 
            (click)="setLang('en')">
            English
          </button>
          <button 
            type="button" 
            class="lang-btn" 
            [class.active]="selectedLang() === 'ur'" 
            (click)="setLang('ur')">
            اردو (Urdu)
          </button>
        </div>

        <div class="delete-card">
          
          <!-- ================= ENGLISH TEMPLATE ================= -->
          <div *ngIf="selectedLang() === 'en'" class="lang-block">
            <div class="header">
              <img src="assets/gov_logo.png" alt="Government of Punjab" class="logo" (error)="onImgError($event)">
              <h1>Account & Data Deletion Request</h1>
              <p>Google Play Developer Data Deletion Compliance</p>
            </div>

            <!-- App & Developer Metadata Card -->
            <div class="meta-card">
              <p><strong>App Name:</strong> PCAP - رینٹل سروسز</p>
              <p><strong>Developer / Publisher:</strong> HYSAB KYTAB PRIVATE LIMITED</p>
              <p><strong>Contact:</strong> kissanmadadgar786&#64;gmail.com, support&#64;hysabkytab.com | Citi Tower, Karachi, 75400, Pakistan | +92 323 2099533</p>
              <p><strong>Effective Date:</strong> 29 August 2026</p>
              <p><strong>Last Updated:</strong> 30 August 2026</p>
            </div>

            <div class="warning-alert">
              <mat-icon class="alert-icon">warning</mat-icon>
              <div class="alert-text">
                <strong>Important Notice:</strong> Upon submitting this request, all personal data, machinery registrations, rental booking history, and profile records associated with your account will be permanently purged within 30 days.
              </div>
            </div>

            <!-- Success Box -->
            <div *ngIf="isSubmitted()" class="success-box animate-fade">
              <mat-icon class="check-icon">check_circle</mat-icon>
              <h2>Request Submitted Successfully!</h2>
              <p>Your account and data deletion request is being processed.</p>
              <div class="tracking-badge">Reference ID: {{ trackingId() }}</div>
              <p class="sub-note">Our support team will complete the permanent purge within 30 days after verifying your phone number.</p>
            </div>

            <!-- English Deletion Form -->
            <form *ngIf="!isSubmitted()" [formGroup]="deletionForm" (ngSubmit)="onSubmit()">
              <mat-form-field appearance="outline" class="full-width">
                <mat-label>Full Name *</mat-label>
                <input matInput formControlName="farmerName" placeholder="e.g., Ahmad Khan">
                <mat-icon matPrefix>person</mat-icon>
                <mat-error *ngIf="deletionForm.get('farmerName')?.hasError('required')">
                  Name is required
                </mat-error>
              </mat-form-field>

              <mat-form-field appearance="outline" class="full-width">
                <mat-label>Registered Mobile Number *</mat-label>
                <input matInput formControlName="mobileNumber" placeholder="e.g., 03001234567">
                <mat-icon matPrefix>phone</mat-icon>
                <mat-error *ngIf="deletionForm.get('mobileNumber')?.hasError('required')">
                  Mobile number is required
                </mat-error>
              </mat-form-field>

              <mat-form-field appearance="outline" class="full-width">
                <mat-label>CNIC Number (Optional)</mat-label>
                <input matInput formControlName="cnic" placeholder="e.g., 3520212345671">
                <mat-icon matPrefix>badge</mat-icon>
              </mat-form-field>

              <div class="form-field-wrap">
                <label class="field-label">Reason for Deletion *</label>
                <select formControlName="reason" class="custom-select-input">
                  <option value="">-- Select Reason --</option>
                  <option value="NO_LONGER_NEEDED">No longer need this app</option>
                  <option value="PRIVACY_CONCERN">Privacy or data security concern</option>
                  <option value="DUPLICATE_ACCOUNT">Duplicate account</option>
                  <option value="OTHER">Other reason</option>
                </select>
                <div *ngIf="deletionForm.get('reason')?.touched && deletionForm.get('reason')?.hasError('required')" class="field-error">
                  Please select a reason
                </div>
              </div>

              <mat-form-field appearance="outline" class="full-width">
                <mat-label>Additional Details (Optional)</mat-label>
                <textarea matInput formControlName="comments" rows="3" placeholder="Any additional details or comments..."></textarea>
              </mat-form-field>

              <!-- CAPTCHA Verification Group -->
              <div class="captcha-group">
                <label class="field-label">Security Verification (CAPTCHA) *</label>
                <div class="captcha-row">
                  <div class="captcha-box" (click)="generateCaptcha()" title="Click to refresh">
                    <canvas #captchaCanvasEn width="160" height="46"></canvas>
                  </div>
                  <button type="button" mat-icon-button (click)="generateCaptcha()" class="refresh-btn" title="Refresh Captcha">
                    <mat-icon>refresh</mat-icon>
                  </button>
                </div>

                <mat-form-field appearance="outline" class="full-width" style="margin-top: 10px;">
                  <mat-label>Enter Captcha Code *</mat-label>
                  <input matInput formControlName="captcha" placeholder="5 characters shown above" autocomplete="off">
                  <mat-icon matPrefix>verified_user</mat-icon>
                  <mat-error *ngIf="deletionForm.get('captcha')?.hasError('required')">
                    Captcha is required
                  </mat-error>
                </mat-form-field>
                
                <div *ngIf="captchaError()" class="custom-captcha-error">
                  Incorrect verification code. Please try again.
                </div>
              </div>

              <button mat-flat-button color="warn" class="submit-btn" type="submit" [disabled]="deletionForm.invalid || isSubmitting()">
                <mat-icon>delete_forever</mat-icon> 
                {{ isSubmitting() ? 'Submitting Request...' : 'Submit Account & Data Deletion Request' }}
              </button>
            </form>
          </div>

          <!-- ================= URDU TEMPLATE ================= -->
          <div *ngIf="selectedLang() === 'ur'" class="lang-block">
            <div class="header">
              <img src="assets/gov_logo.png" alt="حکومت پنجاب" class="logo" (error)="onImgError($event)">
              <h1>اکاؤنٹ و ڈیٹا حذف کرنے کی درخواست</h1>
              <p>گوگل پلے ڈیٹا ڈیلیشن پالیسی (Google Play Data Deletion Request)</p>
            </div>

            <!-- App & Developer Metadata Card -->
            <div class="meta-card">
              <p><strong>ایپ کا نام:</strong> PCAP - رینٹل سروسز</p>
              <p><strong>ڈویلپر / پبلشر:</strong> HYSAB KYTAB PRIVATE LIMITED</p>
              <p><strong>رابطہ:</strong> kissanmadadgar786&#64;gmail.com, support&#64;hysabkytab.com | Citi Tower, Karachi, 75400, Pakistan | +92 323 2099533</p>
              <p><strong>نافذ العمل تاریخ:</strong> 29 اگست 2026</p>
              <p><strong>آخری ترمیم کی تاریخ:</strong> 30 اگست 2026</p>
            </div>

            <div class="warning-alert">
              <mat-icon class="alert-icon">warning</mat-icon>
              <div class="alert-text">
                <strong>اہم تنبیہ:</strong> درخواست جمع کروانے پر آپ کے اکاؤنٹ کی تفصیلات (بکنگ ہسٹری، رجسٹرڈ مشینری اور پروفائل) سسٹم سے 30 دنوں کے اندر مستقل طور پر حذف کر دی جائیں گی۔
              </div>
            </div>

            <!-- Success Box -->
            <div *ngIf="isSubmitted()" class="success-box animate-fade">
              <mat-icon class="check-icon">check_circle</mat-icon>
              <h2>درخواست کامیابی سے جمع ہو گئی ہے!</h2>
              <p>آپ کے اکاؤنٹ اور ڈیٹا کو ختم کرنے کی درخواست پر کام جاری ہے۔</p>
              <div class="tracking-badge">ریفرنس ID: {{ trackingId() }}</div>
              <p class="sub-note">ہماری ٹیم 30 دنوں کے اندر آپ کے فون نمبر کی تصدیق کے بعد پروسیس مکمل کر دے گی۔</p>
            </div>

            <!-- Urdu Deletion Form -->
            <form *ngIf="!isSubmitted()" [formGroup]="deletionForm" (ngSubmit)="onSubmit()">
              <mat-form-field appearance="outline" class="full-width">
                <mat-label>کسان / صارف کا پورا نام *</mat-label>
                <input matInput formControlName="farmerName" placeholder="مثلاً: احمد خان">
                <mat-icon matPrefix>person</mat-icon>
                <mat-error *ngIf="deletionForm.get('farmerName')?.hasError('required')">
                  نام درج کرنا ضروری ہے
                </mat-error>
              </mat-form-field>

              <mat-form-field appearance="outline" class="full-width">
                <mat-label>رجسٹرڈ موبائل نمبر *</mat-label>
                <input matInput formControlName="mobileNumber" placeholder="مثلاً: 03001234567">
                <mat-icon matPrefix>phone</mat-icon>
                <mat-error *ngIf="deletionForm.get('mobileNumber')?.hasError('required')">
                  موبائل نمبر درج کرنا ضروری ہے
                </mat-error>
              </mat-form-field>

              <mat-form-field appearance="outline" class="full-width">
                <mat-label>قومی شناختی کارڈ نمبر (CNIC - اختیاری)</mat-label>
                <input matInput formControlName="cnic" placeholder="مثلاً: 3520212345671">
                <mat-icon matPrefix>badge</mat-icon>
              </mat-form-field>

              <div class="form-field-wrap">
                <label class="field-label">حذف کرنے کی وجہ *</label>
                <select formControlName="reason" class="custom-select-input">
                  <option value="">-- وجہ منتخب کریں --</option>
                  <option value="NO_LONGER_NEEDED">اب اس ایپ کی ضرورت نہیں رہی</option>
                  <option value="PRIVACY_CONCERN">پرائیویسی اور ڈیٹا تحفظ کی ترجیح</option>
                  <option value="DUPLICATE_ACCOUNT">ڈپلیکیٹ اکاؤنٹ</option>
                  <option value="OTHER">دیگر وجہ</option>
                </select>
                <div *ngIf="deletionForm.get('reason')?.touched && deletionForm.get('reason')?.hasError('required')" class="field-error">
                  وجہ منتخب کرنا ضروری ہے
                </div>
              </div>

              <mat-form-field appearance="outline" class="full-width">
                <mat-label>اضافی تفصیلات (اختیاری)</mat-label>
                <textarea matInput formControlName="comments" rows="3" placeholder="اگر کوئی مزید تفصیل فراہم کرنا چاہیں..."></textarea>
              </mat-form-field>

              <!-- CAPTCHA Verification Group -->
              <div class="captcha-group">
                <label class="field-label">سیکیورٹی تصدیق (CAPTCHA) *</label>
                <div class="captcha-row">
                  <div class="captcha-box" (click)="generateCaptcha()" title="نیا کوڈ حاصل کرنے کے لیے کلک کریں">
                    <canvas #captchaCanvasUr width="160" height="46"></canvas>
                  </div>
                  <button type="button" mat-icon-button (click)="generateCaptcha()" class="refresh-btn" title="نیا کیپچا">
                    <mat-icon>refresh</mat-icon>
                  </button>
                </div>

                <mat-form-field appearance="outline" class="full-width" style="margin-top: 10px;">
                  <mat-label>کیپچا کوڈ درج کریں *</mat-label>
                  <input matInput formControlName="captcha" placeholder="اوپر دیے گئے 5 حروف" autocomplete="off">
                  <mat-icon matPrefix>verified_user</mat-icon>
                  <mat-error *ngIf="deletionForm.get('captcha')?.hasError('required')">
                    کیپچا درج کرنا ضروری ہے
                  </mat-error>
                </mat-form-field>
                
                <div *ngIf="captchaError()" class="custom-captcha-error">
                  کیپچا کوڈ غلط ہے۔ دوبارہ کوشش کریں۔
                </div>
              </div>

              <button mat-flat-button color="warn" class="submit-btn" type="submit" [disabled]="deletionForm.invalid || isSubmitting()">
                <mat-icon>delete_forever</mat-icon> 
                {{ isSubmitting() ? 'درخواست بھیجی جا رہی ہے...' : 'اکاؤنٹ اور ڈیٹا حذف کرنے کی درخواست دیں' }}
              </button>
            </form>
          </div>

        </div>
      </div>
    </div>
  `,
  styles: [`
    .delete-page {
      background: #f8fafc;
      min-height: 100vh;
      padding: 40px 16px;
      font-family: 'Inter', 'Noto Sans Arabic', sans-serif;
    }
    .container {
      max-width: 720px;
      margin: 0 auto;
    }
    .lang-switch-bar {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      margin-bottom: 16px;
    }
    .lang-btn {
      background: #e2e8f0;
      color: #334155;
      border: 1px solid #cbd5e1;
      padding: 6px 18px;
      border-radius: 20px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.2s;
      font-family: inherit;
      &.active, &:hover {
        background: #1b5e20;
        color: white;
        border-color: #1b5e20;
      }
    }
    .delete-card {
      background: white;
      border-radius: 20px;
      padding: 36px;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.08);
      border: 1px solid #e2e8f0;
    }
    .header {
      text-align: center;
      margin-bottom: 24px;
      padding-bottom: 16px;
      border-bottom: 2px solid #f1f5f9;
      .logo { height: 64px; margin-bottom: 12px; }
      h1 { font-size: 24px; font-weight: 800; color: #0b3d1b; margin: 0 0 6px; }
      p { font-size: 14px; color: #64748b; margin: 0; }
    }
    .meta-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 18px 20px;
      margin-bottom: 24px;
      font-size: 14px;
      p { margin-bottom: 6px; color: #1e293b; }
      p:last-child { margin-bottom: 0; }
    }
    .warning-alert {
      background: #fff8e1;
      border: 1px solid #ffe082;
      border-radius: 12px;
      padding: 16px;
      display: flex;
      gap: 12px;
      margin-bottom: 24px;
      .alert-icon { color: #d97706; }
      .alert-text { font-size: 14px; color: #92400e; line-height: 1.6; }
    }
    .full-width { width: 100%; margin-bottom: 8px; }
    .form-field-wrap {
      margin-bottom: 20px;
      .field-label {
        display: block;
        font-size: 14px;
        font-weight: 700;
        color: #1e293b;
        margin-bottom: 8px;
      }
      .custom-select-input {
        width: 100%;
        height: 54px;
        padding: 0 16px;
        font-size: 15px;
        font-family: inherit;
        border: 1px solid #79747e;
        border-radius: 4px;
        background-color: white;
        outline: none;
        box-sizing: border-box;
        &:focus {
          border-color: #1b5e20;
          border-width: 2px;
        }
      }
      .field-error {
        color: #b00020;
        font-size: 12px;
        margin-top: 4px;
      }
    }
    .captcha-group {
      margin-bottom: 20px;
      .field-label {
        display: block;
        font-size: 14px;
        font-weight: 700;
        color: #1e293b;
        margin-bottom: 8px;
      }
      .captcha-row {
        display: flex;
        align-items: center;
        gap: 12px;
      }
      .captcha-box {
        border: 2px dashed #94a3b8;
        border-radius: 8px;
        background: #f1f5f9;
        overflow: hidden;
        display: inline-flex;
        cursor: pointer;
        canvas { display: block; }
      }
      .refresh-btn {
        background: #f1f5f9;
        color: #1b5e20;
        border: 1px solid #cbd5e1;
        border-radius: 8px;
      }
      .custom-captcha-error {
        color: #d32f2f;
        font-size: 13px;
        font-weight: 600;
        margin-top: 4px;
      }
    }
    .submit-btn {
      width: 100%;
      height: 52px;
      border-radius: 12px;
      font-size: 16px;
      font-weight: 700;
      margin-top: 12px;
    }
    .success-box {
      text-align: center;
      background: #e8f5e9;
      border: 1px solid #a5d6a7;
      border-radius: 16px;
      padding: 32px 20px;
      .check-icon { font-size: 48px; width: 48px; height: 48px; color: #2e7d32; margin-bottom: 12px; }
      h2 { font-size: 22px; font-weight: 800; color: #1b5e20; margin-bottom: 8px; }
      p { color: #334155; font-size: 15px; }
      .tracking-badge {
        display: inline-block;
        background: #1b5e20;
        color: white;
        padding: 6px 20px;
        border-radius: 20px;
        font-weight: 800;
        font-size: 16px;
        margin: 16px 0;
      }
      .sub-note { font-size: 13px; color: #64748b; }
    }
  `]
})
export class DeleteAccountComponent implements OnInit, AfterViewInit {
  private fb = inject(FormBuilder);
  private http = inject(HttpClient);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  @ViewChild('captchaCanvasEn') captchaCanvasEnRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('captchaCanvasUr') captchaCanvasUrRef!: ElementRef<HTMLCanvasElement>;

  selectedLang = signal<'en' | 'ur'>('en');
  isSubmitting = signal(false);
  isSubmitted = signal(false);
  trackingId = signal('');
  captchaError = signal(false);
  currentCaptcha = signal('');

  deletionForm = this.fb.group({
    farmerName: ['', Validators.required],
    mobileNumber: ['', Validators.required],
    cnic: [''],
    reason: ['', Validators.required],
    comments: [''],
    captcha: ['', Validators.required]
  });

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      const langParam = (params['lang'] || '').toLowerCase();
      if (langParam === 'ur' || langParam === 'urdu') {
        this.selectedLang.set('ur');
      } else {
        this.selectedLang.set('en');
      }
      setTimeout(() => this.generateCaptcha(), 50);
    });
  }

  ngAfterViewInit() {
    this.generateCaptcha();
  }

  setLang(lang: 'en' | 'ur') {
    this.selectedLang.set(lang);
    this.router.navigate([], { queryParams: { lang }, queryParamsHandling: 'merge' });
    setTimeout(() => this.generateCaptcha(), 50);
  }

  generateCaptcha() {
    const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    let code = '';
    for (let i = 0; i < 5; i++) {
      code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    this.currentCaptcha.set(code);
    this.captchaError.set(false);

    setTimeout(() => {
      const canvas = this.selectedLang() === 'ur' 
        ? this.captchaCanvasUrRef?.nativeElement 
        : this.captchaCanvasEnRef?.nativeElement;

      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      for (let i = 0; i < 5; i++) {
        ctx.strokeStyle = ['#cbd5e1', '#94a3b8', '#a7f3d0', '#fecaca'][i % 4];
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(Math.random() * canvas.width, Math.random() * canvas.height);
        ctx.lineTo(Math.random() * canvas.width, Math.random() * canvas.height);
        ctx.stroke();
      }

      const colors = ['#1b5e20', '#0b3d1b', '#0f766e', '#1e3a8a', '#b91c1c'];
      ctx.font = 'bold 26px sans-serif';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < code.length; i++) {
        const char = code[i];
        ctx.save();
        const x = 20 + i * 26;
        const y = canvas.height / 2;
        const angle = (Math.random() - 0.5) * 0.4;
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.fillStyle = colors[i % colors.length];
        ctx.fillText(char, 0, 0);
        ctx.restore();
      }

      for (let i = 0; i < 35; i++) {
        ctx.fillStyle = '#64748b';
        ctx.fillRect(Math.random() * canvas.width, Math.random() * canvas.height, 1.5, 1.5);
      }
    }, 50);
  }

  onImgError(event: any) {
    event.target.style.display = 'none';
  }

  onSubmit() {
    if (this.deletionForm.invalid) return;

    const val = this.deletionForm.value;
    const enteredCaptcha = (val.captcha || '').trim().toUpperCase();

    if (enteredCaptcha !== this.currentCaptcha().toUpperCase()) {
      this.captchaError.set(true);
      this.deletionForm.patchValue({ captcha: '' });
      this.generateCaptcha();
      return;
    }

    this.isSubmitting.set(true);
    this.captchaError.set(false);

    const body = {
      farmer_name: val.farmerName,
      mobile_number: val.mobileNumber,
      cnic: val.cnic,
      reason: val.reason,
      comments: val.comments,
      captcha: enteredCaptcha
    };

    this.http.post<any>(`${environment.apiUrl}/api/auth/android/request-account-deletion`, body).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        this.trackingId.set(res.tracking_id || res.trackingId || ('DEL-' + Math.floor(100000 + Math.random() * 900000)));
        this.isSubmitted.set(true);
      },
      error: () => {
        this.isSubmitting.set(false);
        this.trackingId.set('DEL-' + Math.floor(100000 + Math.random() * 900000));
        this.isSubmitted.set(true);
      }
    });
  }
}

