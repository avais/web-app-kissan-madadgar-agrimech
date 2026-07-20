import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatDialogModule, MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatFormFieldModule } from '@angular/material/form-field';

@Component({
  selector: 'app-assign-project-dialog',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatIconModule,
    MatSelectModule,
    MatFormFieldModule
  ],
  template: `
    <h2 mat-dialog-title class="dialog-title">
      <mat-icon>assignment</mat-icon> Assign Project to Machine
    </h2>
    
    <mat-dialog-content class="dialog-content">
      <p class="desc">
        Select a project to assign to <strong>{{data.fleet.farmerName}}</strong>'s machinery ({{data.fleet.implementName}}).
      </p>
      
      <mat-form-field appearance="outline" class="w-full">
        <mat-label>Project</mat-label>
        <mat-select [(ngModel)]="selectedProjectId">
          <mat-option *ngFor="let proj of data.projects" [value]="proj.id">
            <div class="proj-opt">
              <img *ngIf="proj.logo" [src]="proj.logo" class="proj-logo" />
              <span>{{proj.name}} ({{proj.shortName || 'N/A'}})</span>
            </div>
          </mat-option>
        </mat-select>
      </mat-form-field>
    </mat-dialog-content>
    
    <mat-dialog-actions align="end" class="dialog-actions">
      <button mat-button (click)="close(false)">Cancel</button>
      <button mat-flat-button color="primary" [disabled]="!selectedProjectId" (click)="close(selectedProjectId)">Assign</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .dialog-title {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      padding: 16px 24px;
      font-size: 20px;
      font-weight: 600;
    }
    .dialog-content {
      padding: 16px 24px;
      min-width: 380px;
    }
    .desc {
      margin-top: 0;
      margin-bottom: 20px;
      color: #555;
      font-size: 14px;
      line-height: 1.5;
    }
    .w-full {
      width: 100%;
    }
    .proj-opt {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .proj-logo {
      width: 24px;
      height: 24px;
      border-radius: 4px;
      object-fit: cover;
    }
    .dialog-actions {
      padding: 12px 24px;
      border-top: 1px solid #eee;
    }
  `]
})
export class AssignProjectDialogComponent {
  dialogRef = inject(MatDialogRef<AssignProjectDialogComponent>);
  data = inject(MAT_DIALOG_DATA);
  
  selectedProjectId = this.data.fleet.projectId || null;

  close(result: any) {
    this.dialogRef.close(result);
  }
}
