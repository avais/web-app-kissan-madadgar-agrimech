import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatDialogRef, MatDialogModule, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import * as QRCode from 'qrcode';

@Component({
  selector: 'app-booking-success-app-modal',
  standalone: true,
  imports: [
    CommonModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule
  ],
  template: `
    <div class="success-modal-container" dir="rtl">
      <!-- Top Success Alert Banner -->
      <div class="success-banner">
        <div class="icon-circle-success">
          <mat-icon>task_alt</mat-icon>
        </div>
        <div class="banner-text">
          <h2>{{ dialogData?.title || 'رجسٹریشن کی درخواست موصول ہو گئی ہے!' }}</h2>
          <p>{{ dialogData?.subtext || 'ہمارا نمائندہ جلد ہی آپ سے رابطہ کرے گا۔ سروس شروع اور مکمل کرنے کے لیے اینڈرائیڈ ایپ استعمال کریں۔' }}</p>
        </div>
        <button class="close-icon-btn" (click)="close()">
          <mat-icon>close</mat-icon>
        </button>
      </div>

      <!-- Main Content Grid -->
      <div class="modal-content-grid">
        <!-- Phone Frame Preview (Left Column in LTR / Right in RTL) -->
        <div class="phone-mockup-wrapper">
          <div class="phone-frame">
            <div class="phone-notch"></div>
            <div class="phone-screen">
              <img src="assets/app_screenshot.png" alt="PCAP - رینٹل سروسز ایپ" class="app-screenshot-img">
            </div>
          </div>
        </div>

        <!-- Download & App Info Section (Right Column) -->
        <div class="app-info-wrapper">
          <div class="app-pill-tag">
            <mat-icon>verified</mat-icon>
            <span>PCAP - رینٹل سروسز موبائل ایپلیکیشن</span>
          </div>

          <h1 class="download-title">PCAP - رینٹل سروسز اینڈرائیڈ ایپ ڈاؤن لوڈ کریں</h1>

          <p class="download-desc">
            محکمہ زراعت، حکومتِ پنجاب کا یہ جدید ڈیجیٹل پلیٹ فارم کاشتکاروں کو مستند زرعی سروس فراہم کنندگان سے براہِ راست منسلک کرتا ہے۔ اب گھر بیٹھے جدید زرعی مشینری باآسانی بک کریں، سروس کی پیش رفت معلوم کریں اور شفاف نظام کے تحت سہولیات حاصل کریں۔
          </p>

          <!-- Download Action Grid -->
          <div class="download-actions-row">
            <!-- Google Play Store Button -->
            <a href="https://play.google.com/store/apps/details?id=kissanmadadgar.agrimech.gop.pk" target="_blank" rel="noopener noreferrer" class="playstore-btn">
              <div class="play-icon-box">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M3.6 2.4C3.2 2.8 3 3.4 3 4.2V19.8C3 20.6 3.2 21.2 3.6 21.6L3.7 21.7L13.8 11.6V11.4V11.2L3.7 1.1L3.6 2.4Z" fill="#00D2FF"/>
                  <path d="M17.2 15L13.8 11.6V11.4V11.2L17.2 7.8L17.3 7.9L21.3 10.2C22.4 10.8 22.4 11.8 21.3 12.4L17.3 14.7L17.2 15Z" fill="#FFD500"/>
                  <path d="M17.3 14.7L13.8 11.2L3.6 21.4C4.1 21.9 4.9 22 5.7 21.6L17.3 14.7Z" fill="#FF3A44"/>
                  <path d="M17.3 7.9L5.7 1.2C4.9 0.8 4.1 0.9 3.6 1.4L13.8 11.6L17.3 7.9Z" fill="#00E676"/>
                </svg>
              </div>
              <div class="play-btn-text">
                <span class="btn-sub">ڈاؤن لوڈ کریں</span>
                <span class="btn-main">Google Play</span>
              </div>
            </a>

            <!-- QR Code Card -->
            <div class="qr-code-card">
              <div class="qr-svg-box">
                @if (appQrCodeUrl()) {
                  <img [src]="appQrCodeUrl()" alt="Google Play QR Code" style="width: 100%; height: 100%; object-fit: contain;">
                } @else {
                  <svg width="68" height="68" viewBox="0 0 100 100" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <!-- Outer Border & Background -->
                    <rect width="100" height="100" rx="10" fill="white"/>
                    <!-- Position Markers -->
                    <rect x="10" y="10" width="26" height="26" rx="4" fill="#1b5e20"/>
                    <rect x="15" y="15" width="16" height="16" rx="2" fill="white"/>
                    <rect x="19" y="19" width="8" height="8" fill="#1b5e20"/>

                    <rect x="64" y="10" width="26" height="26" rx="4" fill="#1b5e20"/>
                    <rect x="69" y="15" width="16" height="16" rx="2" fill="white"/>
                    <rect x="73" y="19" width="8" height="8" fill="#1b5e20"/>

                    <rect x="10" y="64" width="26" height="26" rx="4" fill="#1b5e20"/>
                    <rect x="15" y="69" width="16" height="16" rx="2" fill="white"/>
                    <rect x="19" y="73" width="8" height="8" fill="#1b5e20"/>

                    <!-- Data Modules -->
                    <rect x="42" y="12" width="6" height="6" fill="#1b5e20"/>
                    <rect x="52" y="12" width="6" height="6" fill="#1b5e20"/>
                    <rect x="42" y="24" width="6" height="6" fill="#1b5e20"/>
                    <rect x="48" y="30" width="6" height="6" fill="#1b5e20"/>
                    <rect x="12" y="44" width="6" height="6" fill="#1b5e20"/>
                    <rect x="24" y="44" width="6" height="6" fill="#1b5e20"/>
                    <rect x="36" y="44" width="6" height="6" fill="#1b5e20"/>
                    <rect x="48" y="44" width="10" height="10" rx="2" fill="#2e7d32"/>
                    <rect x="64" y="44" width="6" height="6" fill="#1b5e20"/>
                    <rect x="76" y="44" width="6" height="6" fill="#1b5e20"/>
                    <rect x="44" y="60" width="6" height="6" fill="#1b5e20"/>
                    <rect x="56" y="60" width="6" height="6" fill="#1b5e20"/>
                    <rect x="68" y="60" width="6" height="6" fill="#1b5e20"/>
                    <rect x="44" y="72" width="6" height="6" fill="#1b5e20"/>
                    <rect x="56" y="76" width="6" height="6" fill="#1b5e20"/>
                    <rect x="68" y="72" width="6" height="6" fill="#1b5e20"/>
                    <rect x="76" y="80" width="10" height="10" fill="#1b5e20"/>
                  </svg>
                }
              </div>
              <span class="qr-label">کیو آر کوڈ اسکین کر کے انسٹال کریں</span>
            </div>
          </div>

          <!-- Bottom Dialog Action -->
          <div class="dialog-done-action">
            <button mat-flat-button color="primary" class="done-btn" (click)="close()">
              <span>ٹھیک ہے، شکریہ</span>
              <mat-icon>check</mat-icon>
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;600;700;800;900&display=swap');

    .success-modal-container {
      font-family: 'Noto Sans Arabic', sans-serif;
      background: #f8fafc;
      border-radius: 20px;
      overflow: hidden;
      direction: rtl;
      color: #1e293b;
    }

    .success-banner {
      background: linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%);
      color: white;
      padding: 18px 24px;
      display: flex;
      align-items: center;
      gap: 16px;
      position: relative;

      .icon-circle-success {
        width: 48px;
        height: 48px;
        background: rgba(255, 255, 255, 0.2);
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        backdrop-filter: blur(4px);
        mat-icon { font-size: 30px; width: 30px; height: 30px; color: #ffffff; }
      }

      .banner-text {
        flex: 1;
        h2 { margin: 0 0 4px; font-size: 19px; font-weight: 800; color: #ffffff; }
        p { margin: 0; font-size: 13px; opacity: 0.95; line-height: 1.4; }
      }

      .close-icon-btn {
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

    .modal-content-grid {
      padding: 24px;
      display: grid;
      grid-template-columns: 240px 1fr;
      gap: 28px;
      align-items: center;

      @media (max-width: 768px) {
        grid-template-columns: 1fr;
      }
    }

    /* Phone Mockup Frame */
    .phone-mockup-wrapper {
      display: flex;
      justify-content: center;
      align-items: center;
    }

    .phone-frame {
      width: 220px;
      height: 380px;
      background: #0f172a;
      border-radius: 36px;
      padding: 10px;
      box-shadow: 0 16px 36px rgba(0, 0, 0, 0.22);
      border: 4px solid #334155;
      position: relative;
      overflow: hidden;
    }

    .phone-notch {
      width: 80px;
      height: 14px;
      background: #0f172a;
      border-bottom-left-radius: 10px;
      border-bottom-right-radius: 10px;
      position: absolute;
      top: 10px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 10;
    }

    .phone-screen {
      width: 100%;
      height: 100%;
      border-radius: 26px;
      overflow: hidden;
      background: #ffffff;
    }

    .app-screenshot-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }

    /* App Info & Download Section */
    .app-info-wrapper {
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .app-pill-tag {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #e8f5e9;
      border: 1px solid #a5d6a7;
      border-radius: 20px;
      padding: 6px 14px;
      color: #1b5e20;
      font-size: 13px;
      font-weight: 700;
      width: fit-content;
      mat-icon { font-size: 18px; width: 18px; height: 18px; color: #2e7d32; }
    }

    .download-title {
      margin: 0;
      font-size: 24px;
      font-weight: 900;
      color: #0f172a;
      line-height: 1.3;
    }

    .download-desc {
      margin: 0;
      font-size: 14px;
      color: #475569;
      line-height: 1.6;
      font-weight: 500;
    }

    .download-actions-row {
      display: flex;
      align-items: center;
      gap: 20px;
      margin-top: 8px;
      flex-wrap: wrap;
    }

    /* Play Store Button */
    .playstore-btn {
      display: flex;
      align-items: center;
      gap: 12px;
      background: #0f172a;
      color: white;
      padding: 12px 20px;
      border-radius: 14px;
      text-decoration: none;
      box-shadow: 0 4px 14px rgba(15, 23, 42, 0.25);
      transition: all 0.2s ease;
      &:hover { background: #1e293b; transform: translateY(-2px); }

      .play-icon-box {
        display: flex;
        align-items: center;
        justify-content: center;
      }

      .play-btn-text {
        display: flex;
        flex-direction: column;
        .btn-sub { font-size: 11px; color: #94a3b8; font-weight: 600; text-transform: uppercase; }
        .btn-main { font-size: 16px; font-weight: 800; color: #ffffff; letter-spacing: 0.5px; }
      }
    }

    /* QR Code Card */
    .qr-code-card {
      display: flex;
      align-items: center;
      gap: 12px;
      background: #ffffff;
      padding: 10px 16px;
      border-radius: 14px;
      border: 1px solid #cbd5e1;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);

      .qr-svg-box {
        width: 68px;
        height: 68px;
        border-radius: 8px;
        overflow: hidden;
      }

      .qr-label {
        font-size: 12px;
        font-weight: 700;
        color: #64748b;
        max-width: 110px;
        line-height: 1.4;
      }
    }

    .dialog-done-action {
      margin-top: 8px;
      display: flex;
      justify-content: flex-end;
    }

    .done-btn {
      height: 48px;
      padding: 0 28px;
      border-radius: 12px;
      background: #16a34a !important;
      color: white !important;
      font-size: 16px;
      font-weight: 800;
      display: flex;
      align-items: center;
      gap: 8px;
      font-family: inherit;
      box-shadow: 0 4px 14px rgba(22, 163, 74, 0.25);
    }
  `]
})
export class BookingSuccessAppModalComponent implements OnInit {
  private ref = inject(MatDialogRef<BookingSuccessAppModalComponent>);
  public dialogData = inject<{ title?: string; subtext?: string }>(MAT_DIALOG_DATA, { optional: true });

  appQrCodeUrl = signal<string>('');

  ngOnInit() {
    this.generateAppQrCode();
  }

  generateAppQrCode() {
    QRCode.toDataURL('https://play.google.com/store/apps/details?id=kissanmadadgar.agrimech.gop.pk', {
      margin: 1,
      width: 160,
      color: { dark: '#1b5e20', light: '#ffffff' }
    }).then(url => {
      this.appQrCodeUrl.set(url);
    }).catch(err => {
      console.warn('Failed to generate modal app QR code:', err);
    });
  }

  close() {
    this.ref.close();
  }
}
