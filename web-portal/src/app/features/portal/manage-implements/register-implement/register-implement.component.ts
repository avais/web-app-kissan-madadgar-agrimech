import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCardModule } from '@angular/material/card';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { ImplementService } from '../../../../core/services/implement.service';
import { FileUploadService } from '../../../../core/services/file-upload.service';
import { HttpEventType } from '@angular/common/http';
import { finalize } from 'rxjs';

@Component({
  selector: 'app-register-implement',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatCardModule,
    MatSelectModule,
    MatProgressSpinnerModule
  ],
  template: `
    <div class="register-container">
      <!-- High-end Loader -->
      <div class="loader-overlay" *ngIf="isLoading()">
        <div class="loader-container">
          <mat-spinner diameter="50" strokeWidth="5"></mat-spinner>
          <div class="loader-text">
            <h3>{{isEdit ? 'Updating' : 'Creating'}} Implement</h3>
            <p>Processing subsidy calculations and saving records...</p>
          </div>
        </div>
      </div>
      <div class="header">
        <button mat-icon-button routerLink="/portal/implements" title="Back">
          <mat-icon>arrow_back</mat-icon>
        </button>
        <h1 class="title">{{isEdit ? 'Update' : 'Create New'}} Implement</h1>
      </div>

      <mat-card class="form-card">
        <form [formGroup]="implementForm" (ngSubmit)="onSubmit()">
          <div class="form-grid">
            <mat-form-field appearance="outline">
              <mat-label>Name (English)</mat-label>
              <input matInput formControlName="name" placeholder="e.g. Tractor">
              <mat-error *ngIf="implementForm.get('name')?.hasError('required')">Name is required</mat-error>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Name (Urdu)</mat-label>
              <input matInput formControlName="nameUr" placeholder="e.g. ٹریکٹر" dir="rtl">
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Subsidy Year</mat-label>
              <input matInput formControlName="subsidyYear" placeholder="e.g. 2024-25" required>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Total Cost Price</mat-label>
              <input matInput type="number" formControlName="totalCostPrice" (input)="updateCalculations()" required>
              <span matPrefix class="currency-prefix">Rs. &nbsp;</span>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Subsidy Percentage (%)</mat-label>
              <input matInput type="number" formControlName="subsidyPercentage" (input)="updateCalculations()" required>
              <span matSuffix>%</span>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Government Share</mat-label>
              <input matInput type="number" formControlName="governmentShare" readonly>
              <span matPrefix class="currency-prefix">Rs. &nbsp;</span>
              <mat-hint>Automatically calculated</mat-hint>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Farmer Share</mat-label>
              <input matInput type="number" formControlName="farmerShare" readonly>
              <span matPrefix class="currency-prefix">Rs. &nbsp;</span>
              <mat-hint>Automatically calculated</mat-hint>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Status</mat-label>
              <mat-select formControlName="status">
                <mat-option value="ACTIVE">Active</mat-option>
                <mat-option value="DISABLED">Disabled</mat-option>
              </mat-select>
            </mat-form-field>

            <div class="file-upload-group">
              <mat-label>Picture 1</mat-label>
              <input type="file" (change)="onFileSelected($event, 'picture1')" accept="image/*">
              <mat-progress-spinner *ngIf="uploadingPics()['picture1']" diameter="20" mode="indeterminate"></mat-progress-spinner>
              <div *ngIf="implementForm.get('picture1')?.value" class="file-uploaded-text">Uploaded: {{getFileName(implementForm.get('picture1')?.value)}}</div>
            </div>
            
            <div class="file-upload-group">
              <mat-label>Picture 2</mat-label>
              <input type="file" (change)="onFileSelected($event, 'picture2')" accept="image/*">
              <mat-progress-spinner *ngIf="uploadingPics()['picture2']" diameter="20" mode="indeterminate"></mat-progress-spinner>
              <div *ngIf="implementForm.get('picture2')?.value" class="file-uploaded-text">Uploaded: {{getFileName(implementForm.get('picture2')?.value)}}</div>
            </div>

            <div class="file-upload-group">
              <mat-label>Picture 3</mat-label>
              <input type="file" (change)="onFileSelected($event, 'picture3')" accept="image/*">
              <mat-progress-spinner *ngIf="uploadingPics()['picture3']" diameter="20" mode="indeterminate"></mat-progress-spinner>
              <div *ngIf="implementForm.get('picture3')?.value" class="file-uploaded-text">Uploaded: {{getFileName(implementForm.get('picture3')?.value)}}</div>
            </div>

            <div class="file-upload-group">
              <mat-label>Picture 4</mat-label>
              <input type="file" (change)="onFileSelected($event, 'picture4')" accept="image/*">
              <mat-progress-spinner *ngIf="uploadingPics()['picture4']" diameter="20" mode="indeterminate"></mat-progress-spinner>
              <div *ngIf="implementForm.get('picture4')?.value" class="file-uploaded-text">Uploaded: {{getFileName(implementForm.get('picture4')?.value)}}</div>
            </div>
          </div>

          <div class="actions">
            <button mat-button type="button" routerLink="/portal/implements">Cancel</button>
            <button mat-raised-button color="primary" type="submit" [disabled]="implementForm.invalid">
              <mat-icon>{{isEdit ? 'save' : 'add'}}</mat-icon>
              {{isEdit ? 'Save Changes' : 'Create Implement'}}
            </button>
          </div>
        </form>
      </mat-card>
    </div>
  `,
  styles: [`
    .register-container {
      position: relative;
      padding: 24px;
      max-width: 800px;
      margin: 0 auto;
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
      border-radius: 20px;
      .loader-container {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 16px;
        text-align: center;
        .loader-text {
          h3 { font-size: 18px; font-weight: 800; color: #1e293b; margin: 0; }
          p { color: #64748b; font-size: 14px; margin: 4px 0 0; }
        }
      }
    }
    .header {
      display: flex;
      align-items: center;
      gap: 16px;
      margin-bottom: 24px;
    }
    .title {
      margin: 0;
      font-size: 24px;
      font-weight: 500;
    }
    .form-card {
      padding: 32px;
    }
    .form-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 12px;
      margin-top: 24px;
      padding-top: 16px;
      border-top: 1px solid #eee;
    }
    mat-form-field {
      width: 100%;
    }
    .currency-prefix {
      font-size: 1.1rem;
      font-weight: 500;
      color: #444;
      display: inline-block;
      margin-top: -2px;
    }
    .file-upload-group {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 16px;
      border: 1px dashed #ccc;
      border-radius: 8px;
      background: #fafafa;
    }
    .file-uploaded-text {
      color: green;
      font-size: 0.9em;
      margin-top: 4px;
    }
  `]
})
export class RegisterImplementComponent implements OnInit {
  private fb = inject(FormBuilder);
  private implementService = inject(ImplementService);
  private fileUploadService = inject(FileUploadService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  implementForm: FormGroup;
  isEdit = false;
  implementId?: number;
  isLoading = signal(false);
  uploadingPics = signal<{ [key: string]: boolean }>({});

  constructor() {
    this.implementForm = this.fb.group({
      name: ['', Validators.required],
      nameUr: [''],
      totalCostPrice: [null, [Validators.required, Validators.min(0)]],
      subsidyYear: ['', Validators.required],
      subsidyPercentage: [null, [Validators.required, Validators.min(0), Validators.max(100)]],
      governmentShare: [{ value: 0, disabled: true }],
      farmerShare: [{ value: 0, disabled: true }],
      status: ['ACTIVE', Validators.required],
      picture1: [null],
      picture2: [null],
      picture3: [null],
      picture4: [null]
    });
  }

  ngOnInit() {
    this.route.params.subscribe(params => {
      const id = params['id'];
      if (id) {
        this.isEdit = true;
        this.implementId = +id;
        this.loadImplement(this.implementId);
      } else {
        this.isEdit = false;
        this.implementId = undefined;
        this.implementForm.reset();
      }
    });
  }

  loadImplement(id: number) {
    this.isLoading.set(true);
    this.implementService.getById(id)
      .pipe(finalize(() => this.isLoading.set(false)))
      .subscribe(data => {
        this.implementForm.patchValue(data);
        this.updateCalculations();
      });
  }

  updateCalculations() {
    const cost = this.implementForm.get('totalCostPrice')?.value || 0;
    const percentage = this.implementForm.get('subsidyPercentage')?.value || 0;

    const govShare = (cost * percentage) / 100;
    const farmerShare = cost - govShare;

    this.implementForm.patchValue({
      governmentShare: govShare,
      farmerShare: farmerShare
    }, { emitEvent: false });
  }

  onSubmit() {
    if (this.implementForm.valid) {
      this.isLoading.set(true);
      const data = this.implementForm.getRawValue();

      if (this.isEdit && this.implementId) {
        this.implementService.update(this.implementId, data)
          .pipe(finalize(() => this.isLoading.set(false)))
          .subscribe(() => {
            this.router.navigate(['/portal/implements']);
          });
      } else {
        this.implementService.create(data)
          .pipe(finalize(() => this.isLoading.set(false)))
          .subscribe(() => {
            this.router.navigate(['/portal/implements']);
          });
      }
    }
  }

  onFileSelected(event: any, fieldName: string) {
    const file = event.target.files[0];
    if (file) {
      this.uploadingPics.update(state => ({ ...state, [fieldName]: true }));
      this.fileUploadService.upload(file).subscribe({
        next: (event: any) => {
          if (event.type === HttpEventType.Response) {
            const fileName = event.body.fileName;
            this.implementForm.patchValue({ [fieldName]: fileName });
            this.uploadingPics.update(state => ({ ...state, [fieldName]: false }));
          }
        },
        error: () => {
          this.uploadingPics.update(state => ({ ...state, [fieldName]: false }));
          alert('Failed to upload picture');
        }
      });
    }
  }

  getFileName(path: string | null | undefined): string {
    if (!path) return '';
    const parts = path.split('/');
    return parts[parts.length - 1];
  }
}
