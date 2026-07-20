import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatPaginatorModule, PageEvent } from '@angular/material/paginator';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { FleetService, Fleet } from '../../../core/services/fleet.service';
import { DistrictService, District } from '../../../core/services/district.service';
import { ProjectService } from '../../../core/services/project.service';
import { Project } from '../../../core/models/project.model';
import { AssignProjectDialogComponent } from './assign-project-dialog.component';
import { FleetAttachTrackerDialogComponent } from './fleet-attach-tracker-dialog.component';
import { ReplaceUnderscorePipe } from './replace-underscore.pipe';
import { finalize } from 'rxjs';

@Component({
  selector: 'app-machines-registration',
  standalone: true,
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    MatTableModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    MatSelectModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatPaginatorModule,
    MatDialogModule,
    AssignProjectDialogComponent,
    FleetAttachTrackerDialogComponent,
    ReplaceUnderscorePipe
  ],
  template: `
    <div class="manage-container">
      <div class="loader-overlay" *ngIf="isLoading()">
        <div class="loader-container">
          <mat-spinner diameter="50" strokeWidth="5"></mat-spinner>
          <div class="loader-text">
            <h3>Loading Machinery</h3>
            <p>Syncing registered machinery and status tracking...</p>
          </div>
        </div>
      </div>

      <div class="header-section">
        <h1 class="page-title">Machines Registrations</h1>
      </div>

      <!-- Filters Section -->
      <mat-card class="filter-card">
        <div class="filter-grid">
          <mat-form-field appearance="outline">
            <mat-label>Search Farmer / CNIC</mat-label>
            <input matInput [(ngModel)]="searchQuery" (input)="applyFilters()" placeholder="e.g. CNIC or Name">
            <mat-icon matSuffix>search</mat-icon>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Filter by District</mat-label>
            <mat-select [(ngModel)]="selectedDistrict" (selectionChange)="applyFilters()">
              <mat-option value="All">All Districts</mat-option>
              <mat-option *ngFor="let dist of districts()" [value]="dist.name">{{dist.name}}</mat-option>
            </mat-select>
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Filter by Status</mat-label>
            <mat-select [(ngModel)]="selectedStatus" (selectionChange)="applyFilters()">
              <mat-option value="All">All Statuses</mat-option>
              <mat-option *ngFor="let status of statuses" [value]="status">{{status | replaceUnderscore}}</mat-option>
            </mat-select>
          </mat-form-field>
        </div>
      </mat-card>

      <!-- Data Table Card -->
      <mat-card class="table-card">
        <table mat-table [dataSource]="filteredFleets()">
          
          <ng-container matColumnDef="name">
            <th mat-header-cell *matHeaderCellDef class="text-center"> Name </th>
            <td mat-cell *matCellDef="let element" class="text-center">
              <span class="farmer-name">{{element.farmerName}}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="cnic">
            <th mat-header-cell *matHeaderCellDef class="text-center"> CNIC </th>
            <td mat-cell *matCellDef="let element" class="text-center">
              <span class="farmer-meta">{{formatCnic(element.farmerCnic)}}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="phone">
            <th mat-header-cell *matHeaderCellDef class="text-center"> Mobile Number </th>
            <td mat-cell *matCellDef="let element" class="text-center">
              <span class="farmer-meta">{{formatMobile(element.farmerPhone)}}</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="implement">
            <th mat-header-cell *matHeaderCellDef class="text-center"> Implement Spec </th>
            <td mat-cell *matCellDef="let element" class="text-center">
              <div class="implement-info">
                <span class="imp-en">{{element.implementName}}</span>
                <span class="imp-urUr" dir="rtl">{{element.implementNameUr}}</span>
              </div>
            </td>
          </ng-container>

          <ng-container matColumnDef="district">
            <th mat-header-cell *matHeaderCellDef class="text-center"> District </th>
            <td mat-cell *matCellDef="let element" class="text-center"> {{element.districtName}} </td>
          </ng-container>

          <ng-container matColumnDef="project">
            <th mat-header-cell *matHeaderCellDef class="text-center"> Assigned Project </th>
            <td mat-cell *matCellDef="let element" class="text-center">
              <div class="project-info-cell" *ngIf="element.projectName" style="display: flex; align-items: center; justify-content: center; gap: 8px;">
                <img *ngIf="element.projectLogo" [src]="element.projectLogo" style="width: 24px; height: 24px; border-radius: 4px; object-fit: cover;" />
                <span style="font-weight: 500;">{{element.projectShortName || element.projectName}}</span>
              </div>
              <span class="muted" *ngIf="!element.projectName" style="color: #999; font-style: italic;">Not Assigned</span>
            </td>
          </ng-container>

          <ng-container matColumnDef="status">
            <th mat-header-cell *matHeaderCellDef class="text-center"> Fleet Status </th>
            <td mat-cell *matCellDef="let element" class="text-center">
              <span class="status-badge" [ngClass]="element.status.toLowerCase()">
                {{element.status | replaceUnderscore}}
              </span>
            </td>
          </ng-container>

          <ng-container matColumnDef="actions">
            <th mat-header-cell *matHeaderCellDef class="text-center"> Actions </th>
            <td mat-cell *matCellDef="let element" class="text-center">
              <div class="action-cell-container" style="display: flex; align-items: center; justify-content: center; gap: 8px;">
                <mat-select [(value)]="element.selectedAction" (selectionChange)="onActionSelect(element, $event.value)" placeholder="Actions" class="inline-select" panelWidth="220px">
                  <mat-select-trigger>
                    <div style="display: flex; align-items: center; gap: 12px; white-space: nowrap;">
                      <mat-icon *ngIf="element.selectedAction" style="font-size: 20px; width: 20px; height: 20px; min-width: 20px; color: #555; display: inline-flex; align-items: center; justify-content: center; margin: 0;">{{ getStatusIcon(element.selectedAction) }}</mat-icon>
                      <span style="font-weight: 500; font-size: 13px;">{{ element.selectedAction ? (element.selectedAction === 'ASSIGN_PROJECT' ? 'Assign Project' : (element.selectedAction | replaceUnderscore)) : 'Actions' }}</span>
                    </div>
                  </mat-select-trigger>
                  
                  <mat-option *ngFor="let opt of actionOptions" [value]="opt.value" [style.border-bottom]="opt.value === 'ASSIGN_PROJECT' ? '1px solid #eee' : null">
                    <div style="display: flex; align-items: center; gap: 12px; white-space: nowrap; width: 100%;">
                      <mat-icon [style.color]="opt.color" style="font-size: 20px; width: 20px; height: 20px; min-width: 20px; display: inline-flex; align-items: center; justify-content: center; margin: 0;">{{ opt.icon }}</mat-icon>
                      <span [style.color]="opt.value === 'ASSIGN_PROJECT' ? '#3b82f6' : '#333'" [style.font-weight]="opt.value === 'ASSIGN_PROJECT' ? '600' : 'normal'" style="font-size: 13px;">{{ opt.label }}</span>
                    </div>
                  </mat-option>
                </mat-select>

                <button mat-flat-button color="primary" 
                        [disabled]="!element.selectedAction"
                        (click)="onApplyAction(element)"
                        class="action-btn"
                        style="height: 32px; line-height: 32px; font-size: 12px; padding: 0 12px;">
                  Apply
                </button>
              </div>
            </td>
          </ng-container>

          <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
          <tr mat-row *matRowDef="let row; columns: displayedColumns;"></tr>
        </table>

        <div *ngIf="filteredFleets().length === 0" class="empty-state">
          No machinery registrations match your filters.
        </div>

        <mat-paginator [length]="totalElements()" 
                       [pageSize]="pageSize()" 
                       [pageSizeOptions]="[10, 25, 50, 100]" 
                       (page)="onPageChange($event)">
        </mat-paginator>
      </mat-card>
    </div>
  `,
  styles: [`
    .manage-container {
      position: relative;
      padding: 24px;
      min-height: 400px;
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
    }
    .header-section {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 24px;
    }
    .page-title {
      font-size: 24px;
      font-weight: 500;
      color: #333;
      margin: 0;
    }
    .filter-card {
      padding: 16px;
      margin-bottom: 24px;
      background: #ffffff;
      border-radius: 8px;
    }
    .filter-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
    }
    .table-card {
      border-radius: 8px;
      overflow: hidden;
    }
    table {
      width: 100%;
    }
    .text-center {
      text-align: center !important;
    }
    .farmer-info, .implement-info {
      display: flex;
      flex-direction: column;
      gap: 4px;
      align-items: center;
      text-align: center;
    }
    .farmer-name {
      font-weight: 500;
      color: #333;
    }
    .farmer-meta {
      font-size: 12px;
      color: #777;
    }
    .imp-en {
      font-weight: 500;
    }
    .imp-urUr {
      color: #4CAF50;
      font-size: 13px;
    }
    .status-badge {
      padding: 4px 12px;
      border-radius: 12px;
      font-size: 11px;
      font-weight: 600;
      text-transform: uppercase;
      display: inline-block;
    }
    .status-badge.pending { background: #fff3cd; color: #856404; }
    .status-badge.waiting_for_tracker { background: #cce5ff; color: #004085; }
    .status-badge.tracker_attached { background: #d4edda; color: #155724; }
    .status-badge.approved { background: #d4edda; color: #155724; border: 1px solid #c3e6cb; }
    .status-badge.in_field { background: #e2f0d9; color: #385723; }
    .status-badge.stopped { background: #f8d7da; color: #721c24; }
    .status-badge.barred { background: #343a40; color: #ffffff; }
    .mat-column-actions {
      max-width: 230px;
    }
    .action-cell-container {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
    }
    .inline-select {
      width: 165px;
      font-size: 13px;
    }
    .action-btn {
      padding: 0 12px;
      height: 32px;
      line-height: 32px;
      font-size: 12px;
      border-radius: 4px;
    }
    .empty-state {
      padding: 48px;
      text-align: center;
      color: #777;
      font-size: 15px;
    }
  `]
})
export class MachinesRegistrationComponent implements OnInit {
  private fleetService = inject(FleetService);
  private districtService = inject(DistrictService);
  private projectService = inject(ProjectService);
  private dialog = inject(MatDialog);
  private router = inject(Router);

