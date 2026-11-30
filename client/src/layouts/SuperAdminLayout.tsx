import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, School, Users, ScrollText, LogOut, Menu, ShieldCheck, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const ITEMS = [
  { to: '/admin', label: 'Tableau de bord', icon: LayoutDashboard, end: true },
  { to: '/admin/schools', label: 'Établissements', icon: School, end: false },
  { to: '/admin/users', label: 'Utilisateurs', icon: Users, end: false },
  { to: '/admin/audit', label: 'Journal plateforme', icon: ScrollText, end: false }
];

export const SuperAdminLayout: React.FC = () => {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col antialiased">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-40 h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button onClick={() => setOpen(true)} className="lg:hidden p-2 -ml-2 text-slate-600 hover:bg-slate-100 rounded-lg" aria-label="Ouvrir le menu"><Menu className="w-5 h-5" /></button>
          <div className="w-10 h-10 rounded-xl bg-slate-900 flex items-center justify-center"><ShieldCheck className="w-5 h-5 text-amber-400" /></div>
          <div><span className="font-extrabold text-base text-slate-900 block leading-tight">SchoolHub</span><span className="text-[11px] text-slate-500">Administration de la plateforme</span></div>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden sm:block text-right"><span className="text-xs font-bold text-slate-900 block">{user?.name}</span><span className="text-[10px] px-1.5 rounded border font-semibold bg-slate-900 text-white border-slate-900">Super Admin</span></div>
          <button onClick={() => void logout()} className="p-2 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg" title="Se déconnecter" aria-label="Se déconnecter"><LogOut className="w-4 h-4" /></button>
        </div>
      </header>
      <div className="flex-1 flex overflow-hidden">
        {open && <div className="lg:hidden fixed inset-0 z-40 bg-slate-900/50" onClick={() => setOpen(false)} />}
        <aside className={`bg-slate-900 text-slate-300 w-64 shrink-0 py-5 px-3 space-y-1 fixed lg:static inset-y-0 left-0 z-50 transition-transform ${open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
          <div className="px-3 pb-3 text-[11px] font-bold tracking-wider uppercase text-slate-400 flex justify-between">Plateforme
            <button onClick={() => setOpen(false)} className="lg:hidden" aria-label="Fermer"><X className="w-4 h-4" /></button></div>
          {ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setOpen(false)}
              className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${isActive ? 'bg-blue-600 text-white shadow-md' : 'text-slate-400 hover:text-white hover:bg-slate-800/60'}`}>
              <Icon className="w-4 h-4" /> {label}
            </NavLink>
          ))}
        </aside>
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full min-w-0"><Outlet /></main>
      </div>
    </div>
  );
};
