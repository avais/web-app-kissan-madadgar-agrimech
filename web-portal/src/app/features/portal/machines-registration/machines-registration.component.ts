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

      <!-- Machine tiles: one card per machine (owner and operator side by side, actions at the bottom) -->
      <div class="tiles-bar">
        <span class="tiles-count"><b>{{ totalElements() | number }}</b> machines
          <ng-container *ngIf="selectedDistrict !== 'All'"> · {{ selectedDistrict }}</ng-container>
          <ng-container *ngIf="selectedStatus !== 'All'"> · {{ selectedStatus | replaceUnderscore }}</ng-container>
        </span>
      </div>

      <div class="machine-grid" *ngIf="filteredFleets().length > 0">
        <article class="m-tile" *ngFor="let element of filteredFleets()" [ngClass]="'st-' + (element.status || '').toLowerCase()">
          <header class="m-head">
            <div class="m-imp-icon"><mat-icon>agriculture</mat-icon></div>
            <div class="m-imp">
              <span class="m-imp-en">{{ element.implementName || 'Machine' }}</span>
              <span class="m-imp-ur" dir="rtl" *ngIf="element.implementNameUr">{{ element.implementNameUr }}</span>
            </div>
            <span class="status-badge" [ngClass]="(element.status || '').toLowerCase()">
              <mat-icon>{{ statusBadgeIcon(element.status) }}</mat-icon>
              <span>{{ element.status | replaceUnderscore }}</span>
            </span>
          </header>

          <div class="m-meta">
            <span class="m-chip" title="Machine ID"><mat-icon>tag</mat-icon>{{ element.id }}</span>
            <span class="m-chip" *ngIf="element.districtName" title="District"><mat-icon>place</mat-icon>{{ element.districtName }}</span>
            <span class="m-chip project" *ngIf="element.projectName; else noProject" title="Assigned project">
              <img *ngIf="element.projectLogo" [src]="element.projectLogo" alt="" (error)="hideImage($event)" />
              {{ element.projectShortName || element.projectName }}</span>
            <ng-template #noProject><span class="m-chip muted"><mat-icon>folder_off</mat-icon>No project</span></ng-template>
          </div>

          <div class="m-people">
            <section class="person owner">
              <span class="p-role"><mat-icon>person</mat-icon>Owner</span>
              <span class="p-name" [title]="element.ownerName || element.farmerName"><bdi>{{ element.ownerName || element.farmerName || '—' }}</bdi></span>
              <span class="p-father" *ngIf="element.ownerName && element.fatherName" [title]="'Father: ' + element.fatherName">
                <span class="p-label">Father</span><bdi>{{ element.fatherName }}</bdi></span>
              <span class="p-line mono" *ngIf="element.farmerCnic" title="CNIC"><mat-icon>badge</mat-icon>{{ formatCnic(element.farmerCnic) }}</span>
              <a class="p-line mono link" *ngIf="element.farmerPhone" [href]="'tel:' + element.farmerPhone" title="Call the owner">
                <mat-icon>call</mat-icon>{{ formatMobile(element.farmerPhone) }}</a>
            </section>

            <section class="person operator">
              <span class="p-role"><mat-icon>engineering</mat-icon>Operator</span>
              <ng-container *ngIf="element.operatorName || element.operatorMobileNumber; else noOperator">
                <span class="p-name" [title]="element.operatorName || ''"><bdi>{{ element.operatorName || '—' }}</bdi></span>
                <a class="p-line mono link" *ngIf="element.operatorMobileNumber" [href]="'tel:' + element.operatorMobileNumber" title="Call the operator">
                  <mat-icon>call</mat-icon>{{ formatMobile(element.operatorMobileNumber) }}</a>
                <span class="p-same" *ngIf="ownerOperates(element)"><mat-icon>how_to_reg</mat-icon>Owner operates</span>
              </ng-container>
              <ng-template #noOperator>
                <span class="p-empty"><mat-icon>person_off</mat-icon>No operator added</span>
              </ng-template>
            </section>
          </div>

          <footer class="m-actions">
            <a class="history-btn" [routerLink]="['/portal/machines/registration/history', element.id]"
               title="Audit history and all rental services of this machine">
              <mat-icon>history</mat-icon><span>History</span>
            </a>
            <mat-select [(value)]="element.selectedAction" (selectionChange)="onActionSelect(element, $event.value)" placeholder="Choose an action" class="inline-select" panelWidth="220px">
              <mat-select-trigger>
                <div class="trigger">
                  <mat-icon *ngIf="element.selectedAction">{{ getStatusIcon(element.selectedAction) }}</mat-icon>
                  <span>{{ element.selectedAction ? (element.selectedAction === 'ASSIGN_PROJECT' ? 'Assign Project' : (element.selectedAction | replaceUnderscore)) : 'Choose an action' }}</span>
                </div>
              </mat-select-trigger>
              <mat-option *ngFor="let opt of actionOptions" [value]="opt.value" [style.border-bottom]="opt.value === 'ASSIGN_PROJECT' ? '1px solid #eee' : null">
                <div style="display: flex; align-items: center; gap: 12px; white-space: nowrap; width: 100%;">
                  <mat-icon [style.color]="opt.color" style="font-size: 20px; width: 20px; height: 20px; min-width: 20px; display: inline-flex; align-items: center; justify-content: center; margin: 0;">{{ opt.icon }}</mat-icon>
                  <span [style.color]="opt.value === 'ASSIGN_PROJECT' ? '#3b82f6' : '#333'" [style.font-weight]="opt.value === 'ASSIGN_PROJECT' ? '600' : 'normal'" style="font-size: 13px;">{{ opt.label }}</span>
                </div>
              </mat-option>
            </mat-select>
            <button type="button" class="apply-mini-btn" [disabled]="!element.selectedAction" (click)="onApplyAction(element)">
              <mat-icon>check</mat-icon><span>Apply</span>
            </button>
          </footer>
        </article>
      </div>

      <div *ngIf="filteredFleets().length === 0 && !isLoading()" class="empty-state">
        <mat-icon>search_off</mat-icon>
        <span>No machinery registrations match your filters.</span>
      </div>

      <div class="pager-card">
        <mat-paginator [length]="totalElements()"
                       [pageSize]="pageSize()"
                       [pageSizeOptions]="[12, 24, 48, 96]"
                       (page)="onPageChange($event)">
        </mat-paginator>
      </div>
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
    /* Machine tiles */
    .tiles-bar { display: flex; align-items: center; justify-content: space-between; margin: 0 2px 12px; }
    .tiles-count { font-size: 13px; color: #64748b; font-weight: 600; b { color: #0f172a; font-weight: 800; } }

    .machine-grid {
      display: grid;
      /* never wider than the screen: a tile shrinks below 380 px on narrow screens */
      grid-template-columns: repeat(auto-fill, minmax(min(380px, 100%), 1fr));
      gap: 16px;
    }

    .m-tile {
      --tone: #94a3b8;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-top: 3px solid var(--tone);
      border-radius: 16px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04);
      transition: box-shadow 0.2s, transform 0.2s;
      &:hover { box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08); transform: translateY(-2px); }
      &.st-approved, &.st-tracker_attached, &.st-in_field { --tone: #059669; }
      &.st-pending { --tone: #f59e0b; }
      &.st-waiting_for_tracker { --tone: #2563eb; }
      &.st-stopped { --tone: #e11d48; }
      &.st-barred { --tone: #1e293b; }
    }

    .m-head { display: flex; align-items: flex-start; gap: 12px; padding: 14px 16px 8px; }
    .m-imp-icon {
      width: 40px; height: 40px; border-radius: 12px; flex-shrink: 0;
      display: grid; place-items: center; background: #ecfdf5; color: #059669;
    }
    .m-imp { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; }
    .m-imp-en { font-size: 15px; font-weight: 800; color: #0f172a; line-height: 1.3; }
    .m-imp-ur { display: inline-block; font-size: 12px; color: #059669; line-height: 1.6; }

    .m-meta { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px 12px 68px; }
    .m-chip {
      display: inline-flex; align-items: center; gap: 4px;
      font-size: 11px; font-weight: 700; color: #334155;
      background: #f1f5f9; border-radius: 999px; padding: 3px 9px; white-space: nowrap;
      mat-icon { font-size: 13px; width: 13px; height: 13px; color: #64748b; }
      img { width: 16px; height: 16px; border-radius: 4px; object-fit: cover; }
      &.muted { color: #94a3b8; font-weight: 600; }
    }

    .m-people {
      display: grid;
      grid-template-columns: 1fr 1fr;
      border-top: 1px solid #f1f5f9;
      @media (max-width: 420px) { grid-template-columns: 1fr; }
    }
    .person {
      padding: 12px 16px 14px;
      display: flex; flex-direction: column; gap: 4px; min-width: 0;
      & + .person { border-left: 1px solid #f1f5f9; }
      @media (max-width: 420px) { & + .person { border-left: none; border-top: 1px solid #f1f5f9; } }
      &.owner { background: linear-gradient(180deg, #f0fdf4 0%, #ffffff 70%); }
      &.operator { background: linear-gradient(180deg, #f0f9ff 0%, #ffffff 70%); }
    }
    .p-role {
      display: inline-flex; align-items: center; gap: 4px; margin-bottom: 2px;
      font-size: 10px; font-weight: 800; letter-spacing: 0.6px; text-transform: uppercase; color: #64748b;
      mat-icon { font-size: 14px; width: 14px; height: 14px; }
    }
    .owner .p-role mat-icon { color: #059669; }
    .operator .p-role mat-icon { color: #0284c7; }
    .p-name {
      font-size: 14px; font-weight: 800; color: #0f172a; line-height: 1.4; text-align: left;
      display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      word-break: break-word;
    }
    .operator .p-name { color: #075985; }
    .p-father {
      font-size: 12px; font-weight: 600; color: #475569; line-height: 1.4;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      .p-label { font-size: 10px; font-weight: 800; text-transform: uppercase; color: #94a3b8; margin-right: 5px; letter-spacing: 0.4px; }
    }
    .p-line {
      display: inline-flex; align-items: center; gap: 5px; width: fit-content;
      font-size: 12px; color: #475569; white-space: nowrap;
      mat-icon { font-size: 14px; width: 14px; height: 14px; color: #94a3b8; }
      &.link { color: #0369a1; text-decoration: none; font-weight: 600; }
      &.link:hover { text-decoration: underline; }
      &.link mat-icon { color: #0284c7; }
    }
    .mono { font-family: 'JetBrains Mono', ui-monospace, monospace; }
    .p-same {
      display: inline-flex; align-items: center; gap: 4px; width: fit-content; margin-top: 2px;
      font-size: 10px; font-weight: 800; color: #1d4ed8; background: #eff6ff; border: 1px solid #bfdbfe;
      border-radius: 999px; padding: 2px 8px;
      mat-icon { font-size: 12px; width: 12px; height: 12px; }
    }
    .p-empty {
      display: inline-flex; align-items: center; gap: 5px; margin-top: 4px;
      font-size: 12px; color: #94a3b8; font-style: italic;
      mat-icon { font-size: 16px; width: 16px; height: 16px; }
    }

    .m-actions {
      margin-top: auto;
      display: flex; align-items: center; gap: 8px;
      padding: 10px 16px; background: #f8fafc; border-top: 1px solid #f1f5f9;
    }
    .inline-select {
      flex: 1; min-width: 0;
      font-size: 13px; padding: 6px 10px;
      border: 1px solid #e2e8f0; border-radius: 10px; background: #ffffff;
    }
    .trigger {
      display: flex; align-items: center; gap: 8px; white-space: nowrap; font-size: 13px; font-weight: 600; color: #334155;
      mat-icon { font-size: 18px; width: 18px; height: 18px; color: #64748b; }
    }
    .history-btn {
      display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0;
      padding: 8px 12px; border-radius: 10px; text-decoration: none;
      font-size: 12px; font-weight: 700; color: #5b21b6;
      background: #f5f3ff; border: 1px solid #ddd6fe;
      transition: all 0.2s;
      mat-icon { font-size: 16px; width: 16px; height: 16px; }
      &:hover { background: #ede9fe; transform: translateY(-1px); }
    }
    .apply-mini-btn {
      display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0;
      background: #059669; color: #ffffff; border: none;
      padding: 8px 14px; border-radius: 10px;
      font-size: 12px; font-weight: 700; cursor: pointer;
      transition: all 0.2s; box-shadow: 0 2px 6px rgba(5, 150, 105, 0.25);
      mat-icon { font-size: 16px; width: 16px; height: 16px; }
      &:hover:not(:disabled) { background: #047857; transform: translateY(-1px); }
      &:disabled { background: #e2e8f0; color: #94a3b8; box-shadow: none; cursor: not-allowed; }
    }

    .status-badge {
      display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0;
      font-size: 11px; font-weight: 800; text-transform: uppercase;
      padding: 4px 9px; border-radius: 8px; border: 1px solid transparent; white-space: nowrap;
      mat-icon { font-size: 14px; width: 14px; height: 14px; }
    }
    .status-badge.approved { background: #ecfdf5; border-color: #a7f3d0; color: #059669; }
    .status-badge.tracker_attached { background: #ecfdf5; border-color: #a7f3d0; color: #047857; }
    .status-badge.in_field { background: #f0fdf4; border-color: #bbf7d0; color: #15803d; }
    .status-badge.pending { background: #fffbeb; border-color: #fde68a; color: #b45309; }
    .status-badge.waiting_for_tracker { background: #eff6ff; border-color: #bfdbfe; color: #1d4ed8; }
    .status-badge.stopped { background: #fff1f2; border-color: #fecdd3; color: #be123c; }
    .status-badge.barred { background: #1e293b; border-color: #1e293b; color: #ffffff; }

    .empty-state {
      display: flex; flex-direction: column; align-items: center; gap: 10px;
      padding: 56px 20px; color: #64748b; font-size: 14px; font-weight: 600;
      background: #ffffff; border: 1px dashed #cbd5e1; border-radius: 16px;
      mat-icon { font-size: 36px; width: 36px; height: 36px; color: #94a3b8; }
    }
    .pager-card {
      margin-top: 16px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;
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
  /** 12 fills whole rows of 2, 3 or 4 tiles. */
  pageSize = signal(12);
  pageIndex = signal(0);

  searchQuery = '';
  selectedDistrict = 'All';
  selectedStatus = 'All';

  /** A project logo that fails to load is hidden instead of showing a broken image. */
  hideImage(ev: Event): void {
    (ev.target as HTMLImageElement).style.display = 'none';
  }

  /** The operator's number is the owner's own: the owner runs the machine. */
  ownerOperates(f: Fleet): boolean {
    const a = (f.operatorMobileNumber || '').replace(/\D/g, '').slice(-10);
    const b = (f.farmerPhone || '').replace(/\D/g, '').slice(-10);
    return a.length === 10 && a === b;
  }

  /** Icon inside the fleet status badge. */
  statusBadgeIcon(status: string | null | undefined): string {
    switch ((status || '').toUpperCase()) {
      case 'APPROVED': return 'verified';
      case 'PENDING': return 'schedule';
      case 'WAITING_FOR_TRACKER': return 'sensors_off';
      case 'TRACKER_ATTACHED': return 'sensors';
      case 'IN_FIELD': return 'agriculture';
      case 'STOPPED': return 'pause_circle';
      case 'BARRED': return 'block';
      default: return 'info';
    }
  }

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
    this.districtService.getScopedDistricts().subscribe(data => this.districts.set(data));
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
