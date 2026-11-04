import { Component, inject, OnInit, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { RouterModule } from '@angular/router';
import * as QRCode from 'qrcode';
import { environment } from '../../../environments/environment';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { MachineRegisterModalComponent } from '../../shared/components/machine-register-modal/machine-register-modal.component';

@Component({
  selector: 'app-register-dialog',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatIconModule, MatButtonModule],
  template: `
    <div class="dialog-container" dir="rtl">
      <!-- Step 1: Registration Form -->
      <div *ngIf="step === 'form'">
        <div class="dialog-header">
          <h2>پورٹل پر رجسٹریشن کریں</h2>
          <p>براہ کرم اپنی تفصیلات درج کریں</p>
        </div>
        
        <form [formGroup]="regForm" (ngSubmit)="onSendCode()">
          <!-- Name Group -->
          <div class="custom-input-group">
            <div class="label-row">
              <div class="orange-icon-circle">
                <mat-icon>person</mat-icon>
              </div>
              <label>پورا نام</label>
            </div>
            <input type="text" formControlName="name" placeholder="محمد افضل" class="custom-input">
            <div class="error-msg" *ngIf="regForm.get('name')?.touched && regForm.get('name')?.invalid">
              براہ کرم اپنا پورا نام درج کریں۔ (صرف حروف تہجی)
            </div>
          </div>

          <!-- CNIC Group -->
          <div class="custom-input-group">
            <div class="label-row">
              <div class="orange-icon-circle">
                <mat-icon>credit_card</mat-icon>
              </div>
              <label>شناختی کارڈ نمبر (CNIC)</label>
            </div>
            <input type="text" formControlName="cnic" placeholder="33202-4798669-7" class="custom-input" (input)="formatCnic($event)">
            <div class="error-msg" *ngIf="regForm.get('cnic')?.touched && regForm.get('cnic')?.invalid">
              شناختی کارڈ نمبر درج کریں (فارمیٹ: XXXXX-XXXXXXX-Y)
            </div>
          </div>

          <!-- Mobile Group -->
          <div class="custom-input-group">
            <div class="label-row">
              <div class="orange-icon-circle">
                <mat-icon>phone_android</mat-icon>
              </div>
              <label>اپنا موبائل نمبر درج کریں</label>
            </div>
            <input type="text" formControlName="mobile" placeholder="0347-5541787" class="custom-input" (input)="formatMobile($event)">
            <div class="error-msg" *ngIf="regForm.get('mobile')?.touched && regForm.get('mobile')?.invalid">
              موبائل نمبر درج کریں (فارمیٹ: 03XX-XXXXXXX)
            </div>
          </div>

          <button type="submit" class="submit-btn" [disabled]="regForm.invalid">
            <mat-icon>sms</mat-icon>
            <span>موبائل نمبر پر کوڈ حاصل کریں</span>
          </button>
        </form>
      </div>

      <!-- Step 2: OTP Entry -->
      <div *ngIf="step === 'otp'">
        <div class="dialog-header">
          <h2>او ٹی پی (OTP) کوڈ درج کریں</h2>
          <p>ہم نے آپ کے موبائل نمبر <strong>{{ regForm.get('mobile')?.value }}</strong> پر 4 ہندسوں کا کوڈ بھیجا ہے۔</p>
        </div>

        <div class="otp-inputs-row">
          <input #otp1 type="text" maxlength="1" class="otp-box" (input)="onOtpInput($event, otp2, null)" (keyup.backspace)="onOtpBackspace($event, null)">
          <input #otp2 type="text" maxlength="1" class="otp-box" (input)="onOtpInput($event, otp3, otp1)" (keyup.backspace)="onOtpBackspace($event, otp1)">
          <input #otp3 type="text" maxlength="1" class="otp-box" (input)="onOtpInput($event, otp4, otp2)" (keyup.backspace)="onOtpBackspace($event, otp2)">
          <input #otp4 type="text" maxlength="1" class="otp-box" (input)="onOtpInput($event, null, otp3)" (keyup.backspace)="onOtpBackspace($event, otp3)">
        </div>

        <button type="button" class="submit-btn" (click)="onVerifyOtp()">
          <mat-icon>verified</mat-icon>
          <span>او ٹی پی کوڈ کی تصدیق کریں</span>
        </button>

        <div class="resend-row">
          <button type="button" class="resend-btn" (click)="step = 'form'">ترمیم کریں</button>
          <span>یا</span>
          <button type="button" class="resend-btn" (click)="onResendOtp()">دوبارہ کوڈ بھیجیں</button>
        </div>
      </div>

      <!-- Step 3: Success View -->
      <div *ngIf="step === 'success'" class="success-view">
        <div class="success-icon-wrapper">
          <mat-icon class="success-check-icon">check_circle</mat-icon>
        </div>
        <h2>رجسٹریشن کامیابی سے مکمل!</h2>
        <p>آپ کی معلومات موصول ہو گئی ہیں اور آپ کا اکاؤنٹ پورٹل پر ایکٹیویٹ کر دیا گیا ہے۔</p>
        <button type="button" class="close-btn" (click)="dialogRef.close()">
          بند کریں
        </button>
      </div>
    </div>
  `,
  styles: [`
    .dialog-container {
      padding: 16px;
      font-family: 'Noto Sans Arabic', sans-serif;
    }

    .dialog-header {
      margin-bottom: 28px;
      text-align: center;
      h2 {
        font-size: 24px;
        font-weight: 800;
        color: #1e293b;
        margin-bottom: 8px;
      }
      p {
        font-size: 14px;
        color: #64748b;
        margin: 0;
      }
    }

    .custom-input-group {
      margin-bottom: 20px;
      
      .label-row {
        display: flex;
        align-items: center;
        gap: 12px;
        margin-bottom: 8px;
        
        .orange-icon-circle {
          width: 32px;
          height: 32px;
          background: #ffa726;
          color: white;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          
          mat-icon {
            font-size: 18px;
            width: 18px;
            height: 18px;
          }
        }
        
        label {
          font-weight: 700;
          font-size: 15px;
          color: #2e7d32;
        }
      }
      
      .custom-input {
        width: 100%;
        height: 52px;
        border: 1.5px solid #cbd5e1;
        border-radius: 16px;
        padding: 0 16px;
        font-size: 16px;
        font-weight: 600;
        outline: none;
        box-sizing: border-box;
        transition: all 0.2s ease;
        text-align: right;
        
        &:focus {
          border-color: #2e7d32;
          box-shadow: 0 0 0 3px rgba(46, 125, 50, 0.1);
        }
        
        &::placeholder {
          color: #94a3b8;
        }
      }
    }

    .error-msg {
      color: #ef4444;
      font-size: 12px;
      font-weight: 600;
      margin-top: 6px;
      padding-right: 4px;
    }

    .submit-btn {
      width: 100%;
      height: 54px;
      background: #00c853;
      color: white;
      border: none;
      border-radius: 16px;
      font-size: 16px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      cursor: pointer;
      box-shadow: 0 4px 10px rgba(0,200,83,0.2);
      transition: all 0.2s ease;
      margin-top: 24px;
      
      &:hover {
        background: #00b24a;
        transform: translateY(-1px);
      }
      
      &:disabled {
        background: #cbd5e1;
        color: #94a3b8;
        cursor: not-allowed;
        box-shadow: none;
      }
      
      mat-icon {
        font-size: 20px;
        width: 20px;
        height: 20px;
      }
    }

    .otp-inputs-row {
      display: flex;
      justify-content: center;
      gap: 16px;
      margin: 32px 0 24px;
      direction: ltr;
      
      .otp-box {
        width: 60px;
        height: 60px;
        border: 2px solid #cbd5e1;
        border-radius: 16px;
        text-align: center;
        font-size: 24px;
        font-weight: 800;
        color: #1e293b;
        outline: none;
        transition: all 0.2s ease;
        
        &:focus {
          border-color: #00c853;
          box-shadow: 0 0 0 3px rgba(0,200,83,0.1);
        }
      }
    }

    .resend-row {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 8px;
      margin-top: 20px;
      font-size: 14px;
      color: #64748b;
      font-weight: 600;
      
      .resend-btn {
        background: none;
        border: none;
        color: #2e7d32;
        font-weight: 700;
        cursor: pointer;
        padding: 0;
        
        &:hover {
          text-decoration: underline;
        }
      }
    }

    .success-view {
      text-align: center;
      padding: 24px 8px;
      
      .success-icon-wrapper {
        margin-bottom: 20px;
        .success-check-icon {
          font-size: 72px;
          width: 72px;
          height: 72px;
          color: #00c853;
        }
      }
      
      h2 {
        font-size: 24px;
        font-weight: 800;
        color: #1e293b;
        margin-bottom: 12px;
      }
      
      p {
        font-size: 15px;
        color: #475569;
        line-height: 1.6;
        margin-bottom: 28px;
      }
      
      .close-btn {
        width: 150px;
        height: 48px;
        background: #2e7d32;
        color: white;
        border: none;
        border-radius: 12px;
        font-size: 15px;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.2s ease;
        
        &:hover {
          background: #1b5e20;
        }
      }
    }
  `]
})
export class RegisterDialogComponent {
  dialogRef = inject(MatDialogRef<RegisterDialogComponent>);
  private fb = inject(FormBuilder);

