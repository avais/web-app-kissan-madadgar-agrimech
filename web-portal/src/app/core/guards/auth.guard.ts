import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard = () => {
    const authService = inject(AuthService);
    const router = inject(Router);

    const token = localStorage.getItem('clean_air_token');

    if (token && !authService.isTokenExpired(token)) {
        return true;
    }

    authService.logout();
    return router.parseUrl('/login');
};
