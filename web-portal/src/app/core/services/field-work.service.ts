import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';
import { SeedingLeaderboardPage, SeedingLeaderboardQuery, SeedingLeaderboardRow, SeedingLeaderboardSummary } from './seeding.service';

/**
 * Field-work detection v2 (GET /api/v3/field-work). Separate from the v1 seeding API: a stretch of
 * track counts only when it has a parallel neighbour pass about one implement width away, inside a
 * group of passes wide enough to be a field. Area is the union of the 1.99 m swaths. A field is
 * verified by its motion pattern (back-and-forth rows or round-and-round laps); vibration only supports.
 */

/**
 * VERIFIED / PROBABLE: field passes. STRIP: straight but not in a field (e.g. the drive to it).
 * ARRIVE / DEPART: route before / after the session (30 / 10 min), map only, never counted.
 */
export type FieldWorkLineClass =
  'VERIFIED' | 'PROBABLE' | 'STRIP' | 'TRAVEL' | 'ROAD' | 'FROZEN' | 'UNRELIABLE' | 'ARRIVE' | 'DEPART';

/** UNVERIFIED = GPS data too poor to measure the work; SUSPICIOUS = tracker likely not on the seeder. */
export type FieldWorkVerdict =
  | 'FIELD_WORK_VERIFIED' | 'FIELD_WORK_PROBABLE' | 'NO_FIELD_WORK' | 'UNVERIFIED' | 'SUSPICIOUS'
  | 'NO_DATA' | 'NOT_VERIFIABLE' | 'ERROR';

export interface FieldWorkField {
  no: number;
  verifiedAcres: number;
  probableAcres: number;
  outlineAcres: number;
  coveragePct: number | null;
  strips: number;
  pieces: number;
  widthM: number;
  workedLengthM: number;
  medianSpacingM: number | null;
  axisDeg: number;
  /** ROWS = back-and-forth, ROUNDS = round-and-round laps, MIXED, NONE = no regular turns. */
  pattern: 'ROWS' | 'ROUNDS' | 'MIXED' | 'NONE';
  /** Share of the turns between passes that are regular U-turns or corners (0..1). */
  patternScore: number;
  uTurns: number;
  cornerTurns: number;
  /** Supporting evidence only. */
  vibrationRatio: number | null;
  /** Swath union of recorded movement (GPS holds reconstructed). */
  measuredAcres: number;
  /** Gaps left by frozen positions, bounded by the seeder's working time. */
  estimatedAcres: number;
  /** Share of the field's time with a frozen position (0..1). */
  frozenShare: number;
  /** Passes joined without a recorded neighbour (neighbour lost in a hold). */
  adoptedStrips: number;
  firstTime: string;
  lastTime: string;
  centerLat: number;
  centerLng: number;
  /** [[lat, lng], ...], closed */
  outline: [number, number][];
}

export interface FieldWorkLine {
  cls: FieldWorkLineClass;
  fieldNo: number | null;
  lengthM: number;
  startTime: string;
  endTime: string;
  /** [[lat, lng], ...] */
  coords: [number, number][];
}

export interface FieldWorkAnalysis {
  verdict: FieldWorkVerdict;
  pointCount: number;
  usedPointCount: number;
  verifiedAcres: number;
  probableAcres: number;
  stripCount: number;
  pieceCount: number;
  trackLengthM: number;
  workedLengthM: number;
  excludedTravelM: number;
  coveragePct: number | null;
  medianSpacingM: number | null;
  vibrationAvailable: boolean;
  vibrationBaseline: number | null;
  measuredAcres: number;
  estimatedAcres: number;
  seederOnSeconds: number;
  frozenSeconds: number;
  gpsUnreliableSeconds: number;
  holdProne: boolean;
  suspiciousReason: string | null;
  fields: FieldWorkField[];
  lines: FieldWorkLine[];
  reasons: string[];
}

export interface FieldWorkSessionDetail {
  sessionId: number;
  sessionKey: string;
  sessionName: string;
  rentalBookingId: number | null;
  deviceImei: string | null;
  dataSource: string;
  sessionStatus: string;
  startTime: string;
  endTime: string;
  algorithmVersion: string;
  verdict: FieldWorkVerdict;
  v1Acres: number | null;
  endPhotoPresent: boolean;
  satelliteEligible: boolean;
  satelliteMinVerifiedAcres: number;
  implementWidthM: number;
  analysis: FieldWorkAnalysis;
}

export interface FieldWorkSummary {
  sessionId: number;
  sessionKey: string;
  sessionName: string;
  rentalBookingId: number | null;
  deviceImei: string | null;
  sessionDate: string;
  startTime: string;
  endTime: string;
  dataSource: string;
  sessionStatus: string;
  algorithmVersion: string;
  verdict: FieldWorkVerdict;
  verifiedAcres: number | null;
  probableAcres: number | null;
  v1Acres: number | null;
  fieldCount: number | null;
  stripCount: number | null;
  pieceCount: number | null;
  workedLengthM: number | null;
  excludedTravelM: number | null;
  coveragePct: number | null;
  medianSpacingM: number | null;
  vibrationAvailable: boolean | null;
  vibrationBaseline: number | null;
  endPhotoPresent: boolean | null;
  satelliteEligible: boolean | null;
  measuredAcres: number | null;
  estimatedAcres: number | null;
  seederOnSeconds: number | null;
  frozenSeconds: number | null;
  gpsUnreliableSeconds: number | null;
  holdProne: boolean | null;
  suspiciousReason: string | null;
  reasons: string[];
  computedAt: string;
}

