import { api } from './api';
import { School, SchoolStatus, AuthUser } from '../types';

export interface PlatformStats {
  totals: { schools: number; pending: number; approved: number; rejected: number; suspended: number; students: number; teachers: number; users: number };
  topSchools: School[];
  recentSchools: School[];
}
export interface SchoolStats {
  students: number; preRegistrations: number; teachers: number; parents: number; classes: number; subjects: number;
  revenue: number; unjustifiedAbsences: number; byClass: { id: string; name: string; maxCapacity: number; students: number }[];
}
export interface PlatformAuditLog { id: string; timestamp: string; userName: string; userRole: string; action: string; entity: string; entityId?: string; details: string }

export const platformService = {
  stats: async () => (await api.get<PlatformStats>('/superadmin/stats')).data,
  schools: async (params: { status?: SchoolStatus | ''; q?: string } = {}) =>
    (await api.get<School[]>('/superadmin/schools', { params: { status: params.status || undefined, q: params.q || undefined } })).data,
  approve: async (id: string) => (await api.patch<School>(`/superadmin/schools/${id}/approve`)).data,
  reject: async (id: string, reason: string) => (await api.patch<School>(`/superadmin/schools/${id}/reject`, { reason })).data,
  suspend: async (id: string) => (await api.patch<School>(`/superadmin/schools/${id}/suspend`)).data,
  activate: async (id: string) => (await api.patch<School>(`/superadmin/schools/${id}/activate`)).data,
  remove: async (id: string) => (await api.delete(`/superadmin/schools/${id}`)).data,
  createSchoolAdmin: async (schoolId: string, body: { name: string; email: string; password: string; phone?: string }) =>
    (await api.post(`/superadmin/schools/${schoolId}/admins`, body)).data,
  users: async (params: { role?: string; schoolId?: string; q?: string } = {}) =>
    (await api.get<AuthUser[]>('/superadmin/users', { params: { role: params.role || undefined, schoolId: params.schoolId || undefined, q: params.q || undefined } })).data,
  setUserActive: async (id: string, isActive: boolean) => (await api.patch(`/superadmin/users/${id}/active`, { isActive })).data,
  resetPassword: async (id: string, password: string) => (await api.post(`/superadmin/users/${id}/reset-password`, { password })).data,
  audit: async () => (await api.get<PlatformAuditLog[]>('/superadmin/audit')).data
};

export const schoolService = {
  profile: async () => (await api.get<School>('/school')).data,
  updateProfile: async (body: Partial<Pick<School, 'name' | 'address' | 'email' | 'phone' | 'managerName'>>) => (await api.put<School>('/school', body)).data,
  stats: async () => (await api.get<SchoolStats>('/school/stats')).data,
  users: async () => (await api.get<AuthUser[]>('/users')).data,
  createUser: async (body: Record<string, unknown>) => (await api.post<AuthUser>('/users', body)).data,
  updateUser: async (id: string, body: Record<string, unknown>) => (await api.put<AuthUser>(`/users/${id}`, body)).data,
  resetUserPassword: async (id: string, password: string) => (await api.post(`/users/${id}/reset-password`, { password })).data,
  deleteUser: async (id: string) => (await api.delete(`/users/${id}`)).data
};
