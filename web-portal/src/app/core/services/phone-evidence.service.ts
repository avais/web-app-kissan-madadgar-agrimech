import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

export type LatLng = [number, number];

/** A pass the phone recorded, straightened: [lat0, lon0, lat1, lon1, direction (1 / -1), start, end]. */
export type PhonePass = [number, number, number, number, number, string, string];

export interface PhoneEvidenceField {
  /** 1 = largest counted field; absent on blocks that were not counted */
  n?: number;
  areaAc: number;
  coveredAc: number;
  lengthM: number;
  widthM: number;
  axisDeg: number;
  rect: LatLng[];
  center: LatLng;
  turns: LatLng[];
  /** 0.65 x booked acres, same direction and pass length (single-field bookings) */
  expectedRect: LatLng[] | null;
  /** metres from each photo to this field (0 = inside) */
  photoM: { start?: number; end?: number };
  passes: PhonePass[];
  /** why a block was not counted */
  reason?: string;
}

export interface PhoneEvidenceGeometry {
  center: LatLng | null;
  fields: PhoneEvidenceField[];
  rejected: PhoneEvidenceField[];
  windowStart: string | null;
  windowEnd: string | null;
}

/**
 * Phone evidence of one booking whose tracker recorded nothing (GET /api/v3/phone-evidence/bookings/{id}).
 * verdict: STRONG, POSSIBLE, WEAK, NO_FIELD_PATTERN, SHORT_TIMER, OUTSIDE_BOOKING_TIME, NO_PHONE_TRACK,
 * TRACKER_DATA (not a phone-only booking) or ERROR.
 */
export interface PhoneEvidence {
  bookingId: number;
  verdict: string;
  reasons: string[];
  dataSource: string | null;
  bookedAcres: number | null;
  expectedAcres: number | null;
  fieldAcres: number | null;
  coveredAcres: number | null;
  fields: number | null;
  notCounted: number | null;
  passes: number | null;
  turns: number | null;
  passMinutes: number | null;
  workingSpeedKmh: number | null;
  timerMinutes: number | null;
  /** APP_TIMER or PHOTO_TIMES */
  timerSource: string | null;
  /** capture times */
  startPhotoTime: string | null;
  endPhotoTime: string | null;
  startPhotoUploaded: string | null;
  endPhotoUploaded: string | null;
  startPhotoLat: number | null;
  startPhotoLng: number | null;
  endPhotoLat: number | null;
  endPhotoLng: number | null;
  pinLat: number | null;
  pinLng: number | null;
  startPhotoFieldM: number | null;
  endPhotoFieldM: number | null;
  fieldLat: number | null;
  fieldLng: number | null;
  pointsTotal: number | null;
  pointsInWindow: number | null;
  usedWindow: boolean | null;
  medianAccuracyM: number | null;
  mockPoints: number | null;
  algorithmVersion: string | null;
  computedAt: string | null;
  geometry: PhoneEvidenceGeometry | null;
  startPicture: string | null;
  endPicture: string | null;
  currentDataSource: string | null;
  /** the tracker's data arrived after this booking was judged from the phone */
  trackerNowAvailable: boolean;
  photoLabels: { start?: { label: string; confidence: number }; end?: { label: string; confidence: number } };
  minTimerMinutes: number;
  photoAtFieldM: number;
  swathM: number;
}

export interface PhoneEvidenceSummary {
  verdict: string;
  fieldAcres: number | null;
  passes: number | null;
  timerMinutes: number | null;
}

@Injectable({ providedIn: 'root' })
export class PhoneEvidenceService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/api/v3/phone-evidence`;

  get(bookingId: number): Observable<PhoneEvidence> {
    return this.http.get<PhoneEvidence>(`${this.baseUrl}/bookings/${bookingId}`);
  }

  /** Phone GPS of the booking time: [lat, lon, used (1 = went into the analysis)]. */
  track(bookingId: number): Observable<[number, number, number][]> {
    return this.http.get<[number, number, number][]>(`${this.baseUrl}/bookings/${bookingId}/track`);
  }

  /** Verdict and estimated field acres per booking (lists); bookings without evidence are left out. */
  summaries(ids: number[]): Observable<Record<number, PhoneEvidenceSummary>> {
    return this.http.get<Record<number, PhoneEvidenceSummary>>(`${this.baseUrl}/bookings`, {
      params: { ids: ids.join(',') }
    });
  }

  recalculate(bookingId: number): Observable<PhoneEvidence> {
    return this.http.post<PhoneEvidence>(`${this.baseUrl}/bookings/${bookingId}/recalculate`, {});
  }

  photoUrl(fileId: string | null): string | null {
    return fileId ? `${environment.apiUrl}/api/files/download/${fileId}.jpg` : null;
  }
}
