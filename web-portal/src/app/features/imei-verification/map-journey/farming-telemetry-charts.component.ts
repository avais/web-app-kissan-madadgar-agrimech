import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';

@Component({
  selector: 'app-farming-telemetry-charts',
  standalone: true,
  imports: [CommonModule, MatIconModule],
  template: `
    <div class="telemetry-charts-container">
      <h3 class="section-title">Telemetry Analytics Dashboard</h3>

      <!-- Chart 1: Speed Chart -->
      <div class="chart-card">
        <div class="chart-header">
          <div class="chart-title">
            <mat-icon class="speed-icon">speed</mat-icon>
            <span>Speed Timeline</span>
          </div>
          <div class="chart-stats">
            <span class="stat">Max: <strong>{{ speedStats.max | number:'1.0-1' }} km/h</strong></span>
            <span class="stat">Avg: <strong>{{ speedStats.avg | number:'1.0-1' }} km/h</strong></span>
          </div>
        </div>
        <div class="chart-body" (mousemove)="onSpeedHover($event)" (mouseleave)="resetSpeedHover()">
          <svg class="chart-svg" viewBox="0 0 500 135" preserveAspectRatio="none">
            <defs>
              <linearGradient id="speedGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#10b981" stop-opacity="0.3"/>
                <stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
              </linearGradient>
            </defs>
            <!-- Grid Lines -->
            <line x1="0" y1="30" x2="500" y2="30" class="grid-line" />
            <line x1="0" y1="60" x2="500" y2="60" class="grid-line" />
            <line x1="0" y1="90" x2="500" y2="90" class="grid-line" />

            <!-- Path Area -->
            <path [attr.d]="speedPaths.area" fill="url(#speedGrad)" />
            <!-- Path Line -->
            <path [attr.d]="speedPaths.line" fill="none" stroke="#10b981" stroke-width="2.5" />

            <!-- Hover marker line -->
            <line *ngIf="speedHoverIndex !== null" 
                  [attr.x1]="speedHoverX" y1="10" 
                  [attr.x2]="speedHoverX" y2="108" 
                  stroke="#34d399" stroke-width="1.5" stroke-dasharray="3,3" />

            <!-- Hover marker dot -->
            <circle *ngIf="speedHoverIndex !== null" 
                    [attr.cx]="speedHoverX" 
                    [attr.cy]="speedHoverY" 
                    r="5" fill="#10b981" stroke="#ffffff" stroke-width="2" />

            <!-- X-Axis Line & Labels -->
            <line x1="12" y1="108" x2="488" y2="108" class="axis-line" />
            
            <line x1="12" y1="108" x2="12" y2="112" class="axis-line" />
            <text x="12" y="125" class="axis-time-label" text-anchor="start">{{ (startTime | date:'h:mm:ss a') || '' }}</text>

            <line x1="250" y1="108" x2="250" y2="112" class="axis-line" />
            <text x="250" y="125" class="axis-time-label" text-anchor="middle">{{ (midTime | date:'h:mm:ss a') || '' }}</text>

            <line x1="488" y1="108" x2="488" y2="112" class="axis-line" />
            <text x="488" y="125" class="axis-time-label" text-anchor="end">{{ (endTime | date:'h:mm:ss a') || '' }}</text>
          </svg>

          <!-- Hover Tooltip -->
          <div class="chart-tooltip" *ngIf="speedHoverIndex !== null" [style.left.px]="speedHoverX + 10">
            <div class="tooltip-time">{{ getPointTime(data[speedHoverIndex]) }}</div>
            <div class="tooltip-value">Speed: {{ data[speedHoverIndex].speed | number:'1.0-1' }} km/h</div>
          </div>
        </div>
      </div>

      <!-- Chart 2: Altitude Chart -->
      <div class="chart-card">
        <div class="chart-header">
          <div class="chart-title">
            <mat-icon class="altitude-icon">filter_hdr</mat-icon>
            <span>Altitude Timeline</span>
          </div>
          <div class="chart-stats">
            <span class="stat">Max: <strong>{{ altitudeStats.max | number:'1.0-0' }} m</strong></span>
            <span class="stat">Min: <strong>{{ altitudeStats.min | number:'1.0-0' }} m</strong></span>
          </div>
        </div>
        <div class="chart-body" (mousemove)="onAltitudeHover($event)" (mouseleave)="resetAltitudeHover()">
          <svg class="chart-svg" viewBox="0 0 500 135" preserveAspectRatio="none">
            <defs>
              <linearGradient id="altGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.3"/>
                <stop offset="100%" stop-color="#3b82f6" stop-opacity="0"/>
              </linearGradient>
            </defs>
            <!-- Grid Lines -->
            <line x1="0" y1="30" x2="500" y2="30" class="grid-line" />
            <line x1="0" y1="60" x2="500" y2="60" class="grid-line" />
            <line x1="0" y1="90" x2="500" y2="90" class="grid-line" />

            <!-- Path Area -->
            <path [attr.d]="altitudePaths.area" fill="url(#altGrad)" />
            <!-- Path Line -->
            <path [attr.d]="altitudePaths.line" fill="none" stroke="#3b82f6" stroke-width="2.5" />

            <!-- Hover marker line -->
            <line *ngIf="altitudeHoverIndex !== null" 
                  [attr.x1]="altitudeHoverX" y1="10" 
                  [attr.x2]="altitudeHoverX" y2="108" 
                  stroke="#60a5fa" stroke-width="1.5" stroke-dasharray="3,3" />

            <!-- Hover marker dot -->
            <circle *ngIf="altitudeHoverIndex !== null" 
                    [attr.cx]="altitudeHoverX" 
                    [attr.cy]="altitudeHoverY" 
                    r="5" fill="#3b82f6" stroke="#ffffff" stroke-width="2" />

            <!-- X-Axis Line & Labels -->
            <line x1="12" y1="108" x2="488" y2="108" class="axis-line" />
            
            <line x1="12" y1="108" x2="12" y2="112" class="axis-line" />
            <text x="12" y="125" class="axis-time-label" text-anchor="start">{{ (startTime | date:'h:mm:ss a') || '' }}</text>

            <line x1="250" y1="108" x2="250" y2="112" class="axis-line" />
            <text x="250" y="125" class="axis-time-label" text-anchor="middle">{{ (midTime | date:'h:mm:ss a') || '' }}</text>

            <line x1="488" y1="108" x2="488" y2="112" class="axis-line" />
            <text x="488" y="125" class="axis-time-label" text-anchor="end">{{ (endTime | date:'h:mm:ss a') || '' }}</text>
          </svg>

          <!-- Hover Tooltip -->
          <div class="chart-tooltip" *ngIf="altitudeHoverIndex !== null" [style.left.px]="altitudeHoverX + 10">
            <div class="tooltip-time">{{ getPointTime(data[altitudeHoverIndex]) }}</div>
            <div class="tooltip-value">Alt: {{ data[altitudeHoverIndex].altitude | number:'1.0-0' }} m</div>
          </div>
        </div>
      </div>

      <!-- Chart 3: Heading & Accuracy Chart -->
      <div class="chart-card">
        <div class="chart-header">
          <div class="chart-title">
            <mat-icon class="heading-icon">explore</mat-icon>
            <span>Heading & Satellites (Accuracy)</span>
          </div>
          <div class="chart-stats">
            <span class="stat heading-color">Heading: <strong>Angle</strong></span>
            <span class="stat sat-color">Satellites: <strong>Sats</strong></span>
          </div>
        </div>
        <div class="chart-body" (mousemove)="onHeadingHover($event)" (mouseleave)="resetHeadingHover()">
          <svg class="chart-svg" viewBox="0 0 500 135" preserveAspectRatio="none">
            <!-- Grid Lines -->
            <line x1="0" y1="30" x2="500" y2="30" class="grid-line" />
            <line x1="0" y1="60" x2="500" y2="60" class="grid-line" />
            <line x1="0" y1="90" x2="500" y2="90" class="grid-line" />

            <!-- Heading Line (Orange/Amber) -->
            <path [attr.d]="headingPaths.line" fill="none" stroke="#f59e0b" stroke-width="2" />
            
            <!-- Satellites Line (Purple) -->
            <path [attr.d]="satPaths.line" fill="none" stroke="#8b5cf6" stroke-width="2" stroke-dasharray="4,2" />

            <!-- Hover marker line -->
            <line *ngIf="headingHoverIndex !== null" 
                  [attr.x1]="headingHoverX" y1="10" 
                  [attr.x2]="headingHoverX" y2="108" 
                  stroke="#fbbf24" stroke-width="1.5" stroke-dasharray="3,3" />

            <!-- Heading Dot -->
            <circle *ngIf="headingHoverIndex !== null" 
                    [attr.cx]="headingHoverX" 
                    [attr.cy]="headingHoverY" 
                    r="4" fill="#f59e0b" stroke="#ffffff" stroke-width="1.5" />
                    
            <!-- Satellites Dot -->
            <circle *ngIf="headingHoverIndex !== null" 
                    [attr.cx]="headingHoverX" 
                    [attr.cy]="satHoverY" 
                    r="4" fill="#8b5cf6" stroke="#ffffff" stroke-width="1.5" />

            <!-- X-Axis Line & Labels -->
            <line x1="12" y1="108" x2="488" y2="108" class="axis-line" />
            
            <line x1="12" y1="108" x2="12" y2="112" class="axis-line" />
            <text x="12" y="125" class="axis-time-label" text-anchor="start">{{ (startTime | date:'h:mm:ss a') || '' }}</text>

            <line x1="250" y1="108" x2="250" y2="112" class="axis-line" />
            <text x="250" y="125" class="axis-time-label" text-anchor="middle">{{ (midTime | date:'h:mm:ss a') || '' }}</text>

            <line x1="488" y1="108" x2="488" y2="112" class="axis-line" />
            <text x="488" y="125" class="axis-time-label" text-anchor="end">{{ (endTime | date:'h:mm:ss a') || '' }}</text>
          </svg>

          <!-- Hover Tooltip -->
          <div class="chart-tooltip" *ngIf="headingHoverIndex !== null" [style.left.px]="headingHoverX + 10">
            <div class="tooltip-time">{{ getPointTime(data[headingHoverIndex]) }}</div>
            <div class="tooltip-value">Heading: {{ data[headingHoverIndex].angle || 0 }}°</div>
            <div class="tooltip-value purple-text">Satellites: {{ data[headingHoverIndex].satellites || 0 }}</div>
          </div>
        </div>
      </div>

    </div>
  `,
  styles: [`
    .telemetry-charts-container {
      display: flex;
      flex-direction: column;
      gap: 16px;
      padding: 16px;
      background: rgba(15, 23, 42, 0.4);
      border-radius: 16px;
      border: 1px solid rgba(255, 255, 255, 0.05);
      margin-top: 15px;
    }
    
    .section-title {
      font-size: 13px;
      font-weight: 800;
      color: #94a3b8;
      text-transform: uppercase;
      letter-spacing: 1px;
      margin: 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.05);
      padding-bottom: 8px;
    }

    .chart-card {
      background: rgba(2, 6, 23, 0.6);
      border-radius: 12px;
      border: 1px solid rgba(255, 255, 255, 0.08);
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .chart-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      
      .chart-title {
        display: flex;
        align-items: center;
        gap: 8px;
        color: #e2e8f0;
        font-size: 12px;
        font-weight: 700;
        
        mat-icon {
          font-size: 16px;
          width: 16px;
          height: 16px;
        }
        .speed-icon { color: #10b981; }
        .altitude-icon { color: #3b82f6; }
        .heading-icon { color: #f59e0b; }
      }

      .chart-stats {
        display: flex;
        gap: 12px;
        font-size: 11px;
        color: #94a3b8;
        
        strong {
          color: #f1f5f9;
        }
        .heading-color strong { color: #f59e0b; }
        .sat-color strong { color: #8b5cf6; }
      }
    }

    .chart-body {
      position: relative;
      height: 135px;
      width: 100%;
      cursor: crosshair;
    }

    .chart-svg {
      width: 100%;
      height: 100%;
      overflow: visible;
    }

    .grid-line {
      stroke: rgba(255, 255, 255, 0.05);
      stroke-width: 1;
    }

    .chart-tooltip {
      position: absolute;
      top: 10px;
      background: rgba(15, 23, 42, 0.95);
      border: 1px solid rgba(255, 255, 255, 0.15);
      border-radius: 6px;
      padding: 6px 10px;
      font-size: 10px;
      color: #cbd5e1;
      pointer-events: none;
      z-index: 100;
      box-shadow: 0 4px 12px rgba(0,0,0,0.5);
      
      .tooltip-time {
        font-weight: 700;
        border-bottom: 1px solid rgba(255, 255, 255, 0.1);
        padding-bottom: 3px;
        margin-bottom: 3px;
        color: #94a3b8;
      }
      
      .tooltip-value {
        font-family: 'JetBrains Mono', monospace;
        font-weight: 600;
        
        &.purple-text {
          color: #a78bfa;
        }
      }
    }

    .axis-line {
      stroke: rgba(255, 255, 255, 0.15);
      stroke-width: 1;
    }
    
    .axis-time-label {
      fill: #64748b;
      font-size: 8px;
      font-family: 'JetBrains Mono', monospace;
      font-weight: 600;
    }
  `]
})
export class FarmingTelemetryChartsComponent implements OnChanges {
  @Input() data: any[] = [];

