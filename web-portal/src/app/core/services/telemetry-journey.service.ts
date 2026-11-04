import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

export interface TelemetryRunSummary {
  id: string;
  machineId: string;
  machineName: string;
  operatorName: string;
  locationName: string;
  district: string;
  date: string;
  startTime: string;
  endTime: string;
  workingWidthMm: number;
  workingWidthM: number;
  totalDistanceKm: number;
  fieldWorkHours: number;
  fieldAcresWorked: number;
  co2PreventedTons: number;
  overallConfidence: number;
  stateCounts: {
    field: number;
    road: number;
    stopped: number;
    unknown: number;
  };
  totalPoints: number;
}

export interface TelemetryPoint {
  index: number;
  timestamp: string;
  lat: number;
  lng: number;
  speed: number;
  heading: number;
  altitude: number;
  satellites: number;
  state: 'FIELD' | 'ROAD' | 'STOPPED' | 'UNKNOWN';
  pattern: string;
  confidence: number;
  distanceToRoad: number;
  cropProbability: number;
  isParallelPass: boolean;
  swathCoordinates?: [number, number][];
}

export interface ActiveOperationDate {
  date: string;
  pointsCount: number;
}

export interface TelemetryRunDetails {
  run: TelemetryRunSummary;
  points: TelemetryPoint[];
}

@Injectable({
  providedIn: 'root'
})
export class TelemetryJourneyService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/api/v2/telemetry`;

  getRunsForMachine(imei: string, startDate?: string, endDate?: string): Observable<TelemetryRunSummary[]> {
    let params = new HttpParams();
    if (startDate) params = params.set('startDate', startDate);
    if (endDate) params = params.set('endDate', endDate);

    return this.http.get<TelemetryRunSummary[]>(`${this.baseUrl}/machines/${imei}/runs`, { params });
  }

  getActiveDates(imei: string): Observable<ActiveOperationDate[]> {
    return this.http.get<ActiveOperationDate[]>(`${this.baseUrl}/machines/${imei}/active-dates`);
  }

  getRunDetails(runId: string): Observable<TelemetryRunDetails> {
    return this.http.get<TelemetryRunDetails>(`${this.baseUrl}/runs/${runId}`);
  }
}
