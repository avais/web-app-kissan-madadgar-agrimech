import { Component, inject, OnInit, signal, computed, HostListener, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { MatDialogRef, MatDialogModule, MatDialog } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HttpClient } from '@angular/common/http';
import { environment } from '@env/environment';
import { BookingSuccessAppModalComponent } from '../booking-success-app-modal/booking-success-app-modal.component';

export interface MobileImplementDTO {
  id: number;
  name: string;
  nameUr?: string;
  picture1?: string;
  picture2?: string;
  picture3?: string;
  picture4?: string;
  status?: string;
}

export interface DistrictDTO {
  id: number;
  name: string;
  nameUr?: string;
  nameUrdu?: string;
}

export interface MachineryRegistrationResponse {
  message?: string;
  isOtpSent?: boolean;
}

@Component({
  selector: 'app-machine-register-modal',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule
  ],
  template: `
    <div class="web-register-modal-wrapper" dir="rtl" (click)="$event.stopPropagation()">
      <!-- Top Header Bar -->
      <div class="modal-header">
        <div class="header-brand">
          <div class="brand-icon">
            <mat-icon>agriculture</mat-icon>
          </div>
          <div>
            <h2>زرعی مشینری کی پورٹل رجسٹریشن</h2>
            <span class="header-sub">حکومت پنجاب کلین ائیر پروگرام</span>
          </div>
        </div>
        <button class="close-btn" (click)="close()" title="بند کریں">
          <mat-icon>close</mat-icon>
        </button>
      </div>

      <!-- Horizontal Web Stepper Header -->
      <div class="web-stepper-header">
        <div class="stepper-step" [class.active]="currentStep() === 1" [class.completed]="currentStep() > 1">
          <div class="step-circle">
            <mat-icon *ngIf="currentStep() > 1">check</mat-icon>
            <span *ngIf="currentStep() <= 1">1</span>
          </div>
          <span class="step-label">زرعی مشین کا انتخاب</span>
        </div>

        <div class="stepper-line" [class.completed]="currentStep() > 1"></div>

        <div class="stepper-step" [class.active]="currentStep() === 2" [class.completed]="currentStep() > 2">
          <div class="step-circle">
            <mat-icon *ngIf="currentStep() > 2">check</mat-icon>
            <span *ngIf="currentStep() <= 2">2</span>
          </div>
          <span class="step-label">تعداد اور ضلع</span>
        </div>

        <div class="stepper-line" [class.completed]="currentStep() > 2"></div>

        <div class="stepper-step" [class.active]="currentStep() === 3" [class.completed]="currentStep() > 3">
          <div class="step-circle">
            <mat-icon *ngIf="currentStep() > 3">check</mat-icon>
            <span *ngIf="currentStep() <= 3">3</span>
          </div>
          <span class="step-label">ذاتی معلومات</span>
        </div>

        <div class="stepper-line" [class.completed]="currentStep() > 3" *ngIf="isOtpStepRequired()"></div>

        <div class="stepper-step" [class.active]="currentStep() === 4" *ngIf="isOtpStepRequired()">
          <div class="step-circle">4</div>
          <span class="step-label">او ٹی پی تصدیق</span>
        </div>
      </div>

      <!-- Modal Body Container -->
      <div class="modal-body-content">

        <!-- STEP 1: Machine Selection Grid -->
        <div *ngIf="currentStep() === 1" class="step-panel animate-fade">
          <div class="panel-section-title">
            <mat-icon class="title-icon">view_grid</mat-icon>
            <div>
              <h3>آپ کے پاس کون سی زرعی مشین ہے؟</h3>
              <p>براہ کرم اپنی رجسٹر کی جانے والی مشین کا انتخاب کریں</p>
            </div>
          </div>

          <div class="loading-state" *ngIf="isLoadingImplements()">
            <mat-spinner diameter="32"></mat-spinner>
            <span>مشینوں کی فہرست لوڈ ہو رہی ہے...</span>
          </div>

          <div class="implements-web-grid" *ngIf="!isLoadingImplements()">
            <div 
              *ngFor="let item of implementsList()" 
              class="web-implement-card"
              [class.active]="selectedMachine()?.id === item.id"
              (click)="selectMachine(item)"
            >
              <div class="card-selection-check" *ngIf="selectedMachine()?.id === item.id">
                <mat-icon>check_circle</mat-icon>
              </div>

              <div class="img-wrapper">
                <img [src]="getMachineImage(item)" [alt]="item.nameUr || item.name">
              </div>
              <h4 class="machine-title">{{ item.nameUr || item.name }}</h4>
            </div>
          </div>

          <!-- Step 1 Footer Action -->
          <div class="panel-footer">
            <span class="hint-text" *ngIf="!selectedMachine()">آگے بڑھنے کے لیے مشین منتخب کریں</span>
            <button 
              mat-flat-button 
              color="primary" 
              class="action-next-btn"
              [disabled]="!selectedMachine()"
              (click)="currentStep.set(2)"
            >
              <span>اگلا قدم</span>
              <mat-icon>arrow_back</mat-icon>
            </button>
          </div>
        </div>

        <!-- STEP 2: Quantity & District Selection -->
        <div *ngIf="currentStep() === 2" class="step-panel animate-fade">
          <div class="two-col-layout">
            <!-- Left Column: Selected Machine Summary Card -->
            <div class="summary-side-card">
              <div class="pcap-tag">
                <mat-icon>verified</mat-icon>
                <span>پنجاب کلین ائیر پروگرام (PCAP)</span>
              </div>
              
              <div class="summary-machine-img">
                <img [src]="selectedMachine()?.picture1 || getFallbackImage(selectedMachine()?.nameUr || selectedMachine()?.name || '')">
              </div>

              <h3 class="summary-machine-name">{{ selectedMachine()?.nameUr || selectedMachine()?.name }}</h3>
              <span class="summary-sub">منتخب کردہ زرعی مشینری</span>

              <!-- Agla & Peechla Buttons Row -->
              <div class="summary-nav-row">
                <button mat-button class="action-prev-btn" (click)="currentStep.set(1)">
                  <mat-icon>arrow_forward</mat-icon>
                  <span>پچھلا قدم</span>
                </button>

                <button 
                  mat-flat-button 
                  color="primary" 
                  class="action-next-btn"
                  [disabled]="!selectedDistrictId"
                  (click)="goToStep3()"
                >
                  <span>اگلا قدم</span>
                  <mat-icon>arrow_back</mat-icon>
                </button>
              </div>
            </div>

            <!-- Right Column: Quantity & Searchable District Controls -->
            <div class="controls-side-card">
              <div class="control-group">
                <label class="control-label">
                  <mat-icon>pin</mat-icon>
                  <span>آپ کے پاس کتنی مشینیں ہیں؟</span>
                </label>
                <div class="web-qty-counter">
                  <button type="button" class="qty-btn" (click)="decrementQty()">
                    <mat-icon>remove</mat-icon>
                  </button>
                  <span class="qty-val">{{ quantity() }}</span>
                  <button type="button" class="qty-btn" (click)="incrementQty()">
                    <mat-icon>add</mat-icon>
                  </button>
                </div>
              </div>

              <!-- Searchable Filterable District Dropdown -->
              <div class="control-group">
                <label class="control-label">
                  <mat-icon>location_city</mat-icon>
                  <span>ضلع منتخب کریں <span class="req">*</span></span>
                </label>

                <div class="custom-searchable-select" (click)="$event.stopPropagation()">
                  <!-- Trigger Box -->
                  <div 
                    class="select-trigger-box" 
                    [class.open]="isDistrictDropdownOpen()" 
                    (click)="toggleDistrictDropdown()"
                  >
                    <span class="selected-text" [class.placeholder]="!selectedDistrictId">
                      {{ getSelectedDistrictName() }}
                    </span>
                    <mat-icon class="arrow-icon">{{ isDistrictDropdownOpen() ? 'arrow_drop_up' : 'arrow_drop_down' }}</mat-icon>
                  </div>

                  <!-- Upward Filterable Options Panel -->
                  <div class="dropdown-panel animate-fade" *ngIf="isDistrictDropdownOpen()">
                    <!-- Search Input Box -->
                    <div class="search-box-header">
                      <mat-icon class="search-icon">search</mat-icon>
                      <input 
                        type="text" 
                        class="search-input" 
                        placeholder="ضلع کا نام تلاش کریں..." 
                        [ngModel]="districtSearchQuery()" 
                        (ngModelChange)="districtSearchQuery.set($event)"
                        (click)="$event.stopPropagation()"
                      >
                      <button type="button" class="clear-search-btn" *ngIf="districtSearchQuery()" (click)="districtSearchQuery.set('')">
                        <mat-icon>clear</mat-icon>
                      </button>
                    </div>

                    <!-- Scrollable Padded Options List -->
                    <div class="options-list">
                      <div 
                        *ngFor="let d of filteredDistricts()" 
                        class="option-item" 
                        [class.selected]="selectedDistrictId === d.id"
                        (click)="selectDistrict(d)"
                      >
                        <span class="option-name">{{ getDistrictDisplayName(d) }}</span>
                        <mat-icon class="check-icon" *ngIf="selectedDistrictId === d.id">check</mat-icon>
                      </div>

                      <div class="no-results-msg" *ngIf="filteredDistricts().length === 0">
                        <span>کوئی ضلع نہیں ملا</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- STEP 3: Personal Info Form -->
        <div *ngIf="currentStep() === 3" class="step-panel animate-fade">
          <div class="two-col-layout">
            <!-- Left Column: Final Summary -->
            <div class="summary-side-card">
              <div class="summary-header-row">
                <mat-icon class="green-icon">check_circle</mat-icon>
                <span class="summary-header-title">مشینری کے اختیارات</span>
              </div>

              <div class="summary-details-list">
                <div class="summary-item">
                  <span class="lbl">زرعی مشین:</span>
                  <span class="val highlight">{{ selectedMachine()?.nameUr || selectedMachine()?.name }}</span>
                </div>
                <div class="summary-item">
                  <span class="lbl">تعداد:</span>
                  <span class="val">{{ quantity() }} عدد</span>
                </div>
                <div class="summary-item">
                  <span class="lbl">ضلع:</span>
                  <span class="val">{{ getSelectedDistrictName() }}</span>
                </div>
              </div>

              <!-- Agla & Peechla Buttons Row under Machinery Options -->
              <div class="summary-nav-row">
                <button mat-button class="action-prev-btn" (click)="currentStep.set(2)">
                  <mat-icon>arrow_forward</mat-icon>
                  <span>پچھلا قدم</span>
                </button>

                <button 
                  mat-flat-button 
                  color="primary" 
                  class="action-submit-btn"
                  [disabled]="isSubmitting() || userForm.invalid || !isCaptchaValid()"
                  (click)="onSubmitRegistration()"
                >
                  <mat-spinner diameter="18" *ngIf="isSubmitting()"></mat-spinner>
                  <span *ngIf="!isSubmitting()">
                    تصدیق کریں
                    <mat-icon>check_circle</mat-icon>
                  </span>
                </button>
              </div>
            </div>

            <!-- Right Column: User Info Inputs -->
            <div class="controls-side-card">
              <!-- Error Banner Alert if API returns Error -->
              <div class="error-alert-box animate-fade" *ngIf="errorMessage()">
                <mat-icon>error_outline</mat-icon>
                <span>{{ errorMessage() }}</span>
                <button type="button" class="close-alert-btn" (click)="errorMessage.set(null)">
                  <mat-icon>close</mat-icon>
                </button>
              </div>

              <form [formGroup]="userForm" (ngSubmit)="onSubmitRegistration()" class="web-form-inputs">
                <div class="web-input-group">
                  <label class="field-label">پورا نام <span class="req">*</span></label>
                  <div class="input-box">
                    <mat-icon class="field-icon">person</mat-icon>
                    <input type="text" formControlName="fullName" placeholder="پورا نام درج کریں" class="inner-input">
                  </div>
                </div>

                <div class="web-input-group">
                  <label class="field-label">شناختی کارڈ نمبر (CNIC) <span class="req">*</span></label>
                  <div class="input-box">
                    <mat-icon class="field-icon">badge</mat-icon>
                    <input type="text" formControlName="cnic" placeholder="_____-_______-_" class="inner-input" (input)="formatCnic($event)">
                  </div>
                </div>

                <div class="web-input-group">
                  <label class="field-label">موبائل نمبر <span class="req">*</span></label>
                  <div class="input-box">
                    <mat-icon class="field-icon">phone_android</mat-icon>
                    <input type="text" formControlName="mobileNumber" placeholder="03XX-XXXXXXX" class="inner-input" (input)="formatMobile($event)">
                  </div>
                </div>

                <!-- Production Grade CAPTCHA Section (Side-by-Side Inline Row) -->
                <div class="web-input-group captcha-group">
                  <label class="field-label">کیپچا کوڈ کی تصدیق کریں <span class="req">*</span></label>
                  <div class="captcha-inline-row">
                    <div class="captcha-box-container">
                      <canvas #captchaCanvas width="135" height="38" class="captcha-canvas"></canvas>
                      <div class="captcha-actions">
                        <button type="button" class="captcha-action-btn" (click)="generateCaptcha()" title="نیا کوڈ حاصل کریں">
                          <mat-icon>refresh</mat-icon>
                        </button>
                        <button type="button" class="captcha-action-btn" (click)="speakCaptcha()" title="کوڈ سنیں">
                          <mat-icon>volume_up</mat-icon>
                        </button>
                      </div>
                    </div>
                    <div class="input-box captcha-input-box" [class.has-error]="userCaptchaInput && !isCaptchaValid()">
                      <mat-icon class="field-icon">verified_user</mat-icon>
                      <input 
                        type="text" 
                        [(ngModel)]="userCaptchaInput" 
                        [ngModelOptions]="{standalone: true}"
                        placeholder="کوڈ درج کریں" 
                        maxlength="6" 
                        class="inner-input"
                      >
                    </div>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>

        <!-- STEP 4: OTP Verification Screen -->
        <div *ngIf="currentStep() === 4" class="step-panel animate-fade">
          <div class="otp-verification-card">
            <div class="otp-header-box">
              <div class="otp-icon-circle">
                <mat-icon>phonelink_ring</mat-icon>
              </div>
              <h3>او ٹی پی (OTP) کوڈ کی تصدیق کریں</h3>
              <p class="otp-subtitle">
                ہم نے آپ کے موبائل نمبر <strong dir="ltr">{{ userForm.value.mobileNumber }}</strong> پر 4 ہندسوں کا او ٹی پی بھیج دیا ہے۔
              </p>
            </div>

            <!-- OTP Message Alert -->
            <div class="info-alert-box" *ngIf="otpMessage()">
              <mat-icon>info</mat-icon>
              <span>{{ otpMessage() }}</span>
            </div>

            <!-- Error Alert -->
            <div class="error-alert-box animate-fade" *ngIf="errorMessage()">
              <mat-icon>error_outline</mat-icon>
              <span>{{ errorMessage() }}</span>
            </div>

            <!-- 4 Digit Input Boxes -->
            <div class="otp-boxes-wrapper" dir="ltr">
              <input 
                type="tel" 
                class="otp-digit-box" 
                [ngModel]="otpDigits()[0]" 
                (ngModelChange)="updateOtpDigit(0, $event)"
                (keyup)="onOtpDigitKeyUp($event, 0)" 
                id="reg-otp-0" 
                maxlength="1"
                inputmode="numeric"
              >
              <input 
                type="tel" 
                class="otp-digit-box" 
                [ngModel]="otpDigits()[1]" 
                (ngModelChange)="updateOtpDigit(1, $event)"
                (keyup)="onOtpDigitKeyUp($event, 1)" 
                id="reg-otp-1" 
                maxlength="1"
                inputmode="numeric"
              >
              <input 
                type="tel" 
                class="otp-digit-box" 
                [ngModel]="otpDigits()[2]" 
                (ngModelChange)="updateOtpDigit(2, $event)"
                (keyup)="onOtpDigitKeyUp($event, 2)" 
                id="reg-otp-2" 
                maxlength="1"
                inputmode="numeric"
              >
              <input 
                type="tel" 
                class="otp-digit-box" 
                [ngModel]="otpDigits()[3]" 
                (ngModelChange)="updateOtpDigit(3, $event)"
                (keyup)="onOtpDigitKeyUp($event, 3)" 
                id="reg-otp-3" 
                maxlength="1"
                inputmode="numeric"
              >
            </div>

            <!-- Resend Timer & Action -->
            <div class="otp-resend-row">
              <span class="timer-label" *ngIf="resendTimer() > 0">
                دوبارہ کوڈ بھیجیں: <strong>00:{{ resendTimer() < 10 ? '0' + resendTimer() : resendTimer() }}</strong>
              </span>
              <button 
                type="button" 
                class="resend-link-btn" 
                *ngIf="resendTimer() === 0" 
                (click)="resendOtp()"
              >
                <mat-icon>refresh</mat-icon>
                <span>دوبارہ کوڈ بھیجیں</span>
              </button>
            </div>

            <!-- Submit Verification Button -->
            <div class="otp-actions">
              <button 
                mat-flat-button 
                color="primary" 
                class="action-submit-btn wide"
                [disabled]="isVerifyingOtp() || !isOtpComplete()"
                (click)="verifyOtp()"
              >
                <mat-spinner diameter="20" *ngIf="isVerifyingOtp()"></mat-spinner>
                <span *ngIf="!isVerifyingOtp()">
                  او ٹی پی تصدیق کریں اور مکمل کریں
                  <mat-icon>verified</mat-icon>
                </span>
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  `,
  styles: [`
    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;600;700;800;900&display=swap');

    .web-register-modal-wrapper {
      font-family: 'Noto Sans Arabic', sans-serif;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      max-height: 88vh;
      direction: rtl;
      color: #1e293b;
      border-radius: 20px;
    }

    /* Modal Header Bar */
    .modal-header {
      background: linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%);
      color: white;
      padding: 16px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;

      .header-brand {
        display: flex;
        align-items: center;
        gap: 12px;

        .brand-icon {
          width: 42px;
          height: 42px;
          background: rgba(255, 255, 255, 0.18);
          border-radius: 12px;
          display: flex;
          align-items: center;
          justify-content: center;
          mat-icon { font-size: 24px; width: 24px; height: 24px; color: #ffffff; }
        }

        h2 { margin: 0; font-size: 19px; font-weight: 800; color: #ffffff; }
        .header-sub { font-size: 12px; opacity: 0.9; }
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
    }

    /* Web Stepper Header */
    .web-stepper-header {
      display: flex;
      align-items: center;
      justify-content: center;
      background: #f8fafc;
      padding: 14px 28px;
      border-bottom: 1px solid #e2e8f0;
      gap: 16px;

      .stepper-step {
        display: flex;
        align-items: center;
        gap: 10px;
        opacity: 0.6;
        transition: all 0.2s ease;

        &.active, &.completed {
          opacity: 1;
        }

        .step-circle {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          background: #cbd5e1;
          color: white;
          font-weight: 800;
          font-size: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          mat-icon { font-size: 18px; width: 18px; height: 18px; }
        }

        &.active .step-circle {
          background: #16a34a;
          box-shadow: 0 0 0 4px rgba(22, 163, 74, 0.15);
        }

        &.completed .step-circle {
          background: #16a34a;
        }

        .step-label {
          font-size: 14px;
          font-weight: 700;
          color: #1e293b;
        }
      }

      .stepper-line {
        flex: 1;
        max-width: 80px;
        height: 2px;
        background: #cbd5e1;
        &.completed { background: #16a34a; }
      }
    }

    /* Modal Body Content */
    .modal-body-content {
      padding: 24px;
    }

    .step-panel {
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .panel-section-title {
      display: flex;
      align-items: center;
      gap: 12px;

      .title-icon {
        color: #16a34a;
        font-size: 28px;
        width: 28px;
        height: 28px;
      }

      h3 { margin: 0; font-size: 18px; font-weight: 800; color: #0f172a; }
      p { margin: 2px 0 0; font-size: 13px; color: #64748b; }
    }

    .loading-state {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      padding: 40px;
      color: #64748b;
      font-weight: 600;
    }

    /* Error & Info Alerts */
    .error-alert-box {
      background: #fef2f2;
      border: 1px solid #fca5a5;
      border-radius: 12px;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      gap: 10px;
      color: #991b1b;
      font-size: 13px;
      font-weight: 700;

      mat-icon { font-size: 20px; width: 20px; height: 20px; color: #dc2626; }

      .close-alert-btn {
        margin-right: auto;
        background: none;
        border: none;
        color: #991b1b;
        cursor: pointer;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
      }
    }

    .info-alert-box {
      background: #f0fdf4;
      border: 1px solid #86efac;
      border-radius: 12px;
      padding: 12px 16px;
      display: flex;
      align-items: center;
      gap: 10px;
      color: #166534;
      font-size: 13px;
      font-weight: 700;
      mat-icon { font-size: 20px; width: 20px; height: 20px; color: #16a34a; }
    }

    /* Implements Web Grid */
    .implements-web-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 16px;

      @media (max-width: 768px) {
        grid-template-columns: repeat(2, 1fr);
      }
    }

    .web-implement-card {
      background: #ffffff;
      border: 2px solid #e2e8f0;
      border-radius: 16px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      cursor: pointer;
      position: relative;
      transition: all 0.25s ease;

      &:hover {
        border-color: #86efac;
        transform: translateY(-2px);
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.04);
      }

      &.active {
        border-color: #16a34a;
        background: #f0fdf4;
        box-shadow: 0 4px 16px rgba(22, 163, 74, 0.15);
      }

      .card-selection-check {
        position: absolute;
        top: 10px;
        right: 10px;
        color: #16a34a;
        mat-icon { font-size: 22px; width: 22px; height: 22px; }
      }

      .img-wrapper {
        width: 100%;
        height: 110px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #f8fafc;
        border-radius: 12px;
        padding: 8px;

        img {
          max-width: 100%;
          max-height: 100%;
          object-fit: contain;
        }
      }

      .machine-title {
        margin: 0;
        font-size: 15px;
        font-weight: 800;
        color: #0f172a;
        text-align: center;
      }
    }

    /* 2 Column Step Layout */
    .two-col-layout {
      display: grid;
      grid-template-columns: 240px 1fr;
      gap: 20px;
      align-items: start;

      @media (max-width: 768px) {
        grid-template-columns: 1fr;
      }
    }

    .summary-side-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 18px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 14px;
      text-align: center;

      .pcap-tag {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: #e8f5e9;
        border: 1px solid #a5d6a7;
        border-radius: 16px;
        padding: 4px 10px;
        color: #15803d;
        font-size: 11px;
        font-weight: 700;
        mat-icon { font-size: 14px; width: 14px; height: 14px; }
      }

      .summary-machine-img {
        width: 120px;
        height: 90px;
        display: flex;
        align-items: center;
        justify-content: center;
        img { max-width: 100%; max-height: 100%; object-fit: contain; }
      }

      .summary-machine-name {
        margin: 0; font-size: 17px; font-weight: 900; color: #0f172a;
      }

      .summary-sub { font-size: 12px; color: #64748b; }
    }

    .summary-header-row {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 6px;
      .green-icon { color: #16a34a; font-size: 22px; width: 22px; height: 22px; }
      .summary-header-title { font-size: 15px; font-weight: 800; color: #0f172a; }
    }

    .summary-details-list {
      width: 100%;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .summary-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 13px;
      .lbl { color: #64748b; font-weight: 600; }
      .val { color: #0f172a; font-weight: 700; &.highlight { color: #15803d; font-weight: 800; } }
    }

    .controls-side-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    .control-group {
      display: flex;
      flex-direction: column;
      gap: 8px;

      .control-label {
        font-size: 14px;
        font-weight: 700;
        color: #334155;
        display: flex;
        align-items: center;
        gap: 6px;
        mat-icon { font-size: 18px; width: 18px; height: 18px; color: #16a34a; }
        .req { color: #ef4444; }
      }
    }

    .web-qty-counter {
      display: flex;
      align-items: center;
      gap: 16px;

      .qty-btn {
        width: 40px;
        height: 40px;
        border-radius: 10px;
        border: 1.5px solid #cbd5e1;
        background: #ffffff;
        color: #15803d;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        transition: all 0.2s ease;
        &:hover { border-color: #16a34a; background: #f0fdf4; }
        mat-icon { font-size: 20px; width: 20px; height: 20px; }
      }

      .qty-val {
        font-size: 18px;
        font-weight: 900;
        color: #0f172a;
        min-width: 24px;
        text-align: center;
      }
    }

    /* CUSTOM SEARCHABLE SELECT WITH UPWARD PADDING PANEL */
    .custom-searchable-select {
      position: relative;
      width: 100%;
    }

    .select-trigger-box {
      border: 1.5px solid #cbd5e1;
      border-radius: 12px;
      height: 48px;
      padding: 0 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      background: #ffffff;
      cursor: pointer;
      transition: all 0.2s ease;

      &:hover, &.open {
        border-color: #16a34a;
        box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.12);
      }

      .selected-text {
        font-size: 14px;
        font-weight: 700;
        color: #0f172a;
        padding-right: 4px;
        &.placeholder { color: #94a3b8; font-weight: 600; }
      }

      .arrow-icon {
        color: #64748b;
        font-size: 22px;
        width: 22px;
        height: 22px;
      }
    }

    .dropdown-panel {
      position: absolute;
      bottom: calc(100% + 6px);
      left: 0;
      right: 0;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 14px;
      box-shadow: 0 -10px 25px rgba(0, 0, 0, 0.15);
      z-index: 1000;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }

    .search-box-header {
      padding: 10px 14px;
      border-bottom: 1px solid #f1f5f9;
      display: flex;
      align-items: center;
      gap: 8px;
      background: #f8fafc;

      .search-icon {
        color: #16a34a;
        font-size: 20px;
        width: 20px;
        height: 20px;
      }

      .search-input {
        width: 100%;
        border: none;
        outline: none;
        background: transparent;
        font-size: 13px;
        font-weight: 700;
        color: #0f172a;
        font-family: inherit;
      }

      .clear-search-btn {
        background: none;
        border: none;
        color: #94a3b8;
        cursor: pointer;
        padding: 0;
        display: flex;
        align-items: center;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
      }
    }

    .options-list {
      max-height: 260px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;

      .option-item {
        padding: 10px 20px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        cursor: pointer;
        transition: background 0.15s ease;
        border-bottom: 1px solid #f8fafc;

        &:last-child { border-bottom: none; }

        &:hover {
          background: #f0fdf4;
          .option-name { color: #16a34a; }
        }

        &.selected {
          background: #e8f5e9;
          .option-name { color: #15803d; font-weight: 800; }
        }

        .option-name {
          font-size: 14px;
          font-weight: 700;
          color: #334155;
          padding-right: 4px;
        }

        .check-icon {
          color: #16a34a;
          font-size: 18px;
          width: 18px;
          height: 18px;
        }
      }

      .no-results-msg {
        padding: 16px;
        text-align: center;
        color: #94a3b8;
        font-size: 13px;
        font-weight: 600;
      }
    }

    /* Web Inputs Form */
    .web-form-inputs {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .web-input-group {
      display: flex;
      flex-direction: column;
      gap: 4px;

      .field-label {
        font-size: 12px;
        font-weight: 700;
        color: #334155;
        .req { color: #ef4444; }
      }

      .input-box {
        border: 1.5px solid #cbd5e1;
        border-radius: 10px;
        height: 40px;
        padding: 0 10px;
        display: flex;
        align-items: center;
        background: #ffffff;

        &:focus-within {
          border-color: #16a34a;
          box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.15);
        }

        .field-icon {
          color: #16a34a;
          font-size: 18px;
          width: 18px;
          height: 18px;
          margin-left: 6px;
        }

        .inner-input {
          width: 100%;
          height: 100%;
          border: none;
          outline: none;
          background: transparent;
          font-size: 13px;
          font-weight: 700;
          color: #0f172a;
          font-family: inherit;
        }
      }

      &.captcha-group {
        .captcha-inline-row {
          display: flex;
          align-items: center;
          gap: 10px;

          .captcha-box-container {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-shrink: 0;

            .captcha-canvas {
              border-radius: 8px;
              border: 1.5px solid #a5d6a7;
              background: #f1f8e9;
              box-shadow: inset 0 1px 3px rgba(0,0,0,0.06);
            }

            .captcha-actions {
              display: flex;
              flex-direction: column;
              gap: 3px;

              .captcha-action-btn {
                width: 26px;
                height: 17px;
                border-radius: 4px;
                border: 1px solid #cbd5e1;
                background: #ffffff;
                color: #1b5e20;
                display: flex;
                align-items: center;
                justify-content: center;
                cursor: pointer;
                transition: all 0.2s ease;
                &:hover { background: #e8f5e9; border-color: #16a34a; }
                mat-icon { font-size: 13px; width: 13px; height: 13px; }
              }
            }
          }

          .captcha-input-box {
            flex: 1;
            height: 38px;
          }
        }
      }
    }

    /* STEP 4: OTP VERIFICATION CARD STYLES */
    .otp-verification-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 12px 18px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      max-width: 460px;
      margin: 0 auto;
      text-align: center;
    }

    .otp-header-box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;

      .otp-icon-circle {
        width: 36px;
        height: 36px;
        border-radius: 50%;
        background: #f0fdf4;
        border: 2px solid #86efac;
        color: #16a34a;
        display: flex;
        align-items: center;
        justify-content: center;
        mat-icon { font-size: 20px; width: 20px; height: 20px; }
      }

      h3 { margin: 0; font-size: 16px; font-weight: 900; color: #0f172a; }
      .otp-subtitle { font-size: 12px; color: #64748b; margin: 0; }
    }

    .otp-boxes-wrapper {
      display: flex;
      gap: 8px;
      justify-content: center;
      margin: 2px 0;

      .otp-digit-box {
        width: 42px;
        height: 44px;
        border-radius: 8px;
        border: 2px solid #cbd5e1;
        text-align: center;
        font-size: 20px;
        font-weight: 800;
        color: #0f172a;
        outline: none;
        transition: all 0.2s ease;

        &:focus {
          border-color: #16a34a;
          box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.15);
          background: #f0fdf4;
        }
      }
    }

    .otp-resend-row {
      display: flex;
      align-items: center;
      gap: 8px;

      .timer-label { font-size: 13px; color: #64748b; font-weight: 600; }

      .resend-link-btn {
        background: none;
        border: none;
        color: #16a34a;
        font-size: 14px;
        font-weight: 800;
        cursor: pointer;
        display: flex;
        align-items: center;
        gap: 4px;
        &:hover { text-decoration: underline; }
        mat-icon { font-size: 18px; width: 18px; height: 18px; }
      }
    }

    .otp-actions {
      width: 100%;
    }

    /* Footer Action Bar */
    .panel-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-top: 14px;
      border-top: 1px solid #e2e8f0;

      .hint-text {
        font-size: 13px;
        color: #94a3b8;
        font-weight: 600;
      }

      .action-prev-btn {
        color: #64748b;
        font-weight: 700;
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .action-next-btn, .action-submit-btn {
        height: 46px;
        padding: 0 28px;
        border-radius: 12px;
        background: #16a34a !important;
        color: white !important;
        font-size: 15px;
        font-weight: 800;
        display: flex;
        align-items: center;
        gap: 8px;
        box-shadow: 0 4px 12px rgba(22, 163, 74, 0.2);

        &.wide { width: 100%; justify-content: center; }

        &:disabled {
          background: #cbd5e1 !important;
          color: #f8fafc !important;
          box-shadow: none;
        }
      }
    }

    .animate-fade {
      animation: fadeIn 0.25s ease-in-out;
    }
    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }
  `]
})
export class MachineRegisterModalComponent implements OnInit {
  private ref = inject(MatDialogRef<MachineRegisterModalComponent>);
  private dialog = inject(MatDialog);
  private fb = inject(FormBuilder);
  private http = inject(HttpClient);