  fleets = signal<Fleet[]>([]);
  filteredFleets = signal<Fleet[]>([]);
  districts = signal<District[]>([]);
  projects = signal<Project[]>([]);
  isLoading = signal(false);

  totalElements = signal(0);
  pageSize = signal(10);
  pageIndex = signal(0);

  searchQuery = '';
  selectedDistrict = 'All';
  selectedStatus = 'All';

  displayedColumns: string[] = ['name', 'cnic', 'phone', 'status', 'implement', 'district', 'project', 'actions'];

  statuses = [
    'PENDING',
    'WAITING_FOR_TRACKER',
    'TRACKER_ATTACHED',
    'APPROVED',
    'IN_FIELD',
    'STOPPED',
    'BARRED'
  ];

  actionOptions = [
    { value: 'ASSIGN_PROJECT', label: 'Assign Project', icon: 'assignment', color: '#3b82f6' },
    { value: 'VIEW_HISTORY', label: 'View History', icon: 'history', color: '#673ab7' },
    { value: 'WAITING_FOR_TRACKER', label: 'Waiting For Tracker', icon: 'sensors', color: '#004085' },
    { value: 'TRACKER_ATTACHED', label: 'Tracker Attached', icon: 'developer_board', color: '#155724' },
    { value: 'APPROVED', label: 'Approved', icon: 'verified', color: '#155724' },
    { value: 'BARRED', label: 'Barred', icon: 'block', color: '#721c24' }
  ];

