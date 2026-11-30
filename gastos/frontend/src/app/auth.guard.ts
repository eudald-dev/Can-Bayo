import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from './auth.service';

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.ensureStatus().pipe(
    map(() => {
      if (auth.hasAccess()) return true;
      router.navigate(['/login']);
      return false;
    }),
  );
};