  implementsList = signal<MobileImplementDTO[]>([]);
  districtsList = signal<DistrictDTO[]>([]);
  isLoadingImplements = signal(true);
  isLoadingDistricts = signal(true);

  currentStep = signal<number>(1);
  isOtpStepRequired = signal<boolean>(false);

  selectedMachine = signal<MobileImplementDTO | null>(null);
  quantity = signal<number>(1);
  selectedDistrictId: number | null = null;

  isDistrictDropdownOpen = signal<boolean>(false);
  districtSearchQuery = signal<string>('');

  filteredDistricts = computed(() => {
    const query = this.districtSearchQuery().toLowerCase().trim();
    const list = this.districtsList();
    if (!query) return list;
    return list.filter(d => {
      const nameEn = (d.name || '').toLowerCase();
      const nameUr = (d.nameUr || d.nameUrdu || this.getDistrictDisplayName(d)).toLowerCase();
      return nameEn.includes(query) || nameUr.includes(query);
    });
  });

  isSubmitting = signal(false);
  isVerifyingOtp = signal(false);
  errorMessage = signal<string | null>(null);
  otpMessage = signal<string | null>(null);

  otpDigits = signal<string[]>(['', '', '', '']);
  resendTimer = signal<number>(60);
  private timerInterval: any = null;