  speedStats = { max: 0, avg: 0 };
  altitudeStats = { max: 0, min: 0 };

  speedPaths = { line: '', area: '' };
  altitudePaths = { line: '', area: '' };
  headingPaths = { line: '' };
  satPaths = { line: '' };

  xCoords: number[] = [];
  startTime: number | null = null;
  midTime: number | null = null;
  endTime: number | null = null;

  // Hover states
  speedHoverIndex: number | null = null;
  speedHoverX = 0;
  speedHoverY = 0;

  altitudeHoverIndex: number | null = null;
  altitudeHoverX = 0;
  altitudeHoverY = 0;

  headingHoverIndex: number | null = null;
  headingHoverX = 0;
  headingHoverY = 0;
  satHoverY = 0;

  ngOnChanges(changes: SimpleChanges) {
    if (changes['data']) {
      this.calculateStats();
      this.generatePaths();
    }
  }

  private calculateStats() {
    if (!this.data || this.data.length === 0) return;

    // Speed
    let maxSpeed = 0;
    let sumSpeed = 0;
    
    // Altitude
    let maxAlt = -9999;
    let minAlt = 9999;

    this.data.forEach(pt => {
      const sp = pt.speed || 0;
      if (sp > maxSpeed) maxSpeed = sp;
      sumSpeed += sp;

      const alt = pt.altitude || 0;
      if (alt > maxAlt) maxAlt = alt;
      if (alt < minAlt) minAlt = alt;
    });

    this.speedStats.max = maxSpeed;
    this.speedStats.avg = this.data.length > 0 ? (sumSpeed / this.data.length) : 0;

    this.altitudeStats.max = maxAlt === -9999 ? 0 : maxAlt;
    this.altitudeStats.min = minAlt === 9999 ? 0 : minAlt;
  }