  ngOnInit() {
    this.loadDistricts();
    this.loadProjects();
    this.loadFleets();
  }

  loadDistricts() {
    this.districtService.getDistricts().subscribe(data => this.districts.set(data));
  }

  loadProjects() {
    this.projectService.getProjects().subscribe(data => this.projects.set(data));
  }

  loadFleets() {
    this.isLoading.set(true);

    let districtId: number | undefined = undefined;
    if (this.selectedDistrict !== 'All') {
      const match = this.districts().find(d => d.name === this.selectedDistrict);
      if (match) {
        districtId = match.id;
      }
    }

    const statusParam = this.selectedStatus !== 'All' ? this.selectedStatus : undefined;
    const searchParam = this.searchQuery.trim() ? this.searchQuery.trim() : undefined;

    this.fleetService.getPaginated(this.pageIndex(), this.pageSize(), searchParam, districtId, statusParam)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: (res) => {
          const mapped = res.content.map((f: any) => ({ ...f, tempStatus: f.status, selectedAction: '' }));
          this.fleets.set(mapped);
          this.filteredFleets.set(mapped);
          this.totalElements.set(res.totalElements);
        },
        error: () => {
          this.fleets.set([]);
          this.filteredFleets.set([]);
          this.totalElements.set(0);
        }
      });
  }

  applyFilters() {
    this.pageIndex.set(0);
    this.loadFleets();
  }

  onPageChange(event: PageEvent) {
    this.pageIndex.set(event.pageIndex);
    this.pageSize.set(event.pageSize);
    this.loadFleets();
  }

  openAssignProjectDialog(fleet: Fleet) {
    const dialogRef = this.dialog.open(AssignProjectDialogComponent, {
      width: '450px',
      data: {
        fleet: fleet,
        projects: this.projects()
      }
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.isLoading.set(true);
        this.fleetService.assignProject(fleet.id, result)
          .pipe(finalize(() => this.isLoading.set(false)))
          .subscribe({
            next: () => {
              this.loadFleets();
            },
            error: () => {
              alert('Failed to assign project.');
            }
          });
      }
    });
  }

  onStatusChange(fleetId: number, newStatus: string) {
    if (newStatus === 'TRACKER_ATTACHED') {
      const fleet = this.fleets().find(f => f.id === fleetId);
      if (fleet) {
        this.openAttachTrackerDialog(fleet);
        return;
      }
    }

    this.isLoading.set(true);
    this.fleetService.updateStatus(fleetId, newStatus)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe({
        next: () => {
          this.loadFleets();
        },
        error: () => {
          alert('Failed to update machinery status.');
        }
      });
  }

  openAttachTrackerDialog(fleet: Fleet) {
    const dialogRef = this.dialog.open(FleetAttachTrackerDialogComponent, {
      data: { fleet },
      width: '100vw',
      height: '100vh',
      maxWidth: '100vw',
      panelClass: 'full-screen-attach'
    });

    dialogRef.afterClosed().subscribe(result => {
      this.loadFleets();
    });
  }

  getStatusIcon(status: string): string {
    switch (status) {
      case 'PENDING': return 'hourglass_empty';
      case 'WAITING_FOR_TRACKER': return 'sensors';
      case 'TRACKER_ATTACHED': return 'developer_board';
      case 'APPROVED': return 'verified';
      case 'IN_FIELD': return 'agriculture';
      case 'STOPPED': return 'stop_circle';
      case 'BARRED': return 'block';
      case 'ASSIGN_PROJECT': return 'assignment';
      case 'VIEW_HISTORY': return 'history';
      default: return 'help';
    }
  }

  onActionSelect(element: Fleet, value: string) {
    if (value === 'VIEW_HISTORY') {
      // Revert display back to placeholder and navigate immediately
      setTimeout(() => {
        element.selectedAction = '';
      }, 0);
      this.router.navigate(['/portal/machines/registration/history', element.id]);
    }
  }

  onApplyAction(element: Fleet) {
    if (!element.selectedAction) return;
    const action = element.selectedAction;
    element.selectedAction = '';
    if (action === 'ASSIGN_PROJECT') {
      this.openAssignProjectDialog(element);
    } else {
      this.onStatusChange(element.id, action);
    }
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
}