/** One day of the Field Journey chart. */
export interface FieldWorkDailyPoint {
  /** yyyy-MM-dd */
  date: string;
  verifiedAcres: number;
  probableAcres: number;
  fieldHours: number;
  machines: number;
}

/** GET /api/v3/field-work/leaderboard/daily */
export interface FieldWorkDaily {
  from: string | null;
  to: string | null;
  days: FieldWorkDailyPoint[];
  totalVerifiedAcres: number;
  totalProbableAcres: number;
  calculating: boolean;
}

/** Leaderboard row ranked by v2 acres (acresWorked = verified + probable). */
export interface FieldWorkLeaderboardRow extends SeedingLeaderboardRow {
  verifiedAcres: number;
  probableAcres: number;
  /** Days with real field work. */
  activeDays: number;
  /** Tracker hardware (iot_devices); batteryConfiguration defaults to "3S" on the server. */
  deviceModel?: string | null;
  batteryConfiguration?: string | null;
}

export interface FieldWorkLeaderboardPage extends SeedingLeaderboardPage {
  content: FieldWorkLeaderboardRow[];
  summary: SeedingLeaderboardSummary & { totalVerifiedAcres: number; totalProbableAcres: number };
  algorithmVersion: string;
  /** True while the v2 job is still going through history (figures incomplete). */
  calculating: boolean;
}

/** Live dashboard cards (GET /api/v3/field-work/dashboard), all counted from real tables. */
export interface FieldWorkDashboard {
  /** Fleets in APPROVED state. */
  totalFleet: number;
  totalFleetWithTracker: number;
  /** Machines whose v2 field passes ended within liveWindowMinutes. */
  liveInField: number;
  liveWindowMinutes: number;
  /** Approved machines whose tracker reported within onlineMinutes. */
  transmittingNow: number;
  onlineMinutes: number;
  districtsActive: number;
  districtsTotal: number;
  /** Bookings not yet worked: PENDING, APPROVED, STARTED_FROM_FARMER_SIDE. */
  futureBookings: number;
  futureBookingAcres: number;
  /** Field-work v2 acres (verified + probable). */
  realAcres: number;
  verifiedAcres: number;
  verifiedPct: number | null;
  /** True while the v2 job is still going through history: live/district/acre figures incomplete. */
  calculating: boolean;
  algorithmVersion: string;
  computedAt: string;
}

@Injectable({
  providedIn: 'root'
})
export class FieldWorkService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/api/v3/field-work`;

  /** Calculated on request from gps_logs: fields, outlines and the classed track for the map. */
  getSessionDetail(sessionId: number): Observable<FieldWorkSessionDetail> {
    return this.http.get<FieldWorkSessionDetail>(`${this.baseUrl}/sessions/${sessionId}`);
  }

  /** Stored figures of the sessions starting in [from, to] (max 31 days). */
  listSessions(from: string, to: string, imei?: string): Observable<FieldWorkSummary[]> {
    let params = new HttpParams().set('from', from).set('to', to);
    if (imei) params = params.set('imei', imei);
    return this.http.get<FieldWorkSummary[]>(`${this.baseUrl}/sessions`, { params });
  }

  /** Field Journey leaderboard ranked by v2 acres; same query as the v1 leaderboard. */
  getLeaderboard(query: SeedingLeaderboardQuery = {}): Observable<FieldWorkLeaderboardPage> {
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
    return this.http.get<FieldWorkLeaderboardPage>(`${this.baseUrl}/leaderboard`, { params });
  }

  /**
   * Acres per day for the Field Journey chart: the same filters as getLeaderboard (paging and
   * sorting ignored). Every day of the range is returned, zeros included.
   */
  getLeaderboardDaily(query: SeedingLeaderboardQuery = {}): Observable<FieldWorkDaily> {
    let params = new HttpParams();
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
    return this.http.get<FieldWorkDaily>(`${this.baseUrl}/leaderboard/daily`, { params });
  }

  /** Live dashboard cards (cached on the server for a minute). */
  getDashboard(): Observable<FieldWorkDashboard> {
    return this.http.get<FieldWorkDashboard>(`${this.baseUrl}/dashboard`);
  }

  /** Sessions of one booking with booking totals. */
  getBooking(bookingId: number): Observable<{
    bookingId: number; verifiedAcres: number; probableAcres: number; v1Acres: number;
    endPhotoPresent: boolean; satelliteEligible: boolean; satelliteMinVerifiedAcres: number;
    sessions: FieldWorkSummary[];
  }> {
    return this.http.get<any>(`${this.baseUrl}/bookings/${bookingId}`);
  }
}
