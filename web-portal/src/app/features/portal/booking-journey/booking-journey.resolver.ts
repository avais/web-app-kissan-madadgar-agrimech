import { inject } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { RentalService } from '../../../core/services/rental.service';
import type { FieldJourneyDialogData } from '../machine-live-reporting/field-journey-dialog/field-journey-dialog.component';

/** What the booking journey page shows beside the journey itself. */
export interface BookingJourneyContext {
  bookingId: number;
  status?: string;
  acres?: number;
  numberOfHours?: number;
  farmerName?: string;
  providerName?: string;
  address?: string;
  /** Null when the booking has no tracker, so there is nothing to draw. */
  journey: FieldJourneyDialogData | null;
}

/**
 * Loads the booking before the page is created, so the journey view can be handed its data
 * through MAT_DIALOG_DATA exactly as the dialog receives it.
 *
 * Lives in its own file so the route can reference it without pulling the page component in
 * eagerly; the FieldJourneyDialogData import is type-only and disappears at build time.
 */
export const bookingJourneyResolver: ResolveFn<BookingJourneyContext> = (route) => {
  const bookingId = Number(route.paramMap.get('bookingId'));
  const empty: BookingJourneyContext = { bookingId, journey: null };
  if (!bookingId) return of(empty);

  return inject(RentalService).getRentalById(bookingId).pipe(
    map((r: any) => {
      const imei = (r?.trackerImei || '').trim();
      // The booking's own day, yyyy-MM-dd; the journey view uses it to cut the date strip down
      const bookingDay = typeof r?.date === 'string' && r.date.length >= 10 ? r.date.substring(0, 10) : null;
      return {
        bookingId,
        status: r?.status,
        acres: r?.acres,
        numberOfHours: r?.numberOfHours,
        farmerName: r?.serviceTaker?.firstName?.trim() || undefined,
        providerName: r?.serviceProvider?.firstName?.trim() || undefined,
        address: r?.farmingActivityAddress || undefined,
        journey: imei ? {
          imei,
          farmerName: r?.serviceProvider?.firstName?.trim() || undefined,
          cnic: r?.serviceProvider?.cnic?.trim() || undefined,
          machineName: `${r?.trackerId || imei} - Super Seeder (1,990 mm)`,
          focusBookingId: bookingId,
          bookingDates: bookingDay ? [bookingDay] : null,
          // This page is about one booking: never show another booking's runs
          restrictToBookingId: bookingId,
          source: 'seeding' as const
        } : null
      } as BookingJourneyContext;
    }),
    catchError(() => of(empty))
  );
};