  userForm = this.fb.group({
    fullName: ['', [Validators.required, Validators.minLength(3)]],
    cnic: ['', [Validators.required, Validators.pattern(/^\d{5}-\d{7}-\d{1}$/)]],
    mobileNumber: ['', [Validators.required, Validators.pattern(/^03\d{2}-\d{7}$/)]]
  });

  @HostListener('document:click')
  onDocumentClick() {
    this.isDistrictDropdownOpen.set(false);
  }

  ngOnInit() {
    this.fetchImplements();
    this.fetchDistricts();
  }

  toggleDistrictDropdown() {
    this.isDistrictDropdownOpen.update(v => !v);
    if (!this.isDistrictDropdownOpen()) {
      this.districtSearchQuery.set('');
    }
  }

  selectDistrict(district: DistrictDTO) {
    this.selectedDistrictId = district.id;
    this.isDistrictDropdownOpen.set(false);
    this.districtSearchQuery.set('');
  }

  fetchImplements() {
    this.http.get<MobileImplementDTO[]>(`${environment.apiUrl}/api/auth/android/implements`).subscribe({
      next: (res) => {
        this.isLoadingImplements.set(false);
        if (res && res.length > 0) {
          this.implementsList.set(res);
        } else {
          this.useFallbackImplements();
        }
      },
      error: () => {
        this.isLoadingImplements.set(false);
        this.useFallbackImplements();
      }
    });
  }

