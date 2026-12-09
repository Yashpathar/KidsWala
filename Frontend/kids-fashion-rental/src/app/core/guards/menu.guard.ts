import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

/** Redirect to the first permitted route if a role lacks view access; never lock out on /dashboard */
export const menuGuard = (menuKey: string): CanActivateFn => (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isLoggedIn()) {
    router.navigate(['/login']);
    return false;
  }
  if (auth.canViewMenu(menuKey)) return true;

  const fallback = auth.getDashboardRoute();
  if (menuKey !== 'dashboard' && fallback && state.url !== fallback) {
    router.navigate([fallback]);
    return false;
  }

  // Prevent redirect loop if a brand-new role has no explicit dashboard right yet
  if (menuKey === 'dashboard') {
    return true;
  }

  router.navigate(['/dashboard']);
  return false;
};
