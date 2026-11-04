import { Component, OnInit, signal, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatChipsModule } from '@angular/material/chips';
import { MatDialogModule, MatDialog } from '@angular/material/dialog';
import { MachineRegisterModalComponent } from '../../shared/components/machine-register-modal/machine-register-modal.component';
import { FirmService } from '../../core/services/firm.service';

interface FirmItem {
  id: number;
  name: string;
  proprietor: string;
  regNo: string;
  district: string;
  phone: string;
  verified: boolean;
  machines: { name: string; type: string; count: number }[];
}

@Component({
  selector: 'app-firms',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatChipsModule,
    MatDialogModule
  ],
  template: `
    <div class="firms-page" dir="rtl">
      <!-- Hero Spotlight Header -->
      <section class="firms-hero">
        <div class="container">
          <span class="hero-badge">
            <mat-icon>verified</mat-icon> حکومتِ پنجاب سے تصدیق شدہ سروس پرووائڈرز
          </span>
          <h1>تصدیق شدہ زرعی فرمز کی فہرست</h1>
          <p>
            پنجاب کلین ایئر پروگرام کے تحت ماحول دوست جدید زرعی مشینری (سپر سیڈر، بیلر، ہارویسٹر) کی سروس فراہم کرنے والی باضابطہ تصدیق شدہ فرمیں
          </p>

          <!-- Quick Stats Banner -->
          <div class="stats-row">
            <div class="stat-pill">
              <mat-icon>domain</mat-icon>
              <span><strong>+{{ displayTotalFirms() }}</strong> رجسٹرڈ فرمز</span>
            </div>
            <div class="stat-pill">
              <mat-icon>location_on</mat-icon>
              <span><strong>36</strong> اضلاع میں کوریج</span>
            </div>
            <div class="stat-pill">
              <mat-icon>agriculture</mat-icon>
              <span><strong>5,000+</strong> تصدیق شدہ مشینیں</span>
            </div>
          </div>
        </div>
      </section>

      <!-- Main Content Area -->
      <main class="container content-wrap">
        <!-- Filter Controls Bar -->
        <div class="filter-card">
          <div class="filter-grid">
            <!-- Search Field -->
            <div class="filter-field search-field">
              <label>فرم کا نام یا رجسٹریشن نمبر تلاش کریں:</label>
              <div class="search-input-wrap">
                <mat-icon class="search-icon">search</mat-icon>
                <input 
                  type="text" 
                  [(ngModel)]="searchQuery" 
                  placeholder="مثلاً: پنجاب گرین ایگری یا REG-2026..."
                  class="custom-input"
                />
                <button *ngIf="searchQuery" class="clear-btn" (click)="searchQuery = ''">
                  <mat-icon>close</mat-icon>
                </button>
              </div>
            </div>

            <!-- District Dropdown -->
            <div class="filter-field">
              <label>ضلع منتخب کریں:</label>
              <select [(ngModel)]="selectedDistrict" class="custom-select">
                <option value="all">تمام اضلاع (All Districts)</option>
                <option *ngFor="let dist of districts" [value]="dist">{{ dist }}</option>
              </select>
            </div>

            <!-- Machine Category Tabs -->
            <div class="filter-field">
              <label>مشین کی قسم:</label>
              <select [(ngModel)]="selectedMachineType" class="custom-select">
                <option value="all">تمام مشینیں (All Category)</option>
                <option value="seeder">سُوپَر سیڈّر (Super Seeder)</option>
                <option value="baler">بیلر (Hay Baler)</option>
                <option value="harvester">ہارویسٹر (Combine Harvester)</option>
              </select>
            </div>
          </div>
        </div>

        <!-- Result Summary Bar -->
        <div class="results-header">
          <h3>
            دستیاب فرمز (<span>{{ filteredFirms().length }}</span>)
          </h3>
          <button mat-flat-button color="primary" class="reg-firm-btn" (click)="openRegisterDialog()">
            <mat-icon>add_business</mat-icon> اپنی فرم رجسٹر کروائیں
          </button>
        </div>

        <!-- Firm Cards Grid -->
        <div class="firms-grid" *ngIf="filteredFirms().length > 0; else noDataTpl">
          <div class="firm-card animate-up" *ngFor="let firm of filteredFirms()">
            <div class="firm-card-header">
              <div class="firm-badge-wrap">
                <span class="verified-tag">
                  <mat-icon>verified</mat-icon> تصدیق شدہ
                </span>
                <span class="reg-no">{{ firm.regNo }}</span>
              </div>
              <h3 class="firm-name">{{ firm.name }}</h3>
              <p class="proprietor-info">
                <mat-icon>person</mat-icon> مالک: <strong>{{ firm.proprietor }}</strong>
              </p>
            </div>

            <div class="firm-card-body">
              <div class="info-row">
                <mat-icon class="info-icon">location_on</mat-icon>
                <span>ضلع: <strong>{{ firm.district }}</strong></span>
              </div>

              <!-- Machine Badges -->
              <div class="machines-list" *ngIf="firm.machines && firm.machines.length > 0">
                <span class="machine-chip" *ngFor="let m of firm.machines">
                  <mat-icon class="chip-icon">precision_manufacturing</mat-icon>
                  {{ m.name }} (<strong>{{ m.count }}</strong>)
                </span>
              </div>
            </div>

            <div class="firm-card-footer">
              <a [href]="'tel:' + firm.phone" class="action-btn call-btn">
                <mat-icon>call</mat-icon> {{ firm.phone }}
              </a>
              <a [href]="'https://wa.me/92' + firm.phone.replace('-', '').substring(1)" target="_blank" class="action-btn whatsapp-btn">
                <mat-icon>chat</mat-icon> واٹس ایپ
              </a>
            </div>
          </div>
        </div>

        <!-- Empty State -->
        <ng-template #noDataTpl>
          <div class="empty-card">
            <mat-icon class="empty-icon">search_off</mat-icon>
            <h3>کوئی فرم نہیں ملی</h3>
            <p>آپ کے منتخب کردہ معیار کے مطابق کوئی رجسٹرڈ فرم نہیں ملی۔ براہ کرم سرچ فلٹر تبدیل کریں۔</p>
            <button mat-stroked-button color="primary" (click)="resetFilters()">
              تمام فلٹرز ختم کریں
            </button>
          </div>
        </ng-template>

        <!-- Bottom Registration Promo -->
        <div class="promo-card">
          <div class="promo-content">
            <span class="promo-badge">زرعی سروس پرووائڈرز کے لیے موقع</span>
            <h2>کیا آپ کے پاس جدید زرعی مشینری موجود ہے؟</h2>
            <p>
              اگر آپ کے پاس سپر سیڈر، بیلر یا دیگر ماحول دوست زرعی آلات ہیں تو انہیں پورٹل پر بطور تصدیق شدہ فرم رجسٹر کروا کر ہزاروں کسانوں تک رسائی حاصل کریں۔
            </p>
          </div>
          <button mat-flat-button color="primary" class="btn-lg promo-btn" (click)="openRegisterDialog()">
            <mat-icon>app_registration</mat-icon> پورٹل پر رجسٹریشن کریں
          </button>
        </div>
      </main>
    </div>
  `,
  styles: [`
    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;600;700;800;900&display=swap');

    .firms-page {
      font-family: 'Noto Sans Arabic', 'Roboto', sans-serif;
      background: #f8fafc;
      min-height: 100vh;
      color: #0f172a;
      padding-bottom: 60px;
    }

    .container {
      max-width: 1200px;
      margin: 0 auto;
      padding: 0 24px;
    }

    /* Hero Header */
    .firms-hero {
      background: linear-gradient(135deg, #0b3d1b 0%, #1b5e20 50%, #2e7d32 100%);
      color: white;
      padding: 56px 0 48px;
      text-align: center;
      box-shadow: 0 10px 30px rgba(11, 61, 27, 0.2);

      .hero-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        background: rgba(255, 255, 255, 0.16);
        color: #e8f5e9;
        padding: 6px 18px;
        border-radius: 20px;
        font-size: 14px;
        font-weight: 700;
        margin-bottom: 16px;
        border: 1px solid rgba(255, 255, 255, 0.25);

        mat-icon {
          font-size: 18px;
          width: 18px;
          height: 18px;
          color: #ffc107;
        }
      }

      h1 {
        font-size: 38px;
        font-weight: 900;
        margin-bottom: 12px;

        @media (max-width: 768px) {
          font-size: 26px;
        }
      }

      p {
        font-size: 17px;
        max-width: 720px;
        margin: 0 auto 32px;
        opacity: 0.92;
        line-height: 1.7;
      }
    }

    .stats-row {
      display: flex;
      justify-content: center;
      gap: 20px;
      flex-wrap: wrap;

      .stat-pill {
        display: flex;
        align-items: center;
        gap: 8px;
        background: rgba(255, 255, 255, 0.12);
        backdrop-filter: blur(8px);
        padding: 10px 22px;
        border-radius: 30px;
        border: 1px solid rgba(255, 255, 255, 0.2);
        font-size: 15px;

        mat-icon {
          color: #81c784;
        }
      }
    }

    /* Content Wrap */
    .content-wrap {
      margin-top: -24px;
      position: relative;
      z-index: 10;
    }

    /* Filter Card */
    .filter-card {
      background: white;
      border-radius: 20px;
      padding: 24px 28px;
      box-shadow: 0 12px 36px rgba(15, 23, 42, 0.08);
      border: 1px solid #e2e8f0;
      margin-bottom: 28px;
    }

    .filter-grid {
      display: grid;
      grid-template-columns: 2fr 1fr 1fr;
      gap: 20px;

      @media (max-width: 959px) {
        grid-template-columns: 1fr;
        gap: 16px;
      }
    }

    .filter-field {
      display: flex;
      flex-direction: column;
      gap: 8px;

      label {
        font-size: 14px;
        font-weight: 700;
        color: #334155;
      }
    }

    .search-input-wrap {
      position: relative;
      display: flex;
      align-items: center;

      .search-icon {
        position: absolute;
        right: 14px;
        color: #64748b;
      }

      .custom-input {
        width: 100%;
        height: 48px;
        padding: 0 44px 0 36px;
        border-radius: 12px;
        border: 1.5px solid #cbd5e1;
        font-size: 15px;
        font-family: inherit;
        outline: none;
        transition: all 0.2s;

        &:focus {
          border-color: #2e7d32;
          box-shadow: 0 0 0 3px rgba(46, 125, 50, 0.12);
        }
      }

      .clear-btn {
        position: absolute;
        left: 10px;
        background: transparent;
        border: none;
        color: #94a3b8;
        cursor: pointer;
      }
    }

    .custom-select {
      height: 48px;
      padding: 0 16px;
      border-radius: 12px;
      border: 1.5px solid #cbd5e1;
      font-size: 15px;
      font-family: inherit;
      background-color: white;
      outline: none;
      cursor: pointer;
      transition: all 0.2s;

      &:focus {
        border-color: #2e7d32;
        box-shadow: 0 0 0 3px rgba(46, 125, 50, 0.12);
      }
    }

    /* Results Header */
    .results-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 24px;

      h3 {
        font-size: 20px;
        font-weight: 800;
        color: #0f172a;
        margin: 0;

        span {
          color: #2e7d32;
        }
      }

      .reg-firm-btn {
        background-color: #2e7d32 !important;
        color: white !important;
        border-radius: 12px;
        font-weight: 700;
        padding: 0 20px;
        height: 44px;
      }
    }

    /* Firms Grid */
    .firms-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(350px, 1fr));
      gap: 24px;
      margin-bottom: 40px;

      @media (max-width: 480px) {
        grid-template-columns: 1fr;
      }
    }

    .firm-card {
      background: white;
      border-radius: 20px;
      border: 1px solid #e2e8f0;
      padding: 24px;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
      transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
      display: flex;
      flex-direction: column;
      justify-content: space-between;

      &:hover {
        transform: translateY(-6px);
        box-shadow: 0 16px 40px rgba(46, 125, 50, 0.12);
        border-color: #a5d6a7;
      }
    }

    .firm-card-header {
      margin-bottom: 16px;

      .firm-badge-wrap {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 12px;
      }

      .verified-tag {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        background: #e8f5e9;
        color: #2e7d32;
        font-size: 12px;
        font-weight: 800;
        padding: 4px 10px;
        border-radius: 14px;
        border: 1px solid #c8e6c9;

        mat-icon {
          font-size: 14px;
          width: 14px;
          height: 14px;
        }
      }

      .reg-no {
        font-size: 12px;
        font-weight: 700;
        color: #64748b;
        background: #f1f5f9;
        padding: 4px 10px;
        border-radius: 12px;
      }

      .firm-name {
        font-size: 20px;
        font-weight: 800;
        color: #0f172a;
        margin: 0 0 6px;
      }

      .proprietor-info {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 14px;
        color: #475569;
        margin: 0;

        mat-icon {
          font-size: 16px;
          width: 16px;
          height: 16px;
          color: #64748b;
        }
      }
    }

    .firm-card-body {
      padding: 16px 0;
      border-top: 1px dashed #e2e8f0;
      border-bottom: 1px dashed #e2e8f0;
      margin-bottom: 20px;

      .info-row {
        display: flex;
        align-items: center;
        gap: 8px;
        font-size: 14px;
        color: #334155;
        margin-bottom: 12px;

        .info-icon {
          color: #2e7d32;
          font-size: 18px;
          width: 18px;
          height: 18px;
        }
      }

      .machines-list {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .machine-chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        background: #f0fdf4;
        color: #166534;
        border: 1px solid #bbf7d0;
        padding: 4px 12px;
        border-radius: 16px;
        font-size: 13px;
        font-weight: 600;

        .chip-icon {
          font-size: 15px;
          width: 15px;
          height: 15px;
          color: #2e7d32;
        }
      }
    }

    .firm-card-footer {
      display: flex;
      gap: 10px;

      .action-btn {
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
        height: 42px;
        border-radius: 10px;
        text-decoration: none;
        font-weight: 700;
        font-size: 14px;
        transition: all 0.2s;

        mat-icon {
          font-size: 18px;
          width: 18px;
          height: 18px;
        }
      }

      .call-btn {
        background: #f1f5f9;
        color: #0f172a;
        border: 1px solid #cbd5e1;

        &:hover {
          background: #e2e8f0;
          color: #1e293b;
        }
      }

      .whatsapp-btn {
        background: #25d366;
        color: white;

        &:hover {
          background: #1da851;
        }
      }
    }

    /* Empty Card */
    .empty-card {
      background: white;
      border-radius: 20px;
      padding: 60px 20px;
      text-align: center;
      box-shadow: 0 8px 24px rgba(15, 23, 42, 0.05);
      border: 1px solid #e2e8f0;
      margin-bottom: 40px;

      .empty-icon {
        font-size: 64px;
        width: 64px;
        height: 64px;
        color: #94a3b8;
        margin-bottom: 16px;
      }

      h3 {
        font-size: 22px;
        font-weight: 800;
        color: #0f172a;
        margin-bottom: 8px;
      }

      p {
        font-size: 16px;
        color: #64748b;
        max-width: 480px;
        margin: 0 auto 24px;
      }
    }

    /* Bottom Promo */
    .promo-card {
      background: linear-gradient(135deg, #1b5e20 0%, #2e7d32 100%);
      color: white;
      border-radius: 24px;
      padding: 40px 48px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 32px;
      box-shadow: 0 16px 40px rgba(27, 94, 32, 0.25);

      @media (max-width: 959px) {
        flex-direction: column;
        text-align: center;
        padding: 32px 24px;
      }

      .promo-content {
        max-width: 680px;

        .promo-badge {
          display: inline-block;
          background: rgba(255, 255, 255, 0.18);
          color: #ffc107;
          padding: 4px 14px;
          border-radius: 16px;
          font-size: 13px;
          font-weight: 700;
          margin-bottom: 12px;
        }

        h2 {
          font-size: 28px;
          font-weight: 800;
          margin-bottom: 10px;
        }

        p {
          font-size: 16px;
          opacity: 0.9;
          margin: 0;
          line-height: 1.6;
        }
      }

      .promo-btn {
        background: #ffffff !important;
        color: #1b5e20 !important;
        font-weight: 800;
        font-size: 16px;
        padding: 0 32px;
        height: 52px;
        border-radius: 14px;
        white-space: nowrap;

        &:hover {
          background: #f1f8f3 !important;
        }
      }
    }
  `]
})
export class FirmsComponent implements OnInit {
  private dialog = inject(MatDialog);
  private firmService = inject(FirmService);

