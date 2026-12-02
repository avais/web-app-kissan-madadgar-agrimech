import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatNativeDateModule } from '@angular/material/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { FormsModule, ReactiveFormsModule, FormControl } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { DragDropModule } from '@angular/cdk/drag-drop';
import { environment } from '@env/environment';
import { tractorMapIconLeafletOptions } from '@app/shared/map/tractor-map-marker';
import * as L from 'leaflet';
import 'leaflet-rotatedmarker';
import { FarmingTelemetryChartsComponent } from './farming-telemetry-charts.component';

export interface MapJourneyData {
  imei: string;
  farmerName?: string;
  cnic?: string;
  rental?: any;
}

@Component({
  selector: 'app-map-journey-dialog',
  standalone: true,
  imports: [
    CommonModule, 
    MatDialogModule, 
    MatButtonModule, 
    MatIconModule,
    MatDatepickerModule,
    MatNativeDateModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    FormsModule,
    ReactiveFormsModule,
    DragDropModule,
    FarmingTelemetryChartsComponent
  ],
  providers: [DatePipe],
  template: `
    <div class="split-journey-container">
      
      <!-- Left Panel: Controls, Timeline, Info & Graphs -->
      <div class="controls-sidebar-panel">
        
        <!-- Header -->
        <header class="hud-header glass">
            <div class="h-left">
                <mat-icon class="pulse-icon">{{ data.rental ? 'agriculture' : 'route' }}</mat-icon>
                <div class="h-txt">
                    <span class="h-title">{{ data.rental ? 'VIEW RENTAL SERVICE' : 'ASSET JOURNEY EXPLORER' }}</span>
                    <span class="h-sub mono" *ngIf="!data.rental">IMEI: {{ data.imei }}</span>
                    <span class="h-sub mono" *ngIf="data.rental">Booking ID: #FL-{{ data.rental?.id }}</span>
                    <span class="h-sub farmer-line" *ngIf="data.farmerName && !data.rental">Farmer: {{ data.farmerName }}</span>
                    <span class="h-sub mono" *ngIf="data.cnic && !data.rental">CNIC: {{ data.cnic }}</span>
                </div>
            </div>
            <div class="h-right">
                <button mat-icon-button (click)="toggleBaseMap()" class="c-btn" [class.layer-active]="isSatelliteView()">
                    <mat-icon>{{ isSatelliteView() ? 'map' : 'satellite_alt' }}</mat-icon>
                </button>
                <button mat-icon-button (click)="toggleTheme()" class="c-btn">
                    <mat-icon>{{ isDarkMode() ? 'light_mode' : 'dark_mode' }}</mat-icon>
                </button>
                <button mat-icon-button (click)="close()" class="c-btn"><mat-icon>close</mat-icon></button>
            </div>
        </header>

        <!-- Service details -->
        <div class="service-details-card glass" *ngIf="data.rental">
            <div class="section-title">
                <mat-icon>info</mat-icon>
                <span>Service Details</span>
            </div>
            
            <div class="details-body">
                <div class="detail-row">
                    <span class="detail-label">Machinery</span>
                    <span class="detail-value text-emerald font-bold">{{ data.rental?.implementName || 'Super Seeder' }}</span>
                </div>
                <div class="detail-row">
                    <span class="detail-label">Status</span>
                    <span class="status-badge" [ngClass]="data.rental?.status ? data.rental.status.toLowerCase() : ''">{{ data.rental?.status }}</span>
                </div>
                
                <div class="hud-section-divider"></div>
                
                <!-- Side-by-Side Service Taker & Provider -->
                <div class="parties-container-row">
                    <div class="party-card-mini taker">
                        <div class="party-icon-circle"><mat-icon>person</mat-icon></div>
                        <div class="party-info-mini">
                            <span class="party-role">SERVICE TAKER (FARMER)</span>
                            <span class="party-name">{{ data.rental?.serviceTaker?.firstName || 'N/A' }}</span>
                            <span class="party-cnic">{{ formatCnic(data.rental?.serviceTaker?.cnic) }}</span>
                            <span class="party-phone">{{ formatMobile(data.rental?.serviceTaker?.phone) }}</span>
                        </div>
                    </div>
                    <div class="party-card-mini provider">
                        <div class="party-icon-circle"><mat-icon>engineering</mat-icon></div>
                        <div class="party-info-mini">
                            <span class="party-role">SERVICE PROVIDER</span>
                            <span class="party-name">{{ data.rental?.serviceProvider?.firstName || 'N/A' }}</span>
                            <span class="party-cnic">{{ formatCnic(data.rental?.serviceProvider?.cnic) }}</span>
                            <span class="party-phone">{{ formatMobile(data.rental?.serviceProvider?.phone) }}</span>
                        </div>
                    </div>
                </div>

                <div class="hud-section-divider"></div>

                <!-- Area & Hours Grid -->
                <div class="metrics-comparison-grid">
                    <div class="metric-card requested">
                        <div class="card-type-label">Requested</div>
                        <div class="metric-fields">
                            <div class="field-item">
                                <span class="m-val">{{ data.rental?.acres }} Ac.</span>
                                <span class="m-lbl">Request Acre</span>
                            </div>
                            <div class="field-item">
                                <span class="m-val">{{ data.rental?.numberOfHours }} Hr.</span>
                                <span class="m-lbl">Request Hours</span>
                            </div>
                        </div>
                    </div>
                    
                    <div class="metric-card actual">
                        <div class="card-type-label">Actual (GPS & Photo)</div>
                        <div class="metric-fields">
                            <div class="field-item">
                                <span class="m-val">{{ estArea() > 0 ? (estArea() | number:'1.1-2') + ' Ac.' : 'N/A' }}</span>
                                <span class="m-lbl">Actual Acre</span>
                            </div>
                            <div class="field-item">
                                <span class="m-val">{{ getActualHoursFormatted() || 'N/A' }}</span>
                                <span class="m-lbl">Actual Hours</span>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- Activity Address -->
                <div class="address-box-sidebar" *ngIf="resolvedFarmingAddress() || data.rental?.farmingActivityAddress">
                    <mat-icon>place</mat-icon>
                    <div class="address-txt">{{ resolvedFarmingAddress() || data.rental?.farmingActivityAddress }}</div>
                </div>
            </div>
        </div>

        <!-- Subsidy Timeline and Playback -->
        <div class="timeline-card glass">
            <div class="section-title">
                <mat-icon>linear_scale</mat-icon>
                <span>Subsidy Lifecycle & Service Timeline</span>
            </div>

            <!-- Main Timeline Flow -->
            <div class="timeline-flow-container">
                
                <!-- Step 1: PENDING -->
                <div class="timeline-step" [class.completed]="isStepCompleted('PENDING')" [class.active]="isStepActive('PENDING')">
                    <div class="step-circle"><mat-icon>description</mat-icon></div>
                    <div class="step-info">
                        <div class="step-title">Request Sent</div>
                        <div class="step-time">{{ formatDateTime(data.rental?.createdOn) }}</div>
                    </div>
                </div>

                <!-- Step 2: APPROVED -->
                <div class="timeline-step" [class.completed]="isStepCompleted('APPROVED')" [class.active]="isStepActive('APPROVED')">
                    <div class="step-circle"><mat-icon>check_circle</mat-icon></div>
                    <div class="step-info">
                        <div class="step-title">Approved</div>
                        <div class="step-time">{{ formatDateTime(data.rental?.updatedOn, 'APPROVED') }}</div>
                    </div>
                </div>

                <!-- Step 3: STARTED_FROM_FARMER_SIDE -->
                <div class="timeline-step" [class.completed]="isStepCompleted('STARTED_FROM_FARMER_SIDE')" [class.active]="isStepActive('STARTED_FROM_FARMER_SIDE')">
                    <div class="step-circle"><mat-icon>photo_camera</mat-icon></div>
                    <div class="step-info">
                        <div class="step-title">Farmer Start Pic</div>
                        <div class="step-time" title="When the photo was taken">{{ formatDateTime(photoTakenAt('start')) }}</div>
                        <div class="step-uploaded" *ngIf="uploadedLater('start') as up">Uploaded {{ up }}</div>
                        <div class="step-media-box" *ngIf="data.rental?.startPictureUrl">
                            <img [src]="data.rental?.startPictureUrl" class="step-thumb" (click)="viewImageFullScreen(data.rental?.startPictureUrl)"/>
                            <button mat-icon-button class="plot-loc-btn" (click)="plotStartPictureLocation()"><mat-icon>place</mat-icon></button>
                        </div>
                    </div>
                </div>

                <!-- Step 5: COMPLETED -->
                <div class="timeline-step" [class.completed]="isStepCompleted('COMPLETED')" [class.active]="isStepActive('COMPLETED')">
                    <div class="step-circle"><mat-icon>task_alt</mat-icon></div>
                    <div class="step-info">
                        <div class="step-title">Completed</div>
                        <div class="step-time" title="When the photo was taken">{{ formatDateTime(photoTakenAt('end')) }}</div>
                        <div class="step-uploaded" *ngIf="uploadedLater('end') as up">Uploaded {{ up }}</div>
                        <div class="step-media-box" *ngIf="data.rental?.endPictureUrl">
                            <img [src]="data.rental?.endPictureUrl" class="step-thumb" (click)="viewImageFullScreen(data.rental?.endPictureUrl)"/>
                            <button mat-icon-button class="plot-loc-btn red-btn" (click)="plotEndPictureLocation()"><mat-icon>place</mat-icon></button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- GPS Live Telemetry Playback Row -->
            <div class="telemetry-playback-dock" *ngIf="journeyData().length > 0">
                <div class="playback-controls">
                    <button mat-icon-button (click)="togglePlayback()" class="play-btn">
                        <mat-icon>{{ isPlaying() ? 'pause' : 'play_arrow' }}</mat-icon>
                    </button>
                    
                    <!-- Speed multiplier controls -->
                    <div class="speed-multipliers">
                        <button class="mult-btn" [class.active]="playbackSpeed() === 1" (click)="changeSpeed(1)">1x</button>
                        <button class="mult-btn" [class.active]="playbackSpeed() === 2" (click)="changeSpeed(2)">2x</button>
                        <button class="mult-btn" [class.active]="playbackSpeed() === 5" (click)="changeSpeed(5)">5x</button>
                        <button class="mult-btn" [class.active]="playbackSpeed() === 10" (click)="changeSpeed(10)">10x</button>
                    </div>

                    <!-- Current Time display (with date and time near speed) -->
                    <span class="time-indicator" *ngIf="currentTelemetry()?.timestamp">
                        {{ currentTelemetry()?.timestamp | date:'dd MMM yyyy, h:mm:ss a' }}
                    </span>

                    <span class="speed-indicator">Speed: {{ currentSpeedKmh() | number:'1.0-0' }} km/h</span>
                    <span class="dist-indicator">Distance: {{ totalDistanceKm() | number:'1.2-2' }} km</span>
                    <span class="area-indicator text-emerald font-bold">Area: {{ estArea() | number:'1.2-2' }} Acres</span>
                </div>
                <!-- Timeline Scrub Slider -->
                <div class="scrub-slider-wrapper">
                    <span class="slider-time start">{{ (journeyData()[0]?.timestamp | date:'dd MMM yyyy, h:mm:ss a') || 'Start' }}</span>
                    <div class="scrub-slider-container">
                      <input type="range" class="timeline-slider"
                             [min]="0" [max]="journeyData().length - 1"
                             [value]="currentPointIndex()"
                             (input)="onTimelineScrub($event)"/>
                    </div>
                    <span class="slider-time end">{{ (journeyData()[journeyData().length - 1]?.timestamp | date:'dd MMM yyyy, h:mm:ss a') || 'End' }}</span>
                </div>
            </div>
        </div>

        <!-- Telemetry Graphs Dashboard -->
        <app-farming-telemetry-charts *ngIf="journeyData().length > 0" [data]="journeyData()"></app-farming-telemetry-charts>

      </div>

      <!-- Right Panel: Full height Leaflet Map -->
      <div class="map-container-panel">
        <div id="journey-map" class="map-box" [class.dark-mode]="isDarkMode() && !isSatelliteView()"></div>

        <!-- Status overlay inside map -->
        <div class="status-overlay glass" *ngIf="isLoading() || errorMsg()">
            <!-- Close button for error state -->
            <button mat-icon-button class="close-overlay-btn" *ngIf="errorMsg()" (click)="errorMsg.set(null)" title="Dismiss message">
                <mat-icon>close</mat-icon>
            </button>

            <div class="loading-state" *ngIf="isLoading()">
                <mat-spinner diameter="40"></mat-spinner>
                <p>Retrieving satellite telemetry logs...</p>
            </div>
            
            <div class="error-state" *ngIf="errorMsg()" [class.info-state]="!errorMsg()?.includes('Failed')">
                <mat-icon>{{ errorMsg()?.includes('Failed') ? 'warning' : 'info' }}</mat-icon>
                <h4>{{ errorMsg()?.includes('Failed') ? 'Connection Error' : 'Telemetry Status' }}</h4>
                <p>{{ errorMsg() }}</p>
            </div>
        </div>
      </div>

    </div>

    <!-- Fullscreen Image Viewer Modal -->
    <div class="image-viewer-overlay" *ngIf="fullScreenImageUrl()" (click)="fullScreenImageUrl.set(null)">
        <div class="viewer-content" (click)="$event.stopPropagation()">
            <img [src]="fullScreenImageUrl()" alt="Full Screen Image"/>
            <button mat-icon-button class="close-viewer" (click)="fullScreenImageUrl.set(null)"><mat-icon>close</mat-icon></button>
        </div>
    </div>
  `,
  styles: [`
    .split-journey-container {
      display: flex;
      width: 100vw;
      height: 100vh;
      background: #020617;
      overflow: hidden;
      font-family: 'Outfit', 'Inter', sans-serif;
    }
    
    .controls-sidebar-panel {
      width: 45%;
      height: 100%;
      overflow-y: auto;
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 20px;
      border-right: 1px solid rgba(255, 255, 255, 0.08);
      background: #090d16;
      box-sizing: border-box;
      
      &::-webkit-scrollbar {
        width: 6px;
      }
      &::-webkit-scrollbar-thumb {
        background: rgba(255, 255, 255, 0.12);
        border-radius: 3px;
      }
    }
    
    .map-container-panel {
      width: 55%;
      height: 100%;
      position: relative;
    }

    .map-box { 
        width: 100%; height: 100%; position: absolute; z-index: 1; 
        transition: filter 0.5s ease;
    }
    .map-box.dark-mode { filter: invert(100%) hue-rotate(180deg) brightness(95%) contrast(90%); }

    .glass {
        background: rgba(15, 23, 42, 0.6); backdrop-filter: blur(16px);
        border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 16px;
        box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
    }

    .hud-header {
      padding: 16px 20px; display: flex; justify-content: space-between; align-items: center;
      width: 100%; border-radius: 16px; box-sizing: border-box;
      .h-left {
        display: flex; gap: 14px; align-items: center;
        .pulse-icon { color: #10b981; font-size: 28px; width: 28px; height: 28px; }
        .h-txt {
          display: flex; flex-direction: column; gap: 2px;
          .h-title { font-size: 14px; font-weight: 900; color: white; letter-spacing: 0.5px; }
          .h-sub { font-size: 11px; color: #94a3b8; line-height: 1.35; }
          .h-sub.mono { font-family: 'JetBrains Mono', monospace; }
          .h-sub.farmer-line { font-weight: 500; color: #cbd5e1; }
        }
      }
      .h-right { display: flex; gap: 8px; }
    }

    .section-title {
      font-size: 12px; font-weight: 850; color: #94a3b8; text-transform: uppercase;
      letter-spacing: 1px; display: flex; align-items: center; gap: 8px;
      padding: 12px 16px 8px; border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      mat-icon { font-size: 16px; width: 16px; height: 16px; color: #10b981; }
    }

    .service-details-card {
      display: flex; flex-direction: column; border-radius: 16px;
      .details-body {
        padding: 16px; display: flex; flex-direction: column; gap: 12px;
      }
      .detail-row {
        display: flex; justify-content: space-between; align-items: center;
        .detail-label { font-size: 11px; color: #94a3b8; font-weight: 600; text-transform: uppercase; }
        .detail-value { font-size: 13px; color: #f8fafc; }
      }
      .status-badge {
        font-size: 9px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase;
        padding: 2px 8px; border-radius: 6px;
        &.completed { color: #10b981; background: rgba(16, 185, 129, 0.12); border: 1px solid rgba(16, 185, 129, 0.25); }
        &.approved { color: #3b82f6; background: rgba(59, 130, 246, 0.12); border: 1px solid rgba(59, 130, 246, 0.25); }
        &.started { color: #f59e0b; background: rgba(245, 158, 11, 0.12); border: 1px solid rgba(245, 158, 11, 0.25); }
        &.pending { color: #94a3b8; background: rgba(148, 163, 184, 0.12); border: 1px solid rgba(148, 163, 184, 0.25); }
      }
      .hud-section-divider { height: 1px; background: rgba(255,255,255,0.06); margin: 2px 0; }
      
      .parties-container-row {
        display: flex; gap: 10px;
        .party-card-mini {
          flex: 1; display: flex; gap: 8px; align-items: center;
          background: rgba(15, 23, 42, 0.5); border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 12px; padding: 10px; color: #f8fafc; overflow: hidden;
          
          .party-icon-circle {
            width: 32px; height: 32px; border-radius: 8px; flex-shrink: 0;
            display: flex; align-items: center; justify-content: center;
            background: rgba(255,255,255,0.04); color: #94a3b8;
            mat-icon { font-size: 18px; width: 18px; height: 18px; }
          }
          &.provider .party-icon-circle {
            background: rgba(16, 185, 129, 0.1); color: #34d399;
          }
          
          .party-info-mini {
            display: flex; flex-direction: column; gap: 1px; min-width: 0;
            .party-role { font-size: 8px; font-weight: 800; color: #64748b; letter-spacing: 0.3px; text-transform: uppercase; white-space: nowrap; }
            .party-name { font-size: 12px; font-weight: 800; color: #f1f5f9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .party-cnic { font-size: 10px; color: #94a3b8; font-family: 'JetBrains Mono'; white-space: nowrap; }
            .party-phone { font-size: 10px; font-weight: 700; color: #10b981; white-space: nowrap; }
          }
        }
      }

      .metrics-comparison-grid {
        display: flex; gap: 10px;
        .metric-card {
          flex: 1; background: rgba(0,0,0,0.18); border: 1px solid rgba(255, 255, 255, 0.04);
          border-radius: 10px; padding: 10px;
          .card-type-label { font-size: 8px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px; }
          .metric-fields {
            display: flex; gap: 8px;
            .field-item {
              flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
              background: rgba(255,255,255,0.02); padding: 6px; border-radius: 6px;
              .m-val { font-size: 12px; font-weight: 800; color: white; font-family: 'JetBrains Mono'; }
              .m-lbl { font-size: 8px; font-weight: 700; color: #64748b; text-transform: uppercase; margin-top: 2px; }
            }
          }
        }
      }

      .address-box-sidebar {
        display: flex; gap: 8px; align-items: flex-start; padding-top: 10px; border-top: 1px dashed rgba(255,255,255,0.06);
        mat-icon { font-size: 14px; width: 14px; height: 14px; color: #ef4444; margin-top: 2px; }
        .address-txt { font-size: 11px; color: #cbd5e1; line-height: 1.4; }
      }
    }

    .timeline-card {
      display: flex; flex-direction: column; border-radius: 16px;
      .timeline-flow-container {
        display: flex; flex-direction: column; gap: 18px; padding: 20px 16px;
        position: relative;
        &::before {
          content: ''; position: absolute; top: 20px; bottom: 20px; left: 33px;
          width: 2px; background: rgba(255, 255, 255, 0.08); z-index: 1;
        }
      }
      .timeline-step {
        display: flex; gap: 18px; align-items: flex-start; position: relative;
        .step-circle {
          width: 36px; height: 36px; border-radius: 50%;
          background: #1e293b; border: 2px solid #475569;
          display: flex; align-items: center; justify-content: center;
          z-index: 2; color: #64748b; transition: all 0.3s ease;
          mat-icon { font-size: 16px; width: 16px; height: 16px; }
        }
        .step-info {
          display: flex; flex-direction: column; gap: 2px; flex: 1;
          .step-title { font-size: 12px; font-weight: 800; color: #f1f5f9; }
          .step-time { font-size: 10px; font-weight: 600; color: #38bdf8; font-family: 'JetBrains Mono'; }
          .step-uploaded { font-size: 9.5px; font-weight: 600; color: #94a3b8; margin-top: 2px; }
          .step-desc { font-size: 10px; color: #94a3b8; line-height: 1.3; }
          .step-desc-address {
            font-size: 10px; color: #38bdf8; margin-top: 4px; display: flex; align-items: center; gap: 4px;
            mat-icon { font-size: 12px; width: 12px; height: 12px; color: #ef4444; }
          }
          .step-desc-duration {
            font-size: 10px; font-weight: bold; color: #34d399; margin-top: 4px; display: flex; align-items: center; gap: 4px;
            mat-icon { font-size: 12px; width: 12px; height: 12px; }
          }
          .step-media-box {
            margin-top: 8px; position: relative; width: 64px; height: 64px;
            border-radius: 8px; overflow: hidden; border: 1px solid rgba(255,255,255,0.12);
            box-shadow: 0 4px 10px rgba(0,0,0,0.3);
            .step-thumb {
              width: 100%; height: 100%; object-fit: cover; cursor: zoom-in;
              transition: transform 0.2s;
              &:hover { transform: scale(1.08); }
            }
            .plot-loc-btn {
              position: absolute; bottom: 2px; right: 2px;
              width: 20px; height: 20px; min-width: 20px; line-height: 20px; padding: 0;
              background: #10b981; color: white; border-radius: 4px;
              mat-icon { font-size: 12px; width: 12px; height: 12px; margin-top: -8px; }
              &:hover { background: #059669; }
              &.red-btn { background: #ef4444; &:hover { background: #dc2626; } }
            }
          }
        }
        &.completed {
          .step-circle {
            background: #064e3b; border-color: #10b981; color: #34d399;
            box-shadow: 0 0 8px rgba(16,185,129,0.25);
          }
        }
        &.active {
          .step-circle {
            background: #1e3a8a; border-color: #3b82f6; color: #60a5fa;
            animation: pulse-blue 2s infinite;
          }
        }
      }

      .telemetry-playback-dock {
        padding: 16px; background: rgba(0,0,0,0.18); border-top: 1px solid rgba(255,255,255,0.06);
        border-radius: 0 0 16px 16px; display: flex; flex-direction: column; gap: 12px;
        .playback-controls {
          display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
          .play-btn { background: #10b981; color: white; width: 34px; height: 34px; line-height: 34px; &:hover { background: #059669; } }
          
          .speed-multipliers {
            display: flex; gap: 4px; background: rgba(255,255,255,0.05); padding: 2px; border-radius: 6px;
            .mult-btn {
              background: transparent; border: none; color: #94a3b8; font-size: 10px; font-weight: 800;
              padding: 4px 8px; border-radius: 4px; cursor: pointer; transition: all 0.2s;
              &:hover { color: white; background: rgba(255,255,255,0.08); }
              &.active { color: white; background: #10b981; }
            }
          }

          .time-indicator { color: #cbd5e1; font-family: 'JetBrains Mono'; font-size: 11px; font-weight: 700; white-space: nowrap; }
          span { font-size: 11px; font-weight: 700; font-family: 'JetBrains Mono'; }
          .speed-indicator { color: #38bdf8; }
          .dist-indicator { color: #f59e0b; }
          .area-indicator { color: #10b981; }
          .text-emerald { color: #10b981; }
        }
        .scrub-slider-wrapper {
          display: flex; align-items: center; gap: 10px; width: 100%;
          .slider-time {
            font-size: 10px; font-weight: 800; font-family: 'JetBrains Mono'; color: #94a3b8; white-space: nowrap;
          }
          .scrub-slider-container {
            flex: 1; display: flex;
            .timeline-slider {
              -webkit-appearance: none; width: 100%; height: 5px; background: rgba(255,255,255,0.12); border-radius: 3px; outline: none; cursor: pointer;
              &::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 14px; height: 14px; border-radius: 50%; background: #10b981; cursor: pointer; border: 2px solid white; box-shadow: 0 0 8px rgba(16,185,129,0.4); transition: transform 0.1s; }
              &::-webkit-slider-thumb:hover { transform: scale(1.15); }
            }
          }
        }
      }
    }

    .status-overlay {
        position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%);
        z-index: 12; padding: 30px; text-align: center; border-radius: 16px;
        display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px;
        p { color: #94a3b8; font-size: 13px; margin: 0; }
        h4 { color: white; font-size: 16px; font-weight: 800; margin: 0; }
        mat-icon { font-size: 40px; width: 40px; height: 40px; color: #ef4444; }
        .error-state.info-state mat-icon { color: #f59e0b; }
        .loading-state, .error-state { display: flex; flex-direction: column; align-items: center; gap: 12px; }

        .close-overlay-btn {
            position: absolute; top: 12px; right: 12px;
            color: #94a3b8; width: 28px; height: 28px; line-height: 28px;
            mat-icon { font-size: 18px; width: 18px; height: 18px; color: inherit; }
            &:hover { color: white; background: rgba(255,255,255,0.08); }
        }
    }

    .image-viewer-overlay {
        position: fixed; inset: 0; z-index: 9999;
        background: rgba(2, 6, 23, 0.95); backdrop-filter: blur(12px);
        display: flex; align-items: center; justify-content: center;
        .viewer-content {
            position: relative; max-width: 90%; max-height: 90%;
            img { max-width: 100%; max-height: 85vh; border-radius: 12px; border: 1px solid rgba(255,255,255,0.1); }
            .close-viewer { position: absolute; top: -48px; right: 0; color: white; background: rgba(255,255,255,0.08); &:hover { background: rgba(255,255,255,0.15); } }
        }
    }

    /* Leaflet Overrides */
    ::ng-deep .leaflet-control-zoom { border: none !important; border-radius: 8px !important; overflow: hidden; box-shadow: 0 4px 12px rgba(0,0,0,0.3) !important; margin-right: 24px !important; margin-top: 24px !important; }
    ::ng-deep .leaflet-control-zoom a { background: rgba(15, 23, 42, 0.9) !important; color: #fff !important; border-bottom: 1px solid rgba(255,255,255,0.1) !important; }
    ::ng-deep .leaflet-control-zoom a:hover { background: #10b981 !important; color: #fff !important; }
    
    ::ng-deep .tractor-avatar {
        width: 32px; height: 32px; border-radius: 50%; background: #fff;
        display: flex; align-items: center; justify-content: center;
        box-shadow: 0 4px 15px rgba(0,0,0,0.5); border: 2px solid #10b981;
        transition: transform 0.2s linear;
        img { width: 24px; height: 24px; }
        &::after {
            content: ''; position: absolute; inset: -12px; border-radius: 50%;
            background: radial-gradient(circle, rgba(16,185,129,0.3) 0%, transparent 70%);
            z-index: -1; pointer-events: none;
        }
    }

    ::ng-deep .start-marker { width: 14px; height: 14px; background: #10b981; border: 3px solid white; border-radius: 50%; box-shadow: 0 0 10px rgba(0,0,0,0.5); }
    ::ng-deep .end-marker { width: 14px; height: 14px; background: #ef4444; border: 3px solid white; border-radius: 50%; box-shadow: 0 0 10px rgba(0,0,0,0.5); }

    ::ng-deep .custom-div-icon-wrapper {
        background: transparent !important;
        border: none !important;
        box-shadow: none !important;
    }

    /* Camera and Booking Pin Icons for Leaflet Map */
    ::ng-deep .camera-marker-container {
        width: 36px; height: 36px; border-radius: 50%; background: #1e293b; border: 2px solid #38bdf8;
        display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 15px rgba(0,0,0,0.5);
        color: #38bdf8;
        &.start { border-color: #10b981; color: #10b981; }
        &.end { border-color: #f43f5e; color: #f43f5e; }
        span { font-size: 18px; width: 18px; height: 18px; line-height: 18px; display: block; text-align: center; }
    }
    ::ng-deep .booking-pin-container {
        width: 36px; height: 36px; border-radius: 50% 50% 50% 0; background: #a855f7; border: 2px solid white;
        display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 15px rgba(0,0,0,0.5);
        transform: rotate(-45deg); margin-top: -10px;
        color: white;
        span { font-size: 20px; width: 20px; height: 20px; transform: rotate(45deg); line-height: 20px; display: block; text-align: center; }
    }

    @keyframes pulse-blue {
        0% { box-shadow: 0 0 0 0 rgba(59,130,246,0.6); }
        70% { box-shadow: 0 0 0 8px rgba(59,130,246,0); }
        100% { box-shadow: 0 0 0 0 rgba(59,130,246,0); }
    }
  `]
})
export class MapJourneyDialogComponent implements OnInit {
  public dialogRef = inject(MatDialogRef<MapJourneyDialogComponent>);
  public data = inject(MAT_DIALOG_DATA) as MapJourneyData;
  private http = inject(HttpClient);
  private datePipe = inject(DatePipe);

