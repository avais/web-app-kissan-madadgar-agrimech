import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

/** One picture slot: BEFORE (last clear scene before the start photo) or D15 / D30 / D45 / D60. */
export interface SatelliteSlot {
  id: number;
  slot: string;
  targetDate: string;
  windowFrom: string;
  windowTo: string;
  /** WAITING, FETCHED, NO_CLEAR_IMAGE, ERROR */
  status: string;
  sceneDate: string | null;
  sceneCloudPct: number | null;
  /** Share of the field's pixels free of cloud / shadow (0..1). */
  clearFraction: number | null;
  /** Mean NDVI (greenness) inside the worked fields / in the ring around them. */
  ndviInside: number | null;
  ndviRing: number | null;
  message: string | null;
  /** The slot is searched after this day. */
  expectedAfter: string;
}

/** Satellite proof of a booking (GET /api/v3/satellite/bookings/{id}). */
export interface SatelliteCheck {
  bookingId: number;
  exists: boolean;
  /** When exists = false: why the booking is not checked. */
  reason?: string;
  status?: 'WAITING' | 'COMPLETE';
  verdict?: 'CONFIRMED' | 'LIKELY' | 'UNCERTAIN' | 'NOT_CONFIRMED' | 'PENDING';
  confidence?: number | null;
  trackerScore?: number | null;
  satelliteScore?: number | null;
  resultText?: string;
  workStart?: string;
  workEnd?: string;
  verifiedAcres?: number;
  /** min lng, min lat, max lng, max lat of the pictures */
  bbox?: [number, number, number, number];
  /** GeoJSON MultiPolygon of the worked fields ([lng, lat]) */
  fields?: { type: string; coordinates: number[][][][] } | null;
  images?: SatelliteSlot[];
}

@Injectable({
  providedIn: 'root'
})
export class SatelliteService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/api/v3/satellite`;

  getBooking(bookingId: number): Observable<SatelliteCheck> {
    return this.http.get<SatelliteCheck>(`${this.baseUrl}/bookings/${bookingId}`);
  }

  /** Picture as a blob (the request carries the login token, a plain <img src> would not). */
  getPicture(imageId: number, kind: 'true-color' | 'ndvi'): Observable<Blob> {
    return this.http.get(`${this.baseUrl}/images/${imageId}/${kind}`, { responseType: 'blob' });
  }
}
