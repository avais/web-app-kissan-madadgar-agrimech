import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { MatCardModule } from '@angular/material/card';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { FleetService, Fleet } from '../../../core/services/fleet.service';
import { ProjectService } from '../../../core/services/project.service';
import { RentalService, FleetRental } from '../../../core/services/rental.service';
import { Project } from '../../../core/models/project.model';
import { MapJourneyDialogComponent } from '../../imei-verification/map-journey/map-journey-dialog.component';
import { ReplaceUnderscorePipe } from './replace-underscore.pipe';
import { finalize } from 'rxjs';

interface FleetHistory {
  id: number;
  fleetId: number;
  action: string;
  oldValue: string;
  newValue: string;
  performedBy: string;
  createdAt: string;
}

@Component({
  selector: 'app-fleet-history-details',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    MatCardModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatDialogModule,
    ReplaceUnderscorePipe
  ],
  template: `
    <div class="history-container">
      <div class="loader-overlay" *ngIf="isLoading()">
        <div class="loader-container">
          <mat-spinner diameter="50" strokeWidth="5"></mat-spinner>
          <div class="loader-text">
            <h3>Retrieving History Logs</h3>
            <p>Syncing audit logs and state changes...</p>
          </div>
        </div>
      </div>

      <!-- Header Section -->
      <div class="header-section">
        <button mat-icon-button (click)="goBack()" class="back-btn" matTooltip="Back to Registrations">
          <mat-icon>arrow_back</mat-icon>
        </button>
        <div class="title-group">
          <h1 class="page-title">Machinery Audit History</h1>
          <p class="page-subtitle" *ngIf="fleet()">
            Tracking state updates for {{ fleet()?.farmerName }}'s {{ fleet()?.implementName }}
          </p>
        </div>
      </div>

      <!-- Machinery Stats Dashboard -->
      <div class="stats-grid" *ngIf="fleet()">
        <div class="stat-card">
          <div class="stat-icon-wrapper blue">
            <mat-icon>receipt_long</mat-icon>
          </div>
          <div class="stat-info">
            <span class="stat-label">Total Services</span>
            <h3 class="stat-value">{{ totalBookings() | number:'1.0-0' }}</h3>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon-wrapper emerald">
            <mat-icon>grass</mat-icon>
          </div>
          <div class="stat-info">
            <span class="stat-label" title="Acres requested on this machine's bookings">Requested Acres</span>
            <h3 class="stat-value">{{ totalAcres() | number:'1.1-1' }} <span class="unit">Acres</span></h3>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon-wrapper amber">
            <mat-icon>schedule</mat-icon>
          </div>
          <div class="stat-info">
            <span class="stat-label" title="Hours requested on this machine's bookings">Hours Requested</span>
            <h3 class="stat-value">{{ totalHours() | number:'1.1-1' }} <span class="unit">Hrs</span></h3>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon-wrapper purple">
            <mat-icon>task_alt</mat-icon>
          </div>
          <div class="stat-info">
            <span class="stat-label">Completed Services</span>
            <h3 class="stat-value">{{ completedRentals() | number:'1.0-0' }}</h3>
          </div>
        </div>
      </div>

      <div class="content-grid" *ngIf="fleet()">
        <!-- Summary Info Card (Left) -->
        <mat-card class="summary-card glass-panel">
          <header class="card-header">
            <mat-icon class="header-icon">info</mat-icon>
            <h3>Machinery Summary</h3>
          </header>
          
          <div class="summary-details">
            <div class="detail-row">
              <span class="label">Farmer Name</span>
              <span class="value">{{ fleet()?.farmerName }}</span>
            </div>
            <div class="detail-row">
              <span class="label">CNIC Number</span>
              <span class="value">{{ formatCnic(fleet()?.farmerCnic) }}</span>
            </div>
            <div class="detail-row">
              <span class="label">Mobile Number</span>
              <span class="value">{{ formatMobile(fleet()?.farmerPhone) }}</span>
            </div>
            <div class="detail-row">
              <span class="label">Implement Spec</span>
              <div class="value implement-spec">
                <span class="en">{{ fleet()?.implementName }}</span>
                <span class="ur" *ngIf="fleet()?.implementNameUr">{{ fleet()?.implementNameUr }}</span>
              </div>
            </div>
            <div class="detail-row">
              <span class="label">District</span>
              <span class="value">{{ fleet()?.districtName }}</span>
            </div>
            <div class="detail-row">
              <span class="label">Assigned Project</span>
              <div class="value project-cell">
                <div class="project-info" *ngIf="fleet()?.projectName">
                  <img *ngIf="fleet()?.projectLogo" [src]="fleet()?.projectLogo" alt="logo" class="proj-logo"/>
                  <span class="proj-name">{{ fleet()?.projectShortName || fleet()?.projectName }}</span>
                </div>
                <span class="not-assigned" *ngIf="!fleet()?.projectName">Not Assigned</span>
              </div>
            </div>
            <div class="detail-row">
              <span class="label">IoT Device (IMEI)</span>
              <span class="value iomei">{{ fleet()?.iotDeviceId || 'No device linked' }}</span>
            </div>
            <div class="detail-row">
              <span class="label">Current Status</span>
              <span class="status-badge-summary" [ngClass]="fleet()?.status?.toLowerCase()">
                {{ (fleet()?.status || '') | replaceUnderscore }}
              </span>
            </div>
          </div>
        </mat-card>

        <!-- Tabbed Container Card (Right) -->
        <mat-card class="timeline-card">
          <header class="card-header tabbed-header">
            <div class="header-title">
              <mat-icon class="header-icon">{{ activeTab() === 'logs' ? 'history' : 'agriculture' }}</mat-icon>
              <h3>{{ activeTab() === 'logs' ? 'Lifecycle Logs' : 'Rental Services' }}</h3>
            </div>
            <div class="tab-pill-group">
              <button class="tab-pill" [class.active]="activeTab() === 'logs'" (click)="activeTab.set('logs')">
                <mat-icon class="pill-icon">history</mat-icon>
                <span>Audit Logs</span>
              </button>
              <button class="tab-pill" [class.active]="activeTab() === 'rentals'" (click)="activeTab.set('rentals')">
                <mat-icon class="pill-icon">agriculture</mat-icon>
                <span>Rental Services</span>
                <span class="count-badge" *ngIf="totalBookings() > 0">{{ totalBookings() | number:'1.0-0' }}</span>
              </button>
            </div>
          </header>

          <!-- Tab Content: Timeline Logs -->
          <ng-container *ngIf="activeTab() === 'logs'">
            <div class="timeline-wrapper" *ngIf="history().length > 0">
              <div class="timeline-item" *ngFor="let log of history(); let last = last">
                <div class="timeline-badge-container">
                  <div class="timeline-badge" [ngClass]="getBadgeClass(log.action)">
                    <mat-icon>{{ getActionIcon(log.action) }}</mat-icon>
                  </div>
                  <div class="timeline-line" *ngIf="!last"></div>
                </div>
                
                <div class="timeline-content">
                  <div class="timeline-header">
                    <span class="action-type">{{ getActionTitle(log.action) }}</span>
                    <span class="timestamp">{{ log.createdAt | date:'medium' }}</span>
                  </div>

                  <div class="timeline-details">
                    <div class="val-change">
                      <div class="val-box old" *ngIf="log.oldValue && log.oldValue !== 'NONE'">
                        <span class="lbl">OLD</span>
                        <span class="txt">{{ resolveValue(log.action, log.oldValue) | replaceUnderscore }}</span>
                      </div>
                      <mat-icon class="arrow" *ngIf="log.oldValue && log.oldValue !== 'NONE'">arrow_forward</mat-icon>
                      <div class="val-box new">
                        <span class="lbl">{{ (log.oldValue && log.oldValue !== 'NONE') ? 'NEW' : 'VALUE' }}</span>
                        <span class="txt">{{ resolveValue(log.action, log.newValue) | replaceUnderscore }}</span>
                      </div>
                    </div>

                    <div class="operator-meta">
                      <mat-icon class="op-icon">person</mat-icon>
                      <span class="operator-name">Performed by: <code>{{ log.performedBy || 'System' }}</code></span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="empty-timeline" *ngIf="history().length === 0">
              <mat-icon class="empty-icon">description</mat-icon>
              <h4>No Audit Logs Found</h4>
              <p>This machinery has not undergone any recorded status changes or project assignments yet.</p>
            </div>
          </ng-container>

          <!-- Tab Content: Rental Services -->
          <ng-container *ngIf="activeTab() === 'rentals'">
            <!-- The full booking view (actual acres, photos, subsidy, GNSS evidence) lives in Booking Requests -->
            <div class="rentals-open-all" *ngIf="totalBookings() > 0">
              <div class="roa-text">
                <b>{{ totalBookings() | number:'1.0-0' }}</b> bookings on this machine
                <span *ngIf="totalRentalPages() > 1"> · page {{ rentalPage() + 1 }} of {{ totalRentalPages() }}</span>
              </div>
              <a class="roa-btn" [routerLink]="['/portal/machines/farming']" [queryParams]="{ fleet: fleet()?.id, from: 'machine' }">
                <mat-icon>open_in_new</mat-icon>
                <span>Open all in Booking Requests</span>
              </a>
            </div>
            <div class="rentals-grid" *ngIf="rentals().length > 0; else emptyRentals">
              <div class="rental-booking-card" *ngFor="let item of rentals()">
                <!-- Card Header (ID & Status) -->
                <div class="rental-card-header">
                  <div class="req-id">
                    <span class="tag">BOOKING ID</span>
                    <span class="val">#FL-{{ item.id }}</span>
                  </div>
                  <span class="status-badge" [ngClass]="item.status.toLowerCase()">
                    {{ item.status | replaceUnderscore }}
                  </span>
                </div>

                <!-- Row 1: Machine Picture & Name + Farming Activity Address -->
                <div class="machine-address-row" *ngIf="item.implementName || item.farmingActivityAddress">
                  <!-- Machine Details -->
                  <div class="machine-details-col" *ngIf="item.implementName">
                    <div class="machine-img-wrap">
                      <img *ngIf="item.pictureUrl; else fallbackImg" [src]="item.pictureUrl" alt="Machinery" class="machine-img">
                      <ng-template #fallbackImg>
                        <div class="fallback-img-box">
                          <mat-icon class="fallback-icon">agriculture</mat-icon>
                        </div>
                      </ng-template>
                    </div>
                    <div class="machine-desc-text">
                      <span class="lbl">REQUESTED MACHINERY</span>
                      <span class="val">{{ item.implementName }}</span>
                    </div>
                  </div>

                  <!-- Address Details -->
                  <div class="address-details-col" *ngIf="item.farmingActivityAddress">
                    <div class="addr-icon-wrap">
                      <mat-icon class="addr-icon">place</mat-icon>
                    </div>
                    <div class="addr-desc-text">
                      <span class="lbl">FARMING ACTIVITY ADDRESS</span>
                      <span class="val">{{ item.farmingActivityAddress }}</span>
                    </div>
                  </div>
                </div>

                <!-- Card Body: Service Taker & Provider info side-by-side -->
                <div class="card-profiles-redesign">
                  <div class="profile-row taker" *ngIf="item.serviceTaker">
                    <div class="profile-avatar-wrap">
                      <mat-icon class="avatar-icon">person</mat-icon>
                    </div>
                    <div class="profile-details-column">
                      <span class="profile-role-title">Service Taker (Farmer)</span>
                      <div class="profile-name-area">
                        <span class="profile-name-text" [class.urdu-name]="isUrdu(item.serviceTaker.firstName)">
                          {{ item.serviceTaker.firstName || 'Unknown Farmer' }}
                        </span>
                      </div>
                      <div class="profile-contact-area">
                        <span class="profile-cnic-text">{{ formatCnic(item.serviceTaker.cnic) }}</span>
                        <span class="profile-divider">•</span>
                        <span class="profile-phone-text">{{ formatMobile(item.serviceTaker.phone) }}</span>
                      </div>
                    </div>
                  </div>

                  <div class="profile-row provider" *ngIf="item.serviceProvider">
                    <div class="profile-avatar-wrap provider-avatar">
                      <mat-icon class="avatar-icon">engineering</mat-icon>
                    </div>
                    <div class="profile-details-column">
                      <span class="profile-role-title">Service Provider</span>
                      <div class="profile-name-area">
                        <span class="profile-name-text" [class.urdu-name]="isUrdu(item.serviceProvider.firstName)">
                          {{ item.serviceProvider.firstName || 'Unknown Provider' }}
                        </span>
                      </div>
                      <div class="profile-contact-area">
                        <span class="profile-cnic-text">{{ formatCnic(item.serviceProvider.cnic) }}</span>
                        <span class="profile-divider">•</span>
                        <span class="profile-phone-text">{{ formatMobile(item.serviceProvider.phone) }}</span>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Card Footer Metrics -->
                <div class="card-details">
                  <div class="detail-item">
                    <mat-icon class="detail-icon text-emerald">grass</mat-icon>
                    <div class="detail-text">
                      <span class="lbl">TOTAL CULTIVATION AREA</span>
                      <span class="val">{{ item.acres }} Acres</span>
                    </div>
                  </div>

                  <div class="detail-item">
                    <mat-icon class="detail-icon text-amber">schedule</mat-icon>
                    <div class="detail-text">
                      <span class="lbl">HOURS SCHEDULED</span>
                      <span class="val">{{ item.numberOfHours }} Hours</span>
                    </div>
                  </div>

                  <div class="detail-item">
                    <mat-icon class="detail-icon text-indigo">calendar_today</mat-icon>
                    <div class="detail-text">
                      <span class="lbl">DATE</span>
                      <span class="val">{{ item.date | date:'mediumDate' }}</span>
                    </div>
                  </div>
                </div>

                <!-- Action and Coordinates -->
                <div class="card-actions">
                  <div class="coordinates">
                    <mat-icon class="gps-icon">gps_fixed</mat-icon>
                    <span>{{ item.latitude }}, {{ item.longitude }}</span>
                  </div>
                  <div class="card-btns">
                    <a class="open-booking-btn" [routerLink]="['/portal/machines/farming']"
                       [queryParams]="{ booking: item.id, from: 'machine' }"
                       title="Open this booking in Booking Requests (actual acres, photos, subsidy)">
                      <mat-icon>open_in_new</mat-icon>
                      <span>Open Booking</span>
                    </a>
                    <button mat-flat-button class="view-telemetry-btn" (click)="openJourneyDialog(item)">
                      <mat-icon>map</mat-icon>
                      <span>View Rental Service</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- every booking, a page at a time (was: only the first 100) -->
            <div class="rentals-pager" *ngIf="totalRentalPages() > 1">
              <button type="button" class="pg-btn" [disabled]="rentalPage() === 0" (click)="goToRentalPage(rentalPage() - 1)">
                <mat-icon>chevron_left</mat-icon> Previous
              </button>
              <span class="pg-info">Page {{ rentalPage() + 1 }} of {{ totalRentalPages() }}</span>
              <button type="button" class="pg-btn" [disabled]="rentalPage() + 1 >= totalRentalPages()" (click)="goToRentalPage(rentalPage() + 1)">
                Next <mat-icon>chevron_right</mat-icon>
              </button>
            </div>
            <ng-template #emptyRentals>
              <div class="empty-timeline">
                <mat-icon class="empty-icon font-light">eco_outline</mat-icon>
                <h4>No Rental Services Found</h4>
                <p>This machinery has not been booked for any farming operations yet.</p>
              </div>
            </ng-template>
          </ng-container>
        </mat-card>
      </div>
    </div>
  `,
  styles: [`
    .history-container {
      position: relative;
      padding: 24px;
      min-height: 100vh;
      font-family: 'Inter', sans-serif;
      background: #f8fafc;
    }
    
    .loader-overlay {
      position: absolute;
      top: 0; left: 0; right: 0; bottom: 0;
      background: rgba(255, 255, 255, 0.85);
      backdrop-filter: blur(4px);
      z-index: 100;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .loader-container {
      text-align: center;
    }
    .loader-text {
      margin-top: 16px;
      h3 { margin: 0; font-size: 18px; font-weight: 700; color: #0f172a; }
      p { margin: 4px 0 0 0; font-size: 13px; color: #64748b; }
    }

    .header-section {
      display: flex;
      align-items: center;
      gap: 16px;
      margin-bottom: 28px;
      .back-btn {
        background: #ffffff;
        border: 1px solid #e2e8f0;
        color: #64748b;
        box-shadow: 0 1px 3px rgba(0,0,0,0.05);
      }
      .title-group {
        .page-title {
          font-size: 24px;
          font-weight: 800;
          color: #0f172a;
          margin: 0;
        }
        .page-subtitle {
          font-size: 13px;
          color: #64748b;
          margin: 4px 0 0 0;
          font-weight: 500;
        }
      }
    }

    /* Stats Grid Dashboard */
    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 20px;
      margin-bottom: 28px;
      animation: fadeIn 0.4s ease-out;
    }

    .stat-card {
      background: #ffffff;
      border-radius: 16px;
      border: 1px solid #e2e8f0;
      padding: 16px 20px;
      display: flex;
      align-items: center;
      gap: 16px;
      box-shadow: 0 4px 15px rgba(0, 0, 0, 0.01);
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);

      &:hover {
        transform: translateY(-2px);
        box-shadow: 0 10px 20px rgba(0, 0, 0, 0.03);
        border-color: #cbd5e1;
      }

      .stat-icon-wrapper {
        width: 48px;
        height: 48px;
        border-radius: 12px;
        display: flex;
        align-items: center;
        justify-content: center;
        
        mat-icon {
          font-size: 24px;
          width: 24px;
          height: 24px;
        }

        &.blue { background: rgba(59, 130, 246, 0.1); color: #3b82f6; }
        &.emerald { background: rgba(16, 185, 129, 0.1); color: #10b981; }
        &.amber { background: rgba(245, 158, 11, 0.1); color: #f59e0b; }
        &.purple { background: rgba(139, 92, 246, 0.1); color: #8b5cf6; }
      }

      .stat-info {
        display: flex;
        flex-direction: column;
        
        .stat-label {
          font-size: 11px;
          font-weight: 700;
          color: #94a3b8;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin-bottom: 4px;
        }

        .stat-value {
          margin: 0;
          font-size: 22px;
          font-weight: 800;
          color: #0f172a;
          line-height: 1.1;

          .unit {
            font-size: 13px;
            font-weight: 600;
            color: #64748b;
            margin-left: 2px;
          }
        }
      }
    }

    .content-grid {
      display: grid;
      grid-template-columns: 360px 1fr;
      gap: 24px;
      align-items: start;
    }

    @media (max-width: 960px) {
      .content-grid {
        grid-template-columns: 1fr;
      }
    }

    .card-header {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 24px;
      border-bottom: 1px solid #f1f5f9;
      padding-bottom: 16px;
      .header-icon {
        color: #3b82f6;
        font-size: 24px;
        width: 24px;
        height: 24px;
      }
      h3 {
        margin: 0;
        font-size: 16px;
        font-weight: 700;
        color: #0f172a;
      }
    }

    .summary-card {
      padding: 24px;
      border-radius: 16px;
      border: 1px solid #334155 !important;
      background: #1e293b !important; /* Premium Matte Slate-800 */
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.15);

      .card-header {
        border-bottom: 1px solid #334155 !important;
        padding-bottom: 16px;
        margin-bottom: 24px;
        .header-icon {
          color: #38bdf8 !important; /* Vibrant light blue/cyan */
        }
        h3 {
          color: #f8fafc !important; /* Clean off-white */
        }
      }

      .summary-details {
        display: flex;
        flex-direction: column;
        gap: 16px;
        
        .detail-row {
          display: flex;
          flex-direction: column;
          gap: 6px;
          border-bottom: 1px solid #334155 !important;
          padding-bottom: 12px;
          
          &:last-child {
            border-bottom: none;
            padding-bottom: 0;
          }
          
          .label {
            font-size: 11px;
            font-weight: 700;
            color: #94a3b8 !important; /* Soft muted gray-blue */
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          
          .value {
            font-size: 14px;
            font-weight: 600;
            color: #f1f5f9 !important; /* Clean high-contrast white */
          }
          
          .implement-spec {
            display: flex;
            flex-direction: column;
            gap: 2px;
            .ur {
              font-size: 13px;
              color: #34d399 !important; /* Emerald/Mint for Urdu */
            }
          }
          
          .iomei {
            font-family: 'JetBrains Mono', monospace;
            font-size: 13px;
            color: #38bdf8 !important; /* Electric light blue */
          }
          
          .project-cell {
            .project-info {
              display: flex;
              align-items: center;
              gap: 8px;
              .proj-logo {
                width: 24px;
                height: 24px;
                border-radius: 4px;
                object-fit: cover;
                border: 1px solid #334155 !important;
              }
              .proj-name {
                font-weight: 600;
                font-size: 13px;
                color: #f1f5f9 !important;
              }
            }
            .not-assigned {
              font-size: 13px;
              color: #64748b !important;
              font-style: italic;
            }
          }
          
          .status-badge-summary {
            align-self: flex-start;
            padding: 4px 12px;
            border-radius: 12px;
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
          }
          .status-badge-summary.pending { background: #78350f !important; color: #fef3c7 !important; }
          .status-badge-summary.waiting_for_tracker { background: #1e3a8a !important; color: #dbeafe !important; }
          .status-badge-summary.tracker_attached { background: #064e3b !important; color: #d1fae5 !important; }
          .status-badge-summary.approved { background: #064e3b !important; color: #d1fae5 !important; border: 1px solid #047857 !important; }
          .status-badge-summary.in_field { background: #14532d !important; color: #dcfce7 !important; }
          .status-badge-summary.stopped { background: #7f1d1d !important; color: #fee2e2 !important; }
          .status-badge-summary.barred { background: #111827 !important; color: #f9fafb !important; }
        }
      }
    }

    .timeline-card {
      padding: 24px;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      box-shadow: 0 4px 20px rgba(0, 0, 0, 0.02);
    }

    .tabbed-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      margin-bottom: 24px;
      border-bottom: 1px solid #f1f5f9;
      padding-bottom: 16px;
      
      .header-title {
        display: flex;
        align-items: center;
        gap: 12px;
        .header-icon {
          color: #3b82f6;
          font-size: 24px;
          width: 24px;
          height: 24px;
        }
        h3 {
          margin: 0;
          font-size: 16px;
          font-weight: 700;
          color: #0f172a;
        }
      }
    }

    .tab-pill-group {
      display: flex;
      background: #f1f5f9;
      padding: 4px;
      border-radius: 30px;
      border: 1px solid #e2e8f0;
    }

    .tab-pill {
      background: transparent;
      border: none;
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 16px;
      border-radius: 20px;
      font-size: 13px;
      font-weight: 700;
      color: #64748b;
      cursor: pointer;
      transition: all 0.2s ease-in-out;
      outline: none;

      .pill-icon {
        font-size: 16px;
        width: 16px;
        height: 16px;
      }

      &.active {
        background: #ffffff;
        color: #0f172a;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
      }

      &:hover:not(.active) {
        color: #0f172a;
        background: rgba(255, 255, 255, 0.5);
      }

      .count-badge {
        background: #3b82f6;
        color: #ffffff;
        font-size: 10px;
        font-weight: 800;
        padding: 2px 6px;
        border-radius: 10px;
        line-height: 1;
      }
    }

    /* Timeline Log Styles */
    .timeline-wrapper {
      padding-left: 12px;
      display: flex;
      flex-direction: column;
    }

    .timeline-item {
      display: flex;
      gap: 16px;
      margin-bottom: 24px;
      &:last-child {
        margin-bottom: 0;
      }
    }

    .timeline-badge-container {
      display: flex;
      flex-direction: column;
      align-items: center;
      .timeline-badge {
        width: 38px;
        height: 38px;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #ffffff;
        box-shadow: 0 4px 10px rgba(0,0,0,0.05);
        mat-icon {
          font-size: 18px;
          width: 18px;
          height: 18px;
        }
      }
      .timeline-badge.status-update { background: #3b82f6; }
      .timeline-badge.project-assignment { background: #10b981; }
      .timeline-badge.tracker-association { background: #8b5cf6; }
      .timeline-badge.default { background: #64748b; }

      .timeline-line {
        width: 2px;
        flex: 1;
        background: #e2e8f0;
        margin-top: 8px;
      }
    }

    .timeline-content {
      flex: 1;
      background: #f8fafc;
      border: 1px solid #f1f5f9;
      border-radius: 12px;
      padding: 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 12px;
      .timeline-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
        .action-type {
          font-size: 14px;
          font-weight: 700;
          color: #0f172a;
        }
        .timestamp {
          font-size: 12px;
          color: #94a3b8;
          font-weight: 500;
        }
      }
    }

    .timeline-details {
      display: flex;
      flex-direction: column;
      gap: 12px;
      .val-change {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
        .arrow {
          color: #94a3b8;
          font-size: 16px;
          width: 16px;
          height: 16px;
        }
        .val-box {
          display: flex;
          flex-direction: column;
          background: #ffffff;
          border: 1px solid #e2e8f0;
          border-radius: 8px;
          padding: 8px 14px;
          min-width: 120px;
          .lbl {
            font-size: 9px;
            font-weight: 800;
            color: #94a3b8;
            letter-spacing: 0.5px;
            margin-bottom: 2px;
          }
          .txt {
            font-size: 13px;
            font-weight: 700;
            color: #334155;
          }
        }
        .val-box.old { border-left: 3px solid #ef4444; }
        .val-box.new { border-left: 3px solid #10b981; }
      }

      .operator-meta {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 12px;
        color: #64748b;
        font-weight: 500;
        .op-icon {
          font-size: 16px;
          width: 16px;
          height: 16px;
          color: #94a3b8;
        }
        code {
          background: #e2e8f0;
          padding: 2px 6px;
          border-radius: 4px;
          font-family: 'JetBrains Mono', monospace;
          color: #0f172a;
          font-weight: 600;
        }
      }
    }

    .empty-timeline {
      padding: 48px;
      text-align: center;
      color: #64748b;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
      .empty-icon {
        font-size: 48px;
        width: 48px;
        height: 48px;
        color: #cbd5e1;
        margin-bottom: 4px;
      }
      h4 { margin: 0; font-size: 16px; font-weight: 700; color: #334155; }
      p { margin: 0; font-size: 13px; color: #94a3b8; line-height: 1.5; }
    }

    /* Rentals Grid and Card styles */
    .rentals-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 20px;
      animation: fadeIn 0.35s ease-out;
    }

    .rental-booking-card {
      background: #ffffff;
      border-radius: 16px;
      padding: 16px 20px;
      box-shadow: 0 4px 20px rgba(0,0,0,0.02);
      border: 1px solid #e2e8f0;
      display: flex;
      flex-direction: column;
      gap: 12px;
      transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      position: relative;

      &:hover {
        transform: translateY(-2px);
        box-shadow: 0 12px 24px rgba(16, 185, 129, 0.06);
        border-color: rgba(16, 185, 129, 0.3);
      }
    }

    .rental-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #f1f5f9;
      padding-bottom: 8px;

      .req-id {
        display: flex;
        flex-direction: column;
        .tag { font-size: 9px; font-weight: 800; color: #94a3b8; letter-spacing: 0.5px; }
        .val { font-size: 14px; font-weight: 800; color: #1e293b; margin-top: 1px; }
      }
    }

    .machine-address-row {
      display: grid;
      grid-template-columns: 1.2fr 1fr;
      gap: 12px;
      margin-bottom: 4px;
      background: #fafaf9;
      border: 1px solid #f2f1ed;
      border-radius: 12px;
      padding: 10px 14px;
      @media(max-width: 768px) {
        grid-template-columns: 1fr;
      }
    }
    
    .machine-details-col {
      display: flex;
      align-items: center;
      gap: 10px;
      border-right: 1px solid #e7e5e4;
      padding-right: 12px;
      @media(max-width: 768px) {
        border-right: none;
        border-bottom: 1px solid #e7e5e4;
        padding-right: 0;
        padding-bottom: 10px;
      }

      .machine-img-wrap {
        width: 50px;
        height: 50px;
        border-radius: 8px;
        overflow: hidden;
        flex-shrink: 0;
        border: 1px solid #e7e5e4;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #ffffff;
      }
      .machine-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
      }
      .fallback-img-box {
        color: #10b981;
        background: #10b98115;
        width: 100%;
        height: 100%;
        display: flex;
        align-items: center;
        justify-content: center;
        .fallback-icon { font-size: 20px; width: 20px; height: 20px; }
      }
      .machine-desc-text {
        display: flex;
        flex-direction: column;
        .lbl { font-size: 9px; font-weight: 800; color: #a8a29e; letter-spacing: 0.8px; }
        .val { font-size: 13px; font-weight: 800; color: #1e293b; margin-top: 1px; }
      }
    }
    
    .address-details-col {
      display: flex;
      align-items: center;
      gap: 10px;
      .addr-icon-wrap {
        background: #ffe4e6;
        color: #f43f5e;
        width: 30px;
        height: 30px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        .addr-icon { font-size: 14px; width: 14px; height: 14px; }
      }
      .addr-desc-text {
        display: flex;
        flex-direction: column;
        .lbl { font-size: 9px; font-weight: 800; color: #a8a29e; letter-spacing: 0.8px; }
        .val { font-size: 12px; font-weight: 700; color: #44403c; margin-top: 1px; }
      }
    }

    .card-profiles-redesign {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 6px;
      border-bottom: 1px solid #f8fafc;
      padding-bottom: 6px;
      @media(max-width: 600px) {
        grid-template-columns: 1fr;
      }
    }
    .profile-row {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 8px 12px;
      background: #f8fafc;
      border-radius: 12px;
      border: 1px solid #f1f5f9;
      transition: all 0.2s ease;
      
      &:hover {
        background: #f1f5f9;
        border-color: #e2e8f0;
      }

      .profile-avatar-wrap {
        background: #e2e8f0;
        color: #64748b;
        width: 32px;
        height: 32px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
        .avatar-icon { font-size: 16px; width: 16px; height: 16px; }
        
        &.provider-avatar {
          background: rgba(16, 185, 129, 0.1);
          color: #10b981;
        }
      }

      .profile-details-column {
        display: flex;
        flex-direction: column;
        flex-grow: 1;
        min-width: 0;
      }

      .profile-role-title {
        font-size: 9px;
        font-weight: 800;
        color: #94a3b8;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        margin-bottom: 2px;
      }

      .profile-name-area {
        display: flex;
        align-items: center;
        margin-bottom: 2px;
      }

      .profile-name-text {
        font-size: 13px;
        font-weight: 700;
        color: #1e293b;
        
        &.urdu-name {
          font-family: 'Noto Sans Arabic', 'Noto Nastaliq Urdu', 'Segoe UI', Tahoma, sans-serif !important;
          font-size: 16px !important;
          font-weight: 750 !important;
          color: #1e293b;
          line-height: 1.4;
        }
      }

      .profile-contact-area {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        flex-wrap: wrap;
      }

      .profile-cnic-text {
        color: #64748b;
        font-weight: 500;
      }

      .profile-divider {
        color: #cbd5e1;
      }

      .profile-phone-text {
        color: #10b981;
        font-weight: 600;
      }
    }

    .card-details {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      background: #fafaf9;
      padding: 10px;
      border-radius: 12px;
      border: 1px dashed #e7e5e4;
      margin-bottom: 8px;
    }
    .detail-item {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1;
      .detail-icon { font-size: 18px; width: 18px; height: 18px; }
      .detail-text {
        display: flex;
        flex-direction: column;
        .lbl { font-size: 8px; font-weight: 700; color: #a8a29e; letter-spacing: 0.5px; }
        .val { font-size: 11px; font-weight: 800; color: #44403c; margin-top: 1px; }
      }
      .text-emerald { color: #10b981; }
      .text-amber { color: #f59e0b; }
      .text-indigo { color: #6366f1; }
    }

    .card-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 2px;

      .coordinates {
        display: flex;
        align-items: center;
        gap: 6px;
        font-size: 11px;
        color: #64748b;
        font-weight: 600;
        .gps-icon { font-size: 14px; width: 14px; height: 14px; color: #3b82f6; }
      }
      .view-telemetry-btn {
        background: #10b981;
        color: #ffffff;
        border-radius: 8px;
        font-weight: 600;
        font-size: 12px;
        padding: 0 12px;
        height: 32px;
        line-height: 32px;
        box-shadow: 0 2px 8px rgba(16, 185, 129, 0.15);
        transition: all 0.3s;
        &:hover {
          background: #0d9488;
          box-shadow: 0 4px 12px rgba(16, 185, 129, 0.25);
        }
      }
      .card-btns { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
      .open-booking-btn {
        display: inline-flex; align-items: center; gap: 5px;
        height: 32px; padding: 0 12px; border-radius: 8px;
        font-size: 12px; font-weight: 700; text-decoration: none;
        color: #047857; background: #ecfdf5; border: 1px solid #a7f3d0;
        transition: all 0.2s;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
        &:hover { background: #d1fae5; }
      }
    }

    /* Rental Services: header strip with the real total and the link to Booking Requests */
    .rentals-open-all {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      margin-bottom: 14px; padding: 10px 14px;
      background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px;
      .roa-text { font-size: 13px; color: #475569; font-weight: 600; b { color: #0f172a; font-weight: 800; } }
      .roa-btn {
        display: inline-flex; align-items: center; gap: 6px;
        padding: 8px 14px; border-radius: 10px; text-decoration: none;
        background: #059669; color: #ffffff; font-size: 12px; font-weight: 700;
        box-shadow: 0 2px 6px rgba(5, 150, 105, 0.25); transition: all 0.2s;
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
        &:hover { background: #047857; transform: translateY(-1px); }
      }
    }
    .rentals-pager {
      display: flex; align-items: center; justify-content: center; gap: 12px; margin-top: 16px;
      .pg-info { font-size: 13px; font-weight: 700; color: #475569; }
      .pg-btn {
        display: inline-flex; align-items: center; gap: 2px;
        padding: 6px 12px; border-radius: 10px; border: 1px solid #e2e8f0; background: #ffffff;
        font-size: 12px; font-weight: 700; color: #334155; cursor: pointer;
        mat-icon { font-size: 18px; width: 18px; height: 18px; }
        &:hover:not(:disabled) { background: #f1f5f9; }
        &:disabled { color: #cbd5e1; cursor: not-allowed; }
      }
    }

    .status-badge {
      padding: 4px 10px;
      border-radius: 30px;
      font-size: 9px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      &.pending { background: #fef3c7; color: #d97706; }
      &.approved { background: #d1fae5; color: #059669; }
      &.started_from_farmer_side, &.started_from_service_provider_side { background: #e0f2fe; color: #0284c7; }
      &.completed { background: #e0e7ff; color: #4f46e5; }
    }

    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }
  `]
})
export class FleetHistoryDetailsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private fleetService = inject(FleetService);
  private projectService = inject(ProjectService);
  private rentalService = inject(RentalService);
  private dialog = inject(MatDialog);

  fleet = signal<Fleet | null>(null);
  history = signal<FleetHistory[]>([]);
  projects = signal<Project[]>([]);
  rentals = signal<FleetRental[]>([]);
  isLoading = signal(false);
  activeTab = signal<'logs' | 'rentals'>('rentals');

  /** Totals of ALL this machine's bookings (stats API with fleetId), not of the page on screen. */
  totalBookings = signal(0);
  totalAcres = signal(0);
  totalHours = signal(0);
  /** COMPLETED + COMPLETED_APPROVED (as Booking Requests counts them). */
  completedRentals = signal(0);

  /** Rental Services tab: server-side pages. */
  readonly rentalPageSize = 12;
  rentalPage = signal(0);
  rentalTotal = signal(0);
  totalRentalPages = computed(() => Math.max(1, Math.ceil(this.rentalTotal() / this.rentalPageSize)));
  private fleetId: number | null = null;

  ngOnInit() {
    this.loadProjects();
    this.route.paramMap.subscribe(params => {
      const idStr = params.get('id');
      if (idStr) {
        const id = parseInt(idStr, 10);
        this.loadDetails(id);
      }
    });
  }

  loadProjects() {
    this.projectService.getProjects().subscribe({
      next: (data) => this.projects.set(data),
      error: () => console.error('Failed to load projects')
    });
  }

  loadDetails(id: number) {
    this.isLoading.set(true);
    this.fleetService.getById(id)
      .subscribe({
        next: (f) => {
          this.fleet.set(f);
          this.loadHistoryLogs(id);
          this.loadRentals(id);
        },
        error: () => {
          this.isLoading.set(false);
          alert('Failed to retrieve fleet details.');
          this.goBack();
        }
      });
  }

  loadHistoryLogs(id: number) {
    this.fleetService.getHistory(id)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (logs) => {
          this.history.set(logs);
        },
        error: () => {
          alert('Failed to retrieve history logs.');
        }
      });
  }

  loadRentals(id: number) {
    this.fleetId = id;
    this.loadMachineStats(id);
    this.goToRentalPage(0);
  }

  /** Header tiles: every booking of the machine, the same figures Booking Requests shows for it. */
  private loadMachineStats(id: number) {
    this.rentalService.getOverallRentalStats({ fleetId: id }).subscribe({
      next: (s) => {
        if (!s) return;
        this.totalBookings.set(Number(s.totalBookings) || 0);
        this.totalAcres.set(Number(s.totalAcres) || 0);
        this.totalHours.set(Number(s.totalHours) || 0);
        this.completedRentals.set(Number(s.subsidyFinished) || 0);
      },
      error: (err) => console.error('Failed to load booking totals for fleet', id, err)
    });
  }

  goToRentalPage(page: number) {
    if (this.fleetId === null || page < 0) return;
    const id = this.fleetId;
    this.rentalService.getAllRentals(page, this.rentalPageSize, undefined, undefined, id)
      .subscribe({
        next: (res) => {
          this.rentalPage.set(page);
          this.rentals.set(res?.content ?? []);
          const total = Number(res?.totalElements ?? res?.content?.length ?? 0);
          this.rentalTotal.set(total);
          // until the stats answer, the list total stands in for the count
          if (this.totalBookings() === 0 && total > 0) this.totalBookings.set(total);
        },
        error: (err) => {
          console.error('Failed to load rentals for fleet', id, err);
        }
      });
  }

  isUrdu(text: string | null | undefined): boolean {
    if (!text) return false;
    const urduPattern = /[\u0600-\u06FF]/;
    return urduPattern.test(text);
  }

  openJourneyDialog(item: FleetRental) {
    this.isLoading.set(true);
    this.rentalService.getRentalById(item.id)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (fullRental) => {
          this.dialog.open(MapJourneyDialogComponent, {
            width: '90vw',
            maxWidth: '1200px',
            data: { rental: fullRental }
          });
        },
        error: (err) => {
          alert('Failed to retrieve rental details.');
          console.error(err);
        }
      });
  }

  getBadgeClass(action: string): string {
    if (action === 'STATUS_UPDATE') return 'status-update';
    if (action === 'PROJECT_ASSIGNMENT') return 'project-assignment';
    if (action === 'TRACKER_ASSOCIATION') return 'tracker-association';
    return 'default';
  }

  getActionIcon(action: string): string {
    if (action === 'STATUS_UPDATE') return 'cached';
    if (action === 'PROJECT_ASSIGNMENT') return 'folder_shared';
    if (action === 'TRACKER_ASSOCIATION') return 'developer_board';
    return 'info';
  }

  getActionTitle(action: string): string {
    if (action === 'STATUS_UPDATE') return 'Status Update';
    if (action === 'PROJECT_ASSIGNMENT') return 'Project Assignment';
    if (action === 'TRACKER_ASSOCIATION') return 'Tracker Associated';
    return action;
  }

  resolveValue(action: string, value: string): string {
    if (!value || value === 'NONE') return 'NONE';
    if (action === 'PROJECT_ASSIGNMENT') {
      const id = parseInt(value, 10);
      if (!isNaN(id)) {
        const proj = this.projects().find(p => p.id === id);
        if (proj) {
          return proj.shortName || proj.name;
        }
      }
    }
    return value;
  }

  formatCnic(cnic: string | null | undefined): string {
    if (!cnic) return '';
    const clean = cnic.replace(/\D/g, '');
    if (clean.length === 13) {
      return `${clean.slice(0, 5)}-${clean.slice(5, 12)}-${clean.slice(12)}`;
    }
    return cnic;
  }

  formatMobile(mobile: string | null | undefined): string {
    if (!mobile) return '';
    const clean = mobile.replace(/\D/g, '');
    if (clean.length >= 11) {
      return `${clean.slice(0, 4)}-${clean.slice(4)}`;
    }
    return mobile;
  }

  goBack() {
    this.router.navigate(['/portal/machines/registration']);
  }
}