  // Start/End picture map markers and modal zoom
  private startPictureMarker: L.Marker | null = null;
  private endPictureMarker: L.Marker | null = null;
  fullScreenImageUrl = signal<string | null>(null);
  isDetailsCollapsed = signal(false);
  isTimelineCollapsed = signal(false);
  
  resolvedFarmingAddress = signal<string>('Resolving location...');
  resolvedStartPicAddress = signal<string>('Resolving location...');
  resolvedEndPicAddress = signal<string>('Resolving location...');

  toggleDetails() {
    this.isDetailsCollapsed.set(!this.isDetailsCollapsed());
  }

  toggleTimeline() {
    this.isTimelineCollapsed.set(!this.isTimelineCollapsed());
  }

  // Map state
  private map!: L.Map;
  private polyline!: L.Polyline;
  private tractorMarker!: L.Marker;
  private startPointMarker: L.Marker | null = null;
  private endPointMarker: L.Marker | null = null;
  private streetLayer!: L.TileLayer;
  private satelliteLayer!: L.TileLayer;
  isDarkMode = signal(false);
  /** When true, Esri World Imagery is shown instead of street tiles. */
  isSatelliteView = signal(true);

  // Data state
  journeyData = signal<any[]>([]);
  isLoading = signal(false);
  errorMsg = signal<string | null>(null);

