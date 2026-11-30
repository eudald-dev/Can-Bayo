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
  { path: '', component: DashboardPage, canActivate: [authGuard], data: { title: 'Resumen' } },
  { path: 'pendientes', component: PendientesPage, canActivate: [authGuard], data: { title: 'Pendientes' } },
  { path: 'movimientos', component: MovimientosPage, canActivate: [authGuard], data: { title: 'Movimientos' } },
  { path: 'importar', component: ImportarPage, canActivate: [authGuard], data: { title: 'Importar CSV' } },
  { path: 'conexion', component: ConectarPage, canActivate: [authGuard], data: { title: 'Bancos' } },
  { path: 'conexion/callback', component: CallbackPage, canActivate: [authGuard], data: { title: 'Conexión bancaria' } },
  { path: 'ajustes', component: AjustesPage, canActivate: [authGuard], data: { title: 'Ajustes' } },
  { path: '**', redirectTo: '' },
];