  fetchDistricts() {
    this.http.get<DistrictDTO[]>(`${environment.apiUrl}/api/auth/android/districts`).subscribe({
      next: (res) => {
        this.isLoadingDistricts.set(false);
        if (res && res.length > 0) {
          this.districtsList.set(res);
          this.selectedDistrictId = res[0].id;
        } else {
          this.useFallbackDistricts();
        }
      },
      error: () => {
        this.isLoadingDistricts.set(false);
        this.useFallbackDistricts();
      }
    });
  }

  useFallbackImplements() {
    this.implementsList.set([
      { id: 1, name: 'Baler', nameUr: 'بیلر', picture1: 'assets/machine_3.png' },
      { id: 2, name: 'Super Seeder', nameUr: 'سُوپَر سیڈّر', picture1: 'assets/machine_2.png' },
      { id: 3, name: 'Harvester', nameUr: 'ہارویسٹر', picture1: 'assets/machine_1.png' },
      { id: 4, name: 'Other Machines', nameUr: 'دیگر مشینیں', picture1: 'assets/machine_3.png' }
    ]);
  }

  useFallbackDistricts() {
    const list = [
      { id: 101, name: 'Lahore', nameUr: 'لاہور' },
      { id: 102, name: 'Faisalabad', nameUr: 'فیصل آباد' },
      { id: 103, name: 'Gujranwala', nameUr: 'گوجرانوالہ' },
      { id: 104, name: 'Bahawalpur', nameUr: 'بہاولپور' },
      { id: 105, name: 'Multan', nameUr: 'ملتان' }
    ];
    this.districtsList.set(list);
    this.selectedDistrictId = list[0].id;
  }

