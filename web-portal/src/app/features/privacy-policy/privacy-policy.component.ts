import { Component, signal, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';

@Component({
  selector: 'app-privacy-policy',
  standalone: true,
  imports: [CommonModule, RouterModule, MatButtonModule, MatIconModule, MatTabsModule],
  template: `
    <div class="policy-page">
      <header class="policy-header">
        <div class="container">
          <span class="policy-badge" *ngIf="selectedLang() === 'en'">Government of Punjab - Agriculture & Environmental Protection Department</span>
          <span class="policy-badge" *ngIf="selectedLang() === 'ur'">حکومتِ پنجاب - محکمہ زراعت و تحفظِ ماحول</span>

          <h1 *ngIf="selectedLang() === 'en'">Privacy Policy & Cookie Disclaimer</h1>
          <h1 *ngIf="selectedLang() === 'ur'">پرائیویسی پالیسی اور کوکی ڈسکلیمر</h1>

          <p *ngIf="selectedLang() === 'en'">PCAP - رینٹل سروسز (PCAP - Rental Services) Mobile Application & Web Portal</p>
          <p *ngIf="selectedLang() === 'ur'">PCAP - رینٹل سروسز</p>

          <div class="lang-tabs">
            <button class="lang-btn" [class.active]="selectedLang() === 'en'" (click)="setLang('en')">English</button>
            <button class="lang-btn" [class.active]="selectedLang() === 'ur'" (click)="setLang('ur')">اردو (Urdu)</button>
          </div>
        </div>
      </header>

      <main class="container content-card">

        <!-- ENGLISH VERSION -->
        <div *ngIf="selectedLang() === 'en'" class="lang-content ltr" dir="ltr">
          <section class="policy-section">
            <h2><mat-icon>info</mat-icon> 1. Introduction</h2>
            <div class="contact-card" style="background: #f8fafc; border: 1px solid #e2e8f0; margin-bottom: 20px;">
              <p style="margin-bottom: 6px; color: #1e293b;"><strong>App Name:</strong> PCAP - رینٹل سروسز</p>
              <p style="margin-bottom: 6px; color: #1e293b;"><strong>Developer / Publisher:</strong> HYSAB KYTAB PRIVATE LIMITED</p>
              <p style="margin-bottom: 6px; color: #1e293b;"><strong>Contact:</strong> kissanmadadgar786&#64;gmail.com, support&#64;hysabkytab.com | Citi Tower, Karachi, 75400, Pakistan | +92 323 2099533</p>
              <p style="margin-bottom: 6px; color: #1e293b;"><strong>Effective Date:</strong> 29 August 2026</p>
              <p style="margin-bottom: 0; color: #1e293b;"><strong>Last Updated:</strong> 30 August 2026</p>
            </div>
            <p>
              This Privacy Policy explains how the mobile application (<strong>"PCAP - رینٹل سروسز"</strong>), published by <strong>HYSAB KYTAB PRIVATE LIMITED</strong> ("we", "us"), collects, uses, shares, and protects information when you use the App.
            </p>
          </section>

          <section class="policy-section">
            <h2><mat-icon>description</mat-icon> 2. Information We Collect</h2>
            <p>To provide agricultural machinery rental services, subsidy disbursement, and smog monitoring, we collect:</p>
            <ul>
              <li><strong>Personal Identity Data:</strong> Full Name, Father's Name, Computerized National Identity Card Number (CNIC), Mobile Phone Number.</li>
              <li><strong>Agricultural Data:</strong> District, Tehsil, Land Acreage, Machinery Selection, and Rental Booking Records.</li>
              <li><strong>Location Data (GPS):</strong> Precise device location for field mapping, geofencing validation, and connecting farmers with nearby machinery operators.</li>
              <li><strong>Device & Network Information:</strong> Android Device ID and network connectivity status for secure authentication.</li>
              <li><strong>SMS Verification Code Auto-Fill (OTP):</strong> To facilitate fast, secure phone number verification, the App uses Google Play Services (SMS Retriever API / SMS User Consent API). The 4-digit verification code is extracted entirely on-device. The App does <strong>not</strong> request or require SMS inbox read permissions (no <code>READ_SMS</code> or <code>RECEIVE_SMS</code> permissions), does not access your personal text messages or inbox, and does not store or share your SMS messages with any external servers or third parties.</li>
            </ul>
          </section>

          <section class="policy-section">
            <h2><mat-icon>verified_user</mat-icon> 3. How We Use Information</h2>
            <p>Your information is used strictly for official government purposes:</p>
            <ul>
              <li>Verifying farmer eligibility for agricultural equipment subsidies (e.g., Rs. 5,000/acre Super Seeder scheme).</li>
              <li>Facilitating machinery rental bookings between farmers and service providers.</li>
              <li>Monitoring paddy crop residue management to eliminate smog and illegal burning.</li>
              <li>Sending critical SMS OTP notifications and service updates.</li>
              <li><strong>SMS Verification Code Auto-Fill:</strong> Populating the 4-digit OTP code directly on your device during login to eliminate manual typing.</li>
            </ul>
          </section>

          <section class="policy-section">
            <h2><mat-icon>share</mat-icon> 4. Data Sharing & Third-Party Services (Google Play Services)</h2>
            <p>
              We never sell, rent, or lease personal data to commercial third parties. We share data only with essential infrastructure providers as described below:
            </p>
            <ul>
              <li><strong>Google Play Services:</strong> Includes the SMS Retriever API and SMS User Consent API for automated, secure on-device SMS verification code retrieval. Google Play Services operates in accordance with Google's Privacy Policy. No personal SMS messages or inbox contents are stored, logged, or shared.</li>
              <li><strong>Government Cloud Infrastructure:</strong> Centralized, secure storage in government-managed data centers with SSL/TLS encryption.</li>
            </ul>
          </section>

          <section class="policy-section">
            <h2><mat-icon>cookie</mat-icon> 5. Cookie Policy & Cookie Disclaimer</h2>
            <div class="cookie-box">
              <h3>Cookie Disclaimer & Web Tracking Notice</h3>
              <p>
                The PCAP - Rental Services (PCAP - رینٹل سروسز) Web Portal uses essential cookies and browser local storage to deliver secure user sessions, maintain authentication state, and store user preferences.
              </p>
              <ul>
                <li><strong>Essential Cookies:</strong> Authentication tokens and session identifiers required to maintain secure access.</li>
                <li><strong>Analytics & Performance:</strong> Aggregated, non-personal data to monitor portal performance and responsiveness.</li>
                <li><strong>No Advertising Cookies:</strong> We do not use third-party advertising or tracking cookies.</li>
              </ul>
              <p>You can manage or disable cookies through your web browser settings. However, disabling essential cookies may prevent access to authenticated portal features.</p>
            </div>
          </section>

          <section class="policy-section">
            <h2><mat-icon>schedule</mat-icon> 6. Data Retention Policy & Period</h2>
            <p>
              In accordance with official Government of Punjab data governance and environmental program guidelines, all personal data, machinery registration records, rental bookings, and subsidy verification logs collected under the Punjab Clean Air Program will be retained until <strong>June 30, 2028</strong>.
            </p>
            <p>
              Upon reaching the program retention period on <strong>June 30, 2028</strong> (or upon verified user account deletion request prior to this date), all associated personal identifiers and sensitive records will be permanently purged or anonymized.
            </p>
          </section>

          <section class="policy-section" id="account-deletion-section-en">
            <h2><mat-icon>delete_forever</mat-icon> 7. Account & Data Deletion Rights</h2>
            <p>
              In compliance with Google Play Developer Data Policies, users have the right to request deletion of their account and associated data.
            </p>
            <div class="action-box">
              <a mat-flat-button color="warn" routerLink="/delete-account" class="delete-btn">
                <mat-icon>delete_sweep</mat-icon> Request Account & Data Deletion
              </a>
            </div>
          </section>

          <section class="policy-section contact-section">
            <h2><mat-icon>contact_support</mat-icon> 8. Contact Information</h2>
            <div class="contact-card">
              <p><strong>HYSAB KYTAB PRIVATE LIMITED</strong></p>
              <p>Support Email: kissanmadadgar786&#64;gmail.com, support&#64;hysabkytab.com</p>
              <p>Address: Citi Tower, Karachi, 75400, Pakistan</p>
              <p>Phone: +92 323 2099533</p>
              <p>Web Portal: https://kissanmadadgar.agrimech.gop.pk</p>
            </div>
          </section>
        </div>

        <!-- URDU VERSION -->
        <div *ngIf="selectedLang() === 'ur'" class="lang-content rtl" dir="rtl">
          <section class="policy-section">
            <h2><mat-icon>info</mat-icon> 1. تعارف (Introduction)</h2>
            <div class="contact-card" style="background: #f8fafc; border: 1px solid #e2e8f0; margin-bottom: 20px;">
              <p style="margin-bottom: 6px; color: #1e293b;"><strong>ایپ کا نام (App Name):</strong> PCAP - رینٹل سروسز</p>
              <p style="margin-bottom: 6px; color: #1e293b;"><strong>ڈویلپر / پبلشر (Developer / Publisher):</strong> HYSAB KYTAB PRIVATE LIMITED</p>
              <p style="margin-bottom: 6px; color: #1e293b;"><strong>رابطہ (Contact):</strong> kissanmadadgar786&#64;gmail.com, support&#64;hysabkytab.com | Citi Tower, Karachi, 75400, Pakistan | +92 323 2099533</p>
              <p style="margin-bottom: 6px; color: #1e293b;"><strong>نافذ العمل تاریخ (Effective Date):</strong> 29 اگست 2026</p>
              <p style="margin-bottom: 0; color: #1e293b;"><strong>آخری ترمیم کی تاریخ (Last Updated):</strong> 30 اگست 2026</p>
            </div>
            <p>
              یہ پرائیویسی پالیسی وضاحت کرتی ہے کہ <strong>HYSAB KYTAB PRIVATE LIMITED</strong> کی جانب سے شائع کردہ موبائل ایپلیکیشن (<strong>"PCAP - رینٹل سروسز"</strong>) آپ کا ڈیٹا کس طرح اکٹھا، استعمال، محفوظ اور شیئر کرتی ہے۔
            </p>
          </section>

          <section class="policy-section">
            <h2><mat-icon>description</mat-icon> 2. معلومات جو ہم اکٹھی کرتے ہیں</h2>
            <ul>
              <li><strong>ذاتی تفصیلات:</strong> نام، والد کا نام، قومی شناختی کارڈ نمبر (CNIC)، موبائل نمبر۔</li>
              <li><strong>زرعی تفصیلات:</strong> ضلع، تحصیل، رقبہ، مشینری کا انتخاب اور کرایہ داری بکنگ۔</li>
              <li><strong>لوکیشن ڈیٹا (GPS Location):</strong> کھیت کے مقام کی نشاندہی اور مشینری ملاپ کے لیے۔</li>
              <li><strong>ڈیوائس کی معلومات:</strong> اینڈرائیڈ ڈیوائس آئی ڈی اور نیٹ ورک کی حالت تاکہ محفوظ لاگ ان ممکن ہو سکے۔</li>
              <li><strong>ایس ایم ایس تصدیقی کوڈ کا خودکار اندراج (SMS Verification Code Auto-fill):</strong> لاگ ان اور موبائل تصدیق کو آسان بنانے کے لیے، ایپ گوگل پلے سروسز کے آفیشل SMS Retriever API اور SMS User Consent API کا استعمال کرتی ہے۔ 4 ہندسوں کا تصدیقی کوڈ (OTP) مکمل طور پر آپ کے فون پر (On-Device) اخذ کیا جاتا ہے۔ ایپ آپ کے ایس ایم ایس پیغامات پڑھنے کی کوئی اجازت (READ_SMS / RECEIVE_SMS) نہیں مانگتی، آپ کے ذاتی پیغامات یا ان باکس تک رسائی حاصل نہیں کرتی، اور نہ ہی کوئی ایس ایم ایس ڈیٹا سرور پر محفوظ یا کسی تیسرے فریق کے ساتھ شیئر کیا جاتا ہے۔</li>
            </ul>
          </section>

          <section class="policy-section">
            <h2><mat-icon>share</mat-icon> 3. ڈیٹا شیئرنگ، تحفظ اور گوگل پلے سروسز</h2>
            <p>ہم آپ کا ذاتی ڈیٹا کبھی فروخت یا غیر متعلقہ فریقین کے ساتھ شیئر نہیں کرتے۔ ڈیٹا کا تبادلہ صرف درج ذیل ضروری اور محفوظ سروسز کے ساتھ ہوتا ہے:</p>
            <ul>
              <li><strong>گوگل پلے سروسز (Google Play Services):</strong> اس میں SMS Retriever API اور SMS User Consent API شامل ہیں جو فون پر ہی محفوظ اور خودکار طریقے سے تصدیقی کوڈ (OTP) درج کرنے میں مدد فراہم کرتی ہیں۔ یہ گوگل کی پرائیویسی پالیسی کے مطابق کام کرتی ہیں اور کوئی ایس ایم ایس پیغامات محفوظ نہیں کیے جاتے۔</li>
              <li><strong>حکومتی کلاؤڈ انفراسٹرکچر:</strong> تمام ڈیٹا کو SSL/TLS انکرپشن کے ساتھ حکومتی سرورز پر محفوظ رکھا جاتا ہے۔</li>
            </ul>
          </section>

          <section class="policy-section">
            <h2><mat-icon>cookie</mat-icon> 4. کوکی ڈسکلیمر (Cookie Disclaimer)</h2>
            <div class="cookie-box">
              <h3>کوکی ڈسکلیمر اور ویب ٹریکنگ نوٹس</h3>
              <p>
                PCAP - رینٹل سروسز ویب پورٹل صارف کے محفوظ لاگ ان اور بہتر کارکردگی کے لیے ضروری سیشن کوکیز (Essential Cookies) اور لوکل اسٹوریج کا استعمال کرتا ہے۔ ہم کوئی اشتہاری یا کمرشل کوکیز استعمال نہیں کرتے۔
              </p>
            </div>
          </section>

          <section class="policy-section">
            <h2><mat-icon>schedule</mat-icon> 5. ڈیٹا رکھنے کی مدت (Data Retention Period)</h2>
            <p>
              حکومتِ پنجاب کے قوانین اور پنجاب کلین ایئر پروگرام کی ہدایات کے تحت، پورٹل پر جمع کی گئی تمام ذاتی معلومات، مشینری رجسٹریشن، بکنگز اور سبسڈی تصدیقی ریکارڈز <strong>30 جون 2028</strong> (30-June-2028) تک محفوظ رکھے جائیں گے۔
            </p>
            <p>
              پروگرام کی مدت (30 جون 2028) مکمل ہونے پر، یا صارف کی جانب سے اکاؤنٹ حذف کرنے کی منظور شدہ درخواست پر، ڈیٹا کو مکمل طور پر تلف یا گمنام (Anonymized) کر دیا جائے گا۔
            </p>
          </section>

          <section class="policy-section" id="account-deletion-section-ur">
            <h2><mat-icon>delete_forever</mat-icon> 6. اکاؤنٹ اور ڈیٹا حذف کرنے کا حق</h2>
            <p>گوگل پلے پالیسی کے مطابق اپنے اکاؤنٹ کو حذف کرنے کی درخواست دیں:</p>
            <div class="action-box">
              <a mat-flat-button color="warn" routerLink="/delete-account" class="delete-btn">
                <mat-icon>delete_sweep</mat-icon> اکاؤنٹ اور ڈیٹا حذف کرنے کی درخواست دیں
              </a>
            </div>
          </section>

          <section class="policy-section contact-section">
            <h2><mat-icon>contact_support</mat-icon> 7. رابطہ کی تفصیلات</h2>
            <div class="contact-card">
              <p><strong>HYSAB KYTAB PRIVATE LIMITED</strong></p>
              <p>ای میل support: kissanmadadgar786&#64;gmail.com, support&#64;hysabkytab.com</p>
              <p>پتہ: Citi Tower, Karachi, 75400, Pakistan</p>
              <p>فون نمبر: +92 323 2099533</p>
              <p>ویب پورٹل: https://kissanmadadgar.agrimech.gop.pk</p>
            </div>
          </section>
        </div>

      </main>
    </div>
  `,
  styles: [`
    .policy-page {
      background-color: #f8fafc;
      min-height: 100vh;
      font-family: 'Inter', 'Noto Sans Arabic', sans-serif;
    }
    .policy-header {
      background: linear-gradient(135deg, #0b3d1b 0%, #1b5e20 100%);
      color: white;
      padding: 48px 20px;
      text-align: center;
      .policy-badge {
        display: inline-block;
        background: rgba(255, 255, 255, 0.15);
        color: #e8f5e9;
        padding: 4px 14px;
        border-radius: 20px;
        font-size: 13px;
        font-weight: 700;
        margin-bottom: 12px;
      }
      h1 { font-size: 32px; font-weight: 800; margin-bottom: 8px; }
      p { font-size: 16px; opacity: 0.9; }
      .lang-tabs {
        display: flex;
        justify-content: center;
        gap: 12px;
        margin-top: 20px;
        .lang-btn {
          background: rgba(255, 255, 255, 0.2);
          color: white;
          border: 1px solid rgba(255, 255, 255, 0.4);
          padding: 6px 20px;
          border-radius: 20px;
          font-weight: 700;
          cursor: pointer;
          font-size: 14px;
          transition: all 0.2s;
          &.active, &:hover {
            background: white;
            color: #0b3d1b;
          }
        }
      }
    }
    .container {
      max-width: 920px;
      margin: 0 auto;
      padding: 0 20px;
    }
    .content-card {
      background: white;
      margin-top: -30px;
      margin-bottom: 60px;
      border-radius: 20px;
      padding: 40px;
      box-shadow: 0 12px 36px rgba(0, 0, 0, 0.08);
      border: 1px solid #e2e8f0;
    }
    .policy-section {
      margin-bottom: 32px;
      padding-bottom: 24px;
      border-bottom: 1px solid #f1f5f9;
      &:last-child { border-bottom: none; }
      h2 {
        font-size: 20px;
        font-weight: 800;
        color: #1b5e20;
        display: flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 16px;
        mat-icon { color: #2e7d32; }
      }
      p, li { font-size: 15px; color: #475569; line-height: 1.8; margin-bottom: 12px; }
      ul { padding-left: 24px; margin-bottom: 16px; }
      .rtl ul { padding-left: 0; padding-right: 24px; }
      li { margin-bottom: 8px; }
      .updated-date { font-size: 13px; color: #64748b; }
    }
    .cookie-box {
      background: #fff8e1;
      border: 1px solid #ffe082;
      border-radius: 12px;
      padding: 20px;
      margin-top: 12px;
      h3 { color: #856404; font-size: 16px; margin-top: 0; }
    }
    .action-box {
      margin-top: 16px;
      .delete-btn {
        height: 48px;
        padding: 0 24px;
        border-radius: 10px;
        font-weight: 700;
      }
    }
    .contact-card {
      background: #f1fbf4;
      border: 1px solid #c8e6c9;
      border-radius: 12px;
      padding: 20px;
      p { margin-bottom: 6px; font-size: 14px; color: #1b5e20; }
    }
  `]
})
export class PrivacyPolicyComponent implements OnInit {
  private route = inject(ActivatedRoute);
  selectedLang = signal<'en' | 'ur'>('en');

  ngOnInit() {
    this.route.queryParams.subscribe(params => {
      const langParam = (params['lang'] || '').toLowerCase();
      if (langParam === 'urdu' || langParam === 'ur') {
        this.selectedLang.set('ur');
      } else if (langParam === 'english' || langParam === 'en') {
        this.selectedLang.set('en');
      }

      const moduleParam = (params['module'] || '').toLowerCase();
      if (moduleParam === 'account_deletion' || moduleParam === 'account-deletion' || moduleParam === 'delete_account') {
        setTimeout(() => {
          this.scrollToAccountDeletion();
        }, 250);
      }
    });
  }

  setLang(lang: 'en' | 'ur') {
    this.selectedLang.set(lang);
  }

  scrollToAccountDeletion() {
    const targetId = this.selectedLang() === 'ur' ? 'account-deletion-section-ur' : 'account-deletion-section-en';
    const section = document.getElementById(targetId);
    if (section) {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}
