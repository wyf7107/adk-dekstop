import { Routes } from '@angular/router';
import { Welcome } from './components/welcome/welcome';
import { MainLayout } from './components/main-layout/main-layout';

export const routes: Routes = [
  { path: '', component: Welcome },
  { path: 'workspace', component: MainLayout },
  { path: '**', redirectTo: '' }
];