  getMachineImage(item: MobileImplementDTO): string {
    const name = (item.nameUr || item.name || '').toLowerCase();
    if (name.includes('سیڈّر') || name.includes('seeder')) return 'assets/machine_2.png';
    if (name.includes('ہارویسٹر') || name.includes('harvester')) return 'assets/machine_1.png';
    if (name.includes('بیلر') || name.includes('baler')) return 'assets/machine_3.png';
    return item.picture1 || 'assets/machine_3.png';
  }

  getFallbackImage(name?: string): string {
    if (!name) return 'assets/machine_3.png';
    const lower = name.toLowerCase();
    if (lower.includes('سیڈّر') || lower.includes('seeder')) return 'assets/machine_2.png';
    if (lower.includes('ہارویسٹر') || lower.includes('harvester')) return 'assets/machine_1.png';
    return 'assets/machine_3.png';
  }

  selectMachine(item: MobileImplementDTO) {
    this.selectedMachine.set(item);
  }

  incrementQty() {
    this.quantity.update(q => q + 1);
  }

  decrementQty() {
    if (this.quantity() > 1) {
      this.quantity.update(q => q - 1);
    }
  }

  private urduDistrictsMap: Record<string, string> = {
    'faisalabad': 'فیصل آباد',
    'lahore': 'لاہور',
    'gujranwala': 'گوجرانوالہ',
    'rawalpindi': 'راولپنڈی',
    'multan': 'ملتان',
    'bahawalpur': 'بہاولپور',
    'sargodha': 'سرگودھا',
    'sialkot': 'سیالکوٹ',
    'sheikhupura': 'شیخوپورہ',
    'rahim yar khan': 'رحیم یار خان',
    'rahimyar khan': 'رحیم یار خان',
    'sahiwal': 'ساہیوال',
    'okara': 'اوکاڑہ',
    'kasur': 'قصور',
    'dera ghazi khan': 'ڈیرہ غازی خان',
    'dg khan': 'ڈیرہ غازی خان',
    'muzaffargarh': 'مظفر گڑھ',
    'jhang': 'جھنگ',
    'khanewal': 'خانیوال',
    'vehari': 'وہاڑی',
    'bahawalnagar': 'بہاولنگر',
    'chakwal': 'چکوال',
    'gujrat': 'گجرات',
    'hafizabad': 'حافظ آباد',
    'jhelum': 'جہلم',
    'khushab': 'خوشاب',
    'layyah': 'لیہ',
    'lodhran': 'لودھراں',
    'mandi bahauddin': 'منڈی بہاؤالدین',
    'mianwali': 'میانوالی',
    'nankana sahib': 'ننکانہ صاحب',
    'narowal': 'ناروال',
    'pakpattan': 'پاکپتن',
    'rajanpur': 'راجن پور',
    'toba tek singh': 'ٹوبہ ٹیک سنگھ',
    'attock': 'اٹک',
    'bhakkar': 'بھکر',
    'chiniot': 'چنیوٹ'
  };