  // Playback state
  isPlaying = signal(false);
  playbackSpeed = signal(5); // Adjust speed factor
  currentPointIndex = signal(0);
  private animationFrameId: number | null = null;
  private segmentStartTime: number | null = null;
  currentTelemetry = signal<any>(null);

  // Stats State
  totalDistanceKm = signal(0);
  topSpeed = signal(0);
  minSpeed = signal(0);
  estArea = signal(0);

  // Filter state
  activeFilter = signal<'today' | 'week' | 'month' | '6months' | 'year' | 'custom'>('week'); // changed init to trigger fetch below
  showCustomRange = signal(false);
  isPanelCollapsed = signal(false);
  
  startDateCtrl = new FormControl<Date | null>(null);
  endDateCtrl = new FormControl<Date | null>(null);

  ngOnInit() {
    setTimeout(() => {
        this.initMap();
        this.autoPlotPictureMarkers();
        if (this.data.rental) {
            this.fetchRentalJourneyData(this.data.rental.id);
        } else if (this.data && this.data.imei) {
            this.setFilter('week'); // Default load telemetry if tracker device exists
        }

        // Initialize reverse geocoding
        if (this.data.rental) {
            const rental = this.data.rental;
            const detailsLat = rental.startPictureLatitude || rental.latitude;
            const detailsLng = rental.startPictureLongitude || rental.longitude;
            if (detailsLat && detailsLng) {
                this.reverseGeocode(detailsLat, detailsLng, (addr) => {
                    this.resolvedFarmingAddress.set(addr);
                });
            } else {
                this.resolvedFarmingAddress.set('N/A');
            }

            if (rental.startPictureLatitude && rental.startPictureLongitude) {
                this.reverseGeocode(rental.startPictureLatitude, rental.startPictureLongitude, (addr) => {
                    this.resolvedStartPicAddress.set(addr);
                });
            } else {
                this.resolvedStartPicAddress.set('');
            }

            if (rental.endPictureLatitude && rental.endPictureLongitude) {
                this.reverseGeocode(rental.endPictureLatitude, rental.endPictureLongitude, (addr) => {
                    this.resolvedEndPicAddress.set(addr);
                });
            } else {
                this.resolvedEndPicAddress.set('');
            }
        }
    }, 100);
  }