  searchQuery = '';
  selectedDistrict = 'all';
  selectedMachineType = 'all';

  totalFirmsCount = signal<number>(0);
  displayTotalFirms = computed(() => this.totalFirmsCount() > 0 ? this.totalFirmsCount() : this.firmsList().length);

  districts = [
    'لاہور', 'فیصل آباد', 'گوجرانوالہ', 'ملتان', 'بہاولپور', 
    'رحیم یار خان', 'سرگودھا', 'شیخوپورہ', 'سیالکوٹ', 'جھنگ', 
    'ساہیوال', 'اوکاڑہ', 'خانیوال', 'قصور'
  ];

  firmsList = signal<FirmItem[]>([
    {
      id: 1,
      name: 'پنجاب گرین ایگری سروسز',
      proprietor: 'محمد حسیب احمد',
      regNo: 'REG-PCAP-2026-0101',
      district: 'فیصل آباد',
      phone: '0300-6677889',
      verified: true,
      machines: []
    },
    {
      id: 2,
      name: 'الکرم کسان مشینری پورٹل',
      proprietor: 'چوہدری علی اصغر',
      regNo: 'REG-PCAP-2026-0102',
      district: 'شیخوپورہ',
      phone: '0321-4567890',
      verified: true,
      machines: []
    },
    {
      id: 3,
      name: 'پاک کسان ایگری میکنائزیشن',
      proprietor: 'طارق محمود جاوید',
      regNo: 'REG-PCAP-2026-0103',
      district: 'گوجرانوالہ',
      phone: '0333-8899112',
      verified: true,
      machines: []
    },
    {
      id: 4,
      name: 'رحمان ایگری فارمنگ کارپوریشن',
      proprietor: 'عبدالرحمان خان',
      regNo: 'REG-PCAP-2026-0104',
      district: 'ملتان',
      phone: '0301-7788990',
      verified: true,
      machines: []
    },
    {
      id: 5,
      name: 'پنجاب کلین ایئر مشینری سروسز',
      proprietor: 'شاہد اقبال گھمن',
      regNo: 'REG-PCAP-2026-0105',
      district: 'لاہور',
      phone: '0300-9988776',
      verified: true,
      machines: []
    },
    {
      id: 6,
      name: 'بہاولپور ایگری ہیلپ نیٹ ورک',
      proprietor: 'مالک عرفان رسول',
      regNo: 'REG-PCAP-2026-0106',
      district: 'بہاولپور',
      phone: '0302-3344556',
      verified: true,
      machines: []
    }
  ]);

