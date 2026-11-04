import { environment } from '@env/environment';
import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { MatChipsModule } from '@angular/material/chips';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBarModule, MatSnackBar } from '@angular/material/snack-bar';
import { AuthService } from '../../../../core/services/auth.service';
import { FarmerApplicationService, FarmerApplicationPayload } from '../../../../core/services/farmer-application.service';
import { BookingService, BookingRequest } from '../../../../core/services/booking.service';
import { FileUploadService } from '../../../../core/services/file-upload.service';
import { FileUploadComponent } from '../../../../shared/components/file-upload/file-upload.component';
import { finalize, forkJoin } from 'rxjs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { HttpEventType } from '@angular/common/http';
import * as QRCode from 'qrcode';
import { MachineLiveReportService } from '../../../../core/services/machine-live-report.service';
import html2canvas from 'html2canvas';
import { FirmService } from '../../../../core/services/firm.service';
import { Firm } from '../../../../core/models/firm.model';

// Finalizing application lifecycle view
@Component({
  selector: 'app-application-details',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    MatChipsModule,
    MatProgressBarModule,
    MatProgressSpinnerModule,
    MatSnackBarModule,
    FormsModule,
    FileUploadComponent
  ],
  template: `
    <div class="page-container">
      <!-- Full Page Loading State -->
      <div class="loading-overlay" *ngIf="isLoading()">
        <mat-spinner diameter="50" color="primary"></mat-spinner>
        <div class="l-text">Synchronizing application dossier...</div>
      </div>

      <ng-container *ngIf="application() as app">
      <!-- Header -->
      <div class="detail-header">
        <div class="back-nav">
          <button mat-icon-button (click)="goBack()" class="back-btn">
            <mat-icon>arrow_back</mat-icon>
          </button>
          <div class="title-label">
            <div class="badge-row">
               <div class="main-badge">APPLICATION DOSSIER</div>
               <div class="status-badges">
                  <span class="status-tag info" *ngIf="app.trackerImei && app.trackerImei !== 'PENDING'">
                    <mat-icon>link</mat-icon> TRACKER ATTACHED
                  </span>
                  <span class="status-tag success" *ngIf="hasQicPassed()">
                    <mat-icon>verified</mat-icon> QIC PASSED
                  </span>
                  <span class="status-tag primary" *ngIf="app.trackerVerified">
                    <mat-icon>location_on</mat-icon> Location Synced
                  </span>
               </div>
            </div>
            <div class="header-main-row">
              <h1>{{app.applicationNumber}}</h1>
              <div class="status-indicator-pill" [class]="appStatusDisplay().class">
                <mat-icon>{{ getStatusIcon(app.status) }}</mat-icon>
                <span>{{ appStatusDisplay().text }}</span>
              </div>
            </div>
          </div>
        </div>
        <div class="header-actions">
          <button mat-stroked-button class="action-btn" (click)="generateReport()">
            <mat-icon>print</mat-icon> Generate Report
          </button>
        </div>
      </div>


      <!-- Phase Stepper (Step-wise Visualization) -->
      <div class="phase-stepper-card">
        <div class="stepper-content">
          <div class="step" *ngFor="let phase of phases; let i = index" 
               [class.active]="isPhaseActive(phase)"
               [class.completed]="isPhaseCompleted(phase)"
               [class.glowing-step]="(phase.key === 'INSPECTION' && app.status === 'BOOKED' && hasStartInspectionFeature()) || (phase.key === 'DIC_INSPECTION' && app.status === 'DIC_PENDING' && hasStartDICFeature())">
            <div class="step-connector" *ngIf="i !== 0"></div>
            <div class="step-node">
              <div class="node-circle" [class.pulse]="(phase.key === 'INSPECTION' && app.status === 'BOOKED' && hasStartInspectionFeature()) || (phase.key === 'DIC_INSPECTION' && app.status === 'DIC_PENDING' && hasStartDICFeature())">
                <mat-icon>{{phase.icon}}</mat-icon>
                <div class="check-mark" *ngIf="isPhaseCompleted(phase)">
                  <mat-icon>check</mat-icon>
                </div>
              </div>
              <div class="node-label">
                <span class="step-name">{{phase.name}}</span>
                <span class="step-status" *ngIf="!((phase.key === 'INSPECTION' && app.status === 'BOOKED' && hasStartInspectionFeature()) || (phase.key === 'DIC_INSPECTION' && app.status === 'DIC_PENDING' && hasStartDICFeature()))">
                  {{getStepStatusLabel(phase)}}
                </span>
                
                <!-- Special Action Button for DIC Start -->
                <button *ngIf="phase.key === 'DIC_INSPECTION' && (['DIC_PENDING', 'DIC_IN_PROGRESS', 'DIC_DEFERED', 'DIC_DEFFERED'].includes(app.status)) && hasStartDICFeature()" 
                        mat-flat-button class="dic-start-btn" (click)="onStartDIC(app)" [disabled]="isGeneratingReport()">
                  <mat-spinner diameter="16" color="accent" *ngIf="isGeneratingReport()" style="margin-right: 8px;"></mat-spinner>
                  {{ isGeneratingReport() ? 'INITIALIZING DIC...' : (app.status === 'DIC_PENDING' ? 'START DIC INSPECTION' : 'CONTINUE DIC INSPECTION') }}
                </button>

                <!-- Status Specific Decision Buttons: DIC_IN_PROGRESS -->
                <div *ngIf="phase.key === 'DIC_IN_PROGRESS' && app.status === 'DIC_IN_PROGRESS' && hasStartDICFeature()" class="dic-decision-row">
                  <button mat-flat-button class="dic-approve-btn" (click)="onStartDIC(app)" [disabled]="isGeneratingReport()">
                    <mat-icon>verified</mat-icon> Finalize DIC Inspection
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Advanced Report Generation Overlay -->
      <div class="loading-overlay" *ngIf="isGeneratingReport()">
        <mat-spinner diameter="60" color="primary"></mat-spinner>
        <div class="l-text">Conducting Authorized Signature & Verification Fetch...</div>
        <div style="font-size: 11px; color: #94a3b8; font-weight: 600; margin-top: 4px;">Preparing high-fidelity PDF dossier</div>
      </div>

      <!-- Allotment Letter Generation Overlay -->
      <div class="loading-overlay" *ngIf="isProcessingAllotment()">
        <mat-spinner diameter="60" color="primary"></mat-spinner>
        <div class="l-text">Generating Official Allotment Letter...</div>
        <div style="font-size: 11px; color: #94a3b8; font-weight: 600; margin-top: 4px;">Building bilingual PDF, uploading & recording audit trail</div>
      </div>

      <!-- DIC DECISION WIZARD: Premium Sign-off Interface -->
      <div class="loading-overlay decision-wizard" *ngIf="isDicDecisionWizardActive()">
        <div class="selection-card dic-modal-card">
          <div class="wizard-header">
            <mat-icon class="dic-icon">verified_user</mat-icon>
            <h3>DIC Official Sign-off</h3>
            <p>Please finalize the committee inspection findings</p>
          </div>

          <div class="wizard-body" *ngIf="!dicDecisionProcess()">
            <div class="option-grid">
               <button mat-flat-button class="accept-opt" (click)="dicDecisionProcess.set('ACCEPT')">
                  <mat-icon>check_circle</mat-icon>
                  <div class="opt-label-group">
                    <label>Accept Inspection</label>
                    <span>Upload Signed Performa</span>
                  </div>
               </button>
               <button mat-stroked-button color="warn" class="defer-opt" (click)="dicDecisionProcess.set('DEFER')">
                  <mat-icon>post_add</mat-icon>
                  <div class="opt-label-group">
                    <label>Defer Inspection</label>
                    <span>Add Reason</span>
                  </div>
               </button>
            </div>
            <button mat-button class="cancel-wizard" (click)="closeDicWizard()">CANCEL</button>
          </div>

          <!-- Acceptance Path: Signed Dossier Upload -->
          <div class="wizard-body upload-step" *ngIf="dicDecisionProcess() === 'ACCEPT'">
             <div class="dic-upload-grid">
                <div class="dic-upload-col">
                   <div class="step-meta">
                      <mat-icon>upload_file</mat-icon>
                      <span>Upload Official Scanned Dossier (Signed DIC Report)</span>
                   </div>
                   
                   <div class="upload-area" (click)="signedFileInput.click()" [class.has-file]="!!signedDicFile">
                      <input type="file" #signedFileInput hidden (change)="onSignedFileSelected($event)" accept="application/pdf">
                      <mat-icon>{{ signedDicFile ? 'task' : 'cloud_upload' }}</mat-icon>
                      <div class="file-text">{{ signedDicFile ? signedDicFile.name : 'Click to Browse Signed DIC PDF' }}</div>
                   </div>
                </div>

                <div class="dic-upload-col">
                   <div class="step-meta">
                      <mat-icon>upload_file</mat-icon>
                      <span>Upload Official Scanned Dossier (Signed ES Screening)</span>
                   </div>

                   <div class="upload-area" (click)="signedEsFileInput.click()" [class.has-file]="!!signedEsScreeningFile">
                      <input type="file" #signedEsFileInput hidden (change)="onSignedEsFileSelected($event)" accept="application/pdf">
                      <mat-icon>{{ signedEsScreeningFile ? 'task' : 'cloud_upload' }}</mat-icon>
                      <div class="file-text">{{ signedEsScreeningFile ? signedEsScreeningFile.name : 'Click to Browse Signed ES PDF' }}</div>
                   </div>
                </div>
             </div>
             
             <!-- NEW: Approval Remarks Section -->
             <div class="step-meta" style="margin-top: 14px;">
                <mat-icon>mode_comment</mat-icon>
                <span>Final Approval Remarks (Optional)</span>
             </div>
             <textarea class="remarks-area" style="min-height: 56px; height: 56px;" placeholder="Add final observations or committee notes..." [ngModel]="dicApprovalRemarks()" (ngModelChange)="dicApprovalRemarks.set($event)"></textarea>

             <div class="wizard-actions">
                <button mat-button (click)="dicDecisionProcess.set(null)">BACK</button>
                <button mat-flat-button color="primary" [disabled]="!signedDicFile || !signedEsScreeningFile" (click)="submitDicApproval()">COMPLETE APPROVAL</button>
             </div>
          </div>

          <!-- Defer Path: Remarks Collection -->
          <div class="wizard-body remarks-step" *ngIf="dicDecisionProcess() === 'DEFER'">
             <div class="step-meta">
                <mat-icon>report_problem</mat-icon>
                <span>Provide Justification for Deferral</span>
             </div>
             <textarea class="remarks-area" placeholder="Enter findings or missing requirements..." [ngModel]="dicDeferRemarks()" (ngModelChange)="dicDeferRemarks.set($event)"></textarea>
             <div class="wizard-actions">
                <button mat-button (click)="dicDecisionProcess.set(null)">BACK</button>
                <button mat-flat-button color="warn" [disabled]="!dicDeferRemarks().trim()" (click)="submitDicDeferral()">DEFER INSPECTION</button>
             </div>
          </div>
        </div>
      </div>

      <!-- Premium Summary Card (NEW) -->
      <div class="premium-summary-card">
        <div class="card-p-header">
           <div class="top-row">
              <div class="app-label">APPLICATION</div>
              <div class="app-no">#{{app.applicationNumber?.replace('APP-', '')}}</div>
           </div>
           
           <div class="sub-header-row">
              <div class="implement-highlight">
                 <mat-icon>auto_awesome_green</mat-icon>
                 <span>machine / implement: <b>{{app.implementName}}</b></span>
              </div>

              <div class="uid-row">
                 <span class="l">UNIQUE machine / implement ID:</span>
                 <span class="v">{{app.uniqueImplementId || 'PENDING'}}</span>
              </div>
           </div>

           <div class="p-status-row">
              <div class="p-tag black" *ngIf="app.trackerImei && app.trackerImei !== 'PENDING'">
                <mat-icon>link</mat-icon> TRACKER ATTACHED
              </div>
              <div class="p-tag green" *ngIf="hasQicPassed()">
                <mat-icon>verified</mat-icon> QIC PASSED
              </div>
              <button mat-button class="p-tag blue" *ngIf="app.trackerImei && app.trackerImei !== 'PENDING'" (click)="onViewMap(app)" [disabled]="isOpeningMap()">
                <mat-icon>map</mat-icon> Locate Super Seeder Location
              </button>
           </div>
        </div>

        <div class="card-p-divider"></div>

        <div class="card-p-body">
           <div class="p-info-main">
              <div class="p-item-group">
                 <div class="p-icon-box"><mat-icon>person</mat-icon></div>
                 <div class="p-text-box">
                    <label>FARMER NAME / FATHER NAME</label>
                    
                    <!-- Farmer Name Value -->
                    <div class="p-val-group" *ngIf="editingField() !== 'farmerName'">
                       <h3>{{app.farmerName}}</h3>
                       <button mat-icon-button class="inline-edit-btn" *ngIf="hasEditFeature()" (click)="startEdit('farmerName', app.farmerName)">
                          <mat-icon>edit</mat-icon>
                       </button>
                    </div>
                    <div class="p-edit-box" *ngIf="editingField() === 'farmerName'">
                       <div class="edit-input-wrapper">
                          <mat-progress-bar mode="indeterminate" *ngIf="isUpdatingField()" class="mini-progress-bar"></mat-progress-bar>
                          <input type="text" [(ngModel)]="editModel.farmerName" class="premium-input-small" [disabled]="isUpdatingField()">
                       </div>
                       <div class="p-edit-btns">
                          <button mat-icon-button color="primary" (click)="saveEdit('farmerName')" [disabled]="isUpdatingField()">
                             <mat-icon *ngIf="!isUpdatingField()">check</mat-icon>
                             <mat-spinner diameter="18" color="primary" *ngIf="isUpdatingField()"></mat-spinner>
                          </button>
                          <button mat-icon-button color="warn" (click)="cancelEdit()" [disabled]="isUpdatingField()">
                             <mat-icon>close</mat-icon>
                          </button>
                       </div>
                    </div>

                    <!-- Father Name Value -->
                    <div class="p-val-group" *ngIf="editingField() !== 'fatherName'">
                       <p>S/O {{app.fatherName}}</p>
                       <button mat-icon-button class="inline-edit-btn" *ngIf="hasEditFeature()" (click)="startEdit('fatherName', app.fatherName)">
                          <mat-icon>edit</mat-icon>
                       </button>
                    </div>
                    <div class="p-edit-box" *ngIf="editingField() === 'fatherName'">
                       <div class="edit-input-wrapper">
                          <mat-progress-bar mode="indeterminate" *ngIf="isUpdatingField()" class="mini-progress-bar"></mat-progress-bar>
                          <input type="text" [(ngModel)]="editModel.fatherName" class="premium-input-small" [disabled]="isUpdatingField()">
                       </div>
                       <div class="p-edit-btns">
                          <button mat-icon-button color="primary" (click)="saveEdit('fatherName')" [disabled]="isUpdatingField()">
                             <mat-icon *ngIf="!isUpdatingField()">check</mat-icon>
                             <mat-spinner diameter="18" color="primary" *ngIf="isUpdatingField()"></mat-spinner>
                          </button>
                          <button mat-icon-button color="warn" (click)="cancelEdit()" [disabled]="isUpdatingField()">
                             <mat-icon>close</mat-icon>
                          </button>
                       </div>
                    </div>
                 </div>
              </div>

              <div class="p-item-group">
                 <div class="p-icon-box small"><mat-icon>badge</mat-icon></div>
                 <div class="p-text-box">
                    <label>CNIC NUMBER</label>
                    <div class="p-val-group" *ngIf="editingField() !== 'cnic'">
                       <h3 class="mono">{{app.cnic}}</h3>
                       <button mat-icon-button class="inline-edit-btn" *ngIf="hasEditFeature()" (click)="startEdit('cnic', app.cnic)">
                          <mat-icon>edit</mat-icon>
                       </button>
                    </div>
                    <div class="p-edit-box" *ngIf="editingField() === 'cnic'">
                       <div class="edit-input-wrapper">
                          <mat-progress-bar mode="indeterminate" *ngIf="isUpdatingField()" class="mini-progress-bar"></mat-progress-bar>
                          <input type="text" [(ngModel)]="editModel.cnic" class="premium-input-small" [disabled]="isUpdatingField()">
                       </div>
                       <div class="p-edit-btns">
                          <button mat-icon-button color="primary" (click)="saveEdit('cnic')" [disabled]="isUpdatingField()">
                             <mat-icon *ngIf="!isUpdatingField()">check</mat-icon>
                             <mat-spinner diameter="18" color="primary" *ngIf="isUpdatingField()"></mat-spinner>
                          </button>
                          <button mat-icon-button color="warn" (click)="cancelEdit()" [disabled]="isUpdatingField()">
                             <mat-icon>close</mat-icon>
                          </button>
                       </div>
                    </div>
                 </div>
              </div>

              <div class="p-item-group">
                 <div class="p-icon-box small"><mat-icon>phone</mat-icon></div>
                 <div class="p-text-box">
                    <label>CONTACT NUMBER</label>
                    <div class="p-val-group" *ngIf="editingField() !== 'contactNumber'">
                       <h3>{{app.contactNumber}}</h3>
                       <button mat-icon-button class="inline-edit-btn" *ngIf="hasEditFeature()" (click)="startEdit('contactNumber', app.contactNumber)">
                          <mat-icon>edit</mat-icon>
                       </button>
                    </div>
                    <div class="p-edit-box" *ngIf="editingField() === 'contactNumber'">
                       <div class="edit-input-wrapper">
                          <mat-progress-bar mode="indeterminate" *ngIf="isUpdatingField()" class="mini-progress-bar"></mat-progress-bar>
                          <input type="text" [(ngModel)]="editModel.contactNumber" class="premium-input-small" [disabled]="isUpdatingField()">
                       </div>
                       <div class="p-edit-btns">
                          <button mat-icon-button color="primary" (click)="saveEdit('contactNumber')" [disabled]="isUpdatingField()">
                             <mat-icon *ngIf="!isUpdatingField()">check</mat-icon>
                             <mat-spinner diameter="18" color="primary" *ngIf="isUpdatingField()"></mat-spinner>
                          </button>
                          <button mat-icon-button color="warn" (click)="cancelEdit()" [disabled]="isUpdatingField()">
                             <mat-icon>close</mat-icon>
                          </button>
                       </div>
                    </div>
                 </div>
              </div>

              <div class="p-item-group" *ngIf="app.allotmentCategory && (app.status === 'BALLOTED' || app.status === 'ALLOTED')">
                 <div class="p-icon-box small"><mat-icon>how_to_vote</mat-icon></div>
                 <div class="p-text-box">
                    <label>REMARKS</label>
                    <div class="p-val-group ballot-remarks-display">
                      <span class="ballot-remark-chip winner" *ngIf="isBallotWinnerCategory(app.allotmentCategory)">
                        <mat-icon>emoji_events</mat-icon>
                        <span>Winner — {{ app.allotmentCategory }}</span>
                      </span>
                      <span class="ballot-remark-chip waiting" *ngIf="!isBallotWinnerCategory(app.allotmentCategory)">
                        <mat-icon>hourglass_empty</mat-icon>
                        <span>Waiting — {{ app.allotmentCategory }}</span>
                      </span>
                    </div>
                 </div>
              </div>

              <div class="p-item-group" *ngIf="app.address">
                 <div class="p-icon-box small"><mat-icon>home</mat-icon></div>
                 <div class="p-text-box">
                    <label>FARMER ADDRESS</label>
                    <div class="p-val-group" *ngIf="editingField() !== 'address'">
                       <h3>{{app.address}}</h3>
                       <button mat-icon-button class="inline-edit-btn" *ngIf="hasEditFeature()" (click)="startEdit('address', app.address)">
                          <mat-icon>edit</mat-icon>
                       </button>
                    </div>
                    <div class="p-edit-box" *ngIf="editingField() === 'address'">
                       <div class="edit-input-wrapper">
                          <mat-progress-bar mode="indeterminate" *ngIf="isUpdatingField()" class="mini-progress-bar"></mat-progress-bar>
                          <input type="text" [(ngModel)]="editModel.address" class="premium-input-small" [disabled]="isUpdatingField()">
                       </div>
                       <div class="p-edit-btns">
                          <button mat-icon-button color="primary" (click)="saveEdit('address')" [disabled]="isUpdatingField()">
                             <mat-icon *ngIf="!isUpdatingField()">check</mat-icon>
                             <mat-spinner diameter="18" color="primary" *ngIf="isUpdatingField()"></mat-spinner>
                          </button>
                          <button mat-icon-button color="warn" (click)="cancelEdit()" [disabled]="isUpdatingField()">
                             <mat-icon>close</mat-icon>
                          </button>
                       </div>
                    </div>
                 </div>
              </div>

              <div class="p-item-group" *ngIf="app.trackerId || app.trackerImei">
                 <div class="p-icon-box small blue"><mat-icon>satellite_alt</mat-icon></div>
                 <div class="p-text-box">
                    <label>TRACKER ID</label>
                    <h3>{{app.trackerId || app.trackerImei}}</h3>
                 </div>
              </div>

              <!-- Manufacturing Firm Section -->
              <div class="p-item-group" *ngIf="app.bookedByFirmName">
                 <div class="p-icon-box small purple"><mat-icon>factory</mat-icon></div>
                 <div class="p-text-box">
                    <label>MANUFACTURING FIRM</label>
                    <h3>{{app.bookedByFirmName}}</h3>
                 </div>
              </div>

              <!-- Farmer Identification Section -->
              <div class="p-item-group">
                 <div class="p-icon-box small" [class.success]="app.farmerCnicFront"><mat-icon>assignment_ind</mat-icon></div>
                 <div class="p-text-box">
                   <label>FARMER CNIC DOCUMENTS</label>
                  <div class="p-val-group" *ngIf="!hasFarmerCnicDocs(app)">
                       <button mat-flat-button class="dic-start-btn" style="margin-top: 4px; min-width: 170px;" (click)="openCnicWizard()">
                           <mat-icon>add_a_photo</mat-icon> Attach Farmer CNIC
                       </button>
                   </div>
                  <div class="p-val-group" *ngIf="hasFarmerCnicDocs(app)">
                       <div class="cnic-download-actions">
                           <button mat-stroked-button class="mini-tag blue" (click)="downloadCnic(app.farmerCnicFront)">
                               <mat-icon>download</mat-icon> CNIC FRONT
                           </button>
                           <button mat-stroked-button class="mini-tag blue" (click)="downloadCnic(app.farmerCnicBack)">
                               <mat-icon>download</mat-icon> CNIC BACK
                           </button>
                           <button mat-icon-button class="inline-edit-btn" (click)="openCnicWizard()" style="opacity: 1;" matTooltip="Update Documents">
                               <mat-icon>refresh</mat-icon>
                           </button>
                       </div>
                   </div>
                 </div>
              </div>
           </div>

           <div class="p-info-qr" *ngIf="qrCodeDataUrl()">
              <div class="qr-wrapper-premium">
                 <img [src]="qrCodeDataUrl()" alt="Secure ID">
                 <div class="qr-label-premium">SECURE ID</div>
              </div>
           </div>
        </div>
      </div>

      <!-- Detailed Info Grid -->
      <div class="details-grid">
        <!-- Left Column: Applicant & Location -->
        <div class="grid-col main-info">
          <mat-card class="info-card geography">
            <div class="card-header">
              <mat-icon>map</mat-icon>
              <h3>Geographic Allocation</h3>
            </div>
            <div class="info-body">
              <div class="data-grid-small">
                <div class="data-item">
                  <label>Division</label>
                  <div class="val">{{ app.divisionName || 'N/A' }}</div>
                </div>
                <div class="data-item">
                  <label>Farmer District</label>
                  <div class="val">{{ app.districtName || 'N/A' }}</div>
                </div>
                <div class="data-item">
                  <label>Tehsil</label>
                  <div class="val">{{ app.markazName || 'N/A' }}</div>
                </div>
              </div>
            </div>
          </mat-card>

          <!-- Booking Action Card (FIRM ONLY) -->
          <mat-card class="info-card action-card booking-action" *ngIf="app.status === 'ALLOTED'">
            <div class="card-header">
              <mat-icon>bookmark_added</mat-icon>
              <h3>Initialize Booking</h3>
            </div>
            <div class="info-body">
              <p class="instr">Secure this application by providing deposit (CDR) details for procurement.</p>
              
              <div class="action-form">
                <div class="form-group" *ngIf="isAdminUser()">
                  <label>Select Firm <span style="color: #ef4444">*</span></label>
                  <select [(ngModel)]="bookingModel.bookedByFirmId" class="premium-input">
                    <option [ngValue]="null" disabled selected>-- Select a Firm --</option>
                    <option *ngFor="let firm of firms()" [value]="firm.id">{{ firm.name }}</option>
                  </select>
                </div>
                <div class="form-group">
                  <label>CDR Number <span style="color: #ef4444">*</span></label>
                  <input type="text" [(ngModel)]="bookingModel.cdrNo" class="premium-input" placeholder="E.g. 0543219">
                </div>
                <div class="form-group">
                  <label>CDR Bank Name <span style="color: #ef4444">*</span></label>
                  <input type="text" [(ngModel)]="bookingModel.cdrBankName" class="premium-input" placeholder="E.g. Bank of Punjab">
                </div>
                <div class="form-group">
                  <label>CDR Amount (Rs.)</label>
                  <input type="number" [(ngModel)]="bookingModel.cdrAmount" class="premium-input">
                </div>
                <div class="form-group">
                  <label>CDR Date <span style="color: #ef4444">*</span></label>
                  <input type="date" [(ngModel)]="bookingModel.cdrDate" class="premium-input">
                </div>
                <div class="form-group">
                  <label>Booking Date <span style="color: #ef4444">*</span></label>
                  <input type="date" [(ngModel)]="bookingModel.bookingDate" class="premium-input">
                </div>
                <div class="form-group">
                  <label>Booking Receipt Number <span style="color: #ef4444">*</span></label>
                  <input type="number" [(ngModel)]="bookingModel.bookingReceiptNumber" class="premium-input" placeholder="Enter Receipt No.">
                </div>

                <div class="form-group">
                   <label>Deposit Slip / CDR Copy</label>
                   <app-file-upload 
                    (fileSelected)="onFileSelected($event)" 
                    [progress]="uploadProgress()" 
                    [isUploading]="isUploadingFile()">
                   </app-file-upload>
                </div>
                
                <button mat-flat-button class="execute-btn booking-btn" (click)="onExecuteBooking()" [disabled]="isProcessingBooking() || !bookingModel.cdrNo || !bookingModel.cdrBankName || !bookingModel.cdrDate || !bookingModel.bookingDate || !bookingModel.bookingReceiptNumber || (isAdminUser() && !bookingModel.bookedByFirmId)">
                  <mat-icon *ngIf="!isProcessingBooking()">verified_user</mat-icon>
                  <span *ngIf="!isProcessingBooking()">Confirm & Secure Booking</span>
                  <span *ngIf="isProcessingBooking()">Processing Booking...</span>
                </button>
              </div>
            </div>
          </mat-card>

          <!-- Booking Details Card (Success State) -->
          <mat-card class="info-card certificate-card booking-cert" *ngIf="hasBookingSecured()">
            <div class="card-header">
              <mat-icon>fact_check</mat-icon>
              <h3>Booking Confirmed</h3>
            </div>
            <div class="info-body">
              <div class="certificate-box booking-box">
                <div class="cert-header">
                   <div class="govt-label">SECURED VIA PUNJAB CLEAN AIR</div>
                   <div class="cert-title">BOOKING CONFIRMATION</div>
                </div>
                <div class="cert-data">
                  <div class="c-item">
                    <span class="c-label">BOOKED STATUS:</span>
                    <span class="c-val highlight">SECURED</span>
                  </div>
                  <div class="c-item">
                    <span class="c-label">FIRM ASSOCIATION:</span>
                    <span class="c-val">{{app.bookedByFirmName || 'Authorized Firm'}}</span>
                  </div>
                  <div class="c-item">
                    <span class="c-label">machine / implement:</span>
                    <span class="c-val">{{app.implementName}}</span>
                  </div>
                </div>
                
                <button mat-flat-button class="execute-btn" style="width: 100%;" disabled>
                  <mat-icon>check_circle</mat-icon> Booking Active
                </button>
              </div>
            </div>
          </mat-card>

          <!-- QR Verification Card -->
          <mat-card class="info-card qr-card" *ngIf="hasBookingSecured()">
            <div class="card-header">
              <mat-icon>qr_code_2</mat-icon>
              <h3>Digital Verification QR</h3>
            </div>
            <div class="info-body">
              <div class="qr-content-wrapper">
                <div class="qr-image-box">
                  <img [src]="qrCodeDataUrl()" *ngIf="qrCodeDataUrl()" alt="Verification QR">
                  <div class="qr-placeholder" *ngIf="!qrCodeDataUrl()">
                    <mat-icon>qr_code_scanner</mat-icon>
                  </div>
                </div>
                <div class="qr-meta">
                   <div class="unique-id-badge">
                      <label>Unique machine / implement ID</label>
                      <div class="id-val">{{app.uniqueImplementId || 'N/A (Pending)'}}</div>
                   </div>
                   <p class="qr-instr">The unique machine / implement ID Plate and tracker with QR code have been installed on each machine / implement. This QR code contains authenticated application data for field verification via Punjab Clean Air mobile apps.</p>
                   <button mat-stroked-button class="print-qr-btn" (click)="printQRLabel()">
                     <mat-icon>print</mat-icon> Print QR Label
                   </button>
                </div>
              </div>
            </div>
          </mat-card>
          <!-- Subsidy Release Action Card -->
          <mat-card class="info-card action-card subsidy-action" *ngIf="app.status === 'SUBSIDY_REQUESTED' && hasReleaseSubsidyFeature()">
            <div class="card-header">
              <mat-icon>payments</mat-icon>
              <h3>Release Farmer Share</h3>
            </div>
            <div class="info-body">
              <p class="instr">Finalize the financial lifecycle by marking the subsidy as released and paid to the firm/farmer.</p>
              
              <div class="action-form">
                <div class="form-group">
                  <label>Payment Proof / Attachment (Optional)</label>
                  <div class="proof-upload-zone" [class.has-file]="subsidyProofFile()" (click)="!subsidyProofFile() && proofInput.click()">
                    <input type="file" #proofInput (change)="onSubsidyProofSelected($event)" style="display: none;" accept=".pdf,image/*">
                    
                    <div class="upload-placeholder" *ngIf="!subsidyProofFile()">
                      <mat-icon>cloud_upload</mat-icon>
                      <span>Click to upload payment receipt/proof</span>
                    </div>

                    <div class="file-preview" *ngIf="subsidyProofFile()">
                      <mat-icon>description</mat-icon>
                      <div class="f-info">
                        <span class="fname">{{subsidyProofFile()?.name}}</span>
                        <span class="fsize">{{(subsidyProofFile()?.size || 0) / 1024 | number:'1.0-2'}} KB</span>
                      </div>
                      <button mat-icon-button (click)="removeSubsidyProof($event)" color="warn" matTooltip="Remove File">
                        <mat-icon>cancel</mat-icon>
                      </button>
                    </div>
                  </div>
                </div>
                
                <button mat-flat-button class="execute-btn" style="background: #0f172a !important;" (click)="onExecuteSubsidyRelease()" [disabled]="isProcessingSubsidy()">
                  <mat-icon *ngIf="!isProcessingSubsidy()">check_circle</mat-icon>
                  <span *ngIf="!isProcessingSubsidy()">Mark as Farmer Share Released</span>
                  <span *ngIf="isProcessingSubsidy()">Processing & Uploading...</span>
                </button>
              </div>
            </div>
          </mat-card>
        </div>

        <!-- Right Column: Machinery & Technical -->
        <div class="grid-col side-info">
          <mat-card class="info-card equipment">
            <div class="card-header">
              <mat-icon>agriculture</mat-icon>
              <h3>Equipment & Financials</h3>
            </div>
            <div class="info-body">
              <div class="equipment-box">
                <mat-icon>settings_suggest</mat-icon>
                <div class="eq-details">
                  <div class="eq-name">{{app.implementName}}</div>
                  <div class="eq-meta">Project: {{app.projectTypeName}}</div>
                </div>
              </div>

              <!-- Pricing Breakdown -->
              <div class="pricing-breakdown">
                <div class="price-header">Financial Distribution</div>
                <div class="price-slots">
                  <div class="price-item total">
                    <span class="p-label">Total Cost</span>
                    <span class="p-val">Rs. {{app.totalCostPrice | number}}</span>
                  </div>
                  <div class="price-divider"></div>
                  <div class="price-row">
                    <div class="price-sub-item">
                       <span class="p-label">Govt. Share ({{app.subsidyPercentage}}%)</span>
                       <span class="p-val gov">- Rs. {{app.governmentShare | number}}</span>
                    </div>
                    <div class="price-sub-item">
                       <span class="p-label">Farmer Payable</span>
                       <span class="p-val farmer">Rs. {{app.farmerShare | number}}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div class="tech-specs">
                <div class="tech-tag">
                  <mat-icon>speed</mat-icon>
                  <span>{{app.tractorHP}} HP</span>
                </div>
                <div class="tech-tag">
                  <mat-icon>model_training</mat-icon>
                  <span>{{app.tractorModel}}</span>
                </div>
                <div class="tech-tag">
                  <mat-icon>landscape</mat-icon>
                  <span>{{app.landArea}} {{app.landUnit}}</span>
                </div>
              </div>
            </div>
          </mat-card>

          <!-- Ballot Action Card -->
          <mat-card class="info-card action-card" *ngIf="app.status === 'ELIGIBLE' || app.status === 'ACCEPTED'">
            <div class="card-header">
              <mat-icon>auto_awesome_motion</mat-icon>
              <h3>Ballot Farmer (Selected)</h3>
            </div>
            <div class="info-body">
              <p class="instr">Mark this farmer as selected through the balloting process.</p>
              <button mat-flat-button class="execute-btn" (click)="openBallotWizard()">
                <mat-icon>how_to_vote</mat-icon>
                <span>Ballot This Farmer</span>
              </button>
            </div>
          </mat-card>

          <!-- Allotment Action Card -->
          <mat-card class="info-card action-card" *ngIf="app.status === 'BALLOTED'">
            <div class="card-header">
              <mat-icon>assignment_turned_in</mat-icon>
              <h3>Process Allotment</h3>
            </div>
            <div class="info-body">
              <p class="instr">Fill in allotment details to generate the official allotment letter and proceed with booking.</p>
              <p class="instr instr-warn" *ngIf="!allowWaitingListAllotment && app.allotmentCategory && !isBallotWinnerCategory(app.allotmentCategory)">
                Allotment letters can only be generated for farmers on the Winner list. This application is on the waiting list ({{ app.allotmentCategory }}).
              </p>
              <div class="action-form">
                <div class="form-group" *ngIf="app.allotmentCategory">
                  <label>Remarks (ballot outcome)</label>
                  <div class="readonly-field">{{ app.allotmentCategory }}</div>
                </div>
                <div class="form-group">
                  <label>Allotment Number</label>
                  <input type="text" [(ngModel)]="allotmentModel.number" class="premium-input" placeholder="Enter Allotment No.">
                </div>
                <div class="form-group">
                  <label>Allotment Date</label>
                  <input type="date" [(ngModel)]="allotmentModel.date" class="premium-input">
                </div>
                
                <button mat-flat-button class="execute-btn" (click)="onExecuteAllotment()" [disabled]="isProcessingAllotment() || !allotmentModel.number || !allotmentModel.date || (!allowWaitingListAllotment && !isBallotWinnerCategory(app.allotmentCategory))">
                  <mat-icon *ngIf="!isProcessingAllotment()">document_scanner</mat-icon>
                  <span *ngIf="!isProcessingAllotment()">Confirm & Allot</span>
                  <span *ngIf="isProcessingAllotment()">Generating Allotment Letter...</span>
                </button>
              </div>
            </div>
          </mat-card>

          <!-- Allotment Details Card -->
          <mat-card class="info-card certificate-card" *ngIf="app.status === 'ALLOTED' || app.allotmentNumber">
            <div class="card-header">
              <mat-icon>description</mat-icon>
              <h3>Official Allotment</h3>
            </div>
            <div class="info-body">
              <div class="certificate-box">
                <div class="cert-header">
                   <div class="govt-label">GOVERNMENT OF PUNJAB</div>
                   <div class="cert-title">ALLOTMENT LETTER</div>
                </div>
                <div class="cert-data">
                  <div class="c-item">
                    <span class="c-label">ALLOTMENT NO:</span>
                    <span class="c-val highlight">{{app.allotmentNumber}}</span>
                  </div>
                  <div class="c-item">
                    <span class="c-label">REMARKS:</span>
                    <span class="c-val">{{ isBallotWinnerCategory(app.allotmentCategory) ? 'Winner' : 'Waiting' }} — {{app.allotmentCategory}} · Position #{{app.allotmentQuotaNumber}}</span>
                  </div>
                  <div class="c-item">
                    <span class="c-label">ISSUED ON:</span>
                    <span class="c-val">{{app.allotmentDate | date:'mediumDate'}}</span>
                  </div>
                </div>
                <button mat-stroked-button class="print-cert-btn" type="button"
                        (click)="downloadAllotmentLetter()"
                        [disabled]="isDownloadingAllotmentLetter()">
                  <mat-spinner *ngIf="isDownloadingAllotmentLetter()" diameter="22" class="print-cert-spinner"></mat-spinner>
                  <mat-icon *ngIf="!isDownloadingAllotmentLetter()">download</mat-icon>
                  <span>{{ isDownloadingAllotmentLetter() ? 'Preparing PDF…' : 'Download Allotment Letter (PDF)' }}</span>
                </button>
              </div>
            </div>
          </mat-card>
        </div>
      </div>

      <!-- Application History Redesigned UI -->
      <mat-card class="info-card history-card full-width">
        <div class="card-header audit-header">
          <div class="header-left">
            <mat-icon>analytics</mat-icon>
            <div class="h-text">
              <h3>Detailed Application Audit Trail</h3>
              <span>Tracing every administrative touchpoint and state transition</span>
            </div>
          </div>
          <div class="header-right">
            <span class="entry-count">{{app.history?.length || 0}} Entries Found</span>
          </div>
        </div>
        
        <div class="info-body timeline-container">
          <div class="timeline-v-line"></div>
          
          <div class="timeline-event" *ngFor="let item of app.history; let last = last" [class.latest]="last">
            <div class="timeline-dot" [class.active]="last">
              <mat-icon>{{ getStatusIcon(item.status) }}</mat-icon>
            </div>
            
            <div class="event-card">
              <div class="card-top">
                <div class="action-info">
                   <div class="action-status">{{ item.action?.replace('_', ' ') }}</div>
                   <div class="action-time">
                      <mat-icon>schedule</mat-icon>
                      {{item.timestamp | date:'shortTime'}} • {{item.timestamp | date:'mediumDate'}}
                   </div>
                </div>
                <div class="performed-by" *ngIf="item.performedBy">
                   <div class="user-avatar">
                      <mat-icon>person_outline</mat-icon>
                   </div>
                   <div class="user-meta">
                      <label>PERFORMED BY</label>
                      <span class="p-name">{{item.performedByFullName || item.performedBy}}</span>
                      <a [href]="'tel:' + item.performedByPhone" class="p-phone" *ngIf="item.performedByPhone && item.performedByPhone !== 'N/A'">
                        <mat-icon>call</mat-icon> {{item.performedByPhone}}
                      </a>
                   </div>
                </div>
              </div>
              
              <div class="card-details">
                <div class="status-indicator" [class]="item.status.toLowerCase()">
                  <div class="indicator-dot"></div>
                  <span>System Status: <b>{{ item.status?.replace('_', ' ') }}</b></span>
                </div>
                
                <div class="remarks-box" *ngIf="item.remarks">
                  <mat-icon>chat_bubble_outline</mat-icon>
                  <p>{{item.remarks}}</p>
                </div>

                <!-- Download Attachment Button (Redesigned for context) -->
                <div class="attachment-action" *ngIf="getHistoryAttachmentPath(item) || (item.action === 'SUBSIDY_RELEASED' && app.subsidyReleaseProofPath)">
                  <button mat-flat-button class="download-sign-btn" (click)="downloadAttachment(getHistoryAttachmentPath(item) || app.subsidyReleaseProofPath!)">
                    <mat-icon>file_download</mat-icon> 
                    <span>{{ item.action === 'Application Booking' ? 'Download CDR / Deposit Slip' : (item.action === 'DIC_START' ? 'Click Here to Download DIC Performa' : (item.action === 'ES_SCREENING_GEN' ? 'Download ES Screening Document' : (item.action === 'ES_SCREENING_SIGNED' ? 'Download Signed ES Screening' : (item.action === 'QIC_BILL_GENERATED' ? 'Click Here to Download' : (item.action === 'SUBSIDY_RELEASED' ? 'Download Subsidy Release Proof' : 'Download Signed Report'))))) }}</span>
                  </button>
                </div>
                
                <div class="default-desc" *ngIf="!item.remarks">
                  {{ item.status === 'BALLOTED' ? 'Successfully selected in computerized balloting.' : 
                     item.status === 'ALLOTED' ? 'Official Punjab Government Allotment Letter Issued.' :
                     'Administrative Approved.' }}
                </div>
              </div>
            </div>
          </div>

          <!-- Fallback if no history -->
          <div class="timeline-event latest" *ngIf="!app.history || app.history.length === 0">
             <div class="timeline-dot active">
                <mat-icon>file_open</mat-icon>
             </div>
             <div class="event-card">
                <div class="card-top">
                   <div class="action-info">
                      <div class="action-status">Application Submission</div>
                      <div class="action-time">
                         <mat-icon>schedule</mat-icon>
                         {{app.createdAt | date:'shortTime'}} • {{app.createdAt | date:'mediumDate'}}
                      </div>
                   </div>
                </div>
                <div class="card-details">
                   <p>Application successfully received and registered in the system dossier.</p>
                </div>
             </div>
          </div>
        </div>
      </mat-card>

      <!-- Ballot Farmer Wizard -->
      <div class="loading-overlay decision-wizard" *ngIf="isBallotWizardActive()">
        <div class="selection-card">
          <div class="wizard-header">
            <mat-icon class="dic-icon">how_to_vote</mat-icon>
            <h3>Ballot Farmer Selection</h3>
            <p>Select category and date to ballot this farmer application</p>
          </div>

          <div class="action-form" style="padding: 20px 0;">
            <div class="form-group">
              <label>Balloting Date</label>
              <input type="date" [(ngModel)]="ballotModel.date" class="premium-input">
            </div>
            <div class="form-group">
              <label>Balloting Category</label>
              <select [(ngModel)]="ballotModel.categoryType" class="premium-input">
                <option value="Winner">Winner</option>
                <option value="Waiting">Waiting</option>
              </select>
            </div>
            <div class="form-group">
              <label>Category Number (1 - 1000)</label>
              <input type="number" [(ngModel)]="ballotModel.categoryNumber" min="1" max="1000" class="premium-input" placeholder="E.g. 1">
            </div>
          </div>

          <div class="wizard-actions">
            <button mat-button class="cancel-wizard" (click)="closeBallotWizard()" [disabled]="isProcessingBallot()">Cancel</button>
            <button mat-flat-button color="primary" class="premium-action-btn"
                    [disabled]="isProcessingBallot()"
                    (click)="submitBallot()">
              <mat-icon *ngIf="!isProcessingBallot()">how_to_vote</mat-icon>
              <span *ngIf="!isProcessingBallot()">CONFIRM BALLOT</span>
              <span *ngIf="isProcessingBallot()">PROCESSING...</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Farmer CNIC Attachment Wizard -->
      <div class="loading-overlay decision-wizard" *ngIf="isCnicWizardActive()">
        <div class="selection-card">
          <div class="wizard-header">
            <mat-icon class="dic-icon">assignment_ind</mat-icon>
            <h3>Attach Farmer Identification</h3>
            <p>Upload Front and Back sides of the farmer's CNIC (Image or PDF)</p>
          </div>

          <div class="upload-step">
            <div class="step-meta"><mat-icon>badge</mat-icon> <span>CNIC FRONT SIDE</span></div>
            <app-file-upload 
                (fileSelected)="onCnicFrontSelected($event)" 
                [progress]="cnicFrontProgress()" 
                [isUploading]="isUploadingCnic()"
                style="margin-bottom: 24px; display: block;">
            </app-file-upload>

            <div class="step-meta" style="margin-top: 16px;"><mat-icon>badge</mat-icon> <span>CNIC BACK SIDE</span></div>
            <app-file-upload 
                (fileSelected)="onCnicBackSelected($event)" 
                [progress]="cnicBackProgress()" 
                [isUploading]="isUploadingCnic()">
            </app-file-upload>
          </div>

          <div class="wizard-actions">
            <button mat-button class="cancel-wizard" (click)="closeCnicWizard()" [disabled]="isUploadingCnic()">Cancel</button>
            <button mat-flat-button color="primary" 
                    [disabled]="!cnicFrontFile || !cnicBackFile || isUploadingCnic()"
                    (click)="submitCnicDocs()"
                    class="premium-action-btn">
              <mat-icon *ngIf="!isUploadingCnic()">cloud_upload</mat-icon>
              <span *ngIf="!isUploadingCnic()">UPLOAD & ATTACH</span>
              <span *ngIf="isUploadingCnic()">UPLOADING...</span>
            </button>
          </div>
        </div>
      </div>
      </ng-container>
    </div>
  `,
  styles: [`
    .page-container { padding: 40px; background: #fdfbf7; min-height: 100vh; }

    /* Header */
    .detail-header {
      display: flex; justify-content: space-between; align-items: center; margin-bottom: 40px;
      padding: 24px 32px; background: rgba(255, 255, 255, 0.8); backdrop-filter: blur(10px);
      border-radius: 24px; border: 1px solid rgba(255, 255, 255, 0.5); box-shadow: 0 10px 30px rgba(0,0,0,0.02);

      .back-nav { display: flex; align-items: center; gap: 24px; }
      .back-btn { background: white; box-shadow: 0 4px 12px rgba(0,0,0,0.05); border: none; color: #0f172a; }
      .title-label {
        .badge { font-size: 10px; font-weight: 800; color: #3b82f6; text-transform: uppercase; letter-spacing: 1.5px; margin-bottom: 4px; display: block; }
        h1 { margin: 0; font-size: 32px; font-weight: 900; color: #0f172a; letter-spacing: -1px; }
      }
    }
    .header-actions { display: flex; gap: 12px; }
    .action-btn {
      height: 48px; border-radius: 14px; font-weight: 800; padding: 0 24px;
      transition: all 0.3s ease;

      ::ng-deep .mdc-button__label {
        display: flex !important;
        align-items: center !important;
        gap: 10px !important;
      }

      mat-icon { font-size: 20px; width: 20px; height: 20px; margin: 0 !important; }
      &.primary { background: #3b82f6 !important; color: white !important; box-shadow: 0 10px 20px rgba(59, 130, 246, 0.2); }
    }

    /* Stepper */
    .phase-stepper-card {
      background: var(--card-bg); border-radius: 24px; padding: 32px; margin-bottom: 32px;
      border: 1px solid var(--border-color); box-shadow: 0 10px 30px rgba(0,0,0,0.02);
    }
    .stepper-content { display: flex; justify-content: space-between; position: relative; }
    .step {
      flex: 1; display: flex; flex-direction: column; align-items: center; position: relative; z-index: 1;
      
      .step-node { display: flex; flex-direction: column; align-items: center; gap: 12px; }
      .node-circle {
        width: 52px; height: 52px; border-radius: 16px; background: #f1f5f9; 
        color: #94a3b8; display: flex; align-items: center; justify-content: center;
        transition: all 0.4s ease; position: relative;
        mat-icon { font-size: 24px; width: 24px; height: 24px; }
      }
      .check-mark {
        position: absolute; top: -6px; right: -6px; width: 20px; height: 20px; 
        background: #10b981; color: white; border-radius: 50%; display: flex; align-items: center; justify-content: center;
        mat-icon { font-size: 14px; width: 14px; height: 14px; }
      }
      .node-label { text-align: center; }
      .step-name { display: block; font-size: 13px; font-weight: 800; color: #1e293b; }
      .step-status { font-size: 11px; font-weight: 600; color: #94a3b8; }

      &.active { .node-circle { background: #10b981; color: white; box-shadow: 0 10px 20px -5px rgba(16, 185, 129, 0.4); } .step-status { color: #10b981; } }
      &.completed { .node-circle { background: #ecfdf5; color: #10b981; } .step-status { color: #059669; } }
    }
    .step-connector {
      position: absolute; top: 26px; left: -50%; width: 100%; height: 2px;
      background: #f1f5f9; z-index: -1;
    }
    .step.completed + .step .step-connector, .step.active + .step .step-connector { background: #10b98130; }

    /* Grid Layout */
    .details-grid { display: grid; grid-template-columns: 1.5fr 1fr; gap: 32px; }
    .grid-col { display: flex; flex-direction: column; gap: 32px; }

    .info-card {
      border: 1px solid #f1f5f9; border-radius: 28px; padding: 32px; background: white;
      box-shadow: 0 4px 20px rgba(0,0,0,0.02); transition: all 0.3s ease;
      
      &:hover { box-shadow: 0 10px 40px rgba(0,0,0,0.04); transform: translateY(-4px); }

      .card-header {
        display: flex; align-items: center; gap: 16px; margin-bottom: 28px; padding-bottom: 20px; border-bottom: 1px solid #f8fafc;
        mat-icon { color: #3b82f6; background: #eff6ff; width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 20px; }
        h3 { margin: 0; font-size: 18px; font-weight: 800; color: #0f172a; }
      }
    }

    .data-row { display: flex; gap: 32px; margin-bottom: 20px; }
    .data-item {
      flex: 1;
      label { display: block; font-size: 11px; font-weight: 800; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px; }
      .val { font-size: 15px; font-weight: 700; color: #1e293b; }
      .font-mono { font-family: monospace; letter-spacing: 1px; }
    }

    .data-grid-small { display: grid; grid-template-columns: repeat(2, 1fr); gap: 20px; }

    .equipment-box {
      display: flex; align-items: center; gap: 16px; background: #f8fafc; padding: 16px; border-radius: 16px; margin-bottom: 24px;
      mat-icon { font-size: 32px; width: 32px; height: 32px; color: #cbd5e1; }
      .eq-name { font-size: 18px; font-weight: 900; color: #0f172a; }
      .eq-meta { font-size: 12px; color: #64748b; font-weight: 600; }
    }

    .pricing-breakdown {
      margin-bottom: 24px; padding: 20px; border-radius: 16px; background: #fdfbf7; border: 1.5px dashed #e2e8f0;
      .price-header { font-size: 10px; font-weight: 800; color: #94a3b8; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 16px; }
      .price-slots { display: flex; flex-direction: column; gap: 12px; }
      .price-item { display: flex; justify-content: space-between; align-items: center; }
      .p-label { font-size: 12px; font-weight: 700; color: #64748b; }
      .p-val { font-size: 16px; font-weight: 900; color: #1e293b; }
      .price-divider { height: 1px; background: #e2e8f0; margin: 4px 0; }
      .price-row { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
      .price-sub-item { display: flex; flex-direction: column; gap: 4px; }
      .gov { color: #10b981 !important; font-size: 14px; }
      .farmer { color: #4f46e5 !important; font-size: 14px; }
    }

    .tech-specs { display: flex; flex-wrap: wrap; gap: 12px; }
    .tech-tag {
      background: #f1f5f9; padding: 8px 16px; border-radius: 12px; display: flex; align-items: center; gap: 8px;
      mat-icon { font-size: 18px; width: 18px; height: 18px; color: #94a3b8; }
      span { font-size: 13px; font-weight: 800; color: #475569; }
    }
    
    .action-card { background: #f0fdf4 !important; border: 1px solid #bbf7d0 !important; }
    .instr { font-size: 13px; color: #166534; font-weight: 500; margin-bottom: 20px; }
    .instr-warn { color: #92400e; font-weight: 600; background: #fffbeb; padding: 12px 14px; border-radius: 12px; border: 1px solid #fcd34d; margin-bottom: 16px; line-height: 1.45; }
    .readonly-field { min-height: 44px; padding: 0 16px; border-radius: 12px; border: 1px solid #bbf7d0; background: #f8fafc; font-weight: 700; color: #1e293b; display: flex; align-items: center; }
    .ballot-remarks-display { margin-top: 4px; }
    .ballot-remark-chip {
      display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; border-radius: 12px; font-weight: 800; font-size: 14px;
      mat-icon { font-size: 20px; width: 20px; height: 20px; }
      &.winner { background: #ecfdf5; color: #047857; border: 1px solid #bbf7d0; mat-icon { color: #ca8a04; } }
      &.waiting { background: #fffbeb; color: #b45309; border: 1px solid #fcd34d; mat-icon { color: #d97706; } }
    }
    .action-form { display: flex; flex-direction: column; gap: 16px; }
    .form-group { display: flex; flex-direction: column; gap: 6px; label { font-size: 11px; font-weight: 800; color: #166534; text-transform: uppercase; } }
    .premium-select, .premium-input { height: 44px; padding: 0 16px; border-radius: 12px; border: 1px solid #bbf7d0; background: white; font-weight: 700; color: #1e293b; outline: none; &:focus { border-color: #10b981; box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.1); } }
    .execute-btn { background: #10b981 !important; color: white !important; height: 48px; border-radius: 14px; font-weight: 800; mat-icon { margin-right: 8px; } }

    .certificate-card { background: var(--card-bg) !important; border: 2px solid var(--border-color) !important; }
    .certificate-box { border: 2px solid var(--border-color); border-radius: 20px; padding: 32px; background: var(--card-bg); position: relative; overflow: hidden; &::after { content: 'PUNJAB'; position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%) rotate(-30deg); font-size: 120px; font-weight: 900; color: rgba(0,0,0,0.02); z-index: 0; pointer-events: none; } }
    .cert-header { text-align: center; margin-bottom: 32px; position: relative; z-index: 1; .govt-label { font-size: 11px; font-weight: 800; color: #10b981; letter-spacing: 2px; } .cert-title { font-size: 24px; font-weight: 900; color: #0f172a; margin-top: 4px; } }
    .cert-data { display: flex; flex-direction: column; gap: 16px; margin-bottom: 32px; position: relative; z-index: 1; }
    .c-item { display: flex; justify-content: space-between; align-items: center; .c-label { font-size: 12px; font-weight: 700; color: #64748b; } .c-val { font-size: 15px; font-weight: 800; color: #1e293b; } }
    .print-cert-btn { width: 100%; height: 48px; border-radius: 14px; border: 2px solid #10b981 !important; color: #10b981 !important; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; mat-icon { margin-right: 8px; } }
    .print-cert-spinner { margin-right: 8px; }
    .print-cert-btn .print-cert-spinner ::ng-deep circle { stroke: #10b981 !important; }

    /* Audit Trail Redesign */
    .badge-row { display: flex; align-items: center; gap: 16px; margin-bottom: 4px; }
    .status-badges { display: flex; gap: 8px; }
    .status-tag {
      display: flex; align-items: center; gap: 4px; padding: 4px 10px; border-radius: 8px;
      font-size: 10px; font-weight: 800; letter-spacing: 0.5px;
      mat-icon { font-size: 14px; width: 14px; height: 14px; }
      &.info { background: #eff6ff; color: #3b82f6; }
      &.success { background: #ecfdf5; color: #10b981; }
      &.primary { background: #f0fdf4; color: #10b981; border: 1px solid #bbf7d0; }
    }

    .header-main-row { 
      display: flex; align-items: center; gap: 20px; margin-top: 10px;
    }

    .status-indicator-pill {
      height: 40px; padding: 0 20px; border-radius: 50px; font-size: 13px; font-weight: 850; 
      text-transform: uppercase; letter-spacing: 0.6px; display: flex; align-items: center; gap: 10px; 
      border: 2px solid; transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
      box-shadow: 0 4px 15px rgba(0,0,0,0.03);

      mat-icon { font-size: 20px; width: 20px; height: 20px; margin: 0 !important; }

      &.approved, &.completed { background: #f0fdf4; color: #15803d; border-color: #bbf7d0; }
      &.deferred, &.rejected { background: #fef2f2; color: #b91c1c; border-color: #fecaca; }
      &.qic-review, &.dic-pending, &.qic-pending, &.qic-in-progress { background: #eff6ff; color: #1d4ed8; border-color: #bfdbfe; }
      &.subsidy-requested { background: #f5f3ff; color: #7c3aed; border-color: #ddd6fe; }
      &.booked, &.allotted, &.balloted { background: #f5f3ff; color: #6d28d9; border-color: #ddd6fe; }
      &.balloted-waiting { background: #fffbeb; color: #b45309; border-color: #fcd34d; }
      &.default { background: #f8fafc; color: #475569; border-color: #e2e8f0; }
      
      &:hover { transform: scale(1.02); box-shadow: 0 8px 20px rgba(0,0,0,0.06); }
    }

    .attachment-action { margin-top: 16px; }
    .download-sign-btn {
      background: #0f172a !important; color: white !important; border-radius: 12px;
      height: 40px; font-weight: 800; font-size: 12px; padding: 0 16px; transition: all 0.3s ease;
      
      ::ng-deep .mdc-button__label {
        display: flex !important;
        align-items: center !important;
        gap: 8px !important;
      }
      mat-icon { font-size: 18px; width: 18px; height: 18px; margin: 0 !important; }
      &:hover { transform: translateY(-2px); box-shadow: 0 8px 16px rgba(15, 23, 42, 0.2); }
    }

    .history-card {
      margin-top: 50px;
      padding: 0 !important;
      overflow: hidden;
      border: 1px solid #e2e8f0;
      box-shadow: 0 10px 40px rgba(0,0,0,0.03);
      background: #fcfcfc !important;

      .audit-header {
        padding: 24px 32px;
        background: white;
        border-bottom: 1px solid #f1f5f9;
        display: flex;
        justify-content: space-between;
        align-items: center;

        .header-left {
          display: flex;
          align-items: center;
          gap: 16px;
          mat-icon { font-size: 28px; width: 28px; height: 28px; color: #10b981; }
          .h-text {
            h3 { margin: 0; font-size: 18px; font-weight: 900; color: #0f172a; }
            span { font-size: 12px; color: #94a3b8; font-weight: 500; }
          }
        }
        .entry-count {
          padding: 6px 14px;
          background: #f1f5f9;
          border-radius: 99px;
          font-size: 11px;
          font-weight: 800;
          color: #475569;
          text-transform: uppercase;
        }
      }
    }

    .timeline-container {
      padding: 40px 32px;
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 32px;
      
      .timeline-v-line {
        position: absolute;
        left: 48px;
        top: 60px;
        bottom: 60px;
        width: 2px;
        background: #e2e8f0;
        z-index: 0;
      }
    }

    .timeline-event {
      display: flex;
      gap: 32px;
      position: relative;
      z-index: 1;

      .timeline-dot {
        width: 32px;
        height: 32px;
        background: white;
        border: 2px solid #e2e8f0;
        border-radius: 50%;
        display: flex;
        align-items: center;
        justify-content: center;
        margin-top: 4px;
        color: #94a3b8;
        transition: all 0.3s ease;
        flex-shrink: 0;
        
        mat-icon { font-size: 16px; width: 16px; height: 16px; }
        &.active {
          border-color: #10b981;
          background: #10b981;
          color: white;
          box-shadow: 0 0 0 6px rgba(16, 185, 129, 0.15);
        }
      }

      .event-card {
        flex: 1;
        background: white;
        border-radius: 20px;
        border: 1px solid #f1f5f9;
        box-shadow: 0 4px 15px rgba(0,0,0,0.02);
        padding: 24px;
        transition: all 0.3s ease;
        
        &:hover {
          transform: translateX(8px);
          border-color: #e2e8f0;
          box-shadow: 0 10px 25px rgba(16, 185, 129, 0.05);
        }
      }

      &.latest .event-card {
        border-left: 4px solid #10b981;
      }
    }

    .card-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 20px;
      padding-bottom: 16px;
      border-bottom: 1px solid #f8fafc;

      .action-info {
        .action-status {
          font-size: 16px;
          font-weight: 800;
          color: #0f172a;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin-bottom: 6px;
        }
        .action-time {
          display: flex;
          align-items: center;
          gap: 6px;
          font-size: 13px;
          font-weight: 500;
          color: #94a3b8;
          mat-icon { font-size: 14px; width: 14px; height: 14px; }
        }
      }

      .performed-by {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 8px 16px;
        background: #f8fafc;
        border-radius: 12px;
        
        .user-avatar {
          width: 32px;
          height: 32px;
          background: #e2e8f0;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          color: #64748b;
          mat-icon { font-size: 18px; width: 18px; height: 18px; }
        }
        .user-meta {
          display: flex;
          flex-direction: column;
          label { font-size: 9px; font-weight: 800; color: #94a3b8; letter-spacing: 0.5px; margin: 0; }
          .p-name { font-size: 13px; font-weight: 800; color: #1e293b; }
          .p-phone { 
            display: flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; color: #10b981; 
            text-decoration: none; margin-top: 2px;
            mat-icon { font-size: 11px; width: 11px; height: 11px; }
            &:hover { color: #059669; }
          }
        }
      }
    }

    .status-indicator {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      padding: 6px 12px;
      background: #f8fafc;
      border-radius: 8px;
      margin-bottom: 16px;
      
      .indicator-dot { width: 8px; height: 8px; border-radius: 50%; background: #94a3b8; }
      span { font-size: 11px; color: #64748b; b { font-weight: 800; color: #1e293b; } }
      
      &.qic_approved, &.alloted, &.booked, &.completed { .indicator-dot { background: #10b981; } background: #ecfdf5; }
      &.qic_deferred, &.rejected { .indicator-dot { background: #ef4444; } background: #fef2f2; }
      &.qic_requested, &.pending { .indicator-dot { background: #3b82f6; } background: #eff6ff; }
    }

    .remarks-box {
      background: #fcfcfc;
      border-left: 3px solid #e2e8f0;
      padding: 12px 16px;
      display: flex;
      gap: 12px;
      border-radius: 0 12px 12px 0;
      
      mat-icon { font-size: 18px; width: 18px; height: 18px; color: #cbd5e1; margin-top: 2px; }
      p { margin: 0; font-size: 14px; font-weight: 500; color: #475569; line-height: 1.5; font-style: italic; }
    }

    .default-desc { font-size: 14px; color: #94a3b8; font-weight: 500; }

    .qic-start-btn {
      margin-top: 8px; height: 32px; line-height: normal; background: linear-gradient(135deg, #10b981 0%, #059669 100%) !important; color: white !important; font-size: 10px; font-weight: 900; border-radius: 8px; box-shadow: 0 4px 15px rgba(16, 185, 129, 0.4); animation: pulsate 2s infinite ease-in-out; border: none; padding: 0 12px;
    }
    @keyframes pulsate { 0% { transform: scale(1); } 50% { transform: scale(1.05); } 100% { transform: scale(1); } }
    .pulse { animation: shadow-pulse 2s infinite; }
    @keyframes shadow-pulse { 0% { box-shadow: 0 0 0 0px rgba(16, 185, 129, 0.4); } 70% { box-shadow: 0 0 0 15px rgba(16, 185, 129, 0); } 100% { box-shadow: 0 0 0 0px rgba(16, 185, 129, 0); } }

    .qr-card {
      background: #fafaf9 !important; border: 1.5px dashed #e2e8f0 !important;
      .qr-content-wrapper { display: flex; gap: 24px; align-items: flex-start; }
      .qr-image-box { 
        width: 140px; height: 140px; background: white; border-radius: 16px; padding: 12px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.05); border: 1px solid #f1f5f9;
        img { width: 100%; height: 100%; object-fit: contain; }
      }
      .qr-meta {
        flex: 1; display: flex; flex-direction: column; gap: 16px;
        .unique-id-badge {
          background: #f1f5f9; padding: 12px; border-radius: 12px; border-left: 4px solid #10b981;
          label { display: block; font-size: 10px; font-weight: 800; color: #94a3b8; text-transform: uppercase; margin-bottom: 4px; }
          .id-val { font-size: 16px; font-weight: 900; color: #0f172a; letter-spacing: 0.5px; }
        }
        .qr-instr { font-size: 11px; color: #64748b; margin: 0; line-height: 1.5; font-weight: 500; }
        .print-qr-btn { height: 36px; border-radius: 10px; font-size: 11px; font-weight: 800; color: #0f172a; mat-icon { font-size: 16px; width: 16px; height: 16px; } }
      }
    }

    .premium-summary-card {
      background: white; border-radius: 16px; padding: 16px; margin-bottom: 16px;
      border: 1.5px solid #3b82f620; box-shadow: 0 15px 35px rgba(59, 130, 246, 0.04);
      position: relative; overflow: hidden;
      
      .card-p-header {
        margin-bottom: 12px;
        .top-row { display: flex; align-items: baseline; gap: 6px; margin-bottom: 4px; }
        .app-label { font-size: 9px; font-weight: 800; color: #94a3b8; letter-spacing: 1px; }
        .app-no { font-size: 18px; font-weight: 900; color: #0f172a; letter-spacing: -1px; }
        
        .sub-header-row {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 12px;
          flex-wrap: wrap;
        }
        
        .implement-highlight {
          display: inline-flex; align-items: center; gap: 6px;
          background: #f0fdf4; padding: 5px 12px; border-radius: 8px;
          border: 1px solid transparent; /* Match border logic of uid-row */
          mat-icon { color: #10b981; font-size: 16px; width: 16px; height: 16px; }
          span { font-size: 12px; color: #065f46; b { font-weight: 800; font-size: 13px; } }
        }
        
        .uid-row {
          background: #fafaf9; padding: 5px 12px; border-radius: 8px; border: 1px solid #e2e8f0;
          display: inline-flex; align-items: center; gap: 8px;
          .l { font-size: 9px; font-weight: 800; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.5px; }
          .v { font-size: 12px; font-weight: 800; color: #475569; font-family: monospace; }
        }

        .p-status-row { display: flex; gap: 6px; flex-wrap: wrap; }
        .p-tag {
          display: flex; align-items: center; gap: 4px; padding: 4px 8px; border-radius: 8px;
          font-size: 9px; font-weight: 800; letter-spacing: 0.5px;
          mat-icon { font-size: 12px; width: 12px; height: 12px; }
          &.black { background: #1e293b; color: white; }
          &.green { background: #dcfce7; color: #166534; }
          &.blue { background: #eff6ff; color: #1e40af; border: none; cursor: pointer; &:hover { background: #dbeafe; } }
        }
      }

      .card-p-divider { height: 1px; background: #f1f5f9; margin: 0 -16px 16px; }

      .card-p-body {
        display: flex; justify-content: space-between; align-items: flex-start; gap: 24px;
        
        .p-info-main { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px 24px; flex: 1; }
        .p-item-group {
          display: flex; gap: 10px; align-items: center;
          .p-icon-box {
            width: 32px; height: 32px; background: #eff6ff; border-radius: 10px;
            display: flex; align-items: center; justify-content: center; color: #3b82f6;
            mat-icon { font-size: 16px; width: 16px; height: 16px; }
            &.small { width: 28px; height: 28px; border-radius: 8px; mat-icon { font-size: 14px; width: 14px; height: 14px; } }
            &.blue { background: #eff6ff; color: #3b82f6; }
          }
          .p-text-box {
            display: flex; flex-direction: column;
            label { font-size: 8px; font-weight: 800; color: #94a3b8; letter-spacing: 1px; margin-bottom: 2px; text-transform: uppercase; }
            h3 { margin: 0; font-size: 14px; font-weight: 950; color: #1e293b; letter-spacing: -0.2px; }
            p { margin: 1px 0 0; font-size: 12px; font-weight: 600; color: #64748b; }
            .mono { font-family: monospace; letter-spacing: 0.5px; }
          }
        }

        .p-info-qr {
          .qr-wrapper-premium {
            background: white; padding: 8px; border-radius: 12px; border: 1px solid #f1f5f9;
            box-shadow: 0 10px 30px rgba(0,0,0,0.03); display: flex; flex-direction: column; align-items: center;
            img { width: 80px; height: 80px; object-fit: contain; }
            .qr-label-premium { font-size: 7px; font-weight: 950; color: #cbd5e1; letter-spacing: 1px; margin-top: 4px; }
          }
        }
      }
    }
    .p-val-group { display: flex; align-items: center; gap: 12px; position: relative; }
    .inline-edit-btn {
      width: 28px; height: 28px; line-height: 28px; opacity: 0; transition: all 0.2s;
      mat-icon { font-size: 16px; width: 16px; height: 16px; color: #3b82f6; }
      &:hover { background: #eff6ff; }
    }

    .qic-start-btn, .dic-start-btn {
      margin-top: 8px; background: #10b981 !important; color: white !important;
      font-weight: 850; font-size: 10px; padding: 0 12px; height: 32px; border-radius: 8px;
      line-height: normal; min-width: 140px; box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
      animation: buttonSlideUp 0.5s ease forwards;
    }

    @keyframes buttonSlideUp { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }

    .glowing-step {
      .node-circle { box-shadow: 0 0 0 4px rgba(16, 185, 129, 0.1), 0 0 20px rgba(16, 185, 129, 0.2) !important; z-index: 2; }
      .step-name { color: #10b981 !important; }
    }

    .pulse { animation: pulseAnim 2s infinite; }
    @keyframes pulseAnim { 0% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.4); } 70% { box-shadow: 0 0 0 15px rgba(16, 185, 129, 0); } 100% { box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); } }

    .p-val-group:hover .inline-edit-btn { opacity: 1; }

    .p-edit-box { display: flex; align-items: center; gap: 8px; margin-top: 8px; }
    .edit-input-wrapper { position: relative; display: flex; flex-direction: column; width: 100%; }
    .mini-progress-bar { height: 2px !important; margin-bottom: 2px; border-radius: 2px; }
    .p-edit-btns { display: flex; gap: 4px; align-items: center; button { width: 32px; height: 32px; line-height: 32px; display: flex; align-items: center; justify-content: center; } }

    .loading-overlay { 
      position: fixed; top: 0; left: 0; width: 100vw; height: 100vh;
      background: rgba(255, 255, 255, 0.85); backdrop-filter: blur(10px);
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      z-index: 10000; animation: fadeIn 0.4s ease forwards;
      .l-text { margin-top: 24px; font-weight: 800; color: #1e293b; font-size: 16px; letter-spacing: -0.2px; }
    }
    .dic-decision-row { display: flex; gap: 8px; margin-top: 8px; }
    .dic-approve-btn { background: #10b981 !important; color: white !important; font-weight: 800; font-size: 10px; height: 32px; border-radius: 8px; }
    .dic-reject-btn { font-weight: 800; font-size: 10px; height: 32px; border-radius: 8px; }

    /* DECISION WIZARD STYLES */
    .decision-wizard { background: rgba(15, 23, 42, 0.9) !important; z-index: 1000 !important; padding: 16px; overflow-y: auto; }
    .selection-card { background: white; width: 440px; max-width: 95vw; max-height: 90vh; overflow-y: auto; border-radius: 20px; padding: 28px 32px; box-shadow: 0 25px 50px -12px rgba(0,0,0,0.5); }
    .dic-modal-card { width: 760px; max-width: 95vw; }
    .dic-upload-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 2px; }
    .dic-upload-col { display: flex; flex-direction: column; }
    @media (max-width: 640px) {
      .dic-modal-card { width: 100%; }
      .dic-upload-grid { grid-template-columns: 1fr; }
    }
    .wizard-header { text-align: center; margin-bottom: 18px; .dic-icon { font-size: 40px; width: 40px; height: 40px; color: #020617; } h3 { font-size: 20px; font-weight: 800; color: #0f172a; margin: 8px 0 2px; } p { font-size: 13px; color: #64748b; font-weight: 500; margin: 0; } }
    .option-grid { display: flex; gap: 16px; margin-bottom: 20px; }
    .accept-opt, .defer-opt { flex: 1; height: 110px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; border-radius: 16px; border: 2px solid transparent; 
       mat-icon { font-size: 28px; width: 28px; height: 28px; }
       .opt-label-group { display: flex; flex-direction: column; align-items: center; gap: 2px; }
       label { font-size: 13px; font-weight: 800; cursor: pointer; color: inherit; } span { font-size: 10px; opacity: 0.8; font-weight: 700; }
    }
    .accept-opt { background: #ecfdf5 !important; color: #065f46 !important; border-color: #059669; }
    .defer-opt { background: #fef2f2 !important; color: #991b1b !important; border-color: #dc2626; }
    .cancel-wizard { width: 100%; font-size: 11px; font-weight: 800; color: #94a3b8; letter-spacing: 1px; }
    .upload-step, .remarks-step { .step-meta { display: flex; align-items: center; gap: 6px; font-size: 11px; font-weight: 800; color: #334155; margin-bottom: 8px; mat-icon { font-size: 17px; width: 17px; height: 17px; color: #475569; } } }
    .upload-area { height: 90px; border: 2px dashed #cbd5e1; border-radius: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #f8fafc; cursor: pointer; transition: all 0.2s; padding: 6px 12px;
       mat-icon { color: #64748b; font-size: 28px; width: 28px; height: 28px; } 
       .file-text { font-size: 11px; font-weight: 700; color: #475569; margin-top: 6px; max-width: 95%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }
       &:hover { border-color: #3b82f6; background: #eff6ff; } &.has-file { border-color: #10b981; background: #f0fdf4; mat-icon { color: #10b981; } }
    }
    .remarks-area { width: 100%; height: 60px; min-height: 56px; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px; font-size: 12px; font-weight: 500; font-family: inherit; resize: vertical; box-sizing: border-box; &:focus { border-color: #3b82f6; outline: none; box-shadow: 0 0 0 3px rgba(59,130,246,0.1); } }
    .wizard-actions { display: flex; justify-content: space-between; margin-top: 18px; button { font-weight: 800; text-transform: uppercase; letter-spacing: 1px; font-size: 11px; } }

    .cnic-download-actions { display: flex; gap: 8px; margin-top: 4px; align-items: center; }
    .mini-tag {
        font-size: 9px; font-weight: 800; padding: 0 10px; height: 28px; line-height: 28px; border-radius: 6px;
        mat-icon { font-size: 14px; width: 14px; height: 14px; margin-right: 4px; }
        &.blue { background: #eff6ff; color: #1e40af; border: 1px solid #dbeafe; }
        &.green { background: #f0fdf4; color: #166534; border: 1px solid #dcfce7; }
        &:hover { background: #dbeafe; }
    }
    .p-icon-box.success { background: #f0fdf4; color: #10b981; }

    .proof-upload-zone {
      margin-top: 8px; border: 2px dashed #e2e8f0; border-radius: 16px; padding: 20px;
      text-align: center; cursor: pointer; transition: all 0.3s; background: #f8fafc;
      &:hover { border-color: #10b981; background: #f0fdf4; }
      &.has-file { border-style: solid; border-color: #10b981; background: #f0fdf4; cursor: default; }
      
      .upload-placeholder {
        display: flex; flex-direction: column; align-items: center; gap: 8px; color: #64748b;
        mat-icon { font-size: 32px; width: 32px; height: 32px; }
        span { font-size: 13px; font-weight: 600; }
      }
      
      .file-preview {
        display: flex; align-items: center; gap: 12px; text-align: left;
        mat-icon { color: #10b981; font-size: 28px; width: 28px; height: 28px; }
        .f-info { flex: 1; display: flex; flex-direction: column; 
          .fname { font-weight: 700; color: #1e293b; font-size: 14px; }
          .fsize { font-size: 11px; color: #64748b; }
        }
      }
    }
  `]
})
export class ApplicationDetailsComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private authService = inject(AuthService);
  private applicationService = inject(FarmerApplicationService);
  private router = inject(Router);
  private bookingService = inject(BookingService);
  private fileUploadService = inject(FileUploadService);
  private snackBar = inject(MatSnackBar);
  private machineLiveReportService = inject(MachineLiveReportService);
  private firmService = inject(FirmService);

  application = signal<FarmerApplicationPayload | null>(null);
  isLoading = signal(true);
  firms = signal<Firm[]>([]);
  /** While resolving last GPS from machine live report for View Map. */
  isOpeningMap = signal(false);

  // File Upload State
  selectedFile = signal<File | null>(null);
  uploadProgress = signal(0);
  isUploadingFile = signal(false);
  hasStartInspectionFeature = signal(false);
  hasStartDICFeature = signal(false);
  hasEditFeature = signal(false);
  hasReleaseSubsidyFeature = signal(false);
  editingField = signal<string | null>(null);
  isUpdatingField = signal(false);
  editModel: any = {};
  qrCodeDataUrl = signal<string>('');

  // Subsidy Release State
  isProcessingSubsidy = signal(false);
  subsidyRemarks = '';
  subsidyProofFile = signal<File | null>(null);

  // Farmer CNIC Documents State
  isCnicWizardActive = signal(false);
  isUploadingCnic = signal(false);
  cnicFrontFile: File | null = null;
  cnicBackFile: File | null = null;
  cnicFrontProgress = signal(0);
  cnicBackProgress = signal(0);

  openCnicWizard() {
    this.isCnicWizardActive.set(true);
  }

  closeCnicWizard() {
    this.isCnicWizardActive.set(false);
    this.cnicFrontFile = null;
    this.cnicBackFile = null;
    this.cnicFrontProgress.set(0);
    this.cnicBackProgress.set(0);
  }

  onCnicFrontSelected(file: File | null) {
    this.cnicFrontFile = file;
  }

  onCnicBackSelected(file: File | null) {
    this.cnicBackFile = file;
  }

  hasFarmerCnicDocs(app: FarmerApplicationPayload): boolean {
    return !!(app?.farmerCnicFront && app?.farmerCnicBack);
  }

  submitCnicDocs() {
    const app = this.application();
    if (!app || !app.id || !this.cnicFrontFile || !this.cnicBackFile) return;

    this.isUploadingCnic.set(true);
    this.cnicFrontProgress.set(0);
    this.cnicBackProgress.set(0);

    // Upload Front
    this.fileUploadService.upload(this.cnicFrontFile).subscribe({
      next: (event: any) => {
        if (event.type === HttpEventType.UploadProgress) {
          this.cnicFrontProgress.set(Math.round(100 * event.loaded / event.total));
        } else if (event.type === HttpEventType.Response) {
          const frontFileName = event.body.fileName;
          // Now Upload Back
          this.fileUploadService.upload(this.cnicBackFile!).subscribe({
            next: (event2: any) => {
              if (event2.type === HttpEventType.UploadProgress) {
                this.cnicBackProgress.set(Math.round(100 * event2.loaded / event2.total));
              } else if (event2.type === HttpEventType.Response) {
                const backFileName = event2.body.fileName;
                // Final Step: Post the IDs to application service
                this.applicationService.updateFarmerCnic(app.id!, frontFileName, backFileName).subscribe({
                  next: (updated) => {
                    this.application.set({
                      ...updated,
                      // Ensure UI immediately reflects successful upload even if API omits these fields.
                      farmerCnicFront: updated?.farmerCnicFront || frontFileName,
                      farmerCnicBack: updated?.farmerCnicBack || backFileName
                    });
                    this.isUploadingCnic.set(false);
                    this.closeCnicWizard();
                    this.snackBar.open('Excellent! Farmer CNIC documentation has been archived successfully.', 'Dismiss', {
                      duration: 4000,
                      panelClass: ['premium-success-snackbar']
                    });
                  },
                  error: (err) => {
                    this.isUploadingCnic.set(false);
                    this.snackBar.open('Dossier update failed: ' + (err.error?.message || 'Server error'), 'Error', { duration: 5000 });
                  }
                });
              }
            },
            error: () => {
              this.isUploadingCnic.set(false);
              this.snackBar.open('Back CNIC upload failed.', 'Error', { duration: 5000 });
            }
          });
        }
      },
      error: () => {
        this.isUploadingCnic.set(false);
        this.snackBar.open('Front CNIC upload failed.', 'Error', { duration: 5000 });
      }
    });
  }

  downloadCnic(path: string | undefined) {
    if (!path) return;
    const url = `${environment.apiUrl}/api/files/download/${path}`;
    window.open(url, '_blank');
  }

  phases = [
    { name: 'Registry', key: 'REGISTRATION', icon: 'how_to_reg', statuses: ['ACCEPTED', 'ELIGIBLE', 'PENDING'] },
    { name: 'Balloting', key: 'BALLOTING', icon: 'auto_awesome_motion', statuses: ['BALLOTED'] },
    { name: 'Allotment', key: 'ALLOTMENT', icon: 'verified', statuses: ['ALLOTED'] },
    { name: 'Booking', key: 'BOOKING', icon: 'bookmark_added', statuses: ['BOOKED'] },
    { name: 'Inspection QIC', key: 'INSPECTION', icon: 'fact_check', statuses: ['QIC_PENDING', 'QIC_REQUESTED', 'QIC_IN_PROGRESS', 'QIC_APPROVED', 'QIC_DEFFERED'] },
    { name: 'Inspection DIC', key: 'DIC_INSPECTION', icon: 'how_to_reg', statuses: ['DIC_PENDING', 'DIC_IN_PROGRESS', 'DIC_APPROVED', 'DIC_DEFERED', 'DIC_DEFFERED'] },
    { name: 'Farmer Share', key: 'SUBSIDY', icon: 'payments', statuses: ['REQUEST_INVOICE', 'SUBSIDY_REQUESTED', 'SUBSIDY_PAID'] },
    { name: 'Completed', key: 'COMPLETED', icon: 'offline_pin', statuses: ['COMPLETED'] }
  ];

  // Ballot Form Model
  isBallotWizardActive = signal(false);
  isProcessingBallot = signal(false);
  ballotModel = {
    date: new Date().toISOString().split('T')[0],
    categoryType: 'Winner',
    categoryNumber: 1
  };

  openBallotWizard() { this.isBallotWizardActive.set(true); }
  closeBallotWizard() { this.isBallotWizardActive.set(false); }

  submitBallot() {
    const app = this.application();
    if (!app || !app.id) return;

    this.isProcessingBallot.set(true);
    const category = `${this.ballotModel.categoryType}-${this.ballotModel.categoryNumber}`;
    this.applicationService.ballot(app.id, category, this.ballotModel.date)
      .pipe(finalize(() => this.isProcessingBallot.set(false)))
      .subscribe({
        next: (updated) => {
          this.application.set(updated);
          this.closeBallotWizard();
          this.snackBar.open('Farmer balloted successfully as ' + category, 'Close', {
            duration: 4000, horizontalPosition: 'right', verticalPosition: 'top'
          });
        },
        error: (err) => {
          this.snackBar.open('Balloting failed: ' + (err.error?.message || 'Server error'), 'Error', { duration: 5000 });
        }
      });
  }

  // Allotment Form Model
  allotmentModel = {
    number: '',
    category: 'Winner-1',
    quotaNumber: 1,
    date: new Date().toISOString().split('T')[0]
  };
  isProcessingAllotment = signal(false);
  isDownloadingAllotmentLetter = signal(false);

  // Booking Form Model
  bookingModel = {
    cdrNo: '',
    cdrBankName: '',
    cdrAmount: 0,
    cdrDate: new Date().toISOString().split('T')[0],
    bookingDate: new Date().toISOString().split('T')[0],
    bookingReceiptNumber: '',
    remarks: 'Booking initiated from application details.',
    bookedByFirmId: null as number | null
  };
  isProcessingBooking = signal(false);

  /** Same role check as the farmer applications list (district officer portal). */
  private isDistrictOfficerUser(): boolean {
    const role = this.authService.currentUser()?.role;
    return role === 'DISTRICT_OFFICER' || role === 'ROLE_DISTRICT_OFFICER';
  }

  hasQicPassed(): boolean {
    const app = this.application();
    if (!app) return false;
    if (app.localDecision === 'PASSED') return true;

    const passedStatuses = [
      'QIC_APPROVED',
      'DIC_PENDING', 'DIC_IN_PROGRESS', 'DIC_APPROVED', 'DIC_DEFERED', 'DIC_DEFFERED',
      'REQUEST_INVOICE', 'SUBSIDY_REQUESTED', 'SUBSIDY_PAID',
      'COMPLETED'
    ];
    return passedStatuses.includes(app.status);
  }

  hasBookingSecured(): boolean {
    const app = this.application();
    if (!app) return false;

    const securedStatuses = [
      'BOOKED',
      'QIC_PENDING', 'QIC_REQUESTED', 'QIC_IN_PROGRESS', 'QIC_APPROVED', 'QIC_DEFFERED',
      'DIC_PENDING', 'DIC_IN_PROGRESS', 'DIC_APPROVED', 'DIC_DEFERED', 'DIC_DEFFERED',
      'REQUEST_INVOICE', 'SUBSIDY_REQUESTED', 'SUBSIDY_PAID',
      'COMPLETED'
    ];
    return securedStatuses.includes(app.status);
  }

  private showAllotmentLetterFeatureDisabled(): void {
    this.snackBar.open('Currently this feature is disabled in the system.', 'Close', {
      duration: 6000,
      horizontalPosition: 'right',
      verticalPosition: 'top'
    });
  }

  /** Set to true to re-enable PDF generation, upload, and download on this page. */
  private readonly allotmentLetterFeatureEnabled = environment.allotmentLetterFeatureEnabled;
  readonly allowWaitingListAllotment = environment.allowWaitingListAllotment;

  /** Ballot / allotment category from API (e.g. Winner-3, Waiting-2). Only Winner-* may receive an allotment letter. */
  isBallotWinnerCategory(category: string | undefined | null): boolean {
    if (category == null || typeof category !== 'string') return false;
    return category.trim().toLowerCase().startsWith('winner');
  }

  appStatusDisplay(): { text: string; class: string } {
    const app = this.application();
    if (!app) return { text: 'Loading...', class: 'default' };
    const s = app.status;

    switch (s) {
      case 'BOOKED': return { text: 'Booking Secured', class: 'booked' };
      case 'QIC_PENDING': return { text: 'QIC Draft Mode', class: 'qic-pending' };
      case 'QIC_REQUESTED': return { text: 'Pending Convener Review', class: 'qic-review' };
      case 'QIC_IN_PROGRESS': return { text: 'In Progress: QIC Field Work', class: 'qic-in-progress' };
      case 'QIC_APPROVED': return { text: 'QIC Passed & Finalized', class: 'approved' };
      case 'QIC_DEFFERED': return { text: 'QIC Deferred (Follow Up)', class: 'deferred' };
      case 'DIC_PENDING': return { text: 'Awaiting DIC Verification', class: 'dic-pending' };
      case 'DIC_IN_PROGRESS': return { text: 'In Progress: DIC Field Work', class: 'dic-pending' };
      case 'DIC_DEFERED':
      case 'DIC_DEFFERED': return { text: 'DIC Deferred (Follow Up)', class: 'deferred' };
      case 'DIC_APPROVED': return { text: 'DIC Cleared', class: 'approved' };
      case 'SUBSIDY_REQUESTED': return { text: 'Farmer Share Batch Requested', class: 'subsidy-requested' };
      case 'SUBSIDY_PAID': return { text: 'Farmer Share Released', class: 'approved' };
      case 'COMPLETED': return { text: 'Lifecycle Completed', class: 'completed' };
      case 'BALLOTED': {
        const cat = (app.allotmentCategory || '').trim().toLowerCase();
        if (cat.startsWith('waiting')) {
          return { text: 'Balloted — Waiting list', class: 'balloted-waiting' };
        }
        if (cat.startsWith('winner')) {
          return { text: 'Balloted — Winner', class: 'balloted' };
        }
        return { text: 'Balloted', class: 'balloted' };
      }
      case 'ALLOTED': return { text: 'Official Quota Allotted', class: 'allotted' };
      case 'REJECTED': return { text: 'Application Denied', class: 'rejected' };
      default: return { text: s?.replace(/_/g, ' ') || 'In Processing', class: 'default' };
    }
  }

  getStatusIcon(status: string): string {
    if (!status) return 'history';
    const s = status.toUpperCase();
    if (s.includes('APPROVED') || s.includes('COMPLETED') || s.includes('SUCCESS')) return 'check_circle';
    if (s.includes('REJECTED') || s.includes('CANCELLED') || s.includes('DEFERRED')) return 'cancel';
    if (s.includes('PENDING') || s.includes('REQUESTED')) return 'schedule';
    if (s.includes('IN_PROGRESS')) return 'sync';
    if (s.includes('BOOKED')) return 'bookmark';
    if (s.includes('BALLOTED')) return 'auto_awesome';
    if (s.includes('ALLOTED')) return 'verified';
    return 'info';
  }

  ngOnInit() {
    this.checkFeatures();
    this.route.params.subscribe(params => {
      const id = params['id'];
      if (id) {
        this.isLoading.set(true);
        this.loadDetails(+id);
      }
    });
    this.loadFirms();
  }

  loadFirms() {
    this.firmService.getFirmsList().subscribe({
      next: (data) => {
        this.firms.set(data || []);
      },
      error: (err) => {
        console.error('Error fetching firms list', err);
      }
    });
  }

  isAdminUser(): boolean {
    const role = this.authService.currentUser()?.role?.toUpperCase();
    if (!role) return false;
    return role === 'ADMIN' || 
           role === 'ROLE_ADMIN' || 
           role.includes('ADMIN') || 
           role.includes('LIVE_SUPPORT_CENTER') || 
           role.includes('LIVE SUPPORT CENTER');
  }

  private checkFeatures() {
    const featuresStr = localStorage.getItem('user_features');
    if (featuresStr) {
      try {
        const allFeatures = JSON.parse(featuresStr);
        this.hasStartInspectionFeature.set(
          allFeatures.some((f: any) => f.name === 'Quality Inspection Initiation Request. (QIC Start)' && f.active)
        );
        this.hasStartDICFeature.set(
          allFeatures.some((f: any) => f.name === 'Delivery Inspection Initiation Request (DIC Start)' && f.active)
        );
        this.hasEditFeature.set(
          allFeatures.some((f: any) => (f.name === 'Edit Farmer Application' || f.name === 'Farmer Application Updation') && f.active)
        );
        this.hasReleaseSubsidyFeature.set(
          allFeatures.some((f: any) => f.name === 'Release Subsidy' && f.active)
        );
      } catch (e) {
        console.error('Error parsing features', e);
      }
    }
  }

  loadDetails(id: number) {
    this.applicationService.getById(id).pipe(
      finalize(() => this.isLoading.set(false))
    ).subscribe({
      next: (data: FarmerApplicationPayload) => {
        this.application.set(data);
        if (data.farmerShare) {
          this.bookingModel.cdrAmount = data.farmerShare;
        }
        if (data.status === 'BALLOTED' && data.allotmentCategory) {
          this.allotmentModel.category = data.allotmentCategory;
          const m = data.allotmentCategory.match(/^(?:Winner|Waiting)-(\d+)$/i);
          if (m) {
            this.allotmentModel.quotaNumber = parseInt(m[1], 10);
          }
        }
        this.generateQRCode(data);
      },
      error: (err: any) => console.error('Error loading application', err)
    });
  }

  async generateQRCode(app: FarmerApplicationPayload) {
    const baseUrl = window.location.origin;
    const identifier = (app.status === 'BOOKED' || (app.id && app.id >= 2079)) ? (app.uniqueImplementId || app.id) : app.applicationNumber;
    const qrText = `${baseUrl}/verify-report?type=DIC&id=${identifier}`;

    try {
      const url = await QRCode.toDataURL(qrText, {
        margin: 1,
        width: 250,
        color: { dark: '#0f172a', light: '#ffffff' }
      });
      this.qrCodeDataUrl.set(url);
    } catch (err) {
      console.error('QR Generation failed', err);
    }
  }

  printQRLabel() {
    const app = this.application();
    if (!app) return;
    const qrUrl = this.qrCodeDataUrl();
    if (!qrUrl) return;

    const qrDataText = `
      <div style="font-family: 'Times New Roman', Times, serif; font-size: 16px; line-height: 1.5; text-align: center; color: black;">
        Punjab Clean Air program-PCAP (Agriculture Component) Year 2025-26<br>
        Name ${app.farmerName}<br>
        Father Name: ${app.fatherName || 'N/A'}<br>
        District ${app.districtName || 'N/A'}<br>
        CNIC ${app.cnic}<br>
        Cell ${app.contactNumber || 'N/A'}<br>
        Imp ${app.implementName}<br>
        Firm ${app.bookedByFirmName || 'N/A'}<br>
        QIC Div. ${app.divisionName || 'N/A'}<br>
        DIC Dist.${app.districtName || 'N/A'} &nbsp;&nbsp;&nbsp;&nbsp; https://agrimech.gop.pk
      </div>
    `;

    const printWindow = window.open('', '', 'width=800,height=600');
    if (!printWindow) return;

    printWindow.document.write(`
      <html>
        <head>
          <title>Print QR Label</title>
          <style>
            @page { margin: 10mm; }
            body { font-family: 'Times New Roman', Times, serif; margin: 0; padding: 20px; }
            .label-table { width: 100%; max-width: 800px; border-collapse: collapse; margin: 0 auto; border: 1px solid black; }
            .label-table th, .label-table td { border: 1px solid black; padding: 10px; }
            .label-table th { background-color: #5b9bd5 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; color: black; font-weight: bold; font-size: 16px; text-align: center; }
            .qr-image { width: 220px; height: 220px; display: block; margin: 0 auto; }
          </style>
        </head>
        <body>
          <table class="label-table">
            <thead>
              <tr>
                <th style="width: 55%;">QR CODE DATA</th>
                <th style="width: 45%;">QR CODE</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="vertical-align: middle;">
                  ${qrDataText}
                </td>
                <td style="vertical-align: middle; text-align: center;">
                  <img src="${qrUrl}" class="qr-image" />
                </td>
              </tr>
            </tbody>
          </table>
          <script>
            setTimeout(() => {
              window.print();
              window.close();
            }, 500);
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  }

  onSubsidyProofSelected(event: any) {
    const file = event.target.files[0];
    if (file) {
      this.subsidyProofFile.set(file);
    }
  }

  removeSubsidyProof(event: Event) {
    event.stopPropagation();
    this.subsidyProofFile.set(null);
  }

  onExecuteSubsidyRelease() {
    const app = this.application();
    if (!app || !app.id) return;

    this.isProcessingSubsidy.set(true);

    const proofFile = this.subsidyProofFile();
    if (proofFile) {
      // Upload first, then release
      this.fileUploadService.upload(proofFile).subscribe({
        next: (event: any) => {
          if (event.type === HttpEventType.Response) {
            const proofPath = event.body.fileName;
            this.performSubsidyReleaseWithProof(app.id!, proofPath);
          }
        },
        error: (err) => {
          this.snackBar.open('Proof upload failed. Please try again.', 'Error', { duration: 5000 });
          this.isProcessingSubsidy.set(false);
        }
      });
    } else {
      // Just release (if user didn't provide proof)
      this.performSubsidyReleaseWithProof(app.id!, undefined);
    }
  }

  private performSubsidyReleaseWithProof(id: number, proofPath?: string) {
    this.applicationService.releaseSubsidy(id, this.subsidyRemarks, proofPath)
      .pipe(finalize(() => this.isProcessingSubsidy.set(false)))
      .subscribe({
        next: (updated) => {
          this.application.set(updated);
          this.subsidyRemarks = '';
          this.subsidyProofFile.set(null);
          this.snackBar.open('Subsidy has been officially released and recorded in the dossier.', 'Success', {
            duration: 5000
          });
        },
        error: (err) => {
          this.snackBar.open('Lifecycle transition failed: ' + (err.error?.message || 'Server error'), 'Error', { duration: 5000 });
        }
      });
  }

  onFileSelected(file: File | null) {
    this.selectedFile.set(file);
  }

  onExecuteBooking() {
    const app = this.application();
    if (!app || !app.id) return;

    if (!app.implementId) {
      this.snackBar.open('Machinery specification is missing caps.', 'Close', { duration: 3000 });
      return;
    }

    if (this.isAdminUser() && !this.bookingModel.bookedByFirmId) {
      this.snackBar.open('Please select a firm to link with this booking.', 'Close', { duration: 3000 });
      return;
    }

    if (!this.bookingModel.cdrNo || !this.bookingModel.cdrBankName || !this.bookingModel.cdrDate || !this.bookingModel.bookingDate || !this.bookingModel.bookingReceiptNumber) {
      this.snackBar.open('Please provide CDR Number, Bank Name, CDR Date, Booking Date, and Booking Receipt Number.', 'Close', { duration: 3000 });
      return;
    }

    if (this.selectedFile()) {
      this.isProcessingBooking.set(true);
      this.isUploadingFile.set(true);
      this.uploadProgress.set(0);

      this.fileUploadService.upload(this.selectedFile()!).subscribe({
        next: (event: any) => {
          if (event.type === HttpEventType.UploadProgress) {
            this.uploadProgress.set(Math.round(100 * event.loaded / event.total));
          } else if (event.type === HttpEventType.Response) {
            const fileName = event.body.fileName;
            this.proceedWithBooking(app.id!, app.implementId!, fileName);
            this.isUploadingFile.set(false);
          }
        },
        error: (err) => {
          this.snackBar.open('File upload failed.', 'Error', { duration: 5000 });
          this.isProcessingBooking.set(false);
          this.isUploadingFile.set(false);
        }
      });
    } else {
      this.isProcessingBooking.set(true);
      this.proceedWithBooking(app.id!, app.implementId!, undefined);
    }
  }

  private proceedWithBooking(applicationId: number, implementId: number, cdrFilePath?: string) {
    const request: BookingRequest = {
      applicationId: applicationId,
      implementId: implementId,
      cdrNo: this.bookingModel.cdrNo,
      cdrBankName: this.bookingModel.cdrBankName,
      cdrAmount: this.bookingModel.cdrAmount,
      remarks: this.bookingModel.remarks,
      cdrFilePath: cdrFilePath || undefined,
      bookedByFirmId: this.bookingModel.bookedByFirmId || undefined,
      cdrDate: this.bookingModel.cdrDate,
      bookingDate: this.bookingModel.bookingDate,
      bookingReceiptNumber: this.bookingModel.bookingReceiptNumber
    };

    this.bookingService.processBooking(request)
      .pipe(finalize(() => this.isProcessingBooking.set(false)))
      .subscribe({
        next: () => {
          this.snackBar.open('Booking secured successfully!', 'Success', { duration: 5000 });
          this.loadDetails(applicationId);
        },
        error: (err) => {
          this.snackBar.open('Booking failed: ' + (err.error?.message || 'Server error'), 'Error', { duration: 5000 });
        }
      });
  }

  onExecuteAllotment() {
    const app = this.application();
    if (!app || !app.id) return;
    if (!this.allotmentLetterFeatureEnabled) {
      this.showAllotmentLetterFeatureDisabled();
      return;
    }
    if (this.isDistrictOfficerUser()) {
      this.snackBar.open('This Feature is not yet available for District Officers.', 'Close', {
        duration: 6000,
        horizontalPosition: 'right',
        verticalPosition: 'top'
      });
      return;
    }
    if (!this.allowWaitingListAllotment && !this.isBallotWinnerCategory(app.allotmentCategory)) {
      this.snackBar.open('Allotment letters can only be generated for ballot winners.', 'Close', { duration: 5000 });
      return;
    }
    if (!this.allotmentModel.number || !this.allotmentModel.date) {
      this.snackBar.open('Please enter Allotment Number and Date.', 'Close', { duration: 3000 });
      return;
    }

    this.isProcessingAllotment.set(true);
    this.snackBar.open('Generating Allotment Letter...', 'Processing', { duration: 2000 });

    const categoryForAllot = (app.allotmentCategory || this.allotmentModel.category).trim();

    const enrichedApp = {
      ...app,
      allotmentNumber: this.allotmentModel.number,
      allotmentDate: this.allotmentModel.date,
      allotmentCategory: categoryForAllot,
      allotmentQuotaNumber: this.allotmentModel.quotaNumber
    };

    this.generateAllotmentLetterPDF(enrichedApp).then(doc => {
      const pdfBlob = doc.output('blob');
      const pdfFile = new File([pdfBlob], `Allotment_Letter_${app.applicationNumber}.pdf`, { type: 'application/pdf' });

      this.snackBar.open('Uploading Allotment Letter...', 'Sync', { duration: 2000 });

      this.applicationService.uploadFile(pdfFile).subscribe({
        next: (uploadRes: any) => {
          const letterPath = uploadRes.fileName;
          this.applicationService.allot(
            app.id!, this.allotmentModel.number, categoryForAllot,
            this.allotmentModel.quotaNumber, this.allotmentModel.date, letterPath
          ).pipe(finalize(() => this.isProcessingAllotment.set(false)))
            .subscribe({
              next: (updated) => {
                this.application.set(updated);
                this.snackBar.open('Allotment processed & letter uploaded!', 'Success', { duration: 4000 });
                doc.save(`Allotment_Letter_${app.applicationNumber}.pdf`);
              },
              error: (err) => {
                console.error('Allotment API failed', err);
                this.snackBar.open('Letter uploaded but allotment failed.', 'Error', { duration: 5000 });
                doc.save(`Allotment_Letter_${app.applicationNumber}.pdf`);
              }
            });
        },
        error: (err) => {
          console.error('Upload failed', err);
          this.isProcessingAllotment.set(false);
          this.snackBar.open('Failed to upload letter.', 'Error', { duration: 5000 });
          doc.save(`Allotment_Letter_${app.applicationNumber}.pdf`);
        }
      });
    }).catch(err => {
      console.error('PDF generation failed', err);
      this.isProcessingAllotment.set(false);
      this.snackBar.open('Failed to generate allotment letter.', 'Error', { duration: 5000 });
    });
  }

  downloadAllotmentLetter() {
    const app = this.application();
    if (!app || this.isDownloadingAllotmentLetter()) return;
    if (!this.allotmentLetterFeatureEnabled) {
      this.showAllotmentLetterFeatureDisabled();
      return;
    }
    if (this.isDistrictOfficerUser()) {
      this.snackBar.open('This Feature is not yet available for District Officers.', 'Close', {
        duration: 6000,
        horizontalPosition: 'right',
        verticalPosition: 'top'
      });
      return;
    }
    if (!this.allowWaitingListAllotment && !this.isBallotWinnerCategory(app.allotmentCategory)) {
      this.snackBar.open('Allotment letter is only available for ballot winners.', 'Close', { duration: 5000 });
      return;
    }
    this.isDownloadingAllotmentLetter.set(true);
    this.generateAllotmentLetterPDF(app)
      .then(doc => {
        doc.save(`Allotment_Letter_${app.applicationNumber}.pdf`);
      })
      .catch(err => {
        console.error('PDF generation failed', err);
        this.snackBar.open('Failed to generate allotment letter.', 'Error', { duration: 5000 });
      })
      .finally(() => this.isDownloadingAllotmentLetter.set(false));
  }

  private async generateAllotmentLetterPDF(app: FarmerApplicationPayload): Promise<jsPDF> {
    const doc = new jsPDF('p', 'mm', 'a4');
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const m = 15;

    const identifier = (app.status === 'BOOKED' || (app.id && app.id >= 2079)) ? (app.uniqueImplementId || app.id) : app.applicationNumber;
    const qrText = `${window.location.origin}/verify-report?type=ALLOTMENT&id=${identifier}`;
    const qrDataUrl = await QRCode.toDataURL(qrText, { margin: 1, width: 120 });

    await this.buildUrduPage(doc, app, pw, ph, qrDataUrl);

    doc.addPage();
    this.buildEnglishPage(doc, app, pw, ph, m, qrDataUrl);

    return doc;
  }

  private formatAllotmentLetterDate(iso?: string | null): string {
    if (!iso) return '';
    const part = iso.includes('T') ? iso.slice(0, 10) : iso.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(part)) {
      const [y, m, d] = part.split('-');
      return `${d}/${m}/${y}`;
    }
    return iso;
  }

  private ballotMeetingDateFromHistory(app: FarmerApplicationPayload): string {
    const entry = app.history?.find(e => e.status === 'BALLOTED');
    if (entry?.timestamp) return this.formatAllotmentLetterDate(entry.timestamp);
    return '';
  }

  private async buildUrduPage(doc: jsPDF, app: FarmerApplicationPayload, pw: number, ph: number, qrDataUrl: string) {
    const dots = '................';
    const allotNum = app.allotmentNumber || dots;
    const murasilaNo = app.applicationNumber || dots;
    const morkha = this.formatAllotmentLetterDate(app.allotmentDate) || dots;
    const ballotMeetingDate = this.ballotMeetingDateFromHistory(app) || dots;
    const deadlineOffice = dots;
    const district = app.districtName || dots;
    const region = app.regionName || dots;
    const division = app.divisionName || dots;

    const container = document.createElement('div');
    container.style.cssText = 'position:fixed;left:-9999px;top:0;width:794px;height:1123px;background:#fff;padding:40px 50px;box-sizing:border-box;font-family:"Noto Nastaliq Urdu",serif;direction:rtl;';
    container.innerHTML = `
      <style>
        @import url('https://fonts.googleapis.com/css2?family=Noto+Nastaliq+Urdu:wght@400;700&display=swap');
        .allot-urdu * { font-family: 'Noto Nastaliq Urdu', serif; direction: rtl; }
        .allot-urdu .header { display:flex; justify-content:space-between; align-items:center; margin-bottom:8px; gap:10px; }
        .allot-urdu .header img { width:76px; height:76px; min-width:76px; min-height:76px; object-fit:contain; flex-shrink:0; display:block; }
        .allot-urdu .title-block { text-align:center; flex:1; min-width:0; padding:0 4px; }
        .allot-urdu .title-block h1 { font-size:17px; margin:0; font-weight:700; color:#1a5c2e; line-height:1.35; }
        .allot-urdu .title-block h2 { font-size:13px; margin:4px 0 0; font-weight:700; color:#1a5c2e; line-height:1.35; }
        .allot-urdu .title-block h3 { font-size:11px; margin:4px 0 0; color:#333; line-height:1.35; }
        .allot-urdu .sep { border:none; border-top:2px solid #1a5c2e; margin:12px 0; }
        .allot-urdu .urdu-fields-grid { display:grid; grid-template-columns:1fr 1fr 1fr; gap:14px 18px; margin-bottom:12px; }
        .allot-urdu .uf { min-width:0; display:flex; flex-direction:column; align-items:stretch; }
        .allot-urdu .uf-lbl { font-size:14px; line-height:1.45; text-align:center; margin-bottom:9px; color:#111; }
        .allot-urdu .uf-track {
          border-bottom:1px dashed #222;
          min-height:40px;
          display:flex;
          align-items:flex-end;
          justify-content:center;
          padding:8px 10px 12px;
          box-sizing:border-box;
          overflow:visible;
        }
        .allot-urdu .uf-track.uf-track-wide { min-height:44px; }
        .allot-urdu .uf-track.uf-track-multi { min-height:auto; padding:10px 10px 14px; align-items:flex-end; }
        .allot-urdu .uf-val {
          font-size:15px;
          line-height:1.55;
          text-align:center;
          max-width:100%;
          white-space:nowrap;
          overflow-x:hidden;
          overflow-y:visible;
          text-overflow:ellipsis;
          display:inline-block;
          vertical-align:bottom;
          padding-bottom:3px;
        }
        .allot-urdu .uf-val.uf-val-wrap {
          white-space:normal;
          word-break:break-word;
          line-height:1.6;
          overflow-x:hidden;
          overflow-y:visible;
          text-overflow:clip;
          padding-bottom:5px;
        }
        .allot-urdu .urdu-row-contact-grid { display:grid; grid-template-columns:1fr 1.2fr 1fr; gap:12px 14px; margin-bottom:14px; }
        .allot-urdu .body-text { font-size:15px; line-height:2.2; text-align:right; margin:15px 0; }
        .allot-urdu .copies { font-size:14px; line-height:2; margin:12px 0; text-align:right; }
        .allot-urdu .copies-title { font-weight:700; color:#1a5c2e; margin-bottom:6px; }
        .allot-urdu .copy-row { display:flex; justify-content:space-between; gap:16px; align-items:baseline; flex-wrap:wrap; }
        .allot-urdu .sig-block { display:flex; justify-content:space-between; align-items:flex-end; margin-top:24px; }
        .allot-urdu .sig-right { text-align:center; }
        .allot-urdu .sig-right .line { display:inline-block; width:200px; border-bottom:1px solid #000; margin-bottom:5px; }
        .allot-urdu .note-line { font-size:14px; line-height:2; text-align:right; margin-top:12px; font-weight:700; }
      </style>
      <div class="allot-urdu">
        <div class="header">
          <img src="report-assets/gov.jpg" onerror="this.style.display='none'" />
          <div class="title-block">
            <h1>الاٹمنٹ لیٹر برائے سکیم</h1>
            <h2>"پنجاب کلین ائیر پروگرام" برائے سال 2025-26</h2>
            <h3>شعبہ زرعی انجینئرنگ محکمہ زراعت حکومت پنجاب</h3>
          </div>
          <img src="report-assets/gov-logo.png" onerror="this.style.display='none'" />
        </div>

        <hr class="sep" />

        <div class="urdu-fields-grid">
          <div class="uf">
            <div class="uf-lbl">سیریل نمبر</div>
            <div class="uf-track"><span class="uf-val">${allotNum}</span></div>
          </div>
          <div class="uf">
            <div class="uf-lbl">مراسلہ نمبر</div>
            <div class="uf-track"><span class="uf-val">${murasilaNo}</span></div>
          </div>
          <div class="uf">
            <div class="uf-lbl">مورخہ</div>
            <div class="uf-track"><span class="uf-val">${morkha}</span></div>
          </div>
          <div class="uf">
            <div class="uf-lbl">مسمی</div>
            <div class="uf-track"><span class="uf-val">${app.farmerName || dots}</span></div>
          </div>
          <div class="uf">
            <div class="uf-lbl">ولد</div>
            <div class="uf-track"><span class="uf-val">${app.fatherName || dots}</span></div>
          </div>
          <div class="uf">
            <div class="uf-lbl">شناختی کارڈنمبر</div>
            <div class="uf-track"><span class="uf-val">${app.cnic || dots}</span></div>
          </div>
        </div>

        <div class="uf" style="margin-bottom:12px;">
          <div class="uf-lbl">ایڈریس</div>
          <div class="uf-track uf-track-multi uf-track-wide">
            <span class="uf-val uf-val-wrap">${app.address || dots}</span>
          </div>
        </div>

        <div class="urdu-row-contact-grid">
          <div class="uf">
            <div class="uf-lbl">رابطہ نمبر</div>
            <div class="uf-track"><span class="uf-val">${app.contactNumber || dots}</span></div>
          </div>
          <div class="uf">
            <div class="uf-lbl">بحوالہ آپ کی درخواست نمبر</div>
            <div class="uf-track"><span class="uf-val">${app.applicationNumber || dots}</span></div>
          </div>
          <div class="uf">
            <div class="uf-lbl">برائے ضلع</div>
            <div class="uf-track"><span class="uf-val">${district}</span></div>
          </div>
        </div>

        <hr class="sep" />

        <div class="body-text">
          عنوان بالا کے تحت آپ کو مطلع کیا جاتا ہے کہ مندرجہ بالا منصوبہ کے تحت ڈسٹرکٹ الاٹمنٹ کمیٹی ${district} کے منعقدہ اجلاس  مورخہ ${ballotMeetingDate} کو ہونے والی قرعہ اندازی میں پاک سیڈر/ سپر سیڈر پر سبسڈی کے لئے سیریل نمبر ${allotNum} پر آپ کامیاب قرار پائے ہیں۔ اس سبسڈی کے حصول کے لیے آپ سے گزارش ہے  کہ پاک سیڈر/ سپر سیڈر کی دس(10) یوم کے اندر بکنگ کروا کر  زیر دستخطی کے دفتر میں مورخہ ${deadlineOffice} تک فرم کی اصل بکنگ رسید بمعہ بینک سے حاصل کردہ اصل CDR/DD  بمطابق زمیندارہ حصہ برائے دفتر کاروائی دفتر ہذا کو جمع کروائیں۔ بصورت دیگر آپکی الاٹمنٹ منسوخ کر دی جائے گی اور ویٹنگ /Priority  لسٹ کے مطابق اگلے امیدوار کو پاک سیڈر / سپرسیڈر  الاٹ کر دیا جائے گااور کوئی عذر قبول نہ کیا جائے گا۔
        </div>

        <div class="note-line">نوٹ: 	28 منظور شدہ فرموں کی تفصیل گوشوارہ (الف)  پر درج ہے</div>

        <hr class="sep" />

        <div class="copies">
          <div class="copies-title">کاپی برائے اطلاع:</div>
          <div class="copy-row"><span>1.	ناظم اعلیٰ زراعت (فیلڈ) پنجاب لاہور پراجیکٹ ڈائریکٹر</span><span>۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔</span></div>
          <div class="copy-row"><span>2.	ایڈیشنل ڈائریکٹر جنرل (زرعی انجینئرنگ) ۔۔۔۔۔ ${region} ریجن ۔۔۔۔۔۔۔</span><span>اسسٹنٹ ڈائریکٹر زرعی انجینئرنگ</span></div>
          <div class="copy-row"><span>3.	ایڈیشنل ڈپٹی کمشنر (ریوینیو) ۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔۔</span><span>ڈسٹرکٹ۔۔۔۔۔۔۔۔۔۔۔۔ ${district}</span></div>
          <div class="copy-row"><span>4.	ڈائریکٹر زرعی انجینئرنگ ۔۔۔۔۔۔۔۔۔۔۔ ڈویژن۔۔۔۔۔۔۔۔۔۔۔۔۔ ${division}</span><span></span></div>
          <div class="copy-row"><span>5.	ڈپٹی ڈائریکٹر زرعی انجینئرنگ۔۔۔۔۔۔۔۔۔۔۔۔ ۔۔۔۔۔۔۔۔۔</span><span></span></div>
        </div>

        <div class="sig-block">
          <div><img src="${qrDataUrl}" style="width:90px;height:90px;" /></div>
          <div class="sig-right">
            <div class="line">&nbsp;</div>
            <div style="font-weight:700;">ڈپٹی ڈائریکٹر زرعی انجینئرنگ</div>
            <div>${district}</div>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(container);

    await new Promise(r => setTimeout(r, 1500));

    const canvas = await html2canvas(container, { scale: 2, useCORS: true, logging: false, backgroundColor: '#ffffff' });
    document.body.removeChild(container);

    const imgData = canvas.toDataURL('image/png');
    doc.addImage(imgData, 'PNG', 0, 0, pw, ph);
  }

  private buildEnglishPage(doc: jsPDF, app: FarmerApplicationPayload, pw: number, ph: number, m: number, qrDataUrl: string) {
    const logoMm = 26;
    const logoInset = 8;
    const logoY = 7;

    try {
      (doc as any).setAlpha(0.06);
      doc.addImage('report-assets/gov-logo.png', 'PNG', pw / 4, ph / 3.5, pw / 2, pw / 2);
      (doc as any).setAlpha(1);
    } catch (_) { }

    try {
      doc.addImage('report-assets/gov-logo.png', 'PNG', logoInset, logoY, logoMm, logoMm);
      doc.addImage('report-assets/gov.jpg', 'JPEG', pw - logoInset - logoMm, logoY, logoMm, logoMm);
    } catch (_) { }

    const titleMaxW = pw - 2 * m;
    const titleLineH = 4.1;
    let titleY = logoY + logoMm + 5;

    doc.setFont('times', 'bold');
    doc.setFontSize(8.5);
    const enTitle1 = doc.splitTextToSize(
      'FINAL ALLOTMENT FORM OF PAK/SUPER SEEDER UNDER PROJECT TITLED',
      titleMaxW
    );
    doc.text(enTitle1, pw / 2, titleY, { align: 'center' });
    titleY += enTitle1.length * titleLineH;

    doc.setFontSize(8.5);
    const enTitle2 = doc.splitTextToSize(
      '"PUNJAB CLEAN AIR PROGRAM (PCAP)" FOR THE YEAR 2025-26',
      titleMaxW
    );
    doc.text(enTitle2, pw / 2, titleY, { align: 'center' });
    titleY += enTitle2.length * titleLineH;

    doc.setFontSize(8);
    const enTitle3 = doc.splitTextToSize('by FIELD WING OF AGRICULTURE DEPARTMENT', titleMaxW);
    doc.text(enTitle3, pw / 2, titleY, { align: 'center' });
    titleY += enTitle3.length * titleLineH + 3;

    doc.setLineWidth(0.4);
    doc.line(m, titleY, pw - m, titleY);

    let y = titleY + 10;
    doc.setFont('times', 'normal');
    doc.setFontSize(11);

    const fields = [
      ['Name of Farmer', app.farmerName || 'N/A'],
      ["Father's Name", app.fatherName || 'N/A'],
      ['District', app.districtName || 'N/A'],
      ['Priority No.', String(app.allotmentQuotaNumber ?? 'N/A')],
      ['CNIC Number', app.cnic || 'N/A'],
      ['Phone No.', app.contactNumber || 'N/A'],
      ['Address', app.address || 'N/A'],
      ['Allotment No.', app.allotmentNumber || 'N/A'],
      ['Allotment Date', app.allotmentDate || 'N/A'],
      ['Category', app.allotmentCategory || 'N/A'],
    ];

    fields.forEach(([label, value]) => {
      doc.setFont('times', 'bold');
      doc.text(`${label}:`, m, y);
      doc.setFont('times', 'normal');
      doc.text(String(value), m + 45, y);
      y += 7;
    });

    y += 5;
    doc.setLineWidth(0.3);
    doc.line(m, y, pw - m, y);
    y += 5;

    const totalCost = app.totalCostPrice ?? 0;
    const govtShare = app.governmentShare ?? 0;
    const farmerCost = app.farmerShare ?? 0;

    autoTable(doc, {
      startY: y,
      margin: { left: m, right: m },
      head: [['Sr.', 'Implement Name', 'Allotment Details', 'Total Amount (Rs)', 'Govt Share (Rs)', 'Farmer Share (Rs)']],
      body: [[
        '1',
        app.implementName || 'N/A',
        `${app.allotmentCategory || 'N/A'} / P-${app.allotmentQuotaNumber ?? '-'} / ${app.allotmentDate || 'N/A'}`,
        totalCost.toLocaleString(),
        govtShare.toLocaleString(),
        farmerCost.toLocaleString()
      ]],
      theme: 'grid',
      headStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: 'bold', fontSize: 9, halign: 'center', lineWidth: 0.1, lineColor: [180, 180, 180] },
      bodyStyles: { fontSize: 9, textColor: [0, 0, 0], lineWidth: 0.1, lineColor: [180, 180, 180] },
      columnStyles: { 0: { halign: 'center', cellWidth: 12 } }
    });

    y = (doc as any).lastAutoTable.finalY + 20;

    doc.setFont('times', 'normal');
    doc.setFontSize(9);
    const disclaimer = 'Note: This allotment letter is non-transferable and subject to verification. The farmer must deposit the required share within the stipulated time. Failure to do so may result in cancellation of the allotment.';
    const splitDisclaimer = doc.splitTextToSize(disclaimer, pw - m * 2);
    doc.text(splitDisclaimer, m, y);

    const sigBlockY = Math.max(y + 25, ph - 55);

    try {
      doc.addImage(qrDataUrl, 'PNG', pw / 2 - 15, sigBlockY - 20, 30, 30);
    } catch (_) { }

    doc.setFont('times', 'bold');
    doc.setFontSize(10);

    doc.text('____________________________', m, sigBlockY);
    doc.text('Farmer Signature', m, sigBlockY + 6);

    doc.text('____________________________', pw - m, sigBlockY, { align: 'right' });
    doc.text('Assistant Director', pw - m, sigBlockY + 6, { align: 'right' });
    doc.text('Agricultural Engineering', pw - m, sigBlockY + 12, { align: 'right' });
    doc.text(app.districtName || '', pw - m, sigBlockY + 18, { align: 'right' });
  }

  onStartQIC(app: FarmerApplicationPayload) {
    if (!app.id) return;

    this.router.navigate(['/portal/quality-inspection/form', app.id], {
      queryParams: { appNo: app.applicationNumber }
    });
  }

  isDicDecisionWizardActive = signal(false);
  dicDecisionProcess = signal<'ACCEPT' | 'DEFER' | null>(null);
  dicDeferRemarks = signal('');
  dicApprovalRemarks = signal('');
  signedDicFile: File | null = null;
  signedEsScreeningFile: File | null = null;

  async onStartDIC(app: any) {
    if (app.status === 'DIC_IN_PROGRESS') {
      this.isDicDecisionWizardActive.set(true);
      return;
    }
    this.generateDicReport(app);
  }

  closeDicWizard() {
    this.isDicDecisionWizardActive.set(false);
    this.dicDecisionProcess.set(null);
    this.signedDicFile = null;
    this.signedEsScreeningFile = null;
    this.dicDeferRemarks.set('');
    this.dicApprovalRemarks.set('');
  }

  onSignedFileSelected(event: any) {
    const file = event.target.files[0];
    if (file && file.type === 'application/pdf') {
      this.signedDicFile = file;
    } else {
      this.snackBar.open('Please select a valid PDF file.', 'Error', { duration: 3000 });
    }
  }

  onSignedEsFileSelected(event: any) {
    const file = event.target.files[0];
    if (file && file.type === 'application/pdf') {
      this.signedEsScreeningFile = file;
    } else {
      this.snackBar.open('Please select a valid PDF file.', 'Error', { duration: 3000 });
    }
  }

  submitDicApproval() {
    const app = this.application();
    if (!app || !this.signedDicFile || !this.signedEsScreeningFile) return;

    this.isGeneratingReport.set(true);
    this.snackBar.open('Archiving Official Signed Dossiers...', 'Sync', { duration: 2000 });

    forkJoin({
      dicReport: this.applicationService.uploadFile(this.signedDicFile),
      esScreening: this.applicationService.uploadFile(this.signedEsScreeningFile)
    }).subscribe({
      next: (responses: any) => {
        const signedDicReportPath = responses.dicReport.fileName;
        const signedEsScreeningReportPath = responses.esScreening.fileName;
        const remarks = this.dicApprovalRemarks();

        this.applicationService.approveDic(app.id!, signedDicReportPath, signedEsScreeningReportPath, remarks).subscribe({
          next: (updated) => {
            this.application.set(updated);
            this.isGeneratingReport.set(false);
            this.closeDicWizard();
            this.snackBar.open('DIC Inspection Accepted & Finalized!', 'Success', { duration: 4000 });
          },
          error: (err) => {
            this.isGeneratingReport.set(false);
            this.snackBar.open('Approval failed: ' + (err.error?.message || 'Server error'), 'Error', { duration: 5000 });
          }
        });
      },
      error: () => {
        this.isGeneratingReport.set(false);
        this.snackBar.open('One or more dossier uploads failed.', 'Error', { duration: 4000 });
      }
    });
  }

  submitDicDeferral() {
    const app = this.application();
    if (!app || !this.dicDeferRemarks().trim()) return;

    this.isGeneratingReport.set(true);
    this.applicationService.deferDic(app.id!, this.dicDeferRemarks()).subscribe({
      next: (updated) => {
        this.application.set(updated);
        this.isGeneratingReport.set(false);
        this.closeDicWizard();
        this.snackBar.open('DIC Inspection Deferred Successfully', 'Deferred', { duration: 4000 });
      },
      error: (err) => {
        this.isGeneratingReport.set(false);
        this.snackBar.open('Defer failed: ' + (err.error?.message || 'Server error'), 'Error', { duration: 5000 });
      }
    });
  }

  isGeneratingReport = signal(false);
  generateDicReport(app: FarmerApplicationPayload) {
    if (!app || !app.id) return;

    this.isGeneratingReport.set(true);
    this.snackBar.open('Acquiring convener authorization...', 'Processing', { duration: 1500 });

    this.applicationService.getConcernConvener(app.id).subscribe({
      next: (convener) => this.generateDicReportFinal(app, convener),
      error: () => {
        console.warn('Convener details not found, using defaults.');
        this.generateDicReportFinal(app, null);
      }
    });
  }

  private generateDicReportFinal(app: FarmerApplicationPayload, convener: any) {
    try {
      const doc = new jsPDF('p', 'mm', 'a4');
      const pageWidth = doc.internal.pageSize.getWidth();
      const margin = 15;

      const baseUrl = window.location.origin;
      const identifier = (app.status === 'BOOKED' || (app.id && app.id >= 2079)) ? (app.uniqueImplementId || app.id) : app.applicationNumber;
      const qrText = `${baseUrl}/verify-report?type=DIC&id=${identifier}`;

      QRCode.toDataURL(qrText, { margin: 1, width: 100 }).then(qrDataUrl => {
        // Watermark (Centered, Faded)
        try {
          const pageHeight = doc.internal.pageSize.getHeight();
          (doc as any).setAlpha(0.08); // Very light watermark
          doc.addImage('report-assets/gov-logo.png', 'PNG', pageWidth / 4, pageHeight / 3.5, pageWidth / 2, pageWidth / 2);
          (doc as any).setAlpha(1); // Reset alpha
        } catch (e) { }

        // Headers & Logos
        try {
          doc.addImage('report-assets/gov-logo.png', 'PNG', 8, 8, 25, 25);
          doc.addImage('report-assets/gov.jpg', 'JPEG', pageWidth - 8 - 25, 8, 25, 25);
        } catch (e) { console.warn('Logos not found for PDF'); }

        doc.setFont('times', 'bold');
        doc.setFontSize(15);
        doc.text('DISTRICT INSPECTION COMMITTEE (DIC) REPORT', pageWidth / 2, 18, { align: 'center' });
        doc.setFontSize(10);
        doc.text('FOR THE PROJECT TITLED', pageWidth / 2, 24, { align: 'center' });
        doc.setFontSize(11);
        doc.text('“PUNJAB CLEAN AIR PROGRAM – AGRICULTURE COMPONENT”', pageWidth / 2, 30, { align: 'center' });
        doc.setFontSize(10);
        doc.text('FIELD WING OF AGRICULTURE DEPARTMENT', pageWidth / 2, 36, { align: 'center' });

        doc.setLineWidth(0.5);
        doc.line(margin, 42, pageWidth - margin, 42);

        doc.setFont('times', 'normal');
        const reportDate = new Date().toLocaleDateString('en-GB').replace(/\//g, '-');

        doc.text(`DIC No. DIC-${app.applicationNumber?.replace('APP-', '')}`, margin, 52);
        doc.text(`Printed On: ${reportDate}`, pageWidth - margin, 52, { align: 'right' });

        doc.text(`Farmer District: ${app.districtName || 'N/A'}`, margin, 60);
        doc.text(`Firm: ${app.bookedByFirmName || 'N/A'}`, pageWidth - margin, 60, { align: 'right' });

        doc.setFont('times', 'bold');
        doc.text(`machine / implement: ${app.implementName}`, margin, 68);

        // Main Table (7 columns)
        autoTable(doc, {
          startY: 75,
          margin: { left: margin, right: margin },
          head: [['Sr. No.', 'Allottee Name', 'CNIC', 'Mailing Address', 'Tehsil', 'machine / implement ID', 'Tracker IMEI No.']],
          body: [['1', app.farmerName || 'N/A', app.cnic || 'N/A', app.address || 'N/A', app.markazName || 'N/A', app.uniqueImplementId || 'N/A', app.trackerImei || 'N/A']],
          theme: 'grid',
          headStyles: { fillColor: [245, 245, 245], textColor: [0, 0, 0], fontStyle: 'bold', fontSize: 9, halign: 'center', valign: 'middle', lineWidth: 0.1, lineColor: [200, 200, 200] },
          bodyStyles: { fontSize: 9, textColor: [0, 0, 0], lineWidth: 0.1, lineColor: [200, 200, 200] },
          columnStyles: { 0: { halign: 'center', cellWidth: 12 }, 1: { cellWidth: 30 }, 2: { cellWidth: 28 }, 3: { cellWidth: 35 }, 4: { cellWidth: 20 }, 5: { cellWidth: 30 }, 6: { cellWidth: 25 } }
        });

        let finalY = (doc as any).lastAutoTable.finalY + 15;

        // Certification Text
        const certText = `It is certified that the delivery of the machinery /implement permitted by the Quality Inspection Committee (QIC) has been verified by District Inspection Committee (DIC) constituted by the Agriculture Department, Government of the Punjab vide No SOA(P) 3-13/2025 dated 07.08.2025. The unique implement ID Plate and QR Code printed by the QIC has also been verified on the implement along with tracker installation on the machine / implement. The DIC recommends to release the farmers share to the firm.`;
        doc.setFont('times', 'normal'); doc.setFontSize(10);
        const splitText = doc.splitTextToSize(certText, pageWidth - (margin * 2));
        doc.text(splitText, margin, finalY);

        finalY += (splitText.length * 5) + 20;

        // Signatures Section
        doc.setFont('times', 'bold'); doc.setFontSize(10);
        doc.text('Signature/Thumb Impression of Beneficiary : ____________________________', margin, finalY);
        doc.addImage(qrDataUrl, 'PNG', pageWidth - margin - 35, finalY - 25, 35, 35);

        // Footer Signatories (Members) - 2x2 Grid Layout
        finalY += 30;
        const colCenterLeft = margin + (pageWidth - margin * 2) / 4;
        const colCenterRight = pageWidth - margin - (pageWidth - margin * 2) / 4;
        doc.setFontSize(8);

        doc.text('Rep of Deputy Director Agriculture', colCenterLeft, finalY, { align: 'center' });
        doc.text('(Water Management) ' + (app.districtName || ''), colCenterLeft, finalY + 4, { align: 'center' });
        doc.text('(Member)', colCenterLeft, finalY + 8, { align: 'center' });

        doc.text('Assistant Director Agricultural Engineering', colCenterRight, finalY, { align: 'center' });
        doc.text(app.districtName || '', colCenterRight, finalY + 4, { align: 'center' });
        doc.text('(Member / Secretary)', colCenterRight, finalY + 8, { align: 'center' });

        finalY += 22;
        doc.text('Rep of PISMC / NESPAK', colCenterLeft, finalY, { align: 'center' });
        doc.text(app.districtName || '', colCenterLeft, finalY + 4, { align: 'center' });
        doc.text('(Member)', colCenterLeft, finalY + 8, { align: 'center' });

        const secretaryY = finalY;

        finalY += 20;
        doc.setFontSize(10);
        doc.text(`NO. ________________________`, margin, finalY);
        doc.text(`Dated  _________________`, pageWidth / 2 - 10, finalY);

        finalY += 10; doc.setFont('times', 'normal');
        doc.text('Copy for information to.', margin, finalY);

        finalY += 5;
        const copies = ['1. The Director General Agricultural (Field) Punjab, Lahore', '2-5. All Committee Members.', `6. M/S ${app.bookedByFirmName || 'N/A'}`];
        copies.forEach((text, line) => { doc.text(text, margin + 5, finalY + (line * 5)); });

        // Convener Signature (DD AE or fetched title)
        doc.setFont('times', 'bold');
        doc.setFontSize(9);
        doc.text(convener?.designation || 'Deputy Director Agricultural Engineering', colCenterRight, secretaryY, { align: 'center' });
        doc.text(app.districtName || '', colCenterRight, secretaryY + 4, { align: 'center' });
        doc.text('(Convener)', colCenterRight, secretaryY + 8, { align: 'center' });

        // NEW: Upload and Save DIC Report to Database
        const pdfBlob = doc.output('blob');
        const pdfFile = new File([pdfBlob], `DIC_Report_${app.applicationNumber}.pdf`, { type: 'application/pdf' });

        this.snackBar.open('Uploading DIC Performa to Server...', 'Sync', { duration: 1500 });

        this.applicationService.uploadFile(pdfFile).subscribe({
          next: (uploadRes: any) => {
            const reportPath = uploadRes.fileName;
            this.applicationService.startDicInspection(app.id!, reportPath).subscribe({
              next: (updatedApp) => {
                this.application.set(updatedApp);
                this.isGeneratingReport.set(false);
                this.snackBar.open(`DIC & ES Screening Reports Generated!`, 'Success', { duration: 4000 });

                // 1. Download DIC Report (PDF)
                doc.save(`DIC_Report_${app.applicationNumber}.pdf`);

                // 2. Download ES Screening Document (DOCX) via Authorized Service
                if (updatedApp.esScreeningReportPath) {
                  this.downloadAttachment(updatedApp.esScreeningReportPath);
                }
              },
              error: (err) => {
                console.error('Failed to update DIC status', err);
                this.isGeneratingReport.set(false);
                this.snackBar.open('Report uploaded, but status update failed.', 'Warning', { duration: 5000 });
                doc.save(`DIC_Report_${app.applicationNumber}.pdf`);
              }
            });
          },
          error: (err) => {
            console.error('File upload failed', err);
            this.isGeneratingReport.set(false);
            this.snackBar.open('Failed to upload report to server.', 'Error', { duration: 5000 });
            // Fallback: Local download only
            doc.save(`DIC_Report_${app.applicationNumber}.pdf`);
          }
        });
      });
    } catch (err) {
      console.error('Report generation failed', err);
      this.isGeneratingReport.set(false);
      this.snackBar.open('Failed to generate report.', 'Error', { duration: 5000 });
    }
  }
  startEdit(field: string, val: any) {
    this.editingField.set(field);
    this.editModel[field] = val;
  }

  cancelEdit() {
    this.editingField.set(null);
  }

  saveEdit(field: string) {
    const app = this.application();
    if (!app || !app.id) return;

    const updatePayload: any = {};
    updatePayload[field] = this.editModel[field];

    this.isUpdatingField.set(true);
    this.applicationService.update(app.id, updatePayload)
      .pipe(finalize(() => this.isUpdatingField.set(false)))
      .subscribe({
        next: (updated) => {
          this.application.set(updated);
          this.editingField.set(null);

          // Enhanced success feedback
          const fieldLabel = field.replace(/([A-Z])/g, ' $1').toLowerCase();
          this.snackBar.open(`Excellent! The ${fieldLabel} has been updated successfully.`, 'Dismiss', {
            duration: 4000,
            horizontalPosition: 'right',
            verticalPosition: 'top',
            panelClass: ['premium-success-snackbar']
          });
        },
        error: (err) => {
          this.snackBar.open('Update failed: ' + (err.error?.message || 'Server error'), 'Close', { duration: 5000 });
        }
      });
  }

  async generateReport() {
    const app = this.application();
    if (!app) return;

    this.isGeneratingReport.set(true);
    this.snackBar.open('Assembling Official Dossier...', 'Processing', { duration: 1500 });

    const doc = new jsPDF('p', 'mm', 'a4');
    const pageWidth = doc.internal.pageSize.getWidth();
    const margin = 15;

    // Header Section with Logos
    const logoLeft = 'report-assets/gov-logo.png';
    const logoRight = 'report-assets/gov.jpg';

    try {
      doc.addImage(logoLeft, 'PNG', margin, 10, 22, 22);
      doc.addImage(logoRight, 'JPEG', pageWidth - margin - 25, 10, 25, 25);
    } catch (e) {
      console.warn('Could not add logos', e);
    }

    doc.setFont('times', 'bold');
    doc.setFontSize(14);
    doc.text('APPLICATION DOSSIER - PUNJAB CLEAN AIR PROGRAM', pageWidth / 2, 16, { align: 'center' });
    doc.setFontSize(10);
    doc.text('AGRICULTURE COMPONENT - FIELD WING', pageWidth / 2, 22, { align: 'center' });

    doc.setDrawColor(0);
    doc.setLineWidth(0.5);
    doc.line(margin, 40, pageWidth - margin, 40);

    // Profile Info
    doc.setFontSize(12);
    doc.text('Applicant Profile', margin, 50);

    autoTable(doc, {
      startY: 55,
      body: [
        ['Full Name', `${app.farmerName || 'N/A'}`],
        ['Father Name', `${app.fatherName || 'N/A'}`],
        ['CNIC Number', `${app.cnic || 'N/A'}`],
        ['Contact Number', `${app.contactNumber || 'N/A'}`],
        ['Farmer District', `${app.districtName || 'N/A'}`],
        ['Division', `${app.divisionName || 'N/A'}`]
      ],
      theme: 'grid',
      styles: { font: 'times', fontSize: 10 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 40 } }
    });

    // Machine Info
    let finalY = (doc as any).lastAutoTable.finalY + 10;
    doc.text('Equipment & Machine / implement Details', margin, finalY);

    autoTable(doc, {
      startY: finalY + 5,
      body: [
        ['machine / implement', `${app.implementName || 'N/A'}`],
        ['Unique machine / implement ID', `${app.uniqueImplementId || 'Pending'}`],
        ['Tractor HP / Model', `${app.tractorHP || 'N/A'} HP / ${app.tractorModel || 'N/A'}`],
        ['Project Type', `${app.projectTypeName || 'N/A'}`],
        ['Land Area', `${app.landArea || 0} ${app.landUnit || 'Acres'}`]
      ],
      theme: 'grid',
      styles: { font: 'times', fontSize: 10 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 40 } }
    });

    // Verification QR Section
    finalY = (doc as any).lastAutoTable.finalY + 15;
    doc.setFontSize(12);
    doc.text('Digital Verification QR Code', margin, finalY);

    const qrUrl = this.qrCodeDataUrl();
    if (qrUrl) {
      doc.addImage(qrUrl, 'PNG', margin, finalY + 5, 40, 40);
    }

    doc.setFontSize(9);
    doc.setFont('times', 'normal');
    const certText = `The unique machine / implement ID Plate and tracker with QR code have been installed on each machine / implement. This QR code contains authenticated application data for field verification via Punjab Clean Air mobile apps.`;
    const splitCertText = doc.splitTextToSize(certText, pageWidth - margin * 2 - 50);
    doc.text(splitCertText, margin + 50, finalY + 15);

    doc.save(`Application_${app.applicationNumber}.pdf`);

    setTimeout(() => {
      this.isGeneratingReport.set(false);
      this.snackBar.open('Dossier Generated Successfully', 'Success', { duration: 3000 });
    }, 800);
  }

  isPhaseActive(phase: any): boolean {
    const app = this.application();
    if (!app) return false;
    const currentStatus = app.status;
    const phaseIndex = this.phases.indexOf(phase);
    const currentIndex = this.phases.findIndex(p => p.statuses.includes(currentStatus));

    // If the phase is completed, it's not the active (current) one
    if (this.isPhaseCompleted(phase)) return false;

    // A phase is active if it's the current one determined by global status...
    if (phaseIndex === currentIndex) return true;

    // Allotment is active when Balloting is completed (status BALLOTED)
    if (phase.key === 'ALLOTMENT' && currentStatus === 'BALLOTED') return true;

    // Booking is active when Allotment is completed (status ALLOTED)
    if (phase.key === 'BOOKING' && currentStatus === 'ALLOTED') return true;

    // ...OR if the application has pushed into this phase via local logic but global status lags
    if (phase.key === 'SUBSIDY' && this.isPhaseCompleted(this.phases[5])) {
      return currentIndex <= 5; // Subsidy active if DIC is done and global is still at or before DIC
    }

    return false;
  }

  isPhaseCompleted(phase: any): boolean {
    const app = this.application();
    if (!app) return false;
    const currentStatus = app.status;
    const phaseIndex = this.phases.indexOf(phase);
    const currentIndex = this.phases.findIndex(p => p.statuses.includes(currentStatus));

    // Normal progress via global status
    if (currentIndex > phaseIndex) return true;
    if (phaseIndex === currentIndex && ['BALLOTED', 'ALLOTED', 'QIC_APPROVED', 'DIC_APPROVED', 'SUBSIDY_PAID', 'COMPLETED'].includes(currentStatus)) return true;

    // Special Decoupled Logic for QIC
    if (phase.key === 'INSPECTION' && (app.localDecision === 'PASSED' || app.localDecision === 'DEFERRED' || app.localDecision === 'DEFFERED')) {
      return true;
    }

    // DIC completed if we are at Subsidy or later
    if (phase.key === 'DIC_INSPECTION' && ['REQUEST_INVOICE', 'SUBSIDY_PAID', 'COMPLETED'].includes(currentStatus)) {
      return true;
    }

    // Subsidy (Farmer Share) is completed if it's paid
    if (phase.key === 'SUBSIDY' && ['SUBSIDY_PAID', 'COMPLETED'].includes(currentStatus)) {
      return true;
    }

    // Application is functionally completed if subsidy is paid
    if (phase.key === 'COMPLETED' && currentStatus === 'SUBSIDY_PAID') {
      return true;
    }

    return false;
  }

  goBack() {
    this.router.navigate(['/portal/applications']);
  }

  onRejectDIC(app: FarmerApplicationPayload) {
    const remarks = prompt('Please provide final REJECTION remarks for this machinery unit:');
    if (remarks === null) return;
    if (!remarks.trim()) {
      alert('Remarks are mandatory for rejection.');
      return;
    }

    this.isGeneratingReport.set(true);
    this.applicationService.rejectDic(app.id!, remarks).subscribe({
      next: (updated) => {
        this.application.set(updated);
        this.isGeneratingReport.set(false);
        this.snackBar.open('Machinery Unit REJECTED officially.', 'Rejected', { duration: 4000 });
      },
      error: (err) => {
        this.isGeneratingReport.set(false);
        this.snackBar.open('Failed to reject: ' + (err.error?.message || 'Server error'), 'Error', { duration: 5000 });
      }
    });
  }

  getStepStatusLabel(phase: any): string {
    const app = this.application();
    if (!app) return 'Pending';
    const currentStatus = app.status;

    if (this.isPhaseCompleted(phase)) return 'Completed';
    if (this.isPhaseActive(phase)) {
      if (phase.key === 'BOOKING' && currentStatus === 'ALLOTED') return 'Pending';
      if (phase.key === 'ALLOTMENT' && currentStatus === 'BALLOTED') return 'Pending';
      if (phase.key === 'INSPECTION' && (currentStatus === 'BOOKED' || currentStatus === 'QIC_PENDING') && this.hasStartInspectionFeature()) {
        return 'Ready for Inspection';
      }
      if (currentStatus === 'QIC_REQUESTED') return 'Pending convener review...';
      return 'In Progress';
    }
    return 'Pending';
  }

  getHistoryAttachmentPath(item: any): string | null {
    if (!item) return null;
    if (item.attachmentPath) {
      return item.attachmentPath;
    }
    if (item.remarks && item.remarks.includes('[File: ') && item.remarks.includes(']')) {
      const startIdx = item.remarks.indexOf('[File: ') + 7;
      const endIdx = item.remarks.indexOf(']', startIdx);
      if (endIdx > startIdx) {
        return item.remarks.substring(startIdx, endIdx);
      }
    }
    return null;
  }

  downloadAttachment(path: string) {
    if (!path) return;

    this.snackBar.open('Initializing specialized file stream...', 'Download', { duration: 2000 });
    this.fileUploadService.download(path).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = path;
        link.click();
        window.URL.revokeObjectURL(url);
      },
      error: () => this.snackBar.open('Failed to download dossier.', 'Error', { duration: 4000 })
    });
  }

  /**
   * Opens Google Maps at the tracker’s last known position (same data source as Machines Live Reporting).
   */
  onViewMap(app: FarmerApplicationPayload) {
    const imei = (app.trackerImei ?? '').trim();
    if (!imei || imei === 'PENDING') return;

    this.isOpeningMap.set(true);
    this.machineLiveReportService
      .getLiveReports(0, 1, {
        imei,
        reportSourceModes: ['GPS'],
        sortBy: 'GPS_TIMESTAMP',
        sortDirection: 'DESC'
      })
      .pipe(finalize(() => this.isOpeningMap.set(false)))
      .subscribe({
        next: (res) => {
          const row = res.content?.[0];
          const lat = row?.latitude;
          const lng = row?.longitude;
          if (lat != null && lng != null && (lat !== 0 || lng !== 0)) {
            window.open(`https://www.google.com/maps?q=${lat},${lng}`, '_blank');
            return;
          }
          this.snackBar.open('No GPS position available for this tracker yet.', 'Dismiss', { duration: 5000 });
        },
        error: () => {
          this.snackBar.open('Could not load tracker location.', 'Dismiss', { duration: 5000 });
        }
      });
  }
}
