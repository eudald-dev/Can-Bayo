import { Routes } from '@angular/router';
import { DashboardPage } from './pages/dashboard';
import { PendientesPage } from './pages/pendientes';
import { MovimientosPage } from './pages/movimientos';
import { ConectarPage } from './pages/conectar';
import { CallbackPage } from './pages/callback';
import { AjustesPage } from './pages/ajustes';

export const routes: Routes = [
  { path: '', component: DashboardPage },
  { path: 'pendientes', component: PendientesPage },
  { path: 'movimientos', component: MovimientosPage },
  { path: 'conexion', component: ConectarPage },
  { path: 'conexion/callback', component: CallbackPage },
  { path: 'ajustes', component: AjustesPage },
  { path: '**', redirectTo: '' },
];