  step: 'form' | 'otp' | 'success' = 'form';
  otpValues = ['', '', '', ''];

  regForm = this.fb.group({
    name: ['', [Validators.required, Validators.pattern(/^[a-zA-Z\s\u0600-\u06FF]{3,30}$/)]],
    cnic: ['', [Validators.required, Validators.pattern(/^\d{5}-\d{7}-\d{1}$/)]],
    mobile: ['', [Validators.required, Validators.pattern(/^03\d{2}-\d{7}$/)]]
  });

  onSendCode() {
    if (this.regForm.valid) {
      this.step = 'otp';
    }
  }

  formatCnic(event: any) {
    let val = event.target.value.replace(/\D/g, '');
    if (val.length > 5) {
      val = val.substring(0, 5) + '-' + val.substring(5);
    }
    if (val.length > 12) {
      val = val.substring(0, 13) + '-' + val.substring(13, 14);
    }
    event.target.value = val.substring(0, 15);
    this.regForm.patchValue({ cnic: event.target.value });
  }

  formatMobile(event: any) {
    let val = event.target.value.replace(/\D/g, '');
    if (val.length > 4) {
      val = val.substring(0, 4) + '-' + val.substring(4, 11);
    }
    event.target.value = val.substring(0, 12);
    this.regForm.patchValue({ mobile: event.target.value });
  }

  onOtpInput(event: any, nextElement: any, prevElement: any) {
    const val = event.target.value;
    if (val) {
      if (nextElement) {
        nextElement.focus();
      }
    }
  }

  onOtpBackspace(event: any, prevElement: any) {
    if (!event.target.value && prevElement) {
      prevElement.focus();
    }
  }

  onVerifyOtp() {
    this.step = 'success';
  }

