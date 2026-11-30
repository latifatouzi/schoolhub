import { api, tokenStore } from './api';
import { AuthUser } from '../types';

export interface RegisterSchoolPayload {
  schoolName: string; address: string; email: string; phone: string; managerName: string; password: string; confirmPassword: string;
}

export const authService = {
  async login(email: string, password: string): Promise<AuthUser> {
    const { data } = await api.post('/auth/login', { email, password });
    tokenStore.set(data.accessToken, data.refreshToken);
    return data.user;
  },
  async registerSchool(payload: RegisterSchoolPayload): Promise<string> {
    const { data } = await api.post('/auth/register-school', payload);
    return data.message;
  },
  async me(): Promise<AuthUser> {
    const { data } = await api.get('/auth/me');
    return data.user;
  },
  async logout() {
    const refreshToken = tokenStore.refresh;
    try { if (refreshToken) await api.post('/auth/logout', { refreshToken }); } catch { /* session déjà expirée */ }
    tokenStore.clear();
  },
  async changePassword(currentPassword: string, newPassword: string) {
    const { data } = await api.post('/auth/change-password', { currentPassword, newPassword });
    tokenStore.set(data.accessToken, data.refreshToken);
  }
};
