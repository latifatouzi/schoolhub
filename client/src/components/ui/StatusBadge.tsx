import React from 'react';
import { SchoolStatus } from '../../types';

const MAP: Record<SchoolStatus, { label: string; cls: string }> = {
  PENDING: { label: 'En attente', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  APPROVED: { label: 'Active', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  REJECTED: { label: 'Refusée', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  SUSPENDED: { label: 'Désactivée', cls: 'bg-slate-100 text-slate-600 border-slate-300' }
};
export const StatusBadge: React.FC<{ status: SchoolStatus }> = ({ status }) => (
  <span className={`inline-block text-[11px] px-2 py-0.5 rounded-full border font-semibold ${MAP[status].cls}`}>{MAP[status].label}</span>
);

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin', ADMIN: 'Admin d’école', DIRECTOR: 'Directeur', TEACHER: 'Enseignant', PARENT: 'Parent', STUDENT: 'Élève', ACCOUNTANT: 'Comptable'
};
