import { Component, inject, signal, computed, ViewChild, ElementRef, AfterViewInit, effect, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSliderModule } from '@angular/material/slider';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MachineryService } from '../../core/services/machinery.service';
import { AuthService } from '../../core/services/auth.service';
import { BookingSheetComponent } from '../../shared/components/booking-sheet/booking-sheet.component';
import { GuestMobileOtpModalComponent } from '../../shared/components/guest-mobile-otp-modal/guest-mobile-otp-modal.component';
import { Machinery } from '../../shared/models/machinery.model';

import * as L from 'leaflet';
import 'leaflet-defaulticon-compatibility';

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatButtonToggleModule,
    MatDialogModule,
    MatSliderModule,
    MatCheckboxModule
  ],
  template: `
    <div class="search-container" dir="rtl">
      <!-- Inline Top Filters Row -->
      <div class="search-row-container">
        <mat-form-field appearance="outline" class="search-field-main">
          <mat-icon matPrefix>search</mat-icon>
          <input matInput [ngModel]="searchQuery()" (ngModelChange)="onSearchChange($event)" placeholder="نام، فرم یا مشین سے تلاش کریں...">
        </mat-form-field>
        
        <div class="district-select-container">
          <select class="custom-select-location-inline" [ngModel]="selectedDistrictId()" (ngModelChange)="onDistrictChange($event)">
            <option [value]="null">تمام اضلاع (ضلع منتخب کریں)</option>
            @for (dist of districts(); track dist.id) {
              <option [value]="dist.id">{{ dist.nameUrdu || dist.name }}</option>
            }
          </select>
        </div>

        <button class="inline-reset-btn" (click)="resetFilters()">
          ری سیٹ
        </button>
      </div>

      <!-- Main Results Area -->
      <div class="results-main">
        <div class="results-header">
          <div class="results-meta">
            @if (loading()) {
              <span class="count-text-skeleton skeleton-pulse"></span>
            } @else {
              <span class="count-text">کل <strong>{{ totalElements() }}</strong> مشینیں ملیں</span>
            }
            <div class="view-controls">
               <mat-button-toggle-group [ngModel]="viewMode()" (ngModelChange)="onViewModeToggle($event)" class="custom-toggle-group">
                <mat-button-toggle value="list">
                    <mat-icon>grid_view</mat-icon>
                </mat-button-toggle>
                <mat-button-toggle value="map">
                  <div class="toggle-content">
                    <mat-icon>map</mat-icon>
                    <span>نقشہ</span>
                  </div>
                </mat-button-toggle>
              </mat-button-toggle-group>
            </div>
          </div>
        </div>

        <div class="results-content">
          <!-- List View Wrapper -->
          <div class="list-view-wrapper" [style.display]="viewMode() === 'list' ? 'block' : 'none'">
            @if (loading()) {
              <div class="machinery-grid">
                @for (i of [1,2,3,4,5,6]; track i) {
                  <div class="skeleton-card">
                    <div class="skeleton-image skeleton-pulse"></div>
                    <div class="skeleton-body">
                      <div class="skeleton-badge skeleton-pulse"></div>
                      <div class="skeleton-title skeleton-pulse"></div>
                      <div class="skeleton-subtitle skeleton-pulse"></div>
                      <div class="skeleton-row">
                        <div class="skeleton-item skeleton-pulse"></div>
                        <div class="skeleton-item skeleton-pulse"></div>
                      </div>
                      <div class="skeleton-footer">
                        <div class="skeleton-circle-btn skeleton-pulse"></div>
                        <div class="skeleton-rect-btn skeleton-pulse"></div>
                      </div>
                    </div>
                  </div>
                }
              </div>
            } @else {
              @if (filteredMachines().length === 0) {
                <div class="no-results-card">
                  <div class="no-results-icon-circle">
                    <mat-icon>agriculture</mat-icon>
                  </div>
                  <h3>کوئی مشین دستیاب نہیں ہے</h3>
                  <p>اس وقت آپ کے منتخب کردہ معیار یا مقام کے مطابق کوئی مشین نہیں ملی۔ برائے مہربانی فلٹرز تبدیل کر کے دوبارہ کوشش کریں۔</p>
                  <button class="reset-link-btn-large" (click)="resetFilters()">ری سیٹ کریں</button>
                </div>
              } @else {
                <div class="machinery-grid">
                @for (machine of filteredMachines(); track machine.fleetId) {
                  <div class="dynamic-machinery-card">
                    <!-- Top image container -->
                    <div class="card-image-wrapper">
                      <!-- Slide Controls (Only show if multiple pictures) -->
                      @if (machine.machinePictures && machine.machinePictures.length > 1) {
                        <button class="slide-nav-btn prev" (click)="prevImage(machine, $event)">
                          <mat-icon>chevron_left</mat-icon>
                        </button>
                        <button class="slide-nav-btn next" (click)="nextImage(machine, $event)">
                          <mat-icon>chevron_right</mat-icon>
                        </button>
                        
                        <!-- Dots Indicators -->
                        <div class="slide-dots">
                          @for (pic of machine.machinePictures; track $index) {
                            <span class="slide-dot" [class.active]="$index === (machine.currentImageIndex || 0)"></span>
                          }
                        </div>
                      }
                      
                      <img [src]="(machine.machinePictures && machine.machinePictures.length > 0) ? machine.machinePictures[machine.currentImageIndex || 0] : 'assets/machine_2.png'" alt="Machine Photo" class="machine-photo">
                      <!-- Location Tag on Image -->
                      <div class="location-tag">
                        <mat-icon>place</mat-icon>
                        <span>{{ machine.farmerDistrict }}</span>
                      </div>
                    </div>

                    <!-- Card Body -->
                    <div class="card-body">
                      <!-- Project Badge -->
                      <div class="project-badge">
                        <mat-icon class="logo-circle-icon">verified</mat-icon>
                        <span>{{ machine.project?.projectName || 'پنجاب کلین ائیر پروگرام' }}</span>
                      </div>

                      <!-- Middle Split Section (Owner Info on Right, Subsidy Badge on Left in RTL) -->
                      <div class="split-section">
                        <div class="owner-info">
                          <h3 class="owner-name">{{ machine.farmerName }}</h3>
                          <div class="machine-type-row">
                            <mat-icon>agriculture</mat-icon>
                            <span class="machine-name-text">{{ machine.MachineName }}</span>
                          </div>
                        </div>

                        <!-- Subsidy Badge (Mini-version of the lottery ticket) -->
                        <div class="card-subsidy-badge" *ngIf="machine.project?.subsidy">
                          <div class="badge-icon-col">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                              <path d="M3 9V19C3 20.1 3.9 21 5 21H19V19H5V9H3Z" fill="#2e7d32" opacity="0.3"/>
                              <rect x="7" y="3" width="15" height="12" rx="1.5" fill="#2e7d32"/>
                              <circle cx="14.5" cy="9" r="1.8" fill="#e8f5e9"/>
                            </svg>
                          </div>
                          <div class="badge-text-col">
                            <span class="label">سبسڈی اسکیم</span>
                            <span class="val">{{ machine.project.subsidy }}</span>
                          </div>
                        </div>
                      </div>

                      <!-- Contact & Distance Row -->
                      <div class="meta-row">
                        <div class="meta-item">
                          <mat-icon class="meta-icon green-pin">near_me</mat-icon>
                          <span class="meta-text">{{ machine.distance }}</span>
                        </div>
                        <div class="meta-item" *ngIf="machine.mobile">
                          <mat-icon class="meta-icon green-phone">call</mat-icon>
                          <a [href]="'tel:' + machine.mobile" class="meta-text phone-link">{{ machine.mobile }}</a>
                        </div>
                      </div>

                      <!-- Bottom Actions Row -->
                      <div class="bottom-action-row">
                        <div class="rating-col">
                          <mat-icon class="star-icon">star</mat-icon>
                          <span class="rating-value">{{ machine.rating }}</span>
                        </div>

                        <div class="buttons-col">
                          <a [href]="'tel:' + machine.mobile" class="circle-call-btn" *ngIf="machine.mobile">
                            <mat-icon>call</mat-icon>
                          </a>
                          <button class="booking-btn" (click)="openBookingSheet(machine)">
                            بک کریں
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                }
              </div>
              }
              
              <!-- Pagination Controls -->
              <div class="pagination-controls" *ngIf="totalPages() > 1">
                <button class="pag-btn" [disabled]="currentPage() === 0" (click)="goToPage(currentPage() - 1)">
                  <mat-icon>chevron_right</mat-icon>
                  <span>پچھلا</span>
                </button>
                
                <div class="page-numbers">
                  @for (p of getPageArray(); track $index) {
                    @if (p === -1) {
                      <span class="pagination-ellipsis">...</span>
                    } @else {
                      <button class="page-num-btn" [class.active]="p === currentPage()" (click)="goToPage(p)">
                        {{ p + 1 }}
                      </button>
                    }
                  }
                </div>

                <button class="pag-btn" [disabled]="currentPage() >= totalPages() - 1" (click)="goToPage(currentPage() + 1)">
                  <span>اگلا</span>
                  <mat-icon>chevron_left</mat-icon>
                </button>
              </div>
            }
          </div>

          <!-- Map View Wrapper (Always in DOM) -->
          <div class="map-view-wrapper" [style.display]="viewMode() === 'map' ? 'block' : 'none'">
            <div #mapContainer class="leaflet-map-container"></div>

            <!-- Floating Map Controls -->
            <div class="map-controls">
              <button class="control-btn" (click)="zoomIn()" title="Zoom In"><mat-icon>add</mat-icon></button>
              <button class="control-btn" (click)="zoomOut()" title="Zoom Out"><mat-icon>remove</mat-icon></button>
              <button class="control-btn" (click)="locateMe()" title="Locate Me"><mat-icon>my_location</mat-icon></button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    @import url('https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;600;700;800;900&display=swap');

    .search-container {
      display: flex;
      flex-direction: column;
      gap: 24px;
      max-width: 1280px;
      margin: 0 auto;
      padding: 40px 24px;
      font-family: 'Noto Sans Arabic', 'Roboto', 'Tahoma', sans-serif;
    }

    .search-row-container {
      display: flex;
      gap: 16px;
      align-items: center;
      width: 100%;
      direction: rtl;
    }

    .search-field-main {
      flex: 1;
    }

    .district-select-container {
      width: 240px;
    }

    .custom-select-location-inline {
      width: 100%;
      height: 56px;
      border: 1px solid rgba(0, 0, 0, 0.12);
      border-radius: 4px;
      padding: 0 16px;
      font-size: 15px;
      font-weight: 600;
      color: #334155;
      outline: none;
      background: white;
      cursor: pointer;
      transition: all 0.2s;
      font-family: 'Noto Sans Arabic', sans-serif;
      
      &:focus {
        border-color: #2e7d32;
        border-width: 2px;
      }
    }

    .inline-reset-btn {
      height: 56px;
      border-radius: 4px;
      background: #f1f5f9 !important;
      color: #334155 !important;
      font-weight: 700 !important;
      padding: 0 24px !important;
      border: 1px solid #cbd5e1;
      cursor: pointer;
      transition: all 0.2s;
      
      &:hover {
        background: #e2e8f0 !important;
      }
    }
    .reset-link-btn {
      color: #2e7d32 !important;
      font-weight: 700 !important;
    }

    .results-main {
      display: flex;
      flex-direction: column;
      gap: 24px;
    }
    .search-field { width: 100%; }
    ::ng-deep .mat-mdc-form-field-subscript-wrapper { display: none; }
    
    .results-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 12px;
      .count-text { color: #475569; font-weight: 600; }
    }

    .custom-toggle-group {
      border: none !important;
      background: #f5f5f5;
      border-radius: 30px !important;
      padding: 2px;
      height: 26px;
    }

    ::ng-deep .custom-toggle-group .mat-button-toggle {
      border-radius: 13px !important;
      border: none !important;
      background: transparent;
      margin: 0 1px;
      
      .mat-button-toggle-label-content {
        line-height: inherit !important;
        padding: 0 10px !important;
        display: flex;
        align-items: center;
        height: 100%;
        font-size: 12px;
      }

      &.mat-button-toggle-checked {
        background: #f1f8e9 !important;
        color: #4CAF50 !important;
        box-shadow: 0 2px 4px rgba(0,0,0,0.05);
      }
    }

    .toggle-content {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 700;
      mat-icon { font-size: 16px; width: 16px; height: 16px; }
    }

    .results-content {
      flex: 1;
    }

    .loading-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 16px;
      padding: 100px 0;
      color: #64748b;
      font-weight: 700;
      font-size: 16px;
      mat-icon {
        font-size: 40px;
        width: 40px;
        height: 40px;
      }
    }
    
    @keyframes spin {
      to { transform: rotate(360deg); }
    }
    .spin-icon {
      animation: spin 1.5s linear infinite;
    }

    .machinery-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 20px;
      padding-bottom: 60px;
      
      @media(max-width: 1200px) {
        grid-template-columns: repeat(2, 1fr);
      }
      @media(max-width: 768px) {
        grid-template-columns: 1fr;
      }
    }

    /* Premium dynamic-machinery-card UI - Compact Mode */
    .dynamic-machinery-card {
      background: white;
      border: 1px solid #e2e8f0;
      border-radius: 18px;
      overflow: hidden;
      box-shadow: 0 4px 10px rgba(0,0,0,0.02);
      transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1);
      display: flex;
      flex-direction: column;
      
      &:hover {
        transform: translateY(-4px);
        box-shadow: 0 12px 24px rgba(46, 125, 50, 0.06);
        border-color: rgba(46, 125, 50, 0.25);
      }
    }

    .card-image-wrapper {
      position: relative;
      height: 140px;
      background: #f1f5f9;
      overflow: hidden;
    }

    .machine-photo {
      width: 100%;
      height: 100%;
      object-fit: contain;
      background: #f1f5f9;
      transition: transform 0.5s ease;
    }

    .dynamic-machinery-card:hover .machine-photo {
      transform: scale(1.03);
    }

    /* Interactive image slider controls */
    .slide-nav-btn {
      position: absolute;
      top: 50%;
      transform: translateY(-50%);
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.85);
      border: 1px solid rgba(0, 0, 0, 0.08);
      color: #334155;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      opacity: 0;
      transition: all 0.2s ease;
      z-index: 10;
      box-shadow: 0 4px 10px rgba(0, 0, 0, 0.12);
      
      &:hover {
        background: #2e7d32;
        color: white;
        border-color: #2e7d32;
        transform: translateY(-50%) scale(1.1);
      }
      
      &.prev { left: 8px; }
      &.next { right: 8px; }
      
      mat-icon {
        font-size: 18px;
        width: 18px;
        height: 18px;
      }
    }

    .card-image-wrapper:hover .slide-nav-btn {
      opacity: 1;
    }

    .slide-dots {
      position: absolute;
      bottom: 8px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      gap: 5px;
      z-index: 10;
      background: rgba(15, 23, 42, 0.45);
      padding: 3px 8px;
      border-radius: 12px;
      backdrop-filter: blur(4px);
    }

    .slide-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.5);
      transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
      
      &.active {
        background: #4CAF50;
        width: 14px;
        border-radius: 3px;
      }
    }

    .location-tag {
      position: absolute;
      top: 10px;
      right: 10px;
      background: rgba(15, 23, 42, 0.75);
      color: white;
      padding: 4px 10px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 700;
      backdrop-filter: blur(4px);
      direction: rtl;
      
      mat-icon {
        font-size: 14px;
        width: 14px;
        height: 14px;
      }
    }

    .card-body {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      text-align: right;
    }

    .project-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #e8f5e9;
      color: #2e7d32;
      border: 1px solid rgba(46, 125, 50, 0.1);
      border-radius: 8px;
      padding: 4px 10px;
      font-size: 11px;
      font-weight: 700;
      width: fit-content;
      margin-left: auto;
      
      .logo-circle-icon {
        font-size: 14px;
        width: 14px;
        height: 14px;
      }
    }

    .split-section {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
      direction: rtl;
    }

    .owner-info {
      display: flex;
      flex-direction: column;
      gap: 2px;
      flex: 1;
      text-align: right;
    }

    .owner-name {
      margin: 0;
      font-size: 15px;
      font-weight: 800;
      color: #1e293b;
    }

    .machine-type-row {
      display: flex;
      align-items: center;
      gap: 4px;
      color: #475569;
      justify-content: flex-start;
      
      mat-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
        color: #2e7d32;
      }
      
      .machine-name-text {
        font-size: 12px;
        font-weight: 600;
      }
    }

    .card-subsidy-badge {
      background: #edf7f2;
      border: 1px solid rgba(46, 125, 50, 0.2);
      border-radius: 10px;
      padding: 4px 8px;
      display: flex;
      align-items: center;
      gap: 6px;
      max-width: 120px;
      
      .badge-icon-col {
        display: flex;
        align-items: center;
        justify-content: center;
      }
      
      .badge-text-col {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        
        .label {
          font-size: 8px;
          color: #2e7d32;
          font-weight: 700;
        }
        
        .val {
          font-size: 10px;
          color: #1b5e20;
          font-weight: 800;
          white-space: nowrap;
        }
      }
    }

    .meta-row {
      display: flex;
      flex-direction: column;
      gap: 6px;
      border-top: 1px solid #f1f5f9;
      border-bottom: 1px solid #f1f5f9;
      padding: 8px 0;
      direction: rtl;
    }

    .meta-item {
      display: flex;
      align-items: center;
      gap: 6px;
      justify-content: flex-start;
      
      .meta-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
        
        &.green-pin { color: #2e7d32; }
        &.green-phone { color: #0284c7; }
      }
      
      .meta-text {
        font-size: 12px;
        font-weight: 600;
        color: #334155;
      }
      
      .phone-link {
        text-decoration: none;
        color: #0284c7;
        
        &:hover {
          text-decoration: underline;
        }
      }
    }

    .bottom-action-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      direction: rtl;
    }

    .rating-col {
      display: flex;
      align-items: center;
      gap: 4px;
      background: #fffbeb;
      border: 1px solid #fef3c7;
      padding: 4px 8px;
      border-radius: 8px;
      
      .star-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
        color: #fbbf24;
      }
      
      .rating-value {
        font-size: 12px;
        font-weight: 800;
        color: #d97706;
      }
    }

    .buttons-col {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .circle-call-btn {
      background: #e0f2fe !important;
      color: #0284c7 !important;
      width: 36px;
      height: 36px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50% !important;
      border: none;
      cursor: pointer;
      transition: all 0.2s;
      text-decoration: none;
      
      &:hover {
        background: #bae6fd !important;
        transform: scale(1.05);
      }
      mat-icon { font-size: 18px; width: 18px; height: 18px; }
    }

    .booking-btn {
      background: #2e7d32;
      color: white;
      border: none;
      border-radius: 10px;
      padding: 0 18px;
      height: 36px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.2s;
      font-family: 'Noto Sans Arabic', sans-serif;
      
      &:hover {
        background: #1b5e20;
        transform: translateY(-1px);
        box-shadow: 0 4px 10px rgba(46, 125, 50, 0.2);
      }
    }

    .map-view-wrapper {
      height: 650px;
      min-height: 500px;
      width: 100%;
      position: relative;
      border-radius: 24px;
      overflow: hidden;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
    }

    .leaflet-map-container {
      height: 100%;
      width: 100%;
      min-height: 500px;
    }

    /* Custom Circular Marker Icons */
    ::ng-deep .machinery-marker-icon {
      background: transparent;
      border: none;
    }
    ::ng-deep .marker-circle {
      width: 50px;
      height: 50px;
      border-radius: 50%;
      border: 3px solid #1B5E20;
      background: white;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 10px rgba(0,0,0,0.2);
      position: relative;
    }
    ::ng-deep .marker-circle img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    ::ng-deep .marker-label {
      position: absolute;
      top: -15px;
      background: #f1f8e9;
      color: #2e7d32;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 10px;
      font-weight: 800;
      white-space: nowrap;
      border: 1px solid #c8e6c9;
    }

    /* User Location Marker */
    ::ng-deep .user-location-marker {
      background: white;
      border: 3px solid #4CAF50;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 30px;
      box-shadow: 0 0 20px rgba(76, 175, 80, 0.4);
    }
    ::ng-deep .user-callout {
      background: white;
      padding: 8px 16px;
      border-radius: 12px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.1);
      border: 1px solid #eee;
      text-align: right;
      min-width: 120px;
    }
    ::ng-deep .user-callout .title { font-weight: 800; display: block; filter: none; color: black; }
    ::ng-deep .user-callout .subtitle { font-size: 12px; color: #666; filter: none; }

    /* Map Badges */
    .map-badge {
      position: absolute;
      background: white;
      padding: 8px 16px;
      border-radius: 25px;
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: 600;
      color: #2e7d32;
      box-shadow: 0 4px 10px rgba(0,0,0,0.1);
      z-index: 500;
      mat-icon { font-size: 20px; width: 20px; height: 20px; }
      &.top-left { top: 20px; left: 20px; }
      &.top-right { top: 20px; right: 20px; }
      &.bottom-left { bottom: 20px; left: 20px; }
    }

    /* Map Controls */
    .map-controls {
      position: absolute;
      bottom: 20px;
      right: 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      z-index: 500;
    }
    .control-btn {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      background: white;
      border: none;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      color: #4a5568;
      box-shadow: 0 4px 12px rgba(0,0,0,0.1);
      transition: all 0.2s;
      &:hover { background: #f8fafc; color: #2e7d32; }
      mat-icon { font-size: 24px; width: 24px; height: 24px; }
    }

    @media (max-width: 768px) {
      .search-row-container {
        flex-direction: column;
        align-items: stretch;
      }
      .district-select-container {
        width: 100%;
      }
      .inline-reset-btn {
        width: 100%;
      }
      .search-container { padding: 20px 16px; }
      .machinery-grid { grid-template-columns: 1fr; gap: 20px; }
      .map-view-wrapper { height: 400px; }
    }

    /* Skeleton Loader UI */
    .skeleton-card {
      background: white;
      border: 1px solid #e2e8f0;
      border-radius: 18px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      height: 334px;
    }
    .skeleton-image {
      height: 140px;
      width: 100%;
    }
    .skeleton-body {
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      flex: 1;
    }
    .skeleton-badge {
      width: 120px;
      height: 20px;
      border-radius: 8px;
      margin-left: auto;
    }
    .skeleton-title {
      width: 60%;
      height: 20px;
      border-radius: 6px;
      margin-left: auto;
    }
    .skeleton-subtitle {
      width: 40%;
      height: 16px;
      border-radius: 6px;
      margin-left: auto;
    }
    .skeleton-row {
      display: flex;
      justify-content: flex-end;
      gap: 16px;
      margin-top: 4px;
    }
    .skeleton-item {
      width: 80px;
      height: 16px;
      border-radius: 6px;
    }
    .skeleton-footer {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: 8px;
      margin-top: auto;
    }
    .skeleton-circle-btn {
      width: 36px;
      height: 36px;
      border-radius: 50%;
    }
    .skeleton-rect-btn {
      width: 80px;
      height: 36px;
      border-radius: 10px;
    }
    @keyframes skeletonPulse {
      0% { background-position: 200% 0; }
      100% { background-position: -200% 0; }
    }
    .skeleton-pulse {
      background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
      background-size: 200% 100%;
      animation: skeletonPulse 1.5s infinite linear;
    }
    
    /* Empty State & count skeleton styles */
    .count-text-skeleton {
      width: 140px;
      height: 20px;
      border-radius: 6px;
      display: inline-block;
    }
    .no-results-card {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 60px 24px;
      text-align: center;
      background: white;
      border: 1px solid #e2e8f0;
      border-radius: 24px;
      box-shadow: 0 4px 10px rgba(0,0,0,0.01);
      margin: 20px auto;
      width: 100%;
      max-width: 600px;
      
      .no-results-icon-circle {
        width: 80px;
        height: 80px;
        background: #f1f8e9;
        color: #2e7d32;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-bottom: 20px;
        
        mat-icon {
          font-size: 40px;
          width: 40px;
          height: 40px;
        }
      }
      
      h3 {
        margin: 0 0 10px;
        font-size: 18px;
        font-weight: 800;
        color: #1e293b;
      }
      
      p {
        margin: 0 0 24px;
        font-size: 14px;
        color: #64748b;
        max-width: 400px;
        line-height: 1.6;
      }
      
      .reset-link-btn-large {
        background: #2e7d32;
        color: white;
        border: none;
        border-radius: 12px;
        padding: 10px 24px;
        font-size: 14px;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.2s;
        box-shadow: 0 4px 10px rgba(46, 125, 50, 0.2);
        
        &:hover {
          background: #1b5e20;
          transform: translateY(-1px);
        }
      }
    }
    
    /* Pagination Styles */
    .pagination-controls {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 16px;
      margin-top: 32px;
      margin-bottom: 24px;
      direction: rtl;
    }
    .pag-btn {
      display: flex;
      align-items: center;
      gap: 6px;
      height: 38px;
      padding: 0 14px;
      border: 1px solid #cbd5e1;
      background: white;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 700;
      color: #334155;
      cursor: pointer;
      transition: all 0.2s;
      
      &:hover:not(:disabled) {
        background: #f1f5f9;
        border-color: #94a3b8;
      }
      &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
      mat-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
      }
    }
    .page-numbers {
      display: flex;
      gap: 6px;
      
      .pagination-ellipsis {
        display: flex;
        align-items: center;
        justify-content: center;
        width: 38px;
        height: 38px;
        font-size: 14px;
        font-weight: 700;
        color: #94a3b8;
      }
    }
    .page-num-btn {
      width: 38px;
      height: 38px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: white;
      font-size: 13px;
      font-weight: 700;
      color: #334155;
      cursor: pointer;
      transition: all 0.2s;
      
      &:hover {
        background: #f1f5f9;
      }
      &.active {
        background: #2e7d32;
        color: white;
        border-color: #2e7d32;
        box-shadow: 0 4px 8px rgba(46, 125, 50, 0.2);
      }
    }
  `]
})
export class SearchComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('mapContainer') mapContainer!: ElementRef;

  private machineryService = inject(MachineryService);
  private authService = inject(AuthService);
  private dialog = inject(MatDialog);

  searchQuery = signal('');
  viewMode = signal<'list' | 'map'>('list');
  maxPrice = signal(5000);
  
  // Geolocation signals
  userLat = signal<number | null>(null);
  userLng = signal<number | null>(null);



  // Districts signals
  districts = signal<any[]>([]);
  selectedDistrictId = signal<number | null>(null);

  // Available machines list fetched from backend
  machinesList = signal<any[]>([]);
  loading = signal<boolean>(true);

  // Pagination signals
  currentPage = signal(0);
  pageSize = signal(12);
  totalPages = signal(0);
  totalElements = signal(0);

  private map?: L.Map;
  private markers: L.Marker[] = [];
  private userMarker?: L.Marker;

  filteredMachines = computed(() => {
    return this.machinesList();
  });

  constructor() {
    // When filtered results change, update map markers
    effect(() => {
      const machines = this.filteredMachines();
      if (this.viewMode() === 'map') {
        setTimeout(() => {
          if (!this.map) {
            this.initMap();
          } else {
            this.map.invalidateSize();
            this.updateMarkers(machines);
          }
        }, 100);
      }
    });
  }

  onViewModeToggle(mode: 'list' | 'map') {
    this.viewMode.set(mode);
    if (mode === 'map') {
      setTimeout(() => {
        if (!this.map) {
          this.initMap();
        } else {
          this.map.invalidateSize();
          this.updateMarkers(this.filteredMachines());
        }
      }, 50);
      setTimeout(() => {
        if (this.map) {
          this.map.invalidateSize();
        }
      }, 300);
    }
  }

  ngOnInit() {
    this.loadDistricts();
    this.getUserLocation();
    
    // Setup window event listener for map popups "Book Now" click
    (window as any).addEventListener('mapBook', this.onMapBookClick);
  }

  private onMapBookClick = (e: any) => {
    const fleetId = e.detail;
    const machine = this.machinesList().find(m => m.fleetId === fleetId);
    if (machine) {
      this.openBookingSheet(machine);
    }
  };

  ngAfterViewInit() {
    if (this.viewMode() === 'map') {
      this.initMap();
    }
  }

  ngOnDestroy() {
    if (this.map) {
      this.map.remove();
      this.map = undefined;
    }
    (window as any).removeEventListener('mapBook', this.onMapBookClick);
  }

  loadDistricts() {
    this.machineryService.getPublicDistricts().subscribe({
      next: (data) => {
        this.districts.set(data || []);
      },
      error: (err) => console.error('Failed to load districts:', err)
    });
  }

  getUserLocation() {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          this.userLat.set(position.coords.latitude);
          this.userLng.set(position.coords.longitude);

          if (this.map && !this.userMarker) {
            const userLocation: L.LatLngExpression = [position.coords.latitude, position.coords.longitude];
            const userIcon = L.divIcon({
              className: 'user-location-marker',
              html: '👨‍🌾',
              iconSize: [50, 50],
              iconAnchor: [25, 25]
            });

            this.userMarker = L.marker(userLocation, { icon: userIcon })
              .addTo(this.map)
              .bindTooltip(`
                <div class="user-callout" style="text-align:right;" dir="rtl">
                  <span class="title">آپ کا مقام</span>
                  <span class="subtitle">موجودہ لوکیشن</span>
                </div>
              `, { permanent: true, direction: 'top', offset: [0, -30], className: 'custom-user-tooltip' });
          }

          this.loadAvailableMachines();
        },
        (error) => {
          console.warn('Geolocation access denied or failed:', error);
          this.loadAvailableMachines(); // load anyway without location
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    } else {
      this.loadAvailableMachines();
    }
  }

  loadAvailableMachines() {
    this.loading.set(true);
    const req = {
      latitude: this.userLat(),
      longitude: this.userLng(),
      type: 'search',
      page: this.currentPage(),
      size: this.pageSize(),
      keyword: this.searchQuery(),
      districtId: this.selectedDistrictId()
    };

    this.machineryService.getAvailableMachines(req).subscribe({
      next: (res) => {
        const content = (res?.content || []).map((m: any) => ({
          ...m,
          currentImageIndex: 0
        }));
        this.machinesList.set(content);
        this.totalPages.set(res?.totalPages || 0);
        this.totalElements.set(res?.totalElements || 0);
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Error fetching available machines:', err);
        this.loading.set(false);
      }
    });
  }

  prevImage(machine: any, event: Event) {
    event.stopPropagation();
    const pics = machine.machinePictures || [];
    if (pics.length <= 1) return;
    const current = machine.currentImageIndex || 0;
    machine.currentImageIndex = (current - 1 + pics.length) % pics.length;
  }

  nextImage(machine: any, event: Event) {
    event.stopPropagation();
    const pics = machine.machinePictures || [];
    if (pics.length <= 1) return;
    const current = machine.currentImageIndex || 0;
    machine.currentImageIndex = (current + 1) % pics.length;
  }

  onSearchChange(value: string) {
    this.searchQuery.set(value);
    this.currentPage.set(0);
    this.loadAvailableMachines();
  }

  onDistrictChange(value: any) {
    const distId = value && value !== 'null' ? Number(value) : null;
    this.selectedDistrictId.set(distId);
    this.currentPage.set(0);

    // Pan map to selected district if in map view
    if (distId) {
      const selected = this.districts().find(d => d.id === distId);
      if (selected && selected.latitude && selected.longitude && this.map) {
        const dLat = parseFloat(selected.latitude);
        const dLng = parseFloat(selected.longitude);
        if (!isNaN(dLat) && !isNaN(dLng)) {
          this.map.setView([dLat, dLng], 12);
        }
      }
    }
    this.loadAvailableMachines();
  }

  private initMap() {
    if (this.map || !this.mapContainer) return;

    let center: L.LatLngExpression = [31.5204, 74.3587];
    let zoom = 11;

    if (this.userLat() && this.userLng()) {
      center = [this.userLat()!, this.userLng()!];
      zoom = 13;
    } else if (this.selectedDistrictId()) {
      const selected = this.districts().find(d => d.id === this.selectedDistrictId());
      if (selected && selected.latitude && selected.longitude) {
        const dLat = parseFloat(selected.latitude);
        const dLng = parseFloat(selected.longitude);
        if (!isNaN(dLat) && !isNaN(dLng)) {
          center = [dLat, dLng];
          zoom = 12;
        }
      }
    }

    this.map = L.map(this.mapContainer.nativeElement, {
      zoomControl: false
    }).setView(center, zoom);

    L.tileLayer('https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
      maxZoom: 20,
      minZoom: 5,
      subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
      attribution: '&copy; Google Maps'
    }).addTo(this.map);

    // Add User Location Marker
    if (this.userLat() && this.userLng()) {
      const userLocation: L.LatLngExpression = [this.userLat()!, this.userLng()!];
      const userIcon = L.divIcon({
        className: 'user-location-marker',
        html: '👨‍🌾',
        iconSize: [50, 50],
        iconAnchor: [25, 25]
      });

      this.userMarker = L.marker(userLocation, { icon: userIcon })
        .addTo(this.map)
        .bindTooltip(`
          <div class="user-callout" style="text-align:right;" dir="rtl">
            <span class="title">آپ کا مقام</span>
            <span class="subtitle">موجودہ لوکیشن</span>
          </div>
        `, { permanent: true, direction: 'top', offset: [0, -30], className: 'custom-user-tooltip' });
    }

    this.updateMarkers(this.filteredMachines());

    setTimeout(() => {
      if (this.map) {
        this.map.invalidateSize();
      }
    }, 200);
  }

  private updateMarkers(machines: any[]) {
    if (!this.map) return;

    this.markers.forEach(m => m.remove());
    this.markers = [];

    const validLatLngs: L.LatLngExpression[] = [];

    machines.forEach(mach => {
      const rawLat = mach.latitude;
      const rawLng = mach.longitude;
      if (rawLat !== null && rawLat !== undefined && rawLng !== null && rawLng !== undefined) {
        const lat = typeof rawLat === 'number' ? rawLat : parseFloat(rawLat);
        const lng = typeof rawLng === 'number' ? rawLng : parseFloat(rawLng);

        if (!isNaN(lat) && !isNaN(lng) && lat !== 0 && lng !== 0) {
          const imgUrl = mach.machinePictures?.[0] || 'assets/machine_2.png';
          const iconHtml = `
            <div class="marker-circle">
              <span class="marker-label" style="background:#2e7d32; color:white; border-color:#1b5e20;">${mach.distance || 'کچھ قدم دور'}</span>
              <img src="${imgUrl}" alt="${mach.MachineName || 'مشین'}">
            </div>
          `;

          const customIcon = L.divIcon({
            className: 'machinery-marker-icon',
            html: iconHtml,
            iconSize: [50, 50],
            iconAnchor: [25, 25]
          });

          const marker = L.marker([lat, lng], { icon: customIcon })
            .addTo(this.map!)
            .bindPopup(this.generatePopupHtml(mach));

          this.markers.push(marker);
          validLatLngs.push([lat, lng]);
        }
      }
    });

    if (validLatLngs.length > 0) {
      const bounds = L.latLngBounds(validLatLngs);
      this.map.fitBounds(bounds, { padding: [50, 50], maxZoom: 14 });
    } else if (this.selectedDistrictId()) {
      const selected = this.districts().find(d => d.id === this.selectedDistrictId());
      if (selected && selected.latitude && selected.longitude) {
        const dLat = parseFloat(selected.latitude);
        const dLng = parseFloat(selected.longitude);
        if (!isNaN(dLat) && !isNaN(dLng)) {
          this.map.setView([dLat, dLng], 12);
        }
      }
    }
  }

  zoomIn() { this.map?.zoomIn(); }
  zoomOut() { this.map?.zoomOut(); }
  locateMe() {
    const coords = 
      this.userLat() && this.userLng() 
        ? [this.userLat()!, this.userLng()!] 
        : (this.userMarker ? [this.userMarker.getLatLng().lat, this.userMarker.getLatLng().lng] : null);
    if (coords && this.map) {
      this.map.setView(coords as L.LatLngExpression, 15);
    } else if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((pos) => {
        this.userLat.set(pos.coords.latitude);
        this.userLng.set(pos.coords.longitude);
        if (this.map) {
          this.map.setView([pos.coords.latitude, pos.coords.longitude], 15);
        }
      });
    }
  }

  private generatePopupHtml(mach: any): string {
    return `
      <div style="font-family: 'Noto Sans Arabic', sans-serif; min-width: 200px; text-align:right;" dir="rtl">
        <h4 style="margin: 0 0 4px; color: #1B5E20; font-size: 16px;">${mach.MachineName}</h4>
        <p style="margin: 0 0 10px; font-size: 13px; color: #616161;">مالک: ${mach.farmerName}</p>
        <div style="background: #e8f5e9; padding: 8px; border-radius: 8px; margin-bottom: 12px; font-size: 13px; color: #2e7d32; font-weight: 800;">
           <span>ضلع: ${mach.farmerDistrict}</span>
           <br/>
           <span>فاصلہ: ${mach.distance || 'کچھ قدم دور'}</span>
        </div>
        <button onclick="window.dispatchEvent(new CustomEvent('mapBook', {detail: ${mach.fleetId}}))" 
                style="width: 100%; background:#2e7d32; color:white; padding:10px; border:none; border-radius:8px; font-weight:700; cursor:pointer; font-family: 'Noto Sans Arabic', sans-serif;">
          بک کریں
        </button>
      </div>
    `;
  }

  resetFilters() {
    this.searchQuery.set('');
    this.selectedDistrictId.set(null);
    this.currentPage.set(0);
    this.loadAvailableMachines();
  }

  goToPage(page: number) {
    this.currentPage.set(page);
    this.loadAvailableMachines();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  getPageArray(): number[] {
    const total = this.totalPages();
    const current = this.currentPage();
    const pages: number[] = [];

    if (total <= 7) {
      for (let i = 0; i < total; i++) {
        pages.push(i);
      }
      return pages;
    }

    // Always include page 0
    pages.push(0);

    const start = Math.max(1, current - 2);
    const end = Math.min(total - 2, current + 2);

    if (start > 1) {
      pages.push(-1); // Ellipsis
    }

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }

    if (end < total - 2) {
      pages.push(-1); // Ellipsis
    }

    // Always include the last page
    pages.push(total - 1);

    return pages;
  }

  openBookingSheet(machine: any) {
    if (this.authService.isLoggedIn()) {
      this.launchBookingSheet(machine);
    } else {
      const dialogRef = this.dialog.open(GuestMobileOtpModalComponent, {
        data: { machine },
        width: '90%',
        maxWidth: '480px',
        panelClass: 'centered-guest-auth-dialog',
        direction: 'rtl'
      });

      dialogRef.afterClosed().subscribe(result => {
        if (result && result.success) {
          this.launchBookingSheet(machine);
        }
      });
    }
  }

  private launchBookingSheet(machine: any) {
    const mappedMachine: Machinery = {
      id: machine.fleetId,
      title: machine.MachineName,
      description: `مالک: ${machine.farmerName} - ضلع: ${machine.farmerDistrict}`,
      rentPerHour: 800,
      fuelPerKm: 5,
      rating: Number(machine.rating) || 5.0,
      distanceKm: parseFloat(machine.distance) || 0.0,
      city: machine.farmerDistrict,
      lat: machine.latitude,
      lng: machine.longitude,
      firmName: machine.farmerName,
      tags: machine.project?.projectName ? [machine.project.projectName] : [],
      imported: false,
      crop: 'Wheat/Rice',
      farmerName: machine.farmerName,
      mobile: machine.mobile,
      projectName: machine.project?.projectName,
      subsidy: machine.project?.subsidy
    };

    this.dialog.open(BookingSheetComponent, {
      data: mappedMachine,
      width: '92%',
      maxWidth: '820px',
      panelClass: 'centered-booking-dialog'
    });
  }
}
