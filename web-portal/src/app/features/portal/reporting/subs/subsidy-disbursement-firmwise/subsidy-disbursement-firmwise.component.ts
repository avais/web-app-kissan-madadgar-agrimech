import { Component, OnInit, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatTableModule } from '@angular/material/table';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ReportingService, SubsidyDisbursementFirmwiseReport } from '@app/core/services/reporting.service';

@Component({
  selector: 'app-subsidy-disbursement-firmwise',
  standalone: true,
  imports: [
    CommonModule, 
    MatCardModule, 
    MatIconModule, 
    MatTableModule, 
    MatButtonModule, 
    MatTooltipModule,
    MatProgressBarModule
  ],
  template: `
    <div class="report-wrapper">
      <div class="glass-header">
        <div class="title-group">
          <div class="icon-box">
            <mat-icon>monetization_on</mat-icon>
          </div>
          <div class="text-box">
            <h1>Subsidy Disbursement Audit</h1>
            <p>Firm-wise summary of released farmer shares</p>
          </div>
        </div>
        
        <div class="action-row">
           <button mat-flat-button class="export-btn" (click)="exportToExcel()" matTooltip="Download Disbursement Report" [disabled]="loading">
             <mat-icon>description</mat-icon>
             Download Excel Report
           </button>
        </div>
      </div>

      <mat-progress-bar *ngIf="loading" mode="indeterminate" color="accent" class="loader"></mat-progress-bar>

      <div class="header-summary fade-in" *ngIf="!loading">
          <div class="stat-item">
              <span class="label">Total Manufacturers</span>
              <span class="val">{{allData.length}} Firms</span>
          </div>
          <div class="stat-item">
              <span class="label">Total Share Released</span>
              <span class="val highlight">{{totalReleased}} Machines</span>
          </div>
      </div>

      <mat-card class="table-container fade-in" [class.loading-fade]="loading">
        <table mat-table [dataSource]="dataSource" class="premium-table">
          
          <ng-container matColumnDef="srNo">
            <th mat-header-cell *matHeaderCellDef class="sr-header"> Sr. </th>
            <td mat-cell *matCellDef="let element; let i = index" class="sr-cell"> {{i + 1}} </td>
            <td mat-footer-cell *matFooterCellDef class="sr-footer"></td>
          </ng-container>

          <ng-container matColumnDef="firmName">
            <th mat-header-cell *matHeaderCellDef> Firm Name </th>
            <td mat-cell *matCellDef="let element" class="firm-cell"> 
                <div class="firm-info">
                    <mat-icon class="firm-icon">store</mat-icon>
                    <span>{{element.firmName}}</span>
                </div>
            </td>
            <td mat-footer-cell *matFooterCellDef class="footer-label"> Total </td>
          </ng-container>

          <ng-container matColumnDef="farmerShareReleased">
            <th mat-header-cell *matHeaderCellDef class="released-header"> Farmer Share Released </th>
            <td mat-cell *matCellDef="let element" class="released-cell"> 
              <span class="metric-val">{{element.farmerShareReleased}}</span>
            </td>
            <td mat-footer-cell *matFooterCellDef class="footer-val font-bold released-footer-val"> {{totalReleased}} </td>
          </ng-container>

          <tr mat-header-row *matHeaderRowDef="displayedColumns; sticky: true"></tr>
          <tr mat-row *matRowDef="let row; columns: displayedColumns;" class="table-row"></tr>
          <tr mat-footer-row *matFooterRowDef="displayedColumns; sticky: true" class="footer-row-style"></tr>

          <tr class="mat-row" *matNoDataRow>
            <td class="mat-cell" colspan="3" style="text-align: center; padding: 40px;">
              {{ loading ? 'Synchronizing Disbursement Data...' : 'Disbursement logs clear. No records found.' }}
            </td>
          </tr>
        </table>
      </mat-card>
    </div>
  `,
  styles: [`
    .report-wrapper { padding: 32px; background: #f1f5f9; min-height: 100vh; }
    .loader { margin-bottom: 8px; border-radius: 4px; }
    .loading-fade { opacity: 0.5; pointer-events: none; }
    
    .glass-header {
      background: white; border-radius: 24px; padding: 24px 32px; margin-bottom: 20px;
      display: flex; justify-content: space-between; align-items: center;
      box-shadow: 0 1px 3px rgba(0,0,0,0.1);
    }

    .title-group {
      display: flex; gap: 20px; align-items: center;
      .icon-box {
        width: 56px; height: 56px; background: #10b981; border-radius: 16px;
        display: flex; align-items: center; justify-content: center;
        mat-icon { color: white; font-size: 28px; width: 28px; height: 28px; }
      }
      .text-box {
        h1 { font-size: 24px; font-weight: 800; color: #1e293b; margin: 0; letter-spacing: -0.5px; }
        p { font-size: 14px; font-weight: 600; color: #10b981; margin: 4px 0 0; text-transform: uppercase; letter-spacing: 1px; }
      }
    }

    .export-btn {
      height: 48px; border-radius: 12px; background: #1e293b !important; font-weight: 700; color: white;
      mat-icon { margin-right: 8px; }
    }

    .header-summary {
        margin-bottom: 24px; display: flex; gap: 20px; padding: 24px 32px;
        background: #1e293b; border-radius: 24px; color: white;
        box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.1);
        justify-content: flex-start;
        .stat-item {
            display: flex; flex-direction: column; gap: 4px;
            margin-right: 64px;
            .label { font-size: 10px; text-transform: uppercase; opacity: 0.5; font-weight: 800; letter-spacing: 1.2px; }
            .val { 
                font-size: 22px; font-weight: 800; 
                &.highlight { color: #34d399; }
            }
        }
    }

    .table-container {
      border-radius: 24px; overflow: hidden; border: none; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1);
      background: white; max-height: calc(100vh - 280px); overflow-y: auto;
    }

    .premium-table {
      width: 100%;
      th { background: #f8fafc; color: #64748b; font-weight: 700; font-size: 11px; text-transform: uppercase; padding: 20px 16px; border-bottom: 2px solid #edf2f7; }
      td { padding: 18px 16px; font-size: 14px; color: #1e293b; border-bottom: 1px solid #f1f5f9; }
    }

    .sr-header {
      text-align: right !important;
      padding-right: 24px !important;
      width: 80px;
    }

    .sr-cell {
      text-align: right !important;
      padding-right: 24px !important;
      color: #64748b !important;
      font-weight: 500;
    }

    .sr-footer {
      border-top: 3px solid #1e293b !important; 
      border-bottom: 3px solid #1e293b !important;
    }

    .firm-cell { font-weight: 700; }
    .firm-info { display: flex; align-items: center; gap: 10px; color: #0f172a; }
    .firm-icon { font-size: 18px; width: 18px; height: 18px; color: #94a3b8; }

    .released-header {
      text-align: right !important;
      padding-right: 48px !important;
      width: 250px;
    }

    .released-cell {
      text-align: right !important;
      padding-right: 48px !important;
      font-weight: 600;
    }

    .footer-row-style {
        background: #f8fafc;
        td { 
            border-top: 3px solid #1e293b !important; 
            border-bottom: 3px solid #1e293b !important;
            font-weight: 900; 
            font-size: 14px !important;
            color: #1e293b !important;
        }
    }

    .footer-label { 
      font-weight: 900 !important; 
      color: #1e293b !important;
      text-align: center;
    }

    .released-footer-val {
      text-align: right !important;
      padding-right: 48px !important;
      font-weight: 800;
      color: #10b981 !important;
    }

    .metric-val { font-weight: 700; color: #1e293b; }
    .font-bold { font-weight: 800; }

    .fade-in { animation: fadeIn 0.6s ease-out; }
    @keyframes fadeIn { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
  `]
})
export class SubsidyDisbursementFirmwiseComponent implements OnInit {
  private reportingService = inject(ReportingService);
  private cdr = inject(ChangeDetectorRef);
  
