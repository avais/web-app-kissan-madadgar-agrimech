import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

/** ELIGIBLE, NEEDS_DO, NOT_ELIGIBLE, UNDER_CALCULATION, NO_COMPLETED_WORK */
export type FarmerStatus = 'ELIGIBLE' | 'NEEDS_DO' | 'NOT_ELIGIBLE' | 'UNDER_CALCULATION' | 'NO_COMPLETED_WORK';

/** One farmer (person = CNIC) with all bookings consolidated. */
export interface FarmerRow {
  person: string;
  name: string | null;
  cnic: string | null;
  phone: string | null;
  /** user accounts with this CNIC */
  accounts: number;
  /** district where most of the farmer's work lies */
  district: string | null;
  /** number of districts the bookings lie in */
  districts: number;
  bookings: number;
  finished: number;
  bookedAcres: number;
  trackerAcres: number;
  subsidyAcres: number;
  qualified: number;
  districtOfficer: number;
  disqualified: number;
  underCalculation: number;
  status: FarmerStatus;
  lastBooked: string | null;
}

export interface FarmerTiles {
  farmers: number;
  eligible: number;
  needsDistrictOfficer: number;
  notEligible: number;
  underCalculation: number;
  atCap: number;
  subsidyAcres: number;
  trackerAcres: number;
  bookings: number;
  /** service providers behind the farmers shown */
  providers: number;
  maxAcresPerFarmer: number;
  /** Annexure-II subsidy quota of the area shown (selected district, the user's districts, or Punjab). */
  quota?: FarmerQuota;
}

export interface FarmerQuota {
  /** district name, "Your districts" or "Punjab" */
  area: string;
  /** "2026-27" */
  financialYear: string;
  /** allocated acres this financial year (0 = no allocation) */
  acres: number;
  /** subsidy acres of Qualified bookings */
  usedAcres: number;
  /** subsidy acres waiting for District Officer approval */
  pendingAcres: number;
  remainingAcres: number;
  usedPct: number | null;
  /** the allocation grows next year (2027-28); null after the last Annexure year */
  nextYearAcres: number | null;
  nextFinancialYear: string | null;
}

export interface FarmerPage {
  content: FarmerRow[];
  totalElements: number;
  page: number;
  size: number;
  tiles: FarmerTiles;
}

export interface FarmerBooking {
  id: number;
  status: string;
  date: string | null;
  createdOn: string | null;
  district: string | null;
  bookedAcres: number;
  trackerAcres: number | null;
  subsidyAcres: number | null;
  verdict: string | null;
  score: number | null;
  /** Service provider, from the booking. */
  providerName: string | null;
  providerCnic: string | null;
  providerPhone: string | null;
  /** Operator, from the machine (no operator CNIC is stored). */
  operatorName: string | null;
  operatorPhone: string | null;
}

/** One district's quota bar (farmers counted in their main work district). */
export interface DistrictQuotaRow {
  district: string;
  /** allocated acres this financial year (0 = no allocation) */
  acres: number;
  nextYearAcres: number | null;
  usedAcres: number;
  pendingAcres: number;
  remainingAcres: number;
  usedPct: number | null;
  farmers: number;
  eligibleFarmers: number;
  /** farmers whose work location is not known */
  unknownLocation?: boolean;
}

export interface DistrictQuotaReport {
  financialYear: string;
  nextFinancialYear: string | null;
  total: Omit<DistrictQuotaRow, 'district' | 'eligibleFarmers'> & { area: string };
  districts: DistrictQuotaRow[];
}

export interface FarmerFilters {
  /** one district or several, comma separated */
  district?: string;
  status?: string;
  search?: string;
  dateFrom?: string;
  dateTo?: string;
  reachedCap?: boolean;
  minSubsidy?: number;
  maxSubsidy?: number;
  minBookings?: number;
  multiAccount?: boolean;
  multiDistrict?: boolean;
  /** service provider name, CNIC or mobile: only bookings with that provider count */
  provider?: string;
}

@Injectable({ providedIn: 'root' })
export class FarmerBookingsService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/api/v3/farmer-bookings`;

  private params(f: FarmerFilters): HttpParams {
    let p = new HttpParams();
    Object.entries(f).forEach(([k, v]) => {
      if (v === undefined || v === null || v === '' || v === false) return;
      p = p.set(k, String(v));
    });
    return p;
  }

  list(f: FarmerFilters, page: number, size: number, sort: string, dir: 'asc' | 'desc'): Observable<FarmerPage> {
    const params = this.params(f).set('page', page).set('size', size).set('sort', sort).set('dir', dir);
    return this.http.get<FarmerPage>(this.baseUrl, { params });
  }

  /** Every district's quota bar; the district filter is ignored by the server. */
  districtQuota(f: FarmerFilters): Observable<DistrictQuotaReport> {
    return this.http.get<DistrictQuotaReport>(`${this.baseUrl}/district-quota`, { params: this.params({ ...f, district: undefined }) });
  }

  bookings(person: string, dateFrom?: string, dateTo?: string, provider?: string): Observable<FarmerBooking[]> {
    return this.http.get<FarmerBooking[]>(`${this.baseUrl}/${encodeURIComponent(person)}/bookings`, {
      params: this.params({ dateFrom, dateTo, provider })
    });
  }
}
