import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { map, shareReplay } from 'rxjs/operators';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatDialogModule, MatDialog } from '@angular/material/dialog';
import { BottomNavComponent } from '../bottom-nav/bottom-nav.component';
import { RegisterDialogComponent } from '../../features/home/home.component';
import { MachineRegisterModalComponent } from '../../shared/components/machine-register-modal/machine-register-modal.component';

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatDialogModule,
    BottomNavComponent
  ],
  template: `
    <div class="public-site-layout" dir="rtl">
      <!-- Public Header Navigation -->
      <header class="main-header" [class.sticky]="true">
        <div class="header-container">
          <div class="brand" routerLink="/home">
            <img src="assets/pcap_logo.png" alt="PCAP Logo" class="brand-logo">
            <span class="logo-text">پنجاب کلین ائیر پروگرام <span class="sub-text">زرعی جزو</span></span>
          </div>

          <!-- Desktop Nav (Centered) -->
          @if (isDesktop$ | async) {
            <nav class="desktop-nav">
              <a routerLink="/home" routerLinkActive="active">ہوم</a>
              <a routerLink="/search" routerLinkActive="active">مشینیں کرایہ پر لیں</a>
              <a href="javascript:void(0)" (click)="openRegisterDialog()">اپنی مشین رجسٹر کریں</a>
              <a href="javascript:void(0)" (click)="scrollToDownload()">ایپ ڈاؤن لوڈ کریں</a>
            </nav>
            
            <!-- Left Side: Government Logo and Text -->
            <div class="left-logo-area">
              <span class="left-gov-text">محکمہ زراعت، حکومت پنجاب</span>
              <img src="assets/gov_logo.png" alt="Government of Punjab" class="gov-logo-left">
            </div>
          } @else {
            <!-- Mobile Menu -->
            <div class="mobile-left-header">
              <span class="left-gov-text mobile-hide">محکمہ زراعت</span>
              <img src="assets/gov_logo.png" alt="Government of Punjab" class="gov-logo-left mobile">
              <button mat-icon-button [matMenuTriggerFor]="mobileMenu">
                <mat-icon>menu</mat-icon>
              </button>
            </div>
            <mat-menu #mobileMenu="matMenu">
              <button mat-menu-item routerLink="/home">ہوم</button>
              <button mat-menu-item routerLink="/search">مشینیں کرایہ پر لیں</button>
              <button mat-menu-item (click)="openRegisterDialog()">اپنی مشین رجسٹر کریں</button>
              <button mat-menu-item (click)="scrollToDownload()">ایپ ڈاؤن لوڈ کریں</button>
            </mat-menu>
          }
        </div>
      </header>
 
      <!-- Main Content Area -->
      <main class="main-content">
        <router-outlet></router-outlet>
      </main>
 
      <!-- Public Footer -->
      <footer class="main-footer">
        <div class="footer-container">
          <div class="footer-brand">
            <div class="brand">
              <mat-icon class="logo-icon">eco</mat-icon>
              <span class="logo-text">پنجاب<span> کلین ائیر</span></span>
            </div>
            <p>پنجاب بھر میں ماحولیاتی پائیداری اور ہوا کے معیار کی بہتری کے لیے کوشاں۔ ہم ماحول دوست زراعت اور آلودگی سے پاک پنجاب کے ضامن ہیں۔</p>
          </div>
          
          <div class="footer-links">
            <div class="link-group">
              <h4>اہم لنکس</h4>
              <a routerLink="/home">ہوم</a>
              <a routerLink="/search">مارکیٹ پلیس</a>
              <a routerLink="/firms">رجسٹرڈ فرمیں</a>
              <a href="https://play.google.com/store/apps/details?id=kissanmadadgar.agrimech.gop.pk" target="_blank" rel="noopener noreferrer">اینڈرائیڈ ایپ (Google Play)</a>
            </div>
            <div class="link-group">
              <h4>رابطہ کریں</h4>
              <a href="tel:080017000" class="contact-footer-item">
                <mat-icon class="footer-icon">call</mat-icon> 0800-17000 (ہیلپ لائن)
              </a>
              <a href="mailto:info@agrimech.gop.pk" class="contact-footer-item">
                <mat-icon class="footer-icon">email</mat-icon> info&#64;agrimech.gop.pk
              </a>
              <a routerLink="/privacy-policy">پرائیویسی پالیسی</a>
            </div>
          </div>
        </div>
        <div class="footer-bottom">
          <p>&copy; 2026 پنجاب کلین ائیر پروگرام۔ جملہ حقوق محفوظ ہیں۔ حکومت پنجاب۔</p>
        </div>
      </footer>
 
      <!-- Mobile Bottom Nav (Sync with Mobile Layout) -->
      @if (!(isDesktop$ | async)) {
        <app-bottom-nav></app-bottom-nav>
      }
    </div>
  `,
  styles: [`
    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;600;700;800;900&display=swap');

    .public-site-layout {
      font-family: 'Noto Sans Arabic', 'Segoe UI', Tahoma, sans-serif;
      display: flex;
      flex-direction: column;
      min-height: 100vh;
      background: #ffffff;
    }

    .main-header {
      height: 80px;
      display: flex;
      align-items: center;
      background: white;
      border-bottom: 1px solid #f0f0f0;
      position: sticky;
      top: 0;
      z-index: 1000;
      box-shadow: 0 4px 6px -1px rgba(0,0,0,0.02);
    }

    .header-container {
      max-width: 1280px;
      margin: 0 auto;
      width: 100%;
      padding: 0 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      position: relative;
    }

     .brand {
      display: flex;
      align-items: center;
      gap: 12px;
      cursor: pointer;
      z-index: 10;
      
      .brand-logo {
        height: 48px;
        width: 48px;
        object-fit: contain;
      }
      
      .logo-text { 
        font-size: 16px; 
        font-weight: 900; 
        color: #0f172a; 
        letter-spacing: -0.5px;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        line-height: 1.25;
        
        .sub-text {
          font-size: 12px;
          font-weight: 700;
          color: #2e7d32;
        }
      }
    }

    .desktop-nav {
      position: absolute;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      gap: 16px;
      z-index: 5;
      white-space: nowrap;
      align-items: center;
      
      a {
        text-decoration: none;
        color: #0f172a;
        font-weight: 850;
        font-size: 15px;
        transition: all 0.2s ease;
        padding: 6px 12px;
        border-radius: 8px;
        
        &:hover {
          color: #2e7d32;
          background: #f1fbf4;
        }
        
        &.active {
          color: #2e7d32;
          background: #e8f5e9;
        }
      }
    }

    .left-logo-area {
      display: flex;
      align-items: center;
      gap: 12px;
      z-index: 10;
      
      .gov-logo-left {
        height: 52px;
        width: 52px;
        object-fit: contain;
      }
      
      .left-gov-text {
        font-size: 13px;
        font-weight: 700;
        color: white;
        background: #2e7d32;
        padding: 6px 16px;
        border-radius: 20px;
        white-space: nowrap;
        box-shadow: 0 2px 4px rgba(46,125,50,0.15);
      }
    }

    .mobile-left-header {
      display: flex;
      align-items: center;
      gap: 10px;
      z-index: 10;
      
      .gov-logo-left.mobile {
        height: 40px;
        width: 40px;
        object-fit: contain;
      }
      
      .left-gov-text {
        font-size: 11px;
        font-weight: 700;
        color: white;
        background: #2e7d32;
        padding: 4px 10px;
        border-radius: 12px;
        white-space: nowrap;
      }
      
      @media(max-width: 599px) {
        .mobile-hide {
          display: none !important;
        }
      }
    }



    .main-content {
      flex: 1;
    }

    /* Footer Styles */
    .main-footer {
      background: #1A202C;
      color: #E2E8F0;
      padding: 80px 24px 40px;
      margin-top: 0;
      border-top: 1px solid #f0f0f0;
    }

    .footer-container {
      max-width: 1280px;
      margin: 0 auto;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 48px;
    }

    .footer-brand {
      max-width: 400px;
      .logo-text { color: white; }
      p { margin-top: 20px; color: #A0AEC0; font-size: 15px; line-height: 1.6; }
    }

    .footer-links {
      display: flex;
      gap: 64px;
    }

    .link-group {
      display: flex;
      flex-direction: column;
      gap: 12px;
      h4 { color: white; margin-bottom: 12px; font-weight: 700; }
      a { color: #A0AEC0; text-decoration: none; font-size: 15px; &:hover { color: #4CAF50; } }
    }

    .footer-bottom {
      max-width: 1280px;
      margin: 48px auto 0;
      padding-top: 24px;
      border-top: 1px solid #2D3748;
      text-align: center;
      color: #718096;
      font-size: 14px;
    }

    @media (max-width: 959px) {
      .main-header { height: 64px; }
      .brand .logo-text { font-size: 20px; }
      .footer-container { flex-direction: column; gap: 32px; }
      .main-content { padding-bottom: 72px; } /* Space for mobile nav */
    }
  `]
})
export class AppShellComponent {
  private breakpointObserver = inject(BreakpointObserver);
  private dialog = inject(MatDialog);

  isDesktop$ = this.breakpointObserver.observe([Breakpoints.Medium, Breakpoints.Large, Breakpoints.XLarge])
    .pipe(
      map(result => result.matches),
      shareReplay()
    );

  openRegisterDialog() {
    this.dialog.open(MachineRegisterModalComponent, {
      width: '92%',
      maxWidth: '880px',
      direction: 'rtl',
      disableClose: true,
      panelClass: 'centered-booking-dialog'
    });
  }

  scrollToDownload() {
    const element = document.getElementById('download-section');
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' });
    } else {
      window.location.href = '/home#download-section';
    }
  }
}