  private generatePaths() {
    if (!this.data || this.data.length === 0) {
      this.speedPaths = { line: '', area: '' };
      this.altitudePaths = { line: '', area: '' };
      this.headingPaths = { line: '' };
      this.satPaths = { line: '' };
      this.xCoords = [];
      this.startTime = null;
      this.midTime = null;
      this.endTime = null;
      return;
    }

    const n = this.data.length;
    const width = 500;
    const height = 120;
    const padding = 12;

    const startTime = new Date(this.data[0].timestamp).getTime();
    const endTime = new Date(this.data[n - 1].timestamp).getTime();
    const timeDiff = Math.max(1, endTime - startTime);

    this.startTime = startTime;
    this.midTime = startTime + 0.5 * (endTime - startTime);
    this.endTime = endTime;

    // Precalculate linear time-based X-coordinates for all telemetry points
    this.xCoords = this.data.map(pt => {
      if (!pt || !pt.timestamp) return padding;
      try {
        const t = new Date(pt.timestamp).getTime();
        const ratio = (t - startTime) / timeDiff;
        return padding + ratio * (width - 2 * padding);
      } catch {
        return padding;
      }
    });

    // SPEED PATHS
    const maxSp = Math.max(1, this.speedStats.max);
    const speedCoords = this.data.map((pt, i) => {
      const x = this.xCoords[i];
      const sp = pt.speed || 0;
      const y = height - padding - (sp / maxSp) * (height - 2 * padding);
      return { x, y };
    });

    if (speedCoords.length > 0) {
      let linePath = `M ${speedCoords[0].x} ${speedCoords[0].y}`;
      for (let i = 1; i < speedCoords.length; i++) {
        linePath += ` L ${speedCoords[i].x} ${speedCoords[i].y}`;
      }
      const areaPath = linePath + ` L ${speedCoords[speedCoords.length - 1].x} ${height - padding} L ${speedCoords[0].x} ${height - padding} Z`;
      this.speedPaths = { line: linePath, area: areaPath };
    }

    // ALTITUDE PATHS
    const maxAl = this.altitudeStats.max;
    const minAl = this.altitudeStats.min;
    const altDiff = Math.max(1, maxAl - minAl);
    const altCoords = this.data.map((pt, i) => {
      const x = this.xCoords[i];
      const alt = pt.altitude || 0;
      const y = height - padding - ((alt - minAl) / altDiff) * (height - 2 * padding);
      return { x, y };
    });

    if (altCoords.length > 0) {
      let linePath = `M ${altCoords[0].x} ${altCoords[0].y}`;
      for (let i = 1; i < altCoords.length; i++) {
        linePath += ` L ${altCoords[i].x} ${altCoords[i].y}`;
      }
      const areaPath = linePath + ` L ${altCoords[altCoords.length - 1].x} ${height - padding} L ${altCoords[0].x} ${height - padding} Z`;
      this.altitudePaths = { line: linePath, area: areaPath };
    }

    // HEADING PATH (0 to 360)
    const headingCoords = this.data.map((pt, i) => {
      const x = this.xCoords[i];
      const angle = pt.angle || 0;
      const y = height - padding - (angle / 360.0) * (height - 2 * padding);
      return { x, y };
    });

    if (headingCoords.length > 0) {
      let linePath = `M ${headingCoords[0].x} ${headingCoords[0].y}`;
      for (let i = 1; i < headingCoords.length; i++) {
        linePath += ` L ${headingCoords[i].x} ${headingCoords[i].y}`;
      }
      this.headingPaths = { line: linePath };
    }

    // SAT PATH (0 to 20)
    const satCoords = this.data.map((pt, i) => {
      const x = this.xCoords[i];
      const sat = pt.satellites || 0;
      const y = height - padding - (sat / 20.0) * (height - 2 * padding);
      return { x, y };
    });

    if (satCoords.length > 0) {
      let linePath = `M ${satCoords[0].x} ${satCoords[0].y}`;
      for (let i = 1; i < satCoords.length; i++) {
        linePath += ` L ${satCoords[i].x} ${satCoords[i].y}`;
      }
      this.satPaths = { line: linePath };
    }
  }

