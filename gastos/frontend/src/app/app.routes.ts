import { Routes } from '@angular/router';
import { authGuard } from './auth.guard';
import { DashboardPage } from './pages/dashboard';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./pages/login').then((m) => m.LoginPage) },
  // El resumen va en el bundle inicial (es la primera pantalla); el resto se carga aparte.
  { path: '', component: DashboardPage, canActivate: [authGuard], data: { title: 'Resumen' } },
  {
    path: 'pendientes', canActivate: [authGuard], data: { title: 'Pendientes' },
    loadComponent: () => import('./pages/pendientes').then((m) => m.PendientesPage),
  },
  {
    path: 'movimientos', canActivate: [authGuard], data: { title: 'Movimientos' },
    loadComponent: () => import('./pages/movimientos').then((m) => m.MovimientosPage),
  },
  {
    path: 'importar', canActivate: [authGuard], data: { title: 'Importar CSV' },
    loadComponent: () => import('./pages/importar').then((m) => m.ImportarPage),
  },
  {
    path: 'conexion', canActivate: [authGuard], data: { title: 'Bancos' },
    loadComponent: () => import('./pages/conectar').then((m) => m.ConectarPage),
  },
  {
    path: 'conexion/callback', canActivate: [authGuard], data: { title: 'Conexión bancaria' },
    loadComponent: () => import('./pages/callback').then((m) => m.CallbackPage),
  },
  {
    path: 'ajustes', canActivate: [authGuard], data: { title: 'Ajustes' },
    loadComponent: () => import('./pages/ajustes').then((m) => m.AjustesPage),
  },
  { path: '**', redirectTo: '' },
];