  filteredFirms = computed(() => {
    return this.firmsList().filter(firm => {
      // 1. Text Search Query
      const q = this.searchQuery.trim().toLowerCase();
      const matchesQuery = !q || 
        firm.name.toLowerCase().includes(q) || 
        firm.proprietor.toLowerCase().includes(q) || 
        firm.regNo.toLowerCase().includes(q) ||
        firm.district.toLowerCase().includes(q);

      // 2. District Filter
      const matchesDistrict = this.selectedDistrict === 'all' || firm.district === this.selectedDistrict;

      // 3. Machine Type Filter
      const matchesMachine = this.selectedMachineType === 'all' || 
        (firm.machines && firm.machines.length > 0 && firm.machines.some(m => m.type === this.selectedMachineType));

      return matchesQuery && matchesDistrict && matchesMachine;
    });
  });

  ngOnInit() {
    this.fetchFirmsFromApi();
  }

  fetchFirmsFromApi() {
    this.firmService.getFirms(0, 50).subscribe({
      next: (res) => {
        if (res && res.content && res.content.length > 0) {
          if (res.totalElements) {
            this.totalFirmsCount.set(res.totalElements);
          } else {
            this.totalFirmsCount.set(res.content.length);
          }
          const apiFirms: FirmItem[] = res.content.map((f: any, index: number) => ({
            id: f.id || index + 1,
            name: f.name || 'ایگری سروس فرم',
            proprietor: f.ownerName || f.contactPerson || 'تصدیق شدہ مالک',
            regNo: f.registrationNumber || `REG-PCAP-2026-${100 + index}`,
            district: f.districtName || f.district || 'فیصل آباد',
            phone: f.phone || f.mobileNumber || '0800-17000',
            verified: true,
            machines: (f.machines && f.machines.length > 0) 
              ? f.machines.map((m: any) => ({ name: m.name, type: 'implement', count: m.count }))
              : []
          }));
          this.firmsList.set(apiFirms);
        }
      },
      error: (err) => {
        console.warn('Firms fetch fallback activated:', err);
      }
    });
  }

  resetFilters() {
    this.searchQuery = '';
    this.selectedDistrict = 'all';
    this.selectedMachineType = 'all';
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
