import React from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './ProtectedRoute';
import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterSchoolPage } from '../pages/auth/RegisterSchoolPage';
import { SchoolLayout } from '../layouts/SchoolLayout';
import { SuperAdminLayout } from '../layouts/SuperAdminLayout';
import { PlatformDashboard } from '../pages/superadmin/PlatformDashboard';
import { SchoolsPage } from '../pages/superadmin/SchoolsPage';
import { PlatformUsersPage } from '../pages/superadmin/PlatformUsersPage';
import { PlatformAuditPage } from '../pages/superadmin/PlatformAuditPage';

export const AppRoutes: React.FC = () => (
  <Routes>
    <Route path="/login" element={<LoginPage />} />
    <Route path="/register" element={<RegisterSchoolPage />} />

    <Route element={<ProtectedRoute />}>
      <Route path="/app" element={<Navigate to="/app/dashboard" replace />} />
      <Route path="/app/:tab" element={<SchoolLayout />} />
    </Route>

    <Route element={<ProtectedRoute superAdmin />}>
      <Route path="/admin" element={<SuperAdminLayout />}>
        <Route index element={<PlatformDashboard />} />
        <Route path="schools" element={<SchoolsPage />} />
        <Route path="users" element={<PlatformUsersPage />} />
        <Route path="audit" element={<PlatformAuditPage />} />
      </Route>
    </Route>

    <Route path="*" element={<Navigate to="/login" replace />} />
  </Routes>
);
