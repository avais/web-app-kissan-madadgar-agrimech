import { environment } from '@env/environment';
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';

export interface Fleet {
    id: number;
    farmerId: number;
    farmerName: string;
    farmerCnic: string;
    farmerPhone: string;
    implementId: number;
    implementName: string;
    implementNameUr: string;
    districtId: number;
    districtName: string;
    status: 'PENDING' | 'WAITING_FOR_TRACKER' | 'TRACKER_ATTACHED' | 'APPROVED' | 'IN_FIELD' | 'STOPPED' | 'BARRED';
    active: boolean;
    iotDeviceId?: string;
    projectId?: number;
    projectName?: string;
    projectShortName?: string;
    projectLogo?: string;
    /** Owner's own name and father's name, shown on separate lines (farmerName = both joined). */
    ownerName?: string | null;
    fatherName?: string | null;
    /** Machine operator (driver), set by the owner in the app. */
    operatorName?: string | null;
    operatorMobileNumber?: string | null;
    tempStatus?: string;
    selectedAction?: string;
}

@Injectable({
    providedIn: 'root'
})
export class FleetService {
    private http = inject(HttpClient);
    private apiUrl = `${environment.apiUrl}/api/fleets`;

    getAll(): Observable<Fleet[]> {
        return this.http.get<Fleet[]>(this.apiUrl);
    }

    getById(id: number): Observable<Fleet> {
        return this.http.get<Fleet>(`${this.apiUrl}/${id}`);
    }

    getPaginated(page: number, size: number, search?: string, districtId?: number, status?: string): Observable<any> {
        let params: any = { page: page.toString(), size: size.toString() };
        if (search) params.search = search;
        if (districtId) params.districtId = districtId.toString();
        if (status) params.status = status;
        return this.http.get<any>(this.apiUrl, { params });
    }

    updateStatus(id: number, status: string): Observable<any> {
        return this.http.put<any>(`${this.apiUrl}/${id}/status`, { status });
    }

    assignProject(id: number, projectId: number): Observable<any> {
        return this.http.put<any>(`${this.apiUrl}/${id}/project`, { projectId });
    }

    verifyTracker(imei: string): Observable<any> {
        return this.http.get<any>(`${this.apiUrl}/verify-tracker`, { params: { imei } });
    }

    attachTracker(fleetId: number, imei: string): Observable<any> {
        return this.http.put<any>(`${this.apiUrl}/${fleetId}/tracker`, { imei });
    }

    getHistory(id: number): Observable<any[]> {
        return this.http.get<any[]>(`${this.apiUrl}/${id}/history`);
    }
}
