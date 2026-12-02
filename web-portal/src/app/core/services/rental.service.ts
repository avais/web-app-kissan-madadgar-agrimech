import { environment } from '@env/environment';
import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface User {
    id: number;
    username: string;
    firstName: string;
    lastName: string;
    phone: string;
    cnic: string;
    address: string;
}

export interface FleetRental {
    id: number;
    latitude: number;
    longitude: number;
    status: string;
    farmingActivityAddress: string;
    fleetId: number;
    acres: number;
    date: string;
    numberOfHours: number;
    serviceProvider: User;
    serviceTaker: User;
    implementName?: string;
    pictureUrl?: string;
    trackerImei?: string;
    trackerId?: string;
    operatorName?: string;
    operatorMobileNumber?: string;
    /** Operator's start / end photos: file id, link (sent with the list) and when the server received it. */
    startPicture?: string;
    endPicture?: string;
    startPictureUrl?: string;
    endPictureUrl?: string;
    startPictureCreatedDateTime?: string;
    endPictureCreatedDateTime?: string;
    /**
     * Photo compared with the machine's tracker at that moment (server side): OK, NO_PHOTO_LOCATION,
     * NO_PHOTO_TIME, NO_TRACKER or NO_TRACKER_DATA; metres apart; seconds between photo and tracker reading.
     */
    startPhotoTrackerCheck?: string;
    startPhotoTrackerDistanceM?: number | null;
    startPhotoTrackerGapSec?: number | null;
    endPhotoTrackerCheck?: string;
    endPhotoTrackerDistanceM?: number | null;
    endPhotoTrackerGapSec?: number | null;
    createdBy: string;
    createdOn: string;
    updatedBy: string;
    updatedOn: string;
}

export interface Rental {
    id: number;
    machineId: number;
    machineTitle: string;
    firmName: string;
    startDate: string;
    endDate: string;
    status: 'Current' | 'Completed' | 'Pending' | 'Cancelled';
    totalCost: number;
    imageUrl: string;
}

@Injectable({
    providedIn: 'root'
})
export class RentalService {
    private http = inject(HttpClient);
    private apiUrl = `${environment.apiUrl}/api/fleet-rentals`;

    private mockRentals: Rental[] = [
        {
            id: 101,
            machineId: 1,
            machineTitle: 'John Deere 5050 D',
            firmName: 'Punjab Agri Solutions',
            startDate: 'Feb 14, 2026',
            endDate: 'Feb 16, 2026',
            status: 'Current',
            totalCost: 10500,
            imageUrl: 'https://agriculture.punjab.gov.pk/system/files/machinery_harvester.jpg'
        },
        {
            id: 102,
            machineId: 3,
            machineTitle: 'Laser Land Leveler',
            firmName: 'Sargodha Farm Tools',
            startDate: 'Feb 05, 2026',
            endDate: 'Feb 06, 2026',
            status: 'Completed',
            totalCost: 4800,
            imageUrl: 'https://agriculture.punjab.gov.pk/system/files/styles/news_detail/private/Laser-land-leveler.jpg'
        },
        {
            id: 103,
            machineId: 2,
            machineTitle: 'Messy Ferguson 385',
            firmName: 'Faisalabad Implements',
            startDate: 'Feb 20, 2026',
            endDate: 'Feb 22, 2026',
            status: 'Pending',
            totalCost: 15600,
            imageUrl: 'https://agriculture.punjab.gov.pk/system/files/machinery_harvester.jpg'
        }
    ];

    rentals = signal<Rental[]>(this.mockRentals);

    getRentalsByStatus(status: string) {
        return computed(() => {
            if (status === 'All') return this.rentals();
            return this.rentals().filter(r => r.status === status);
        });
    }

    getAllRentals(page: number, size: number, search?: string, status?: string, fleetId?: number, districtId?: number, districtName?: string, cnic?: string, dateFrom?: string, dateTo?: string, filterType?: string, subsidyVerdict?: string, cnicRole?: string): Observable<any> {
        let params: any = { page: page.toString(), size: size.toString() };
        // whose CNIC 'cnic' is: FARMER or PROVIDER; absent = either
        if (cnic && cnicRole) params.cnicRole = cnicRole;
        // QUALIFIED / DISTRICT_OFFICER_APPROVAL / DISQUALIFIED / UNDER_CALCULATION
        if (subsidyVerdict) params.subsidyVerdict = subsidyVerdict;
        if (search) params.search = search;
        // 'bookingId': the search is that exact booking id, not a partial name / CNIC / phone match
        if (search && filterType) params.filterType = filterType;
        if (cnic) params.cnic = cnic;
        if (dateFrom) params.dateFrom = dateFrom;
        if (dateTo) params.dateTo = dateTo;
        if (status) params.status = status;
        if (fleetId) params.fleetId = fleetId.toString();
        if (districtId) params.districtId = districtId.toString();
        if (districtName) params.districtName = districtName;
        return this.http.get<any>(this.apiUrl, { params });
    }

    getRentalById(id: number): Observable<FleetRental> {
        return this.http.get<FleetRental>(`${this.apiUrl}/${id}`);
    }

    /** Booking stats; with filters, the figures follow the same filters as getAllRentals. */
    getOverallRentalStats(filters?: { status?: string; districtId?: number; districtName?: string; search?: string;
                                       filterType?: string; dateFrom?: string; dateTo?: string;
                                       cnic?: string; subsidyVerdict?: string; cnicRole?: string;
                                       fleetId?: number }): Observable<any> {
        const params: any = {};
        if (filters?.fleetId) params.fleetId = filters.fleetId.toString();
        if (filters?.cnic) params.cnic = filters.cnic;
        if (filters?.cnic && filters?.cnicRole) params.cnicRole = filters.cnicRole;
        if (filters?.subsidyVerdict) params.subsidyVerdict = filters.subsidyVerdict;
        if (filters?.dateFrom) params.dateFrom = filters.dateFrom;
        if (filters?.dateTo) params.dateTo = filters.dateTo;
        if (filters?.status) params.status = filters.status;
        if (filters?.districtId) params.districtId = filters.districtId.toString();
        if (filters?.districtName) params.districtName = filters.districtName;
        if (filters?.search) params.search = filters.search;
        if (filters?.search && filters?.filterType) params.filterType = filters.filterType;
        return this.http.get<any>(`${this.apiUrl}/stats`, { params });
    }

    getTopPerformers(days: number = 30, minSpeed: number = 2.0, maxSpeed: number = 8.0, limit: number = 10): Observable<any[]> {
        return this.http.get<any[]>(`${this.apiUrl}/top-performers`, {
            params: {
                days: days.toString(),
                minSpeed: minSpeed.toString(),
                maxSpeed: maxSpeed.toString(),
                limit: limit.toString()
            }
        });
    }
}