  toggleTheme() { this.isDarkMode.set(!this.isDarkMode()); }
  togglePanel() { this.isPanelCollapsed.set(!this.isPanelCollapsed()); }

  formatCnic(cnic: string | null | undefined): string {
    if (!cnic) return 'N/A';
    const clean = cnic.replace(/\D/g, '');
    if (clean.length === 13) {
      return `${clean.slice(0, 5)}-${clean.slice(5, 12)}-${clean.slice(12)}`;
    }
    return cnic;
  }

  formatMobile(mobile: string | null | undefined): string {
    if (!mobile) return 'N/A';
    const clean = mobile.replace(/\D/g, '');
    if (clean.length >= 11) {
      return `${clean.slice(0, 4)}-${clean.slice(4)}`;
    }
    return mobile;
  }

  /** Short label for the active time range (collapsed strip). */
  activeRangeLabel(): string {
    switch (this.activeFilter()) {
      case 'today': return 'Today';
      case 'week': return '7d';
      case 'month': return '1 mo';
      case '6months': return '6 mo';
      case 'year': return '1 yr';
      case 'custom': {
        const s = this.startDateCtrl.value;
        const e = this.endDateCtrl.value;
        if (s && e) {
          return `${this.datePipe.transform(s, 'mediumDate') ?? '…'} – ${this.datePipe.transform(e, 'mediumDate') ?? '…'}`;
        }
        return 'Custom';
      }
      default: return '';
    }
  }

