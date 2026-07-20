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

    getAllRentals(page: number, size: number, search?: string, status?: string, fleetId?: number): Observable<any> {
        let params: any = { page: page.toString(), size: size.toString() };
        if (search) params.search = search;
        if (status) params.status = status;
        if (fleetId) params.fleetId = fleetId.toString();
        return this.http.get<any>(this.apiUrl, { params });
    }

    getRentalById(id: number): Observable<FleetRental> {
        return this.http.get<FleetRental>(`${this.apiUrl}/${id}`);
    }
}
