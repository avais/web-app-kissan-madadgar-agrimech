import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpEvent, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

/** One machine on the Field Journey leaderboard (GET /api/v2/seeding/leaderboard). */
export interface SeedingLeaderboardRow {
  rank: number;
  imei: string;
  trackerId: string | null;
  farmerName: string | null;
  farmerCnic: string | null;
  districtName: string | null;
  /** Working time at seeding speed, hours. */
  fieldHours: number;
  /** Reported acres (measured + reconstructed minimum). */
  acresWorked: number;
  /** Upper bound of acres. */
  acresUpperBound: number;
  /** Part of acresWorked taken from phone tracks because the tracker was silent. */
  appAcres: number;
  totalBookingsCompleted: number;
  totalBookings: number;
  runsWithoutBooking: number;
  sessions: number;
  /** Longest counted session (start to end), minutes. */
  longestSessionMinutes: number;
  lastActivity: string | null;
}

export interface SeedingLeaderboardSummary {
  activeMachines: number;
  totalAcres: number;
  totalAcresUpperBound: number;
  totalAppAcres: number;
  totalFieldHours: number;
  totalBookingsCompleted: number;
  totalRunsWithoutBooking: number;
  /** Sessions counted under the current filters. */
  totalSessions: number;
}

export interface SeedingLeaderboardPage {
  content: SeedingLeaderboardRow[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  summary: SeedingLeaderboardSummary;
  districts: { name: string; count: number }[];
  from: string | null;
  to: string | null;
  sort: string;
  direction: 'asc' | 'desc';
  /** Set when the search text was recognised as a booking id. */
  searchedBookingId: number | null;
  methodology: string;
}

/** Which sessions count: every session, booking sessions, completed-booking sessions, or auto-detected runs. */
export type SeedingSessionKind = 'all' | 'booking' | 'completed' | 'auto';

export type SeedingLeaderboardSort =
  'acres' | 'hours' | 'bookings' | 'sessions' | 'runs' | 'lastActivity' | 'farmer' | 'district' | 'rank';

export interface SeedingLeaderboardQuery {
  page?: number;
  size?: number;
  /** yyyy-MM-dd */
  from?: string;
  /** yyyy-MM-dd */
  to?: string;
  /** District name; omit or 'ALL' for all districts. */
  district?: string;
  search?: string;
  sort?: SeedingLeaderboardSort;
  direction?: 'asc' | 'desc';
  includeUnassigned?: boolean;
  /** Session filters: decide which sessions count toward each machine. */
  kind?: SeedingSessionKind;
  /** Session length (start to end) in minutes; min inclusive, max exclusive. */
  minMinutes?: number;
  maxMinutes?: number;
  dataSource?: 'TRACKER' | 'APP';
  /** Quality grades to include, e.g. ['A', 'B']. */
  grades?: string[];
}

/** A stored seeding session (GET /api/v2/seeding/sessions). */
export interface SeedingSession {
  id: number;
  sessionName: string;
  sessionKey: string;
  source: 'BOOKING' | 'DETECTED';
  dataSource: 'TRACKER' | 'APP' | 'NONE';
  deviceImei: string | null;
  sessionDate: string;
  startTime: string;
  endTime: string;
  contextStartTime: string;
  contextEndTime: string;
  status: 'OPEN' | 'CLOSED';
  rentalBookingId: number | null;
  bookingStatus: string | null;
  timeSource: string | null;
  trackerAttribution: string | null;
  algorithmVersion: string;
  locked: boolean;
  workingSeconds: number | null;
  creditedDistanceMinM: number | null;
  acresMin: number | null;
  acresMax: number | null;
  qualityGrade: string | null;
}

/** Figures recalculated from the raw rows when a session is opened. */
export interface SeedingMetrics {
  dataSource: 'TRACKER' | 'APP';
  note: string | null;
  durationSeconds: number;
  workingSeconds: number;
  idleSeconds: number;
  measuredDistanceM: number;
  reconstructedDistanceMinM: number;
  reconstructedDistanceMaxM: number;
  creditedDistanceMinM: number;
  creditedDistanceMaxM: number;
  implementWidthM: number;
  acresMin: number;
  acresMax: number;
  reconstructedSharePct: number;
  avgWorkSpeedKmh: number | null;
  holdCrawlCount: number;
  holdStopThenCrawlCount: number;
  holdStopCount: number;
  holdAnomalyCount: number;
  glitchCount: number;
  gapCount: number;
  gapSeconds: number;
  sessionPointCount: number;
  avgSatellites: number | null;
  minSatellites: number | null;
  avgVibration: number | null;
  qualityGrade: string;
  rawDataFingerprint: string | null;
}

/** One raw row of a session, unmodified, with map labels. */
export interface SeedingTrackPoint {
  id: number;
  accuracyM: number | null;
  timestamp: string;
  /** Raw position as stored. */
  latitude: number | null;
  longitude: number | null;
  /** Position to draw; differs from raw only when estimated = true (inside a GNSS hold). */
  displayLatitude: number | null;
  displayLongitude: number | null;
  estimated: boolean;
  speed: number;
  angle: number | null;
  satellites: number | null;
  ignition: number | null;
  axis: string | null;
  /** Tracker extras for the graph view (TRACKER sessions; absent for phone data or older backends). */
  altitude?: number | null;
  batteryLevel?: number | null;
  batteryVoltageMv?: number | null;
  externalVoltageMv?: number | null;
  priority?: number | null;
  phase: 'BEFORE' | 'SESSION' | 'AFTER';
  movement: string | null;
  excludedReason: string | null;
}

export interface SeedingSessionDetail {
  session: SeedingSession;
  metrics: SeedingMetrics | null;
  phoneMetrics: SeedingMetrics | null;
  evidenceWarning: string | null;
  booking: Record<string, any> | null;
  totalRows: number;
  excludedRows: number;
  points: SeedingTrackPoint[];
}

@Injectable({
  providedIn: 'root'
})
export class SeedingService {
  /** Sessions of one tracker whose start time lies in [from, to] (max 31 days). Local ISO date-times. */
  listSessions(imei: string, from: string, to: string): Observable<SeedingSession[]> {
    const params = new HttpParams().set('imei', imei).set('from', from).set('to', to);
    return this.http.get<SeedingSession[]>(`${this.baseUrl}/sessions`, { params });
  }

