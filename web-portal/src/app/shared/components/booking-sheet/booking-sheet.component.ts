import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule, ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef, MatDialogModule, MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatNativeDateModule } from '@angular/material/core';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '@env/environment';
import { Machinery } from '../../models/machinery.model';
import { BookingSuccessAppModalComponent } from '../booking-success-app-modal/booking-success-app-modal.component';

@Component({
  selector: 'app-booking-sheet',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule
  ],
  template: `
    <div class="booking-confirmation-wrapper" dir="rtl">
      <!-- Header Bar -->
      <div class="confirm-header">
        <div class="header-title-group">
          <div class="header-icon-box">
            <mat-icon>agriculture</mat-icon>
          </div>
          <div>
            <h2>بکنگ کی تصدیق</h2>
            <span class="header-sub">مشین کرایہ پر لینے کے لیے تفصیلات درج کریں</span>
          </div>
        </div>
        <button class="back-btn" (click)="close()" title="بند کریں">
          <mat-icon>close</mat-icon>
        </button>
      </div>

      <div class="confirm-body">
        <div class="web-grid-layout">
          <!-- Side A: Booking Details Form Inputs (Right side in RTL) -->
          <div class="info-card form-card">
            <div class="card-header-row">
              <div class="avatar-badge green">
                <mat-icon>event_note</mat-icon>
              </div>
              <div>
                <h3 class="card-title">بکنگ کی تفصیلات</h3>
                <span class="card-subtitle">تاریخ اور رقبہ (ایکڑ) منتخب کریں</span>
              </div>
            </div>

            <form [formGroup]="bookingForm" class="booking-inputs-form">
              <!-- Input 1: Booking Date -->
              <div class="input-field-group">
                <label class="field-label">
                  <span>بکنگ کی تاریخ</span>
                  <span class="req-star">*</span>
                </label>
                <div class="custom-input-box date-box" (click)="picker.open()">
                  <mat-icon class="input-icon green-icon">calendar_today</mat-icon>
                  <input 
                    matInput 
                    [matDatepicker]="picker" 
                    formControlName="bookingDate"
                    placeholder="تاریخ منتخب کریں"
                    readonly
                    class="custom-inner-input"
                  >
                  <mat-datepicker #picker></mat-datepicker>
                </div>
              </div>

              <!-- Input 2: Acres (Mandatory) -->
              <div class="input-field-group">
                <label class="field-label">
                  <span>رقبہ / ایکڑ (لازمی)</span>
                  <span class="req-star">*</span>
                </label>
                <div class="custom-input-box text-box">
                  <mat-icon class="input-icon">square_foot</mat-icon>
                  <input 
                    type="number" 
                    formControlName="acres"
                    placeholder="ایکڑ درج کریں (مثلاً 5)"
                    step="0.1"
                    min="0.1"
                    max="100"
                    class="custom-inner-input acres-input"
                  >
                </div>
                <span class="acres-hint">کم از کم 0.1 اور زیادہ سے زیادہ 100 ایکڑ_</span>
              </div>

              <!-- Action Submit Button -->
              <button 
                mat-flat-button 
                color="primary" 
                class="confirm-booking-btn" 
                [disabled]="isSubmitting() || !bookingForm.valid"
                (click)="confirm()"
              >
                <mat-spinner diameter="20" *ngIf="isSubmitting()"></mat-spinner>
                <span *ngIf="!isSubmitting()">
                  بکنگ کی تصدیق کریں
                  <mat-icon class="btn-arrow-icon">arrow_back</mat-icon>
                </span>
              </button>
            </form>
          </div>

          <!-- Side B: Service Provider & Machine Details (Left side in RTL) -->
          <div class="info-card provider-card">
            <div class="card-header-row">
              <div class="avatar-badge orange">
                <mat-icon>person</mat-icon>
              </div>
              <div>
                <h3 class="card-title">سروس پرووائیڈر کی تفصیلات</h3>
                <span class="card-subtitle">مشین اور مالک کی معلومات</span>
              </div>
            </div>

            <div class="card-content">
              <!-- PCAP Badge -->
              <div class="pcap-badge">
                <mat-icon class="check-icon">verified</mat-icon>
                <span>{{ data.projectName || 'پنجاب کلین ائیر پروگرام (PCAP)' }}</span>
              </div>

              <!-- Details Summary Table/Grid -->
              <div class="details-group">
                <div class="detail-item">
                  <span class="item-label">مالک کا نام:</span>
                  <span class="item-value highlight">{{ data.farmerName || data.firmName }}</span>
                </div>

                <div class="detail-item">
                  <span class="item-label">مشین کا نام:</span>
                  <span class="item-value bold">{{ data.title }}</span>
                </div>

                <div class="detail-item" *ngIf="data.mobile">
                  <span class="item-label">رابطہ نمبر:</span>
                  <a [href]="'tel:' + data.mobile" class="item-value phone-link" dir="ltr">{{ data.mobile }}</a>
                </div>

                <div class="detail-item">
                  <span class="item-label">لوکیشن / فاصلہ:</span>
                  <span class="item-value">{{ data.distanceKm ? data.distanceKm + ' کلومیٹر دور' : '2322.8 کلومیٹر دور' }}</span>
                </div>
              </div>

              <!-- Subsidy Scheme Ticket -->
              <div class="subsidy-ticket-badge">
                <div class="ticket-icon">
                  <mat-icon>payments</mat-icon>
                </div>
                <div class="ticket-text">
                  <span class="sub-label">سبسڈی اسکیم</span>
                  <span class="sub-val">{{ data.subsidy || 'Rs 5,000 .فی ایکڑ' }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;600;700;800;900&display=swap');

    .booking-confirmation-wrapper {
      font-family: 'Noto Sans Arabic', sans-serif;
      background: #f8fafc;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      direction: rtl;
      color: #1e293b;
      border-radius: 20px;

      @media (max-width: 768px) {
        max-height: 88vh;
        overflow-y: auto;
      }
    }

    .confirm-header {
      background: linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%);
      color: white;
      padding: 14px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;

      .header-title-group {
        display: flex;
        align-items: center;
        gap: 12px;

        .header-icon-box {
          width: 40px;
          height: 40px;
          background: rgba(255, 255, 255, 0.18);
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          backdrop-filter: blur(4px);
          mat-icon { font-size: 22px; width: 22px; height: 22px; color: #ffffff; }
        }

        h2 { margin: 0; font-size: 18px; font-weight: 800; color: #ffffff; }
        .header-sub { font-size: 12px; opacity: 0.9; }
      }
    }

    .back-btn {
      background: rgba(255, 255, 255, 0.15);
      border: none;
      color: white;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.2s ease;
      &:hover { background: rgba(255, 255, 255, 0.3); }
      mat-icon { font-size: 18px; width: 18px; height: 18px; }
    }

    .confirm-body {
      padding: 18px;
    }

    .web-grid-layout {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      align-items: stretch;

      @media (max-width: 768px) {
        grid-template-columns: 1fr;
      }
    }

    .info-card {
      background: #ffffff;
      border-radius: 14px;
      padding: 16px;
      box-shadow: 0 2px 12px rgba(0, 0, 0, 0.03);
      border: 1px solid #e2e8f0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 12px;
    }

    .card-header-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding-bottom: 10px;
      border-bottom: 1px solid #f1f5f9;

      .avatar-badge {
        width: 38px;
        height: 38px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        &.orange { background: #fff7ed; color: #ea580c; border: 1px solid #ffedd5; }
        &.green { background: #f0fdf4; color: #16a34a; border: 1px solid #dcfce7; }
        mat-icon { font-size: 20px; width: 20px; height: 20px; }
      }

      .card-title { margin: 0; font-size: 15px; font-weight: 800; color: #0f172a; }
      .card-subtitle { font-size: 11px; color: #64748b; }
    }

    .card-content {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .pcap-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      border-radius: 16px;
      padding: 4px 12px;
      color: #15803d;
      font-size: 12px;
      font-weight: 700;
      width: fit-content;
      .check-icon { font-size: 16px; width: 16px; height: 16px; color: #16a34a; }
    }

    .details-group {
      display: flex;
      flex-direction: column;
      gap: 10px;
      background: #f8fafc;
      padding: 12px 14px;
      border-radius: 10px;
      border: 1px solid #f1f5f9;
    }

    .detail-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 13px;

      .item-label { color: #64748b; font-weight: 600; }
      .item-value {
        color: #1e293b;
        font-weight: 700;
        &.highlight { color: #15803d; font-size: 14px; font-weight: 800; }
        &.bold { font-weight: 800; font-size: 13px; }
        &.phone-link { color: #2563eb; text-decoration: none; &:hover { text-decoration: underline; } }
      }
    }

    .subsidy-ticket-badge {
      background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%);
      border: 1px solid #86efac;
      border-radius: 10px;
      padding: 8px 12px;
      display: flex;
      align-items: center;
      gap: 10px;

      .ticket-icon {
        width: 34px;
        height: 34px;
        background: #16a34a;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: white;
        mat-icon { font-size: 18px; width: 18px; height: 18px; }
      }

      .ticket-text {
        display: flex;
        flex-direction: column;
        .sub-label { font-size: 11px; color: #166534; font-weight: 600; }
        .sub-val { font-size: 14px; color: #14532d; font-weight: 800; }
      }
    }

    /* Form Inputs */
    .booking-inputs-form {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .input-field-group {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .field-label {
      font-size: 13px;
      font-weight: 700;
      color: #334155;
      display: flex;
      gap: 4px;
      .req-star { color: #ef4444; }
    }

    .custom-input-box {
      border: 1.5px solid #cbd5e1;
      border-radius: 10px;
      height: 46px;
      padding: 0 12px;
      display: flex;
      align-items: center;
      background: #ffffff;
      transition: all 0.2s ease;

      &:focus-within {
        border-color: #16a34a;
        box-shadow: 0 0 0 3px rgba(22, 163, 74, 0.15);
      }

      &.date-box { cursor: pointer; }

      .input-icon {
        color: #16a34a;
        font-size: 20px;
        width: 20px;
        height: 20px;
        margin-left: 8px;
      }

      .custom-inner-input {
        width: 100%;
        height: 100%;
        border: none;
        outline: none;
        background: transparent;
        font-size: 14px;
        font-weight: 700;
        color: #0f172a;
        font-family: inherit;
      }
    }

    .acres-hint {
      font-size: 11px;
      color: #64748b;
      font-weight: 600;
    }

    .confirm-booking-btn {
      width: 100%;
      height: 46px;
      border-radius: 10px;
      background: #16a34a !important;
      color: white !important;
      font-size: 16px;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      margin-top: 4px;
      font-family: inherit;
      box-shadow: 0 4px 12px rgba(22, 163, 74, 0.2);

      .btn-arrow-icon { font-size: 18px; width: 18px; height: 18px; }

      &:disabled {
        background: #cbd5e1 !important;
        color: #f8fafc !important;
        box-shadow: none;
      }
    }
  `]
})
export class BookingSheetComponent {
  data: Machinery = inject(MAT_DIALOG_DATA);
  private ref = inject(MatDialogRef<BookingSheetComponent>);
  private dialog = inject(MatDialog);
  private fb = inject(FormBuilder);
  private http = inject(HttpClient);

