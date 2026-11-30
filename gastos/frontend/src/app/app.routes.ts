import { Routes } from '@angular/router';
import { authGuard } from './auth.guard';
import { DashboardPage } from './pages/dashboard';
import { PendientesPage } from './pages/pendientes';
import { MovimientosPage } from './pages/movimientos';
import { ConectarPage } from './pages/conectar';
import { CallbackPage } from './pages/callback';
import { AjustesPage } from './pages/ajustes';
import { ImportarPage } from './pages/importar';
import { LoginPage } from './pages/login';

export const routes: Routes = [
  { path: 'login', component: LoginPage },
  { path: '', component: DashboardPage, canActivate: [authGuard] },
  { path: 'pendientes', component: PendientesPage, canActivate: [authGuard] },
  { path: 'movimientos', component: MovimientosPage, canActivate: [authGuard] },
  { path: 'importar', component: ImportarPage, canActivate: [authGuard] },
  { path: 'conexion', component: ConectarPage, canActivate: [authGuard] },
  { path: 'conexion/callback', component: CallbackPage, canActivate: [authGuard] },
  { path: 'ajustes', component: AjustesPage, canActivate: [authGuard] },
  { path: '**', redirectTo: '' },
];
