import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';
import { GraduationCap, Calendar, Bell, Menu, LogOut } from 'lucide-react';

const BADGES: Record<UserRole, { label: string; color: string }> = {
  ADMIN: { label: 'Direction / Admin', color: 'bg-rose-50 text-rose-700 border-rose-200' },
  TEACHER: { label: 'Enseignant', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  PARENT: { label: "Parent d'élève", color: 'bg-purple-50 text-purple-700 border-purple-200' },
  STUDENT: { label: 'Élève', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  ACCOUNTANT: { label: 'Comptable / Secrétariat', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  DIRECTOR: { label: 'Directeur', color: 'bg-violet-50 text-violet-700 border-violet-200' }
};

export const Header: React.FC<{ onMenu: () => void }> = ({ onMenu }) => {
  const { currentUser, school, academicYear, setAcademicYear, availableYears, notifications } = useApp();
  const { logout } = useAuth();
  const [showNotifications, setShowNotifications] = useState(false);
  const badge = BADGES[currentUser.role];

  return (
    <header className="no-print bg-white border-b border-slate-200 sticky top-0 z-40">
      <div className="px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onMenu} className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-lg" aria-label="Ouvrir le menu">
            <Menu className="w-5 h-5" />
          </button>
          <div className="w-10 h-10 rounded-xl bg-blue-900 text-white flex items-center justify-center shadow-xs shrink-0">
            <GraduationCap className="w-6 h-6 text-amber-400" />
          </div>
          <div className="min-w-0">
            <span className="font-extrabold text-sm sm:text-base tracking-tight text-slate-900 block leading-tight truncate">{school?.name || '…'}</span>
            <span className="text-[11px] text-slate-500 font-medium hidden sm:block">SchoolHub · Gestion scolaire</span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <div className="hidden sm:flex items-center gap-2 bg-slate-100/80 px-3 py-1.5 rounded-lg border border-slate-200/80 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-slate-600 font-medium hidden md:inline">Année :</span>
            <select aria-label="Année scolaire" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)}
              className="bg-transparent font-bold text-slate-900 cursor-pointer focus:outline-hidden">
              {availableYears.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>

          {(currentUser.role === 'ADMIN' || currentUser.role === 'DIRECTOR' || currentUser.role === 'ACCOUNTANT') && (
            <div className="relative">
              <button onClick={() => setShowNotifications(!showNotifications)} aria-label="Notifications"
                className="relative p-2 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg transition">
                <Bell className="w-4 h-4" />
                {notifications.length > 0 && <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-rose-500 rounded-full ring-2 ring-white" />}
              </button>
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 max-w-[85vw] bg-white border border-slate-200 rounded-xl shadow-xl py-2 z-50">
                  <div className="px-4 py-2 border-b border-slate-100 flex justify-between items-center">
                    <span className="font-bold text-xs text-slate-900">Journal des Notifications</span>
                    <span className="text-[10px] text-slate-400">{notifications.length} récentes</span>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 text-xs">
                    {notifications.slice(0, 5).map((n) => (
                      <div key={n.id} className="p-3 hover:bg-slate-50">
                        <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                          <span className="font-semibold text-blue-600">{n.type}</span>
                          <span>{new Date(n.date).toLocaleDateString('fr-FR')}</span>
                        </div>
                        <p className="text-slate-700 text-xs line-clamp-2">{n.summary}</p>
                      </div>
                    ))}
                    {notifications.length === 0 && <p className="p-4 text-slate-400 text-center">Aucune notification.</p>}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 pl-1">
            {currentUser.avatar ? (
              <img src={currentUser.avatar} alt="" className="w-8 h-8 rounded-full object-cover border border-slate-300" />
            ) : (
              <div className="w-8 h-8 rounded-full bg-blue-100 text-blue-800 font-bold text-xs flex items-center justify-center border border-blue-200">
                {currentUser.name.replace(/^(M\.|Mme|Dr\.)\s+/, '').charAt(0).toUpperCase()}
              </div>
            )}
            <div className="hidden lg:block text-left">
              <span className="text-xs font-bold text-slate-900 block leading-tight">{currentUser.name}</span>
              <span className={`inline-block text-[10px] px-1.5 rounded border font-semibold ${badge.color}`}>{badge.label}</span>
            </div>
          </div>

          <button onClick={() => void logout()} title="Se déconnecter" aria-label="Se déconnecter"
            className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