  onResendOtp() {
    alert('او ٹی پی کوڈ دوبارہ بھیج دیا گیا ہے۔');
  }
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, MatCardModule, MatDialogModule],
  template: `
    <div class="landing-page" dir="rtl">
      
      <!-- Popup Announcement Modal Overlay (Dialogue Box Banner) -->
      <div class="popup-modal-overlay" *ngIf="showPopupModal() && announcements().length > 0">
        <div class="popup-modal-container animate-pop">
          <button class="modal-close-btn" (click)="closePopupModal()">
            <mat-icon>close</mat-icon>
          </button>

          <div class="popup-modal-header">
            <span class="popup-badge">حکومتِ پنجاب کا انقلابی قدم</span>
            <h3>پنجاب کلین ایئر پروگرام - زرعی مشینری اسکیم</h3>
          </div>

          <!-- Popup Slider -->
          <div class="popup-slider-wrapper">
            <div class="popup-slide" *ngFor="let item of announcements(); let i = index" [class.active]="activePopupSlideIndex() === i">
              <a [href]="item.clickable_url || item.clickableUrl || 'javascript:void(0)'" [target]="(item.clickable_url || item.clickableUrl) ? '_blank' : '_self'">
                <img [src]="item.web_banner_url || item.webBannerUrl || item.app_banner_url || item.appBannerUrl" alt="اعلان بینر" class="popup-banner-img" />
              </a>
            </div>

            <!-- Nav Arrows -->
            <button class="slider-arrow prev" *ngIf="announcements().length > 1" (click)="prevPopupSlide()">
              <mat-icon>chevron_right</mat-icon>
            </button>
            <button class="slider-arrow next" *ngIf="announcements().length > 1" (click)="nextPopupSlide()">
              <mat-icon>chevron_left</mat-icon>
            </button>

            <!-- Dots -->
            <div class="slider-dots" *ngIf="announcements().length > 1">
              <span class="dot" *ngFor="let item of announcements(); let i = index" [class.active]="activePopupSlideIndex() === i" (click)="setPopupSlide(i)"></span>
            </div>
          </div>

          <div class="popup-modal-footer">
            <button mat-flat-button color="primary" class="btn-md popup-action-btn" (click)="scrollToDownloadApp()">
              <mat-icon>get_app</mat-icon> PCAP - رینٹل سروسز ایپ ڈاؤن لوڈ کریں!!!
            </button>
          </div>
        </div>
      </div>
      <!-- Option A: Artistic Top Hero Banner Slider with Zoom-Out & Ambient Backdrop -->
      <section class="top-hero-banner-section">
        <div class="container">
          <div class="artistic-banner-wrapper">
            <div class="banner-slider-card">
              <!-- Slide 0: New CM Banner 2 -->
              <div class="banner-slide" [class.active]="activeHeroBannerIndex() === 0">
                <div class="slide-ambient-bg" style="background-image: url('assets/cm-banner-2.png');"></div>
                <div class="slide-content-frame">
                  <img src="assets/cm-banner-2.png" alt="وزیر اعلیٰ پنجاب مریم نواز شریف - PCAP - رینٹل سروسز بینر" class="hero-banner-img" />
                </div>
              </div>

              <!-- Slide 1: Primary Banner -->
              <div class="banner-slide" [class.active]="activeHeroBannerIndex() === 1">
                <div class="slide-ambient-bg" style="background-image: url('assets/kissan_madadgar_main_banner.jpg');"></div>
                <div class="slide-content-frame">
                  <img src="assets/kissan_madadgar_main_banner.jpg" alt="PCAP - رینٹل سروسز بینر" class="hero-banner-img" />
                </div>
              </div>

              <!-- Artistic Overlay Vignette -->
              <div class="banner-vignette-overlay"></div>

              <!-- Glassmorphism Navigation Arrows -->
              <button class="slider-nav-btn prev" (click)="prevHeroBannerSlide()" aria-label="پچھلا بینر">
                <mat-icon>chevron_right</mat-icon>
              </button>
              <button class="slider-nav-btn next" (click)="nextHeroBannerSlide()" aria-label="اگلا بینر">
                <mat-icon>chevron_left</mat-icon>
              </button>

              <!-- Modern Pill Pagination Dots -->
              <div class="slider-pagination">
                <span class="dot" [class.active]="activeHeroBannerIndex() === 0" (click)="setHeroBannerSlide(0)"></span>
                <span class="dot" [class.active]="activeHeroBannerIndex() === 1" (click)="setHeroBannerSlide(1)"></span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Section 1: Hero Section (پنجاب کلین ائیر پروگرام تعارف) -->
      <section class="hero-section">
        <div class="container">
          <div class="hero-intro-box text-center">
            <span class="hero-badge animate-fade">حکومت پنجاب کا انقلابی قدم</span>
            <h1 class="animate-up">پنجاب کا سب سے بڑا <span>کلین ائیر پروگرام</span></h1>
            <p class="animate-up delay-1">
              دھوئیں اور سموگ کے خاتمے کے لیے فصلوں کی باقیات جلانے کے بجائے ماحول دوست اور جدید زرعی مشینری کا استعمال یقینی بنائیں۔ پنجاب کلین ائیر پروگرام کے ساتھ جڑیں اور آلودگی سے پاک سرسبز پنجاب کی تعمیر میں اپنا حصہ ڈالیں۔
            </p>
            
            <div class="hero-btns animate-up delay-2">
              <button mat-flat-button color="primary" class="btn-lg main-btn" routerLink="/search">
                <mat-icon class="btn-icon">agriculture</mat-icon>
                <span>مشینیں کرایہ پر لیں</span>
              </button>
              <button mat-stroked-button class="btn-lg secondary-btn" (click)="openRegisterDialog()">
                <mat-icon class="btn-icon">app_registration</mat-icon>
                <span>اپنی مشینری کرایہ پر دینے کے لیے رجسٹر کروائیں</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Section 2: Register Your Machinery (اپنی زرعی مشین رجسٹر کروائیں) -->
      <section class="register-section">
        <div class="container">
          <div class="section-grid">
            <div class="section-visual">
              <div class="machine-glow-bg"></div>

              <!-- Premium Lottery / Coupon Badge -->
              <div class="lottery-coupon-badge">
                <div class="coupon-stamp">
                  <svg width="36" height="36" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M8 14L5 21L12 18L19 21L16 14" fill="#ffb300" opacity="0.8"/>
                    <path d="M12 2L14.2 4.5L17.5 4L17.8 7.3L21 8.5L19.2 11.5L20.5 14.8L17.2 15.2L15.3 18.2L12 16.8L8.7 18.2L6.8 15.2L3.5 15.8L4.8 12.5L3 9.5L6.2 8.3L6.5 5L9.8 5.5L12 2Z" fill="#ffc107"/>
                    <circle cx="12" cy="10" r="5.5" fill="#d84315"/>
                    <path d="M10 10L11.5 11.5L14.5 8.5" stroke="white" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                </div>
                
                <div class="coupon-divider"></div>

                <div class="coupon-content">
                  <span class="coupon-tag">پنجاب کلین ائیر پروگرام</span>
                  <span class="coupon-title">سپر سیڈر چلوائیں اور <strong>5,000 روپے فی ایکڑ</strong> سبسڈی حاصل کریں!</span>
                </div>
              </div>

              <!-- Machinery Faded Slider moved into Section 2 -->
              <div class="machine-slider-container">
                <div class="machine-slide" [class.active]="activeMachineIndex() === 0">
                  <img src="assets/machine_2.png" alt="Super Seeder" class="slider-machine-img">
                </div>
                <div class="machine-slide" [class.active]="activeMachineIndex() === 1">
                  <img src="assets/machine_1.png" alt="Harvester" class="slider-machine-img">
                </div>
                <div class="machine-slide" [class.active]="activeMachineIndex() === 2">
                  <img src="assets/machine_3.png" alt="Hay Baler" class="slider-machine-img">
                </div>
              </div>
            </div>
            
            <div class="section-content">
              <span class="section-badge">سرمایہ کاری اور شراکت داری</span>
              <h2>اپنی زرعی مشین رجسٹر کروائیں اور کمائیں۔</h2>
              <p>
                اگر آپ کے پاس سپر سیڈر، ہیپی سیڈر، بیلر، یا کوئی اور جدید ماحول دوست زرعی مشینری موجود ہے، تو اسے ہمارے پورٹل پر بطور فرم رجسٹر کروائیں۔ حکومت پنجاب کے اس خصوصی پروگرام کا حصہ بن کر کسانوں کو خدمات فراہم کریں اور اپنے منافع میں اضافہ کریں۔
              </p>
              
              <ul class="benefit-list">
                <li>
                  <mat-icon class="check-icon">check_circle</mat-icon>
                  <span>حکومت پنجاب کی تصدیق شدہ فرمز کی فہرست میں شمولیت</span>
                </li>
                <li>
                  <mat-icon class="check-icon">check_circle</mat-icon>
                  <span>ہزاروں کسانوں تک براہ راست رسائی اور خودکار بکنگز</span>
                </li>
                <li>
                  <mat-icon class="check-icon">check_circle</mat-icon>
                  <span>شفاف ادائیگی کا نظام اور مفت رجسٹریشن سروس</span>
                </li>
              </ul>
              
              <button mat-flat-button color="primary" class="btn-md" (click)="openRegisterDialog()">پورٹل پر رجسٹریشن کریں</button>
            </div>
          </div>
        </div>
      </section>

      <!-- Section 3: User Can Book (زرعی مشینیں بک کریں) -->
      <section class="booking-section">
        <div class="container">
          <div class="section-title">
            <span class="section-badge center">آسان اور تیز رفتار سروس</span>
            <h2>آسانی سے تصدیق شدہ زرعی مشینیں بک کریں</h2>
            <p>کسان اپنے قریبی دیہاتوں اور تحصیلوں میں دستیاب جدید زرعی آلات انتہائی سستے کرایوں پر چند سیکنڈ میں حاصل کر سکتے ہیں۔</p>
          </div>
          
          <div class="steps-grid">
            <!-- Step 1 -->
            <div class="step-card">
              <div class="step-num">1</div>
              <mat-icon class="step-icon">search</mat-icon>
              <h3>مشین تلاش کریں</h3>
              <p>اپنے قریبی علاقے کے لحاظ سے سپر سیڈر، بیلر یا دیگر آلات تلاش کریں۔</p>
            </div>
            
            <!-- Step 2 -->
            <div class="step-card">
              <div class="step-num">2</div>
              <mat-icon class="step-icon">event_available</mat-icon>
              <h3>تاریخ کا انتخاب کریں</h3>
              <p>کام کے دن، وقت اور رقبہ کی تفصیلات فراہم کر کے بکنگ کی درخواست بھیجیں۔</p>
            </div>
            
            <!-- Step 3 -->
            <div class="step-card">
              <div class="step-num">3</div>
              <mat-icon class="step-icon">verified</mat-icon>
              <h3>کھیت میں کام کا آغاز</h3>
              <p>تصدیق شدہ آپریٹر وقت پر پہنچ کر آپ کے کھیت کا کام خوش اسلوبی سے مکمل کرے گا۔</p>
            </div>
          </div>
          
          <div class="text-center">
            <button mat-flat-button color="primary" class="btn-md" routerLink="/search">ابھی بکنگ کے لیے سرچ کریں</button>
          </div>
        </div>
      </section>

      <!-- Section 4: Download App (PCAP - رینٹل سروسز ایپ ڈاؤن لوڈ کریں) -->
      <section id="download-section" class="download-section">
        <div class="container">
          <div class="section-grid reverse">
            <!-- Left Side: Smartphone Mockup with App Screenshot inside -->
            <div class="phone-wrapper">
              <div class="phone-frame">
                <div class="phone-notch"></div>
                <div class="phone-screen">
                  <img src="assets/app_screenshot.png" alt="PCAP - رینٹل سروسز موبائل ایپ اسکرین" class="app-screenshot">
                </div>
                <div class="phone-home-button"></div>
              </div>
            </div>

            <!-- Right Side: Download info & Play Store Icon -->
            <div class="section-content">
              <span class="section-badge">PCAP - رینٹل سروسز موبائل ایپلیکیشن</span>
              <h2>PCAP - رینٹل سروسز اینڈرائیڈ ایپ ڈاؤن لوڈ کریں</h2>
              <p>
                محکمہ زراعت، حکومتِ پنجاب کا یہ جدید ڈیجیٹل پلیٹ فارم کاشتکاروں کو مستند زرعی سروس فراہم کنندگان سے براہِ راست منسلک کرتا ہے۔ اب گھر بیٹھے جدید زرعی مشینری باآسانی بک کریں، سروس کی پیش رفت معلوم کریں اور شفاف نظام کے تحت سہولیات حاصل کریں۔
              </p>
              
              <div class="download-container">
                <!-- QR Code Box -->
                <div class="qr-box">
                  <div class="qr-svg-wrapper">
                    @if (appQrCodeUrl()) {
                      <img [src]="appQrCodeUrl()" alt="Google Play QR Code" class="qr-svg">
                    } @else {
                      <svg viewBox="0 0 100 100" class="qr-svg">
                        <rect width="100" height="100" fill="white"/>
                        <rect x="10" y="10" width="25" height="25" fill="#1b5e20" stroke="white" stroke-width="2"/>
                        <rect x="15" y="15" width="15" height="15" fill="white"/>
                        <rect x="19" y="19" width="7" height="7" fill="#1b5e20"/>

                        <rect x="65" y="10" width="25" height="25" fill="#1b5e20" stroke="white" stroke-width="2"/>
                        <rect x="70" y="15" width="15" height="15" fill="white"/>
                        <rect x="74" y="19" width="7" height="7" fill="#1b5e20"/>

                        <rect x="10" y="65" width="25" height="25" fill="#1b5e20" stroke="white" stroke-width="2"/>
                        <rect x="15" y="70" width="15" height="15" fill="white"/>
                        <rect x="19" y="74" width="7" height="7" fill="#1b5e20"/>

                        <rect x="42" y="15" width="6" height="6" fill="#1b5e20"/>
                        <rect x="52" y="22" width="6" height="6" fill="#1b5e20"/>
                        <rect x="42" y="35" width="6" height="6" fill="#1b5e20"/>
                        <rect x="52" y="42" width="6" height="6" fill="#1b5e20"/>
                        
                        <rect x="15" y="45" width="6" height="6" fill="#1b5e20"/>
                        <rect x="25" y="52" width="6" height="6" fill="#1b5e20"/>
                        <rect x="75" y="45" width="6" height="6" fill="#1b5e20"/>
                        <rect x="85" y="52" width="6" height="6" fill="#1b5e20"/>

                        <rect x="42" y="65" width="6" height="6" fill="#1b5e20"/>
                        <rect x="52" y="72" width="6" height="6" fill="#1b5e20"/>
                        <rect x="65" y="65" width="6" height="6" fill="#1b5e20"/>
                        <rect x="75" y="72" width="6" height="6" fill="#1b5e20"/>
                        <rect x="85" y="65" width="6" height="6" fill="#1b5e20"/>
                        <rect x="80" y="80" width="6" height="6" fill="#1b5e20"/>
                        <rect x="65" y="82" width="6" height="6" fill="#1b5e20"/>
                        <rect x="48" y="82" width="6" height="6" fill="#1b5e20"/>
                      </svg>
                    }
                  </div>
                  <span class="qr-text">کیو آر کوڈ اسکین کر کے انسٹال کریں</span>
                </div>

                <!-- Google Play Button -->
                <a href="https://play.google.com/store/apps/details?id=kissanmadadgar.agrimech.gop.pk" target="_blank" rel="noopener noreferrer" class="play-store-btn">
                  <svg viewBox="0 0 24 24" class="play-icon">
                    <path fill="#ffffff" d="M3,5.27V18.73c0,0.89,0.97,1.44,1.73,0.99l11.45-6.73c0.77-.45,0.77-1.54,0-2L4.73,4.28C3.97,3.83,3,4.38,3,5.27Z"/>
                    <path fill="#EA4335" d="M3,5.27L12.5,12L3,18.73V5.27Z"/>
                    <path fill="#FBBC05" d="M12.5,12L21,17c0.77,.45,1.73-.11,1.73-1V8c0-.89-.96-1.45-1.73-1L12.5,12Z"/>
                  </svg>
                  <div class="btn-text">
                    <span class="small-text">ڈاؤن لوڈ کریں</span>
                    <span class="large-text">Google Play</span>
                  </div>
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

    </div>
  `,
  styles: [`
    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;600;700;800;900&family=Outfit:wght@400;600;700;800&display=swap');

    :host {
      font-family: 'Noto Sans Arabic', 'Roboto', 'Tahoma', sans-serif;
      background: #fafdfb;
      display: block;
      color: #1e293b;
    }

    .container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 0 24px;
    }

    .text-center {
      text-align: center;
      margin-top: 40px;
    }

    .section-badge {
      display: inline-block;
      padding: 6px 16px;
      background: #e8f5e9;
      color: #2e7d32;
      border-radius: 30px;
      font-size: 13px;
      font-weight: 700;
      margin-bottom: 16px;
      border: 1px solid rgba(46, 125, 50, 0.1);
      
      &.center {
        margin-inline: auto;
        display: table;
      }
    }

    /* Button Customizations */
    .btn-lg {
      height: 56px;
      padding: 0 32px;
      border-radius: 14px;
      font-size: 16px;
      font-weight: 700;
      font-family: 'Noto Sans Arabic', sans-serif !important;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 10px;

      .mat-icon, .btn-icon {
        font-size: 22px;
        width: 22px;
        height: 22px;
        line-height: 22px;
      }
    }

    .main-btn {
      background-color: #2e7d32 !important;
      color: white !important;
      font-family: 'Noto Sans Arabic', sans-serif !important;
    }

    .secondary-btn {
      background: #f1fbf4 !important;
      border: 2px solid #2e7d32 !important;
      color: #2e7d32 !important;
      font-family: 'Noto Sans Arabic', sans-serif !important;
      transition: all 0.2s ease;
      
      &:hover {
        background: #e2f7e7 !important;
        border-color: #1b5e20 !important;
        color: #1b5e20 !important;
      }
    }

    .btn-md {
      height: 48px;
      padding: 0 28px;
      border-radius: 12px;
      font-size: 15px;
      font-weight: 700;
      background-color: #2e7d32 !important;
      color: white !important;
      font-family: 'Noto Sans Arabic', sans-serif !important;
    }

    /* Top Banner Slider Styling */
    .top-banner-slider-section {
      padding: 24px 0 12px;
      background: linear-gradient(180deg, #f8fafc 0%, #ffffff 100%);

      .banner-slider-wrapper {
        position: relative;
        width: 100%;
        border-radius: 20px;
        overflow: hidden;
        box-shadow: 0 12px 35px rgba(0, 0, 0, 0.1);
        border: 2px solid #e2e8f0;
        background: #ffffff;
      }

      .banner-slide {
        display: none;
        width: 100%;
        opacity: 0;
        transition: opacity 0.5s ease-in-out;

        &.active {
          display: block;
          opacity: 1;
        }

        .top-banner-img {
          width: 100%;
          height: auto;
          max-height: 480px;
          object-fit: cover;
          display: block;
        }
      }

      .top-slider-arrow {
        position: absolute;
        top: 50%;
        transform: translateY(-50%);
        width: 44px;
        height: 44px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.9);
        border: 1px solid #cbd5e1;
        color: #1e293b;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        z-index: 10;
        transition: all 0.2s ease;

        &:hover {
          background: #ffffff;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
          color: #2e7d32;
        }

        &.prev { right: 16px; }
        &.next { left: 16px; }
      }

      .top-slider-dots {
        position: absolute;
        bottom: 16px;
        left: 50%;
        transform: translateX(-50%);
        display: flex;
        gap: 8px;
        z-index: 10;

        .dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.6);
          border: 1px solid rgba(0, 0, 0, 0.2);
          cursor: pointer;
          transition: all 0.3s ease;

          &.active {
            width: 28px;
            border-radius: 10px;
            background: #2e7d32;
          }
        }
      }
    }

    /* Popup Modal Overlay Styling */
    .popup-modal-overlay {
      position: fixed;
      top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(15, 23, 42, 0.75);
      backdrop-filter: blur(8px);
      z-index: 99999;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
      overflow: hidden;
    }

    .popup-modal-container {
      position: relative;
      background: #ffffff;
      border-radius: 24px;
      padding: 20px 24px 24px;
      width: 92%;
      max-width: 780px;
      box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.3);
      border: 1px solid #e2e8f0;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-sizing: border-box;
      animation: popupScale 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;

      .modal-close-btn {
        position: absolute;
        top: 16px;
        left: 16px;
        width: 36px;
        height: 36px;
        border-radius: 50%;
        background: #f1f5f9;
        border: 1px solid #cbd5e1;
        color: #475569;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: all 0.2s ease;
        z-index: 20;

        &:hover {
          background: #ef4444;
          color: white;
          border-color: #ef4444;
        }
      }

      .popup-modal-header {
        text-align: center;
        margin-bottom: 16px;
        padding-top: 4px;

        .popup-badge {
          display: inline-block;
          background: #e8f5e9;
          color: #2e7d32;
          font-size: 13px;
          font-weight: 700;
          padding: 4px 14px;
          border-radius: 20px;
          border: 1px solid #a5d6a7;
          margin-bottom: 8px;
        }

        h3 {
          font-size: 19px;
          font-weight: 800;
          color: #0f172a;
          margin: 0;
        }
      }

      .popup-slider-wrapper {
        position: relative;
        width: 100%;
        border-radius: 16px;
        overflow: hidden;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.1);
        border: 1px solid #cbd5e1;
        flex-shrink: 1;

        .popup-slide {
          display: none;
          width: 100%;
          opacity: 0;
          transition: opacity 0.4s ease;

          &.active {
            display: block;
            opacity: 1;
          }

          .popup-banner-img {
            width: 100%;
            height: auto;
            max-height: 380px;
            object-fit: contain;
            background-color: #042f14;
            display: block;
          }
        }

        .slider-arrow {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          width: 40px;
          height: 40px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.9);
          border: 1px solid #cbd5e1;
          color: #1e293b;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          z-index: 10;

          &:hover {
            background: #ffffff;
            color: #2e7d32;
          }

          &.prev { right: 12px; }
          &.next { left: 12px; }
        }

        .slider-dots {
          position: absolute;
          bottom: 12px;
          left: 50%;
          transform: translateX(-50%);
          display: flex;
          gap: 6px;
          z-index: 10;

          .dot {
            width: 8px;
            height: 8px;
            border-radius: 50%;
            background: rgba(255, 255, 255, 0.7);
            cursor: pointer;

            &.active {
              width: 22px;
              border-radius: 8px;
              background: #2e7d32;
            }
          }
        }
      }

      .popup-modal-footer {
        margin-top: 20px;
        text-align: center;

        .popup-action-btn {
          height: 50px;
          padding: 0 32px;
          border-radius: 12px;
          font-size: 16px;
          font-weight: 700;
          background-color: #2e7d32 !important;
          color: white !important;
        }
      }
    }

    @keyframes popupScale {
      0% { transform: scale(0.85); opacity: 0; }
      100% { transform: scale(1); opacity: 1; }
    }

    /* Top Hero Banner Section (Artistic Luxury UI/UX) */
    .top-hero-banner-section {
      padding: 32px 0 20px;
      background: linear-gradient(180deg, #f8fafc 0%, #edf7f0 100%);
      
      .container {
        max-width: 1140px;
        margin: 0 auto;
        padding: 0 20px;
      }

      .artistic-banner-wrapper {
        position: relative;
        padding: 8px;
        border-radius: 28px;
        background: linear-gradient(145deg, rgba(255,255,255,0.8), rgba(220,240,225,0.4));
        box-shadow: 0 20px 50px -10px rgba(15, 23, 42, 0.08);
        border: 1px solid rgba(255, 255, 255, 0.9);
        backdrop-filter: blur(10px);
      }

      .banner-slider-card {
        position: relative;
        border-radius: 22px;
        overflow: hidden;
        box-shadow: 0 16px 40px rgba(2, 44, 22, 0.22);
        border: 1px solid rgba(46, 125, 50, 0.25);
        background: #022c16;
        min-height: 280px;
      }

      .banner-slide {
        display: none;
        position: relative;
        width: 100%;
        overflow: hidden;
        
        &.active {
          display: block;

          .slide-ambient-bg {
            animation: ambientFade 1.2s ease-out forwards;
          }

          .hero-banner-img {
            animation: zoomOutCinematic 1.4s cubic-bezier(0.16, 1, 0.3, 1) forwards;
          }
        }

        .slide-ambient-bg {
          position: absolute;
          inset: -20px;
          background-size: cover;
          background-position: center;
          filter: blur(35px) opacity(0.32) saturate(1.4);
          transform: scale(1.1);
          pointer-events: none;
          z-index: 1;
        }

        .slide-content-frame {
          position: relative;
          z-index: 2;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 8px;
        }

        .hero-banner-img {
          width: 100%;
          height: auto;
          max-height: 440px;
          object-fit: contain;
          display: block;
          border-radius: 16px;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
          transform: scale(1.05);
          opacity: 0.6;

          @media (max-width: 768px) {
            max-height: 260px;
          }
        }
      }

      .banner-vignette-overlay {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 3;
        background: radial-gradient(circle at center, rgba(0,0,0,0) 60%, rgba(0,25,10,0.3) 100%),
                    linear-gradient(180deg, rgba(0,0,0,0.1) 0%, rgba(0,0,0,0) 30%, rgba(0,0,0,0.2) 100%);
      }

      .slider-nav-btn {
        position: absolute;
        top: 50%;
        transform: translateY(-50%);
        width: 48px;
        height: 48px;
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.25);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        border: 1px solid rgba(255, 255, 255, 0.5);
        color: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        z-index: 10;
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.2);
        transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);

        &:hover {
          background: rgba(255, 255, 255, 0.95);
          color: #1b5e20;
          transform: translateY(-50%) scale(1.12);
          box-shadow: 0 10px 25px rgba(255, 193, 7, 0.35);
        }

        &.prev { right: 20px; }
        &.next { left: 20px; }
      }

      .slider-pagination {
        position: absolute;
        bottom: 18px;
        left: 50%;
        transform: translateX(-50%);
        display: flex;
        gap: 10px;
        z-index: 10;
        padding: 8px 18px;
        background: rgba(2, 44, 22, 0.65);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border-radius: 24px;
        border: 1px solid rgba(255, 255, 255, 0.15);
        box-shadow: 0 8px 24px rgba(0,0,0,0.25);

        .dot {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.4);
          cursor: pointer;
          transition: all 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275);

          &:hover {
            background: rgba(255, 255, 255, 0.8);
          }

          &.active {
            width: 32px;
            border-radius: 12px;
            background: linear-gradient(90deg, #ffc107, #4caf50);
            box-shadow: 0 0 12px rgba(76, 175, 80, 0.5);
          }
        }
      }
    }

    @keyframes zoomOutCinematic {
      0% {
        transform: scale(1.06);
        opacity: 0.4;
      }
      100% {
        transform: scale(1);
        opacity: 1;
      }
    }

    @keyframes ambientFade {
      0% { opacity: 0; }
      100% { opacity: 0.32; }
    }

    .hero-intro-box {
      max-width: 860px;
      margin: 0 auto;
      text-align: center;

      h1 {
        font-size: 42px;
        font-weight: 900;
        color: #0f172a;
        margin: 12px 0 20px;

        span {
          color: #2e7d32;
        }

        @media (max-width: 768px) {
          font-size: 28px;
        }
      }

      p {
        font-size: 17px;
        color: #475569;
        line-height: 1.7;
        margin: 0 auto 28px;
        max-width: 720px;
      }

      .hero-btns {
        justify-content: center;
      }
    }

    /* Section 1: Hero Section */
    .hero-section {
      padding: 40px 0 50px;
      background: linear-gradient(135deg, #f1fbf4 0%, #ffffff 100%);
      overflow: hidden;
    }

    .hero-grid {
      display: flex;
      align-items: center;
      gap: 60px;
      
      @media(max-width: 959px) {
        flex-direction: column;
        text-align: center;
        gap: 40px;
      }
    }

    .hero-content {
      flex: 1.2;
      
      h1 {
        font-size: 48px;
        font-weight: 900;
        color: #0f172a;
        line-height: 1.25;
        margin: 12px 0 20px;
        
        span {
          color: #2e7d32;
        }
      }
      
      p {
        font-size: 18px;
        color: #475569;
        line-height: 1.7;
        margin-bottom: 36px;
        max-width: 580px;
        
        @media(max-width: 959px) {
          margin-inline: auto;
        }
      }
    }

    .hero-btns {
      display: flex;
      gap: 16px;
      
      @media(max-width: 959px) {
        flex-direction: column;
        align-items: center;
        gap: 12px;
      }
    }

    .hero-visual {
      flex: 0.8;
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 20px;
    }

    .visual-glow-circle {
      position: absolute;
      width: 280px;
      height: 280px;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(76,175,80,0.15) 0%, rgba(255,255,255,0) 70%);
      animation: pulseGlow 4s infinite alternate;
      z-index: 1;
    }

    /* Premium Lottery / Coupon Badge */
    .lottery-coupon-badge {
      display: inline-flex;
      align-items: center;
      gap: 16px;
      background-color: #f7fdf9;
      background-image: 
        radial-gradient(circle at 0 50%, transparent 10px, #f7fdf9 11px), 
        radial-gradient(circle at 100% 50%, transparent 10px, #f7fdf9 11px);
      border: 2px dashed #2e7d32;
      border-radius: 16px;
      padding: 14px 24px;
      margin-bottom: 0px;
      box-shadow: 0 12px 30px rgba(46, 125, 50, 0.07);
      transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
      cursor: pointer;
      text-align: right;
      position: relative;
      z-index: 5;
      max-width: 90%;

      @media(max-width: 959px) {
        margin-inline: auto;
        justify-content: center;
        display: flex;
        width: 92%;
        box-sizing: border-box;
        gap: 12px;
        padding: 14px 20px;
      }
    }

    .lottery-coupon-badge:hover {
      transform: translateY(-4px) scale(1.02);
      box-shadow: 0 20px 40px rgba(46, 125, 50, 0.14);
      border-color: #1b5e20;
      background-color: #ffffff;
      background-image: 
        radial-gradient(circle at 0 50%, transparent 10px, #ffffff 11px), 
        radial-gradient(circle at 100% 50%, transparent 10px, #ffffff 11px);
    }

    .coupon-stamp {
      display: flex;
      align-items: center;
      justify-content: center;
      filter: drop-shadow(0 4px 6px rgba(216, 67, 21, 0.15));
      animation: gentlePulse 2s infinite alternate;
    }

    @keyframes gentlePulse {
      0% { transform: scale(1); }
      100% { transform: scale(1.06); }
    }

    .coupon-divider {
      width: 1px;
      height: 50px;
      border-right: 2px dashed rgba(46, 125, 50, 0.2);
      margin-inline: 4px;
    }

    .coupon-content {
      display: flex;
      flex-direction: column;
      gap: 4px;
      align-items: flex-start;
    }

    .coupon-tag {
      font-size: 11px;
      font-weight: 800;
      color: #ff8f00;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      font-family: 'Noto Sans Arabic', sans-serif;
    }

    .coupon-title {
      font-size: 18px;
      font-weight: 800;
      color: #1b5e20;
      font-family: 'Noto Sans Arabic', sans-serif;
      line-height: 1.4;

      strong {
        color: #2e7d32;
        font-weight: 900;
      }

      @media(max-width: 500px) {
        font-size: 15px;
      }
    }

    /* Faded Slider CSS styles */
    .machine-slider-container {
      position: relative;
      width: 100%;
      height: 340px;
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 2;
    }

    .machine-slide {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0;
      visibility: hidden;
      transform: scale(0.95) translateY(10px);
      transition: all 1.2s cubic-bezier(0.4, 0, 0.2, 1);
      
      &.active {
        opacity: 1;
        visibility: visible;
        transform: scale(1) translateY(0);
        
        .slider-machine-img {
          animation: floatMachine 6s ease-in-out infinite alternate;
        }
      }
    }

    .slider-machine-img {
      max-width: 95%;
      max-height: 300px;
      object-fit: contain;
      filter: drop-shadow(0 20px 40px rgba(0,0,0,0.15));
    }

    /* Section 2: Register Section */
    .register-section {
      padding: 100px 0;
      background: white;
    }

    .section-grid {
      display: flex;
      align-items: center;
      gap: 60px;
      
      &.reverse {
        flex-direction: row-reverse;
      }
      
      @media(max-width: 959px) {
        flex-direction: column !important;
        text-align: center;
        gap: 40px;
      }
    }

    .section-visual {
      flex: 0.9;
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 16px;
      width: 100%;
    }

    .machine-glow-bg {
      position: absolute;
      width: 320px;
      height: 320px;
      border-radius: 50%;
      background: #f1fbf4;
      z-index: 1;
    }

    .machine-img {
      max-width: 100%;
      max-height: 280px;
      object-fit: contain;
      filter: drop-shadow(0 20px 30px rgba(0,0,0,0.15));
      z-index: 2;
      animation: floatMachine 6s ease-in-out infinite alternate;
    }

    .section-content {
      flex: 1.1;
      
      h2 {
        font-size: 34px;
        font-weight: 800;
        color: #0f172a;
        margin: 12px 0 20px;
        line-height: 1.35;
      }
      
      p {
        font-size: 16px;
        color: #475569;
        line-height: 1.7;
        margin-bottom: 24px;
      }
    }

    .benefit-list {
      list-style: none;
      padding: 0;
      margin: 0 0 32px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      
      li {
        display: flex;
        align-items: center;
        gap: 12px;
        font-size: 15px;
        font-weight: 600;
        color: #334155;
        
        @media(max-width: 959px) {
          justify-content: center;
        }
      }
      
      .check-icon {
        color: #2e7d32;
        font-size: 22px;
        width: 22px;
        height: 22px;
      }
    }

    /* Section 3: Booking Section */
    .booking-section {
      padding: 100px 0;
      background: #f8faf9;
    }

    .section-title {
      text-align: center;
      max-width: 700px;
      margin: 0 auto 60px;
      
      h2 {
        font-size: 34px;
        font-weight: 800;
        color: #0f172a;
        margin: 12px 0 16px;
      }
      
      p {
        font-size: 16px;
        color: #475569;
        line-height: 1.7;
      }
    }

    .steps-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 32px;
      margin-bottom: 50px;
      
      @media(max-width: 768px) {
        grid-template-columns: 1fr;
      }
    }

    .step-card {
      background: white;
      padding: 40px 32px;
      border-radius: 20px;
      box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.02), 0 10px 15px -3px rgba(0, 0, 0, 0.03);
      position: relative;
      text-align: center;
      transition: all 0.3s ease;
      border: 1px solid #f1f5f3;
      
      &:hover {
        transform: translateY(-8px);
        box-shadow: 0 20px 25px -5px rgba(0,0,0,0.05);
        border-color: #2e7d32;
      }
      
      .step-num {
        position: absolute;
        top: 24px;
        right: 24px;
        width: 32px;
        height: 32px;
        background: #f1fbf4;
        color: #2e7d32;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: 800;
        font-size: 14px;
      }
      
      .step-icon {
        font-size: 44px;
        width: 44px;
        height: 44px;
        color: #2e7d32;
        margin-bottom: 20px;
      }
      
      h3 {
        font-size: 20px;
        font-weight: 700;
        color: #0f172a;
        margin-bottom: 12px;
      }
      
      p {
        font-size: 14px;
        color: #475569;
        line-height: 1.6;
        margin: 0;
      }
    }

    /* Section 4: Download Section */
    .download-section {
      padding: 100px 0;
      background: white;
    }

    .phone-wrapper {
      flex: 0.9;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    /* Premium Real Mockup Smartphone (Android look) */
    .phone-frame {
      width: 290px;
      height: 590px;
      border: 10px solid #0f172a;
      border-radius: 36px;
      background: #0f172a;
      box-shadow: 0 25px 60px -15px rgba(0, 0, 0, 0.3);
      position: relative;
      overflow: hidden;
      
      .phone-notch {
        position: absolute;
        top: 0;
        left: 50%;
        transform: translateX(-50%);
        width: 140px;
        height: 18px;
        background: #0f172a;
        border-bottom-left-radius: 12px;
        border-bottom-right-radius: 12px;
        z-index: 10;
        
        &::after {
          content: '';
          position: absolute;
          top: 5px;
          left: 50%;
          transform: translateX(-50%);
          width: 50px;
          height: 4px;
          border-radius: 2px;
          background: #334155;
        }
      }
      
      .phone-screen {
        width: 100%;
        height: 100%;
        background: #f8fafc;
        border-radius: 26px;
        overflow-y: auto;
        
        /* Hide scrollbars */
        &::-webkit-scrollbar {
          display: none;
        }
        scrollbar-width: none;
      }
      
      .app-screenshot {
        width: 100%;
        display: block;
      }
    }

    .download-container {
      display: flex;
      align-items: center;
      gap: 32px;
      margin-top: 36px;
      flex-wrap: wrap;
      
      @media(max-width: 959px) {
        justify-content: center;
      }
    }

    /* QR Code design */
    .qr-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      
      .qr-svg-wrapper {
        width: 120px;
        height: 120px;
        padding: 8px;
        background: white;
        border-radius: 12px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.06);
        border: 1px solid #e2e8f0;
      }
      
      .qr-svg {
        width: 100%;
        height: 100%;
      }
      
      .qr-text {
        font-size: 11px;
        color: #64748b;
        font-weight: 600;
      }
    }

    /* Play Store Badge SVG link */
    .play-store-btn {
      display: flex;
      align-items: center;
      gap: 12px;
      background: #0f172a;
      color: white;
      text-decoration: none;
      padding: 10px 24px;
      border-radius: 12px;
      box-shadow: 0 4px 10px rgba(15,23,42,0.15);
      transition: all 0.2s ease;
      height: 60px;
      
      &:hover {
        background: #1e293b;
        transform: translateY(-2px);
      }
      
      .play-icon {
        width: 24px;
        height: 24px;
      }
      
      .btn-text {
        display: flex;
        flex-direction: column;
        text-align: right;
        
        .small-text {
          font-size: 10px;
          opacity: 0.7;
          font-family: 'Noto Sans Arabic', sans-serif;
        }
        
        .large-text {
          font-size: 18px;
          font-weight: 700;
          font-family: 'Outfit', sans-serif;
          letter-spacing: -0.5px;
          line-height: 1.1;
        }
      }
    }

    /* Animations */
    .animate-up {
      opacity: 0;
      transform: translateY(24px);
      animation: fadeInUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }
    
    .animate-fade {
      opacity: 0;
      animation: fadeIn 1s ease-out forwards;
    }

    .delay-1 { animation-delay: 0.15s; }
    .delay-2 { animation-delay: 0.3s; }

    @keyframes fadeInUp {
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    @keyframes fadeIn {
      to {
        opacity: 1;
      }
    }

    @keyframes pulseGlow {
      0% { transform: scale(0.95); opacity: 0.8; }
      100% { transform: scale(1.05); opacity: 1; }
    }

    @keyframes floatLogo {
      0% { transform: translateY(0px) rotate(0deg); }
      100% { transform: translateY(-12px) rotate(2deg); }
    }

    @keyframes floatMachine {
      0% { transform: translateY(0px) rotate(0deg) scale(1); }
      100% { transform: translateY(-10px) rotate(-1.5deg) scale(1.02); }
    }
  `]
})
export class HomeComponent implements OnInit, OnDestroy {
  private dialog = inject(MatDialog);
  private http = inject(HttpClient);
  