  displayedColumns: string[] = ['srNo', 'firmName', 'farmerShareReleased'];
  loading = true;
  allData: SubsidyDisbursementFirmwiseReport[] = [];
  dataSource: SubsidyDisbursementFirmwiseReport[] = [];

  ngOnInit() {
    this.fetchData();
  }

  fetchData() {
    this.loading = true;
    this.reportingService.getSubsidyDisbursementFirmwiseReport().subscribe({
        next: (data: SubsidyDisbursementFirmwiseReport[]) => {
            this.allData = data;
            this.dataSource = [...this.allData];
            this.loading = false;
            this.cdr.detectChanges();
        },
        error: (err: any) => {
            console.error('Error fetching subsidy disbursement report', err);
            this.loading = false;
            this.cdr.detectChanges();
        }
    });
  }

  get totalReleased(): number {
    return this.allData.reduce((acc, curr) => acc + curr.farmerShareReleased, 0);
  }

  exportToExcel() {
    const css = `
      <style>
        table { border-collapse: collapse; width: 100%; font-family: Calibri, sans-serif; }
        th, td { border: 1px solid #000; padding: 8px 12px; font-size: 11px; }
        
        .title-header { background: #10b981; color: white; font-size: 16px; font-weight: bold; border: 2px solid #000; text-align: center; }
        .timestamp { background: #f1f5f9; font-style: italic; color: #475569; border: 2px solid #000; text-align: center; }
        
        .column-header { background: #f1f5f9; font-weight: bold; border: 2px solid #000; font-size: 11px; text-transform: uppercase; text-align: center; }
        .sr-cell { text-align: right; }
        .firm-cell { text-align: left; font-weight: bold; border: 1px solid #000; padding-left: 10px; }
        .released-cell { text-align: right; }
        
        .grand-total-label { text-align: center; font-weight: bold; border: 2px solid #000; font-size: 12px; background: #f8fafc; }
        .grand-total-val { text-align: right; font-weight: bold; border: 2px solid #000; font-size: 12px; background: #f8fafc; }
        
        .numeric-val { mso-number-format:"\#\,\#\#0"; }
      </style>
    `;

    let tableHtml = `
      <table border="1">
        <tr>
          <th colspan="3" class="title-header">
            SUBSIDY DISBURSEMENT AUDIT: FIRM-WISE SUMMARY
          </th>
        </tr>
        <tr>
          <th colspan="3" class="timestamp">
            Generated: ${new Date().toLocaleString()}
          </th>
        </tr>
        <tr>
          <th class="column-header">Sr.</th>
          <th class="column-header">Firm Name</th>
          <th class="column-header">Farmer Share Released</th>
        </tr>
    `;

    this.allData.forEach((item, index) => {
      tableHtml += `
        <tr>
          <td class="sr-cell">${index + 1}</td>
          <td class="firm-cell">${item.firmName}</td>
          <td class="released-cell numeric-val">${item.farmerShareReleased}</td>
        </tr>
      `;
    });

    tableHtml += `
      <tr>
        <td class="grand-total-label"></td>
        <td class="grand-total-label">Total</td>
        <td class="grand-total-val numeric-val">${this.totalReleased}</td>
      </tr>
    </table>
    `;

    const fullHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
        <head><!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Disbursement Summary</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
        ${css}
        </head>
        <body>${tableHtml}</body>
      </html>
    `;

    const blob = new Blob([fullHtml], { type: 'application/vnd.ms-excel' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Subsidy_Disbursement_Firmwise_${new Date().getTime()}.xls`;
    link.click();
  }
}