  /** Every raw row of the session (30 min before .. 10 min after), with figures recalculated on request. */
  getSessionDetail(id: number): Observable<SeedingSessionDetail> {
    return this.http.get<SeedingSessionDetail>(`${this.baseUrl}/sessions/${id}`);
  }

  /** Same as getSessionDetail, but also emits download progress events (full-day sessions are several MB). */
  getSessionDetailWithProgress(id: number): Observable<HttpEvent<SeedingSessionDetail>> {
    return this.http.get<SeedingSessionDetail>(`${this.baseUrl}/sessions/${id}`, {
      observe: 'events',
      reportProgress: true
    });
  }

  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/api/v2/seeding`;

  getLeaderboard(query: SeedingLeaderboardQuery = {}): Observable<SeedingLeaderboardPage> {
    let params = new HttpParams()
      .set('page', String(query.page ?? 0))
      .set('size', String(query.size ?? 20))
      .set('sort', query.sort ?? 'acres')
      .set('direction', query.direction ?? 'desc');
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    if (query.district && query.district !== 'ALL') params = params.set('district', query.district);
    if (query.search && query.search.trim()) params = params.set('search', query.search.trim());
    if (query.includeUnassigned) params = params.set('includeUnassigned', 'true');
    if (query.kind && query.kind !== 'all') params = params.set('kind', query.kind);
    if (query.minMinutes != null) params = params.set('minMinutes', String(query.minMinutes));
    if (query.maxMinutes != null) params = params.set('maxMinutes', String(query.maxMinutes));
    if (query.dataSource) params = params.set('dataSource', query.dataSource);
    if (query.grades && query.grades.length > 0) params = params.set('grades', query.grades.join(','));
    return this.http.get<SeedingLeaderboardPage>(`${this.baseUrl}/leaderboard`, { params });
  }
}