  /** Tooltip with full description of the range. */
  activeRangeTitle(): string {
    switch (this.activeFilter()) {
      case 'today': return 'From midnight today';
      case 'week': return 'Last 7 days';
      case 'month': return 'Last month';
      case '6months': return 'Last 6 months';
      case 'year': return 'Last year';
      case 'custom': {
        const s = this.startDateCtrl.value;
        const e = this.endDateCtrl.value;
        if (s && e) {
          return `Custom: ${this.datePipe.transform(s, 'mediumDate')} – ${this.datePipe.transform(e, 'mediumDate')}`;
        }
        return 'Custom date range';
      }
      default: return '';
    }
  }

  /** Current point speed for collapsed HUD (km/h). */
  currentSpeedKmh(): number {
    const t = this.currentTelemetry();
    if (!t || t.speed == null) return 0;
    const n = Number(t.speed);
    return Number.isFinite(n) ? n : 0;
  }

  toggleBaseMap() {
    if (!this.map || !this.streetLayer || !this.satelliteLayer) return;
    const next = !this.isSatelliteView();
    this.isSatelliteView.set(next);
    if (next) {
      this.map.removeLayer(this.streetLayer);
      this.satelliteLayer.addTo(this.map);
    } else {
      this.map.removeLayer(this.satelliteLayer);
      this.streetLayer.addTo(this.map);
    }
  }

  /** If speed > 0, engine is shown ON (movement implies running); otherwise use ignition. */
  engineIndicatedOn(t: { ignition?: number; speed?: number } | null | undefined): boolean {
    if (!t) return false;
    const speed = Number(t.speed);
    if (Number.isFinite(speed) && speed > 0) return true;
    return t.ignition === 1;
  }

  setFilter(filter: 'today' | 'week' | 'month' | '6months' | 'year' | 'custom') {
      this.activeFilter.set(filter);
      if (filter !== 'custom') {
          this.showCustomRange.set(false);
          this.fetchJourneyDataForPreset(filter);
      }
  }

  toggleCustomRange() {
      this.showCustomRange.set(!this.showCustomRange());
      if (this.showCustomRange()) this.activeFilter.set('custom');
  }

  applyCustomRange() {
      if (this.startDateCtrl.value && this.endDateCtrl.value) {
          this.fetchJourneyData(this.startDateCtrl.value, this.endDateCtrl.value);
      }
  }

  private fetchJourneyDataForPreset(preset: string) {
      const end = new Date();
      const start = new Date();

      switch(preset) {
          case 'today': start.setHours(0,0,0,0); break;
          case 'week': start.setDate(start.getDate() - 7); break;
          case 'month': start.setMonth(start.getMonth() - 1); break;
          case '6months': start.setMonth(start.getMonth() - 6); break;
          case 'year': start.setFullYear(start.getFullYear() - 1); break;
      }
      this.fetchJourneyData(start, end);
  }

