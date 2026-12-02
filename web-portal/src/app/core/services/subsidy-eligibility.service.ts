import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '@env/environment';

/** Settings the marks were given with (from the server, so the cards never show stale rules). */
export interface SubsidyRules {
  minutesPerAcre: number;
  maxAcresPerFarmer: number;
  nearTrackerM: number;
  qualifiedMin: number;
  reviewMin: number;
}

/** Stored Subsidy Eligibility of one finished booking (GET /api/v3/subsidy-eligibility/bookings). */
export interface SubsidyScore {
  bookingId: number;
  /** QUALIFIED, DISTRICT_OFFICER_APPROVAL, DISQUALIFIED, UNDER_CALCULATION */
  verdict: string;
  pendingReason: string | null;
  /** Never eligible, whatever the marks or a review (e.g. same CNIC for service taker and provider). */
  blockReason?: string | null;
  /** Evidence Score 0-100, null while under calculation */
  score: number | null;
  trackerPoints: number | null;
  /** VERIFIED, PROBABLE, NONE */
  trackerPattern: string | null;
  trackerAcres: number | null;
  startPhotoPoints: number | null;
  startPhotoLabel: string | null;
  startPhotoNote: string | null;
  endPhotoPoints: number | null;
  endPhotoLabel: string | null;
  endPhotoNote: string | null;
  timePoints: number | null;
  workMinutes: number | null;
  neededMinutes: number | null;
  farmerPoints: number | null;
  eligibleAcres: number | null;
  subsidyAcres: number | null;
  farmerAcresToDate: number | null;
  /** The system's own result (shown next to the officer's after a review). */
  autoTrackerPoints: number | null;
  autoEligibleAcres: number | null;
  autoScore: number | null;
  autoVerdict: string | null;
  /** Latest District Officer review: APPROVE, REJECT, ADJUST; null = none / reset. */
  reviewAction: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewRemarks: string | null;
  /** Rows in the review history (resets included). */
  reviewCount: number;
  computedAt: string | null;
  rules: SubsidyRules;
}

/** One row of the review history: old vs new, who and when. */
export interface SubsidyReviewEntry {
  id: number;
  /** APPROVE, REJECT, ADJUST, RESET */
  action: string;
  trackerPoints: number | null;
  acres: number | null;
  remarks: string;
  verdictBefore: string | null;
  scoreBefore: number | null;
  trackerPointsBefore: number | null;
  acresBefore: number | null;
  verdictAfter: string | null;
  scoreAfter: number | null;
  reviewer: string;
  reviewerRole: string | null;
  createdAt: string;
}

export interface SubsidyReviewData {
  bookingId: number;
  booking: { status: string; bookedAcres: number | null } | null;
  canReview: boolean;
  /** Set when the booking can never be approved (Approve / Adjust are refused). */
  blockReason?: string | null;
  score: SubsidyScore | null;
  history: SubsidyReviewEntry[];
}

export interface SubsidyReviewRequest {
  action: 'APPROVE' | 'REJECT' | 'ADJUST' | 'RESET';
  trackerPoints?: number | null;
  acres?: number | null;
  remarks: string;
}

@Injectable({ providedIn: 'root' })
export class SubsidyEligibilityService {
  private http = inject(HttpClient);
  private baseUrl = `${environment.apiUrl}/api/v3/subsidy-eligibility`;

  /** Scores for a page of booking cards, keyed by booking id; bookings not scored yet are absent. */
  getBookingScores(bookingIds: number[]): Observable<Record<number, SubsidyScore>> {
    return this.http.get<Record<number, SubsidyScore>>(`${this.baseUrl}/bookings`, {
      params: { ids: bookingIds.join(',') }
    });
  }

  /** Review panel data: marks (system vs officer), booking facts and history, newest first. */
  getReview(bookingId: number): Observable<SubsidyReviewData> {
    return this.http.get<SubsidyReviewData>(`${this.baseUrl}/bookings/${bookingId}/review`);
  }

  /** Saves a District Officer review (a new history row) and returns the refreshed panel data. */
  saveReview(bookingId: number, body: SubsidyReviewRequest): Observable<SubsidyReviewData> {
    return this.http.post<SubsidyReviewData>(`${this.baseUrl}/bookings/${bookingId}/review`, body);
  }
}
