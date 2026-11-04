import { environment } from '@env/environment';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

/** Last OTP sent to a mobile number (GET /api/otp-verification/last). */
export interface OtpLookupResult {
  /** Number as searched, 03XXXXXXXXX. */
  phone: string;
  /** False when no OTP was ever sent to this number. */
  found: boolean;
  otpId?: number | null;
  /** Present only while the OTP is unverified. */
  code?: string | null;
  verified: boolean;
  type?: string | null;
  sentAt?: string | null;
  expiryTime?: string | null;
  expired: boolean;
  storedPhone?: string | null;
}

@Injectable({ providedIn: 'root' })
export class OtpVerificationService {
  private http = inject(HttpClient);
  private apiUrl = `${environment.apiUrl}/api/otp-verification`;

  lastOtp(phone: string): Observable<OtpLookupResult> {
    return this.http.get<OtpLookupResult>(`${this.apiUrl}/last`, { params: new HttpParams().set('phone', phone) });
  }
}
