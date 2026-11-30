import React from 'react';
import { NavLink } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import {
  LayoutDashboard, Users, BookOpen, CalendarDays, GraduationCap, ClockAlert, CreditCard,
  FileCheck2, Mail, ShieldCheck, Building2, KeyRound, X, ClipboardList, CalendarRange, BarChart3
} from 'lucide-react';

export type TabKey =
  | 'dashboard' | 'students' | 'academics' | 'schedule' | 'grades' | 'absences'
  | 'finances' | 'homework' | 'messaging' | 'audit' | 'establishment' | 'accounts'
  | 'evaluations' | 'calendar' | 'bi';

type Item = { key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> };

/** Menus par rôle (identiques à l'application d'origine) + écrans d'administration d'école. */
export const getNavItems = (role: string): Item[] => {
  switch (role) {
    case 'DIRECTOR':
      return [
        { key: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
        { key: 'bi', label: 'Aide à la décision (BI)', icon: BarChart3 },
        { key: 'calendar', label: 'Calendrier scolaire', icon: CalendarRange },
        { key: 'evaluations', label: 'Contrôles & Examens', icon: ClipboardList },
        { key: 'students', label: 'Élèves & Dossiers', icon: Users },
        { key: 'academics', label: 'Classes, Matières, Salles', icon: BookOpen },
        { key: 'schedule', label: 'Emploi du temps', icon: CalendarDays },
        { key: 'grades', label: 'Notes & Bulletins', icon: GraduationCap },
        { key: 'absences', label: 'Absences & Retards', icon: ClockAlert },
        { key: 'homework', label: 'Devoirs (Homework)', icon: FileCheck2 },
        { key: 'finances', label: 'Suivi Financier', icon: CreditCard },
        { key: 'messaging', label: 'Messagerie & Annonces', icon: Mail },
        { key: 'audit', label: "Journal d'Audit (Logs)", icon: ShieldCheck }
      ];
    case 'ADMIN':
      return [
        { key: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
        { key: 'bi', label: 'Aide à la décision (BI)', icon: BarChart3 },
        { key: 'calendar', label: 'Calendrier scolaire', icon: CalendarRange },
        { key: 'evaluations', label: 'Contrôles & Examens', icon: ClipboardList },
        { key: 'students', label: 'Élèves & Dossiers', icon: Users },
        { key: 'academics', label: 'Classes, Matières, Salles', icon: BookOpen },
        { key: 'schedule', label: 'Emploi du temps', icon: CalendarDays },
        { key: 'grades', label: 'Notes & Bulletins', icon: GraduationCap },
        { key: 'absences', label: 'Absences & Retards', icon: ClockAlert },
        { key: 'finances', label: 'Gestion Financière', icon: CreditCard },
        { key: 'homework', label: 'Devoirs (Homework)', icon: FileCheck2 },
        { key: 'messaging', label: 'Messagerie & Annonces', icon: Mail },
        { key: 'accounts', label: 'Comptes & Accès', icon: KeyRound },
        { key: 'establishment', label: 'Mon établissement', icon: Building2 },
        { key: 'audit', label: "Journal d'Audit (Logs)", icon: ShieldCheck }
      ];
    case 'TEACHER':
      return [
        { key: 'dashboard', label: 'Mon Espace Enseignant', icon: LayoutDashboard },
        { key: 'grades', label: 'Saisie des Notes', icon: GraduationCap },
        { key: 'homework', label: 'Gestion des Devoirs', icon: FileCheck2 },
        { key: 'evaluations', label: 'Contrôles & Examens', icon: ClipboardList },
        { key: 'calendar', label: 'Calendrier scolaire', icon: CalendarRange },
        { key: 'schedule', label: 'Mon Emploi du temps', icon: CalendarDays },
        { key: 'absences', label: 'Appel & Absences', icon: ClockAlert },
        { key: 'students', label: 'Mes Élèves', icon: Users },
        { key: 'messaging', label: 'Messagerie Parents', icon: Mail }
      ];
    case 'PARENT':
      return [
        { key: 'dashboard', label: 'Espace Famille', icon: LayoutDashboard },
        { key: 'grades', label: 'Notes & Bulletins', icon: GraduationCap },
        { key: 'homework', label: 'Devoirs & Suivi', icon: FileCheck2 },
        { key: 'calendar', label: 'Calendrier scolaire', icon: CalendarRange },
        { key: 'evaluations', label: 'Contrôles & Examens', icon: ClipboardList },
        { key: 'absences', label: 'Justifier Absences', icon: ClockAlert },
        { key: 'schedule', label: 'Emploi du temps', icon: CalendarDays },
        { key: 'finances', label: 'Paiements & Reçus', icon: CreditCard },
        { key: 'messaging', label: 'Messagerie Enseignants', icon: Mail }
      ];
    case 'STUDENT':
      return [
        { key: 'dashboard', label: 'Mon Espace Élève', icon: LayoutDashboard },
        { key: 'homework', label: 'Mes Devoirs à Rendre', icon: FileCheck2 },
        { key: 'calendar', label: 'Calendrier scolaire', icon: CalendarRange },
        { key: 'evaluations', label: 'Mes Contrôles & Examens', icon: ClipboardList },
        { key: 'schedule', label: 'Mon Emploi du temps', icon: CalendarDays },
        { key: 'grades', label: 'Mes Notes & Moyennes', icon: GraduationCap },
        { key: 'messaging', label: 'Communications', icon: Mail }
      ];
    case 'ACCOUNTANT':
      return [
        { key: 'dashboard', label: 'Tableau Financier', icon: LayoutDashboard },
        { key: 'bi', label: 'Analyse financière (BI)', icon: BarChart3 },
        { key: 'finances', label: 'Paiements & Encaissements', icon: CreditCard },
        { key: 'students', label: 'Inscriptions & Pré-inscriptions', icon: Users },
        { key: 'messaging', label: 'Relances & Avis', icon: Mail },
        { key: 'audit', label: 'Journal des Paiements', icon: ShieldCheck }
      ];
    default:
      return [];
  }
};

interface Props { open: boolean; onClose: () => void }

export const Sidebar: React.FC<Props> = ({ open, onClose }) => {
  const { currentUser, school } = useApp();
  const items = getNavItems(currentUser.role);

  return (
    <>
      {open && <div className="no-print lg:hidden fixed inset-0 z-40 bg-slate-900/50" onClick={onClose} aria-hidden="true" />}
      <aside
        className={`no-print bg-gradient-to-b from-violet-950 to-violet-800 text-violet-100 shrink-0 flex flex-col justify-between py-5 border-r border-violet-900 w-64
          fixed lg:static inset-y-0 left-0 z-50 transform transition-transform duration-200 overflow-y-auto
          ${open ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        <div className="space-y-1 px-3">
          <div className="px-3 pb-3 pt-1 text-[11px] font-bold tracking-wider uppercase text-violet-300 flex justify-between items-center">
            Navigation Principale
            <button onClick={onClose} className="lg:hidden text-slate-400 hover:text-white" aria-label="Fermer le menu"><X className="w-4 h-4" /></button>
          </div>
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.key} to={`/app/${item.key}`} onClick={onClose}
                className={({ isActive }) => `w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                  isActive ? 'bg-white text-violet-800 shadow-md' : 'text-violet-200 hover:text-white hover:bg-white/10'}`}>
                {({ isActive }) => (<><Icon className={`w-4 h-4 ${isActive ? 'text-violet-700' : 'text-violet-300'}`} /><span className="truncate">{item.label}</span></>)}
              </NavLink>
            );
          })}
        </div>

        <div className="px-4 py-3 mx-3 mt-4 bg-white/10 rounded-xl border border-white/10 text-[11px] text-violet-200">
          <p className="font-bold text-white truncate">{school?.name}</p>
          <p className="text-[10px] text-violet-200 truncate">{school?.address}</p>
          <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between text-[10px]">
            <span className="text-emerald-400 font-semibold">● Espace sécurisé</span>
            <span className="text-slate-400">v2.0</span>
          </div>
        </div>
      </aside>
    </>
  );
};