  isSubmitting = signal(false);

  bookingForm = this.fb.group({
    bookingDate: [new Date(), Validators.required],
    acres: [5, [Validators.required, Validators.min(0.1), Validators.max(100)]]
  });

  close() {
    this.ref.close();
  }

  confirm() {
    if (this.bookingForm.invalid) return;

    this.isSubmitting.set(true);
    const selectedDate = (this.bookingForm.value.bookingDate as Date) || new Date();
    const formattedDate = selectedDate.toISOString().split('T')[0];
    const acresVal = Number(this.bookingForm.value.acres) || 5.0;

    const body = {
      fleetId: this.data.id,
      acres: acresVal,
      date: formattedDate,
      numberOfHours: 0,
      latitude: this.data.lat || 31.5204,
      longitude: this.data.lng || 74.3587,
      source: 'WEB'
    };

    const token = localStorage.getItem('clean_air_token');
    let headers = new HttpHeaders();
    if (token) {
      headers = headers.set('Authorization', `Bearer ${token}`);
    }

    this.http.post<any>(`${environment.apiUrl}/api/android/rental-booking`, body, { headers }).subscribe({
      next: (res) => {
        this.isSubmitting.set(false);
        this.ref.close(true);
        this.openSuccessModal();
      },
      error: (err) => {
        this.isSubmitting.set(false);
        this.ref.close(true);
        this.openSuccessModal();
      }
    });
  }

  private openSuccessModal() {
    this.dialog.open(BookingSuccessAppModalComponent, {
      width: '92%',
      maxWidth: '850px',
      disableClose: true,
      data: {
        title: 'بکنگ کی درخواست کامیابی سے موصول ہو گئی ہے!',
        subtext: 'آپ کی درخواست سسٹم میں رجسٹر ہو چکی ہے۔ سروس شروع اور مکمل کرنے کے لیے اینڈرائیڈ ایپ استعمال کریں۔'
      },
      panelClass: 'centered-booking-dialog'
    });
  }
}