  getDistrictDisplayName(d?: DistrictDTO | null): string {
    if (!d) return 'غیر منتخب';
    if (d.nameUrdu && d.nameUrdu.trim()) return d.nameUrdu.trim();
    if (d.nameUr && d.nameUr.trim()) return d.nameUr.trim();
    const key = (d.name || '').toLowerCase().trim();
    return this.urduDistrictsMap[key] || d.name || 'غیر منتخب';
  }

  getSelectedDistrictName(): string {
    const found = this.districtsList().find(d => d.id === this.selectedDistrictId);
    return found ? this.getDistrictDisplayName(found) : 'ضلع منتخب کریں';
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
    this.userForm.patchValue({ cnic: event.target.value });
  }

  formatMobile(event: any) {
    let val = event.target.value.replace(/\D/g, '');
    if (val.length > 4) {
      val = val.substring(0, 4) + '-' + val.substring(4, 11);
    }
    event.target.value = val.substring(0, 12);
    this.userForm.patchValue({ mobileNumber: event.target.value });
  }

  onSubmitRegistration() {
    if (this.userForm.invalid || !this.selectedMachine()) return;

    if (!this.isCaptchaValid()) {
      this.errorMessage.set('کیپچا کوڈ غلط ہے۔ براہ کرم دوبارہ درج کریں۔');
      this.generateCaptcha();
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set(null);
    const formVal = this.userForm.value;

    const body = {
      machines: [
        {
          implementId: this.selectedMachine()?.id,
          number: this.quantity(),
          districtId: this.selectedDistrictId
        }
      ],
      userInfo: {
        fullName: formVal.fullName,
        cnic: formVal.cnic,
        mobileNumber: formVal.mobileNumber
      }
    };

    this.http.post<MachineryRegistrationResponse>(`${environment.apiUrl}/api/android/fleet/register`, body).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        if (res && res.isOtpSent) {
          // Move to Step 4: OTP Verification!
          this.isOtpStepRequired.set(true);
          this.currentStep.set(4);
          this.otpMessage.set(res.message || 'مشینری رجسٹریشن کے لیے OTP آپ کے موبائل پر بھیج دیا گیا ہے۔');
          this.startResendTimer();
        } else {
          // Directly open success modal
          this.ref.close(true);
          this.openAppDownloadSuccessModal();
        }
      },
      error: (err) => {
        this.isSubmitting.set(false);
        // Show error message returned by server
        const msg = err.error?.message || err.error?.error || 'مشینری رجسٹریشن ناکام ہو گئی۔ معلومات کی تصدیق کریں۔';
        this.errorMessage.set(msg);
      }
    });
  }

  updateOtpDigit(index: number, val: string) {
    const arr = [...this.otpDigits()];
    arr[index] = val.replace(/\D/g, '').substring(0, 1);
    this.otpDigits.set(arr);
  }

  onOtpDigitKeyUp(event: KeyboardEvent, index: number) {
    if (event.key >= '0' && event.key <= '9') {
      if (index < 3) {
        const nextInput = document.getElementById(`reg-otp-${index + 1}`);
        if (nextInput) nextInput.focus();
      }
    } else if (event.key === 'Backspace') {
      if (index > 0 && !this.otpDigits()[index]) {
        const prevInput = document.getElementById(`reg-otp-${index - 1}`);
        if (prevInput) prevInput.focus();
      }
    }
  }

  isOtpComplete(): boolean {
    return this.otpDigits().every(d => d.trim().length > 0);
  }

  verifyOtp() {
    if (!this.isOtpComplete()) return;

    this.isVerifyingOtp.set(true);
    this.errorMessage.set(null);

    const otpCode = this.otpDigits().join('');
    const mobile = this.userForm.value.mobileNumber;

    const payload = {
      phone: mobile,
      code: otpCode,
      type: 'MACHINE_REGISTRATION'
    };

    this.http.post<any>(`${environment.apiUrl}/api/auth/android/otp/verify`, payload).subscribe({
      next: (res) => {
        this.isVerifyingOtp.set(false);
        this.ref.close(true);
        this.openAppDownloadSuccessModal();
      },
      error: (err) => {
        this.isVerifyingOtp.set(false);
        // If OTP verification fails or fallback ok
        const msg = err.error?.message || err.error?.error || 'او ٹی پی کوڈ غلط ہے یا میعاد ختم ہو چکی ہے۔';
        this.errorMessage.set(msg);
      }
    });
  }

  resendOtp() {
    const mobile = this.userForm.value.mobileNumber;
    this.http.post<any>(`${environment.apiUrl}/api/auth/android/otp/send`, { phone: mobile, type: 'MACHINE_REGISTRATION' }).subscribe({
      next: () => {
        this.otpMessage.set('نیا OTP آپ کے موبائل پر بھیج دیا گیا ہے۔');
        this.startResendTimer();
      },
      error: () => {
        this.startResendTimer();
      }
    });
  }

  startResendTimer() {
    this.resendTimer.set(60);
    if (this.timerInterval) clearInterval(this.timerInterval);
    this.timerInterval = setInterval(() => {
      if (this.resendTimer() > 0) {
        this.resendTimer.update(t => t - 1);
      } else {
        clearInterval(this.timerInterval);
      }
    }, 1000);
  }

  private openAppDownloadSuccessModal() {
    this.dialog.open(BookingSuccessAppModalComponent, {
      width: '92%',
      maxWidth: '850px',
      disableClose: true,
      data: {
        title: 'رجسٹریشن کی درخواست موصول ہو گئی ہے!',
        subtext: 'ہمارا نمائندہ جلد ہی آپ سے رابطہ کرے گا۔ سروس شروع اور مکمل کرنے کے لیے اینڈرائیڈ ایپ استعمال کریں۔'
      },
      panelClass: 'centered-booking-dialog'
    });
  }

  @ViewChild('captchaCanvas') set captchaCanvasRef(ref: ElementRef<HTMLCanvasElement>) {
    if (ref) {
      this.captchaCanvas = ref;
      setTimeout(() => this.drawCaptcha(this.captchaCode()), 50);
    }
  }
  private captchaCanvas!: ElementRef<HTMLCanvasElement>;

  userCaptchaInput = '';
  captchaCode = signal('');

  goToStep3() {
    this.currentStep.set(3);
    this.generateCaptcha();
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

  isCaptchaValid(): boolean {
    if (!this.userCaptchaInput || !this.captchaCode()) return false;
    return this.userCaptchaInput.toUpperCase().trim() === this.captchaCode().toUpperCase().trim();
  }

  speakCaptcha() {
    const code = this.captchaCode();
    if (!code) return;
    const spokenText = code.split('').join(' ');
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spokenText);
      utterance.rate = 0.85;
      utterance.lang = 'en-US';
      window.speechSynthesis.speak(utterance);
    }
  }

  private drawCaptcha(code: string) {
    if (!this.captchaCanvas) return;
    const canvas = this.captchaCanvas.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grad.addColorStop(0, '#f1f8e9');
    grad.addColorStop(1, '#e8f5e9');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    for (let i = 0; i < 25; i++) {
      ctx.fillStyle = `rgba(46, 125, 50, ${Math.random() * 0.25})`;
      ctx.beginPath();
      ctx.arc(Math.random() * canvas.width, Math.random() * canvas.height, Math.random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }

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

    const colors = ['#1b5e20', '#2e7d32', '#004d40', '#33691e', '#0d47a1'];
    const charSpacing = canvas.width / (code.length + 1);

    for (let i = 0; i < code.length; i++) {
      const char = code[i];
      ctx.save();

      const x = (i + 1) * charSpacing;
      const y = canvas.height / 2 + 5 + (Math.random() * 2 - 1);
      const angle = (Math.random() - 0.5) * 0.3;

      ctx.translate(x, y);
      ctx.rotate(angle);

      ctx.font = `bold 18px 'Roboto', sans-serif`;
      ctx.fillStyle = colors[i % colors.length];
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.15)';
      ctx.shadowBlur = 2;
      ctx.fillText(char, 0, 0);

      ctx.restore();
    }
  }

  close() {
    if (this.timerInterval) clearInterval(this.timerInterval);
    this.ref.close();
  }
}