  announcements = signal<any[]>([]);
  appQrCodeUrl = signal<string>('');
  showPopupModal = signal(true);
  activePopupSlideIndex = signal(0);
  activeTopSlideIndex = signal(0);
  activeHeroBannerIndex = signal(0);
  activeMachineIndex = signal(0);

  private heroBannerTimer: any;
  private machineInterval: any;
  private topBannerInterval: any;
  private popupBannerInterval: any;

  ngOnInit() {
    this.generateAppQrCode();
    this.fetchAnnouncements();
    this.heroBannerTimer = setInterval(() => {
      this.nextHeroBannerSlide();
    }, 5000);

    this.machineInterval = setInterval(() => {
      this.activeMachineIndex.update(idx => (idx + 1) % 3);
    }, 4000);
  }

  generateAppQrCode() {
    QRCode.toDataURL('https://play.google.com/store/apps/details?id=kissanmadadgar.agrimech.gop.pk', {
      margin: 1,
      width: 240,
      color: { dark: '#1b5e20', light: '#ffffff' }
    }).then(url => {
      this.appQrCodeUrl.set(url);
    }).catch(err => {
      console.warn('Failed to generate app QR code:', err);
    });
  }

  fetchAnnouncements() {
    this.http.get<any[]>(`${environment.apiUrl}/api/auth/android/dashboard-announcements`).subscribe({
      next: (data) => {
        if (data && Array.isArray(data)) {
          const valid = data.filter(a => a.web_banner_url || a.webBannerUrl || a.app_banner_url || a.appBannerUrl);
          this.announcements.set(valid);
          if (valid.length > 0) {
            this.startBannerIntervals();
          }
        }
      },
      error: (err) => {
        console.warn('Dashboard announcements fetch warning:', err);
      }
    });
  }