  getPointTime(pt: any): string {
    if (!pt || !pt.timestamp) return '';
    try {
      const d = new Date(pt.timestamp);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch {
      return '';
    }
  }

  private findClosestIndex(e: MouseEvent): number {
    if (!this.data || this.data.length === 0) return 0;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const ratio = Math.max(0, Math.min(1, mouseX / rect.width));
    const padding = 12;
    const targetSvgX = padding + ratio * (500 - 2 * padding);
    
    let closestIdx = 0;
    let minDiff = Infinity;
    for (let i = 0; i < this.xCoords.length; i++) {
      const diff = Math.abs(this.xCoords[i] - targetSvgX);
      if (diff < minDiff) {
        minDiff = diff;
        closestIdx = i;
      }
    }
    return closestIdx;
  }

  // Hover handlers
  onSpeedHover(e: MouseEvent) {
    this.speedHoverIndex = this.findClosestIndex(e);
    this.speedHoverX = this.xCoords[this.speedHoverIndex];
    
    const height = 120;
    const padding = 12;
    const maxSp = Math.max(1, this.speedStats.max);
    const sp = this.data[this.speedHoverIndex].speed || 0;
    this.speedHoverY = height - padding - (sp / maxSp) * (height - 2 * padding);
  }

  resetSpeedHover() {
    this.speedHoverIndex = null;
  }

  onAltitudeHover(e: MouseEvent) {
    this.altitudeHoverIndex = this.findClosestIndex(e);
    this.altitudeHoverX = this.xCoords[this.altitudeHoverIndex];
    
    const height = 120;
    const padding = 12;
    const maxAl = this.altitudeStats.max;
    const minAl = this.altitudeStats.min;
    const altDiff = Math.max(1, maxAl - minAl);
    const alt = this.data[this.altitudeHoverIndex].altitude || 0;
    this.altitudeHoverY = height - padding - ((alt - minAl) / altDiff) * (height - 2 * padding);
  }

  resetAltitudeHover() {
    this.altitudeHoverIndex = null;
  }

  onHeadingHover(e: MouseEvent) {
    this.headingHoverIndex = this.findClosestIndex(e);
    this.headingHoverX = this.xCoords[this.headingHoverIndex];
    
    const height = 120;
    const padding = 12;
    const angle = this.data[this.headingHoverIndex].angle || 0;
    this.headingHoverY = height - padding - (angle / 360.0) * (height - 2 * padding);
    
    const sat = this.data[this.headingHoverIndex].satellites || 0;
    this.satHoverY = height - padding - (sat / 20.0) * (height - 2 * padding);
  }

  resetHeadingHover() {
    this.headingHoverIndex = null;
  }
}