  private fetchRentalJourneyData(rentalId: number) {
      this.isLoading.set(true);
      this.errorMsg.set(null);
      this.stopPlayback();
      this.journeyData.set([]);
      this.clearMapLayers();

      this.http.get<any[]>(`${environment.apiUrl}/api/public/journey-rental/${rentalId}`)
          .subscribe({
              next: (raw) => {
                  this.isLoading.set(false);
                  
                  // Filter out junk data and impossible jumps
                  const data = this.filterJunkCoordinates(raw);

                  if (data && data.length > 0) {
                      this.journeyData.set(data);
                      this.calculateJourneyStats(data);
                      this.drawJourney();
                      this.currentPointIndex.set(0);
                      this.updateTelemetry(0);
                  } else {
                      this.errorMsg.set('No valid telemetry found for this rental activity.');
                  }
              },
              error: (err) => {
                  this.isLoading.set(false);
                  this.errorMsg.set('Failed to fetch rental telemetry data.');
                  console.error(err);
              }
          });
  }

  private fetchJourneyData(start: Date, end: Date) {
      this.isLoading.set(true);
      this.errorMsg.set(null);
      this.stopPlayback();
      this.journeyData.set([]);
      this.clearMapLayers();

      if (!this.data || !this.data.imei || this.data.imei.trim() === '') {
          this.isLoading.set(false);
          this.errorMsg.set('No GPS tracker device is attached to this machinery.');
          return;
      }

      const startStr = start.toISOString();
      const endStr = end.toISOString();

      this.http.get<any[]>(`${environment.apiUrl}/api/public/journey-imei/${this.data.imei}?startDate=${startStr}&endDate=${endStr}`)
          .subscribe({
              next: (raw) => {
                  this.isLoading.set(false);
                  
                  // Filter out junk data and impossible jumps (e.g. > 150km in short interval)
                  const data = this.filterJunkCoordinates(raw);

                  if (data && data.length > 0) {
                      this.journeyData.set(data);
                      this.calculateJourneyStats(data);
                      this.drawJourney();
                      this.currentPointIndex.set(0);
                      this.updateTelemetry(0);
                  } else {
                      this.errorMsg.set('No valid telemetry found in this range. Remaining data was filtered out as invalid or drift.');
                  }
              },
              error: (err) => {
                  this.isLoading.set(false);
                  this.errorMsg.set('Failed to fetch telemetry data.');
                  console.error(err);
              }
          });
  }

  private calculateJourneyStats(data: any[]) {
      let total = 0;
      let maxS = 0;
      let minS = 9999;
      
      for (let i = 0; i < data.length; i++) {
          const pt = data[i];
          if (pt.speed > maxS) maxS = pt.speed;
          if (pt.speed > 0 && pt.speed < minS) minS = pt.speed;
          
          if (i > 0) {
              total += this.getDistanceFromLatLonInKm(
                  data[i-1].latitude, data[i-1].longitude,
                  pt.latitude, pt.longitude
              );
          }
      }
      
      this.totalDistanceKm.set(total);
      this.topSpeed.set(maxS);
      this.minSpeed.set(minS === 9999 ? 0 : minS);
      
      // Standard implement width assumed ~2.5 meters.
      // Area in Acres = (dist_km * 1000 * 2.5) / 4046.86
      const acres = (total * 1000 * 2.5) / 4046.86;
      this.estArea.set(acres);
  }

  private filterJunkCoordinates(data: any[]): any[] {
      if (!data || data.length === 0) return [];
      
      const filtered: any[] = [];
      let lastValidPoint: any = null;

      for (const point of data) {
          // Additional frontend safety net for obvious bad values just in case
          if (!point.latitude || !point.longitude || 
              (point.latitude === 0 && point.longitude === 0) ||
              point.latitude < -90 || point.latitude > 90 ||
              point.longitude < -180 || point.longitude > 180) {
              continue;
          }

          // If we have a previous point, calculate distance to detect impossible GPS jumps
          if (lastValidPoint) {
              const distanceKm = this.getDistanceFromLatLonInKm(
                  lastValidPoint.latitude, lastValidPoint.longitude,
                  point.latitude, point.longitude
              );
              
              // If a jump is over 200km between two logs, it's very likely a GPS glitch/jump
              // Adjust this threshold based on tracker frequency/behavior if needed
              if (distanceKm > 200) {
                  continue; // Skip this errant point
              }
          }

          filtered.push(point);
          lastValidPoint = point;
      }
      return filtered;
  }

  private getDistanceFromLatLonInKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
      const R = 6371; // Radius of the earth in km
      const dLat = this.deg2rad(lat2 - lat1);
      const dLon = this.deg2rad(lon2 - lon1); 
      const a = 
        Math.sin(dLat/2) * Math.sin(dLat/2) +
        Math.cos(this.deg2rad(lat1)) * Math.cos(this.deg2rad(lat2)) * 
        Math.sin(dLon/2) * Math.sin(dLon/2); 
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
      return R * c; 
  }

  private deg2rad(deg: number): number {
      return deg * (Math.PI/180);
  }

  private initMap() {
      this.map = L.map('journey-map', { 
          zoomControl: false,
          attributionControl: false
      }).setView([31.1704, 72.7097], 6); // Default to Punjab center roughly

      L.control.zoom({ position: 'topright' }).addTo(this.map);

      this.streetLayer = L.tileLayer('https://{s}.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
          maxZoom: 20,
          subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
          attribution: '&copy; Google Maps'
      });
      
      this.satelliteLayer = L.tileLayer('https://{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', { 
          maxZoom: 20,
          subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
          attribution: '&copy; Google Maps'
      });
      
      this.satelliteLayer.addTo(this.map);
  }

  private clearMapLayers() {
      if (this.polyline) this.map.removeLayer(this.polyline);
      if (this.tractorMarker) this.map.removeLayer(this.tractorMarker);
      if (this.startPointMarker) this.map.removeLayer(this.startPointMarker);
      if (this.endPointMarker) this.map.removeLayer(this.endPointMarker);
  }

  private drawJourney() {
      const data = this.journeyData();
      if (!data || data.length === 0) return;

      const pathLatLangs: L.LatLngExpression[] = data.map(d => [d.latitude, d.longitude]);

      // Draw Path
      this.polyline = L.polyline(pathLatLangs, { 
          color: '#3b82f6', 
          weight: 4, 
          opacity: 0.8,
          dashArray: '10, 10'
      }).addTo(this.map);

      // Fit bounds
      this.map.fitBounds(this.polyline.getBounds(), { padding: [50, 50] });

      // Add Start Marker
      const startIcon = L.divIcon({ className: 'start-marker', iconSize: [14, 14], iconAnchor: [7, 7] });
      this.startPointMarker = L.marker(pathLatLangs[0], { icon: startIcon }).addTo(this.map);

      // Add End Marker
      const endIcon = L.divIcon({ className: 'end-marker', iconSize: [14, 14], iconAnchor: [7, 7] });
      this.endPointMarker = L.marker(pathLatLangs[pathLatLangs.length - 1], { icon: endIcon }).addTo(this.map);

      const tractorIcon = L.icon(tractorMapIconLeafletOptions());

      this.tractorMarker = L.marker(pathLatLangs[0], { 
          icon: tractorIcon,
          zIndexOffset: 1000
      }).addTo(this.map);

      // Pre-calculate headings for all points to make playback smooth
      this.calculateHeadings();
  }

  togglePlayback() {
      if (this.isPlaying()) {
          this.pausePlayback();
      } else {
          if (this.currentPointIndex() >= this.journeyData().length - 1) {
              this.currentPointIndex.set(0); // Reset if at end
          }
          this.startPlaybackLoop();
      }
  }

  private startPlaybackLoop() {
      this.isPlaying.set(true);
      this.segmentStartTime = performance.now();
      this.animationFrameId = requestAnimationFrame(this.animateFrame);
  }

  private animateFrame = () => {
      if (!this.isPlaying()) return;

      const data = this.journeyData();
      if (this.currentPointIndex() >= data.length - 1) {
          this.stopPlayback();
          return;
      }

      const now = performance.now();
      // Calculate smooth frame duration (base 2000ms divided by playback speed)
      const segmentDuration = Math.max(16, 2000 / this.playbackSpeed()); 
      
      const elapsed = now - (this.segmentStartTime || now);
      let fraction = elapsed / segmentDuration;

      if (fraction >= 1) {
          fraction = 0;
          this.currentPointIndex.set(this.currentPointIndex() + 1);
          this.segmentStartTime = performance.now();
          
          if (this.currentPointIndex() >= data.length - 1) {
              this.updateTractorPosition(this.currentPointIndex());
              this.stopPlayback();
              return;
          }
      }

      const currentIdx = this.currentPointIndex();
      const point1 = data[currentIdx];
      const point2 = data[currentIdx + 1];
      
      // Interpolate position smoothly using fractional progress
      const lat = point1.latitude + (point2.latitude - point1.latitude) * fraction;
      const lng = point1.longitude + (point2.longitude - point1.longitude) * fraction;

      // Smooth rotation math (taking the shortest path around the 360deg circle)
      let h1 = point1.calculatedHeading || 0;
      let h2 = point2.calculatedHeading || h1;
      let diff = h2 - h1;
      
      while (diff < -180) diff += 360;
      while (diff > 180) diff -= 360;
      
      const currentHeading = h1 + diff * fraction;

      const latlng: L.LatLngTuple = [lat, lng];
      if (this.tractorMarker) {
          this.tractorMarker.setLatLng(latlng);
          (this.tractorMarker as any).setRotationAngle(currentHeading);
          
          // Keep the tractor perfectly centered in the viewport at all times
          this.map.setView(latlng, this.map.getZoom(), { animate: false });
      }
      
      this.updateTelemetry(currentIdx);
      this.animationFrameId = requestAnimationFrame(this.animateFrame);
  }

  pausePlayback() {
      this.isPlaying.set(false);
      if (this.animationFrameId) cancelAnimationFrame(this.animationFrameId);
  }

  stopPlayback() {
      this.pausePlayback();
      this.currentPointIndex.set(0);
      if (this.journeyData().length > 0) {
          this.updateTractorPosition(0);
      }
  }

  changeSpeed(speed: number) {
      this.playbackSpeed.set(speed);
      if (this.isPlaying()) {
          this.pausePlayback();
          this.startPlaybackLoop();
      }
  }

  onTimelineScrub(event: any) {
      const val = parseInt(event.target.value);
      this.pausePlayback();
      this.currentPointIndex.set(val);
      this.updateTractorPosition(val);
  }

  private calculateHeadings() {
      // Create a forward-looking angle calculation for rotation
      const data = this.journeyData();
      for (let i = 0; i < data.length; i++) {
          if (i < data.length - 1) {
              const p1 = data[i];
              const p2 = data[i + 1];
              
              const dy = p2.latitude - p1.latitude;
              const dx = Math.cos(Math.PI / 180 * p1.latitude) * (p2.longitude - p1.longitude);
              
              // Skip calculation if the points are identical to prevent erratic spins
              if (Math.abs(dx) < 0.00001 && Math.abs(dy) < 0.00001) {
                  data[i].calculatedHeading = i > 0 ? data[i-1].calculatedHeading : 0;
              } else {
                  // Adding 0 degree alignment correction, as the top-down SVG points "Up" initially
                  const angle = Math.atan2(dx, dy) * 180 / Math.PI;
                  data[i].calculatedHeading = angle;
              }
          } else {
              // Last point inherits previous angle
              data[i].calculatedHeading = i > 0 ? data[i-1].calculatedHeading : 0;
          }
      }
  }

  private updateTractorPosition(index: number) {
      const data = this.journeyData();
      if (!data || !data[index]) return;

      const point = data[index];
      const latlng: L.LatLngTuple = [point.latitude, point.longitude];
      
      this.updateTelemetry(index);

      if (this.tractorMarker) {
          this.tractorMarker.setLatLng(latlng);
          
          // Apply dynamic path rotation referencing our `calculateHeadings`
          if (point.calculatedHeading !== undefined) {
              (this.tractorMarker as any).setRotationAngle(point.calculatedHeading);
          }

          // Keep the tractor perfectly centered in the viewport at all times
          this.map.setView(latlng, this.map.getZoom(), { animate: false });
      }
  }

  private updateTelemetry(index: number) {
      const data = this.journeyData()[index];
      if (data) this.currentTelemetry.set(data);
  }

  autoPlotPictureMarkers() {
    if (!this.map || !this.data.rental) return;

    const rental = this.data.rental;
    let boundsPoints: L.LatLng[] = [];

    // Add start picture marker if exists
    if (rental.startPictureLatitude && rental.startPictureLongitude) {
      const lat = rental.startPictureLatitude;
      const lng = rental.startPictureLongitude;
      boundsPoints.push(L.latLng(lat, lng));

      const cameraIcon = L.divIcon({
        html: `<div class="camera-marker-container start"><span class="material-icons">photo_camera</span></div>`,
        className: 'custom-div-icon-wrapper',
        iconSize: [36, 36],
        iconAnchor: [18, 18]
      });

      this.startPictureMarker = L.marker([lat, lng], { icon: cameraIcon })
        .addTo(this.map)
        .bindPopup(`<b>Start Location Picture</b><br>Address: Resolving address...<br>Lat: ${lat}<br>Lng: ${lng}<br><img src="${rental.startPictureUrl}" style="width: 150px; border-radius: 4px; margin-top: 5px;"/>`);

      this.reverseGeocode(lat, lng, (addr) => {
        this.resolvedStartPicAddress.set(addr);
        this.startPictureMarker?.setPopupContent(`<b>Start Location Picture</b><br>Address: ${addr}<br>Lat: ${lat}<br>Lng: ${lng}<br><img src="${rental.startPictureUrl}" style="width: 150px; border-radius: 4px; margin-top: 5px;"/>`);
      });
    }

    // Add end picture marker if exists
    if (rental.endPictureLatitude && rental.endPictureLongitude) {
      const lat = rental.endPictureLatitude;
      const lng = rental.endPictureLongitude;
      boundsPoints.push(L.latLng(lat, lng));

      const cameraIcon = L.divIcon({
        html: `<div class="camera-marker-container end"><span class="material-icons">photo_camera</span></div>`,
        className: 'custom-div-icon-wrapper',
        iconSize: [36, 36],
        iconAnchor: [18, 18]
      });

      this.endPictureMarker = L.marker([lat, lng], { icon: cameraIcon })
        .addTo(this.map)
        .bindPopup(`<b>End Location Picture</b><br>Address: Resolving address...<br>Lat: ${lat}<br>Lng: ${lng}<br><img src="${rental.endPictureUrl}" style="width: 150px; border-radius: 4px; margin-top: 5px;"/>`);

      this.reverseGeocode(lat, lng, (addr) => {
        this.resolvedEndPicAddress.set(addr);
        this.endPictureMarker?.setPopupContent(`<b>End Location Picture</b><br>Address: ${addr}<br>Lat: ${lat}<br>Lng: ${lng}<br><img src="${rental.endPictureUrl}" style="width: 150px; border-radius: 4px; margin-top: 5px;"/>`);
      });
    }

    // Also the rental's farming activity booking coordinate itself
    if (rental.latitude && rental.longitude) {
      const lat = rental.latitude;
      const lng = rental.longitude;
      boundsPoints.push(L.latLng(lat, lng));

      const pinIcon = L.divIcon({
        html: `<div class="booking-pin-container"><span class="material-icons">place</span></div>`,
        className: 'custom-div-icon-wrapper',
        iconSize: [36, 36],
        iconAnchor: [18, 36]
      });

      const marker = L.marker([lat, lng], { icon: pinIcon })
        .addTo(this.map)
        .bindPopup(`<b>Farming Activity Location</b><br>Address: Resolving address...<br>Lat: ${lat}<br>Lng: ${lng}`)
        .openPopup();

      this.reverseGeocode(lat, lng, (addr) => {
        this.resolvedFarmingAddress.set(addr);
        marker.setPopupContent(`<b>Farming Activity Location</b><br>Address: ${addr}<br>Lat: ${lat}<br>Lng: ${lng}`);
      });
    }

    if (rental.startPictureLatitude && rental.startPictureLongitude) {
      this.map.setView([rental.startPictureLatitude, rental.startPictureLongitude], 16);
      if (this.startPictureMarker) {
        setTimeout(() => this.startPictureMarker?.openPopup(), 300);
      }
    } else if (boundsPoints.length > 0) {
      const group = L.featureGroup(boundsPoints.map(p => L.marker(p)));
      this.map.fitBounds(group.getBounds().pad(0.2));
    }
  }

  plotStartPictureLocation() {
    if (!this.map || !this.data.rental?.startPictureLatitude || !this.data.rental?.startPictureLongitude) return;
    const lat = this.data.rental.startPictureLatitude;
    const lng = this.data.rental.startPictureLongitude;
    if (this.startPictureMarker) {
      this.startPictureMarker.openPopup();
    }
    this.map.flyTo([lat, lng], 16, { animate: true, duration: 1.5 });
  }

  plotEndPictureLocation() {
    if (!this.map || !this.data.rental?.endPictureLatitude || !this.data.rental?.endPictureLongitude) return;
    const lat = this.data.rental.endPictureLatitude;
    const lng = this.data.rental.endPictureLongitude;
    if (this.endPictureMarker) {
      this.endPictureMarker.openPopup();
    }
    this.map.flyTo([lat, lng], 16, { animate: true, duration: 1.5 });
  }

  viewImageFullScreen(url: string) {
    this.fullScreenImageUrl.set(url);
  }

  isStepCompleted(step: string): boolean {
    if (!this.data.rental || !this.data.rental.status) return false;
    const current = this.data.rental.status;
    const sequence = ['PENDING', 'APPROVED', 'STARTED_FROM_FARMER_SIDE', 'STARTED_FROM_SERVICE_PROVIDER_SIDE', 'COMPLETED'];
    const targetIdx = sequence.indexOf(step);
    const currentIdx = sequence.indexOf(current);
    if (targetIdx === -1 || currentIdx === -1) return false;
    return currentIdx >= targetIdx;
  }

  isStepActive(step: string): boolean {
    if (!this.data.rental || !this.data.rental.status) return false;
    return this.data.rental.status === step;
  }

  /**
   * When the start / end photo was TAKEN. The server sends it (phone capture time when believable, else
   * upload time); an older server or a list row without it falls back to reading the photo's own data,
   * then to the upload time. Photos sent later from a phone without network all arrive together, so the
   * upload time alone can be hours after the work (2026-11-17: both photos showed the same upload time).
   */
  photoTakenAt(which: 'start' | 'end'): string | null {
    const r: any = this.data?.rental;
    if (!r) return null;
    const sent = r[`${which}PictureTakenAt`];
    if (sent) return sent;
    const server: string | undefined = r[`${which}PictureCreatedDateTime`];
    const serverMs = server ? Date.parse(/([zZ]|[+-]\d\d:?\d\d)$/.test(server) ? server : `${server}+05:00`) : NaN;
    try {
      const raw = r[`${which}PictureMetaData`];
      const stamp = Number((typeof raw === 'string' ? JSON.parse(raw) : raw)?.timestamp);
      if (stamp > 0) {
        const capture = stamp < 1e11 ? stamp * 1000 : stamp;
        const believable = new Date(capture).getUTCFullYear() >= 2024
          && (isNaN(serverMs) || (capture - serverMs <= 72 * 3600e3 && serverMs - capture <= 30 * 86400e3));
        if (believable) {
          // Pakistan wall-clock time without a zone, the same form as the server's other times
          return new Date(capture + 5 * 3600e3).toISOString().slice(0, 19);
        }
      }
    } catch { /* unreadable photo data: use the upload time */ }
    return server ?? null;
  }

  /** The upload time, shown under the photo time only when the photo reached the server 10+ minutes later. */
  uploadedLater(which: 'start' | 'end'): string | null {
    const server: string | undefined = (this.data?.rental as any)?.[`${which}PictureCreatedDateTime`];
    const taken = this.photoTakenAt(which);
    if (!server || !taken || server === taken) return null;
    const diff = new Date(server).getTime() - new Date(taken).getTime();
    return diff >= 10 * 60e3 ? this.formatDateTime(server) : null;
  }

  formatDateTime(dateStr: any, state?: string): string {
    if (!dateStr) {
      if (state === 'APPROVED' && this.isStepCompleted('APPROVED')) {
        return this.formatDateTime(this.data.rental?.updatedOn);
      }
      if (state === 'STARTED_FROM_SERVICE_PROVIDER_SIDE' && this.isStepCompleted('STARTED_FROM_SERVICE_PROVIDER_SIDE')) {
        return this.formatDateTime(this.data.rental?.startPictureCreatedDateTime);
      }
      return 'Pending';
    }
    try {
      const d = new Date(dateStr);
      return this.datePipe.transform(d, 'MMM d, y, h:mm a') || 'Pending';
    } catch (e) {
      return 'Pending';
    }
  }

  reverseGeocode(lat: number, lng: number, callback: (address: string) => void) {
    if (!lat || !lng) {
      callback('Unknown Location');
      return;
    }
    // Using Nominatim OSM Reverse Geocoder matching machine-live-reporting implementation
    fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`)
      .then(r => r.json())
      .then(data => {
        if (data && data.display_name) {
          callback(data.display_name);
        } else {
          callback(`Lat: ${lat}, Lng: ${lng}`);
        }
      })
      .catch(() => {
        callback(`Lat: ${lat}, Lng: ${lng}`);
      });
  }

  actualHours(): number | null {
    const start = this.data.rental?.startPictureCreatedDateTime;
    const end = this.data.rental?.endPictureCreatedDateTime;
    if (!start || !end) return null;
    const diffMs = new Date(end).getTime() - new Date(start).getTime();
    return diffMs / (1000 * 60 * 60); // ms to hours
  }

  getActualHoursFormatted(): string {
    const hrs = this.actualHours();
    if (hrs == null) return '';
    if (hrs < 1) {
      const mins = Math.round(hrs * 60);
      return `${mins} mins`;
    }
    return `${hrs.toFixed(1)} Hr.`;
  }

  close() {
      this.stopPlayback();
      this.dialogRef.close();
  }
}