  startBannerIntervals() {
    if (this.announcements().length > 1) {
      this.topBannerInterval = setInterval(() => {
        this.nextTopSlide();
      }, 5000);

      this.popupBannerInterval = setInterval(() => {
        this.nextPopupSlide();
      }, 5000);
    }
  }

  closePopupModal() {
    this.showPopupModal.set(false);
    if (this.popupBannerInterval) {
      clearInterval(this.popupBannerInterval);
    }
  }

  scrollToDownloadApp() {
    this.closePopupModal();
    const el = document.getElementById('download-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }

  nextTopSlide() {
    const total = this.announcements().length;
    if (total > 0) {
      this.activeTopSlideIndex.update(idx => (idx + 1) % total);
    }
  }

  prevTopSlide() {
    const total = this.announcements().length;
    if (total > 0) {
      this.activeTopSlideIndex.update(idx => (idx - 1 + total) % total);
    }
  }

  setTopSlide(index: number) {
    this.activeTopSlideIndex.set(index);
  }

  nextPopupSlide() {
    const total = this.announcements().length;
    if (total > 0) {
      this.activePopupSlideIndex.update(idx => (idx + 1) % total);
    }
  }

  prevPopupSlide() {
    const total = this.announcements().length;
    if (total > 0) {
      this.activePopupSlideIndex.update(idx => (idx - 1 + total) % total);
    }
  }

  setPopupSlide(index: number) {
    this.activePopupSlideIndex.set(index);
  }

  nextHeroBannerSlide() {
    this.activeHeroBannerIndex.update(idx => (idx + 1) % 2);
  }

  prevHeroBannerSlide() {
    this.activeHeroBannerIndex.update(idx => (idx - 1 + 2) % 2);
  }

  setHeroBannerSlide(index: number) {
    this.activeHeroBannerIndex.set(index);
  }

  ngOnDestroy() {
    if (this.heroBannerTimer) clearInterval(this.heroBannerTimer);
    if (this.machineInterval) clearInterval(this.machineInterval);
    if (this.topBannerInterval) clearInterval(this.topBannerInterval);
    if (this.popupBannerInterval) clearInterval(this.popupBannerInterval);
  }

  openRegisterDialog() {
    this.dialog.open(MachineRegisterModalComponent, {
      width: '92%',
      maxWidth: '880px',
      direction: 'rtl',
      disableClose: true,
      panelClass: 'centered-booking-dialog'
    });
  }
}
