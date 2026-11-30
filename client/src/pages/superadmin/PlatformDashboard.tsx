import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { School, Users, GraduationCap, Clock, CheckCircle2, Ban, Loader2 } from 'lucide-react';
import { platformService, PlatformStats } from '../../services/platform.service';
import { errorMessage } from '../../services/api';
import { toast } from '../../components/ui/Toast';
import { StatusBadge } from '../../components/ui/StatusBadge';

const Card: React.FC<{ label: string; value: number; icon: React.ReactNode; tone: string }> = ({ label, value, icon, tone }) => (
  <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-center gap-4">
    <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${tone}`}>{icon}</div>
    <div><p className="text-2xl font-extrabold text-slate-900 leading-none">{value}</p><p className="text-xs text-slate-500 mt-1">{label}</p></div>
  </div>
);

export const PlatformDashboard: React.FC = () => {
  const [stats, setStats] = useState<PlatformStats | null>(null);
  useEffect(() => { platformService.stats().then(setStats).catch((e) => toast.error(errorMessage(e))); }, []);
  if (!stats) return <div className="flex items-center gap-2 text-slate-500 text-sm py-20 justify-center"><Loader2 className="w-5 h-5 animate-spin" /> Chargement…</div>;
  const t = stats.totals;
  return (
    <div className="space-y-6">
      <div><h1 className="text-xl font-extrabold text-slate-900">Tableau de bord de la plateforme</h1><p className="text-sm text-slate-500">Vue globale de toutes les écoles inscrites.</p></div>
      {t.pending > 0 && (
        <Link to="/admin/schools?status=PENDING" className="flex items-center gap-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-4 text-sm hover:bg-amber-100 transition">
          <Clock className="w-5 h-5" /><span><b>{t.pending}</b> demande{t.pending > 1 ? 's' : ''} d'inscription en attente de validation →</span>
        </Link>
      )}
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <Card label="Écoles inscrites" value={t.schools} icon={<School className="w-5 h-5 text-blue-700" />} tone="bg-blue-50" />
        <Card label="Écoles actives" value={t.approved} icon={<CheckCircle2 className="w-5 h-5 text-emerald-700" />} tone="bg-emerald-50" />
        <Card label="En attente" value={t.pending} icon={<Clock className="w-5 h-5 text-amber-700" />} tone="bg-amber-50" />
        <Card label="Désactivées / refusées" value={t.suspended + t.rejected} icon={<Ban className="w-5 h-5 text-slate-600" />} tone="bg-slate-100" />
        <Card label="Élèves (toutes écoles)" value={t.students} icon={<GraduationCap className="w-5 h-5 text-purple-700" />} tone="bg-purple-50" />
        <Card label="Enseignants" value={t.teachers} icon={<Users className="w-5 h-5 text-rose-700" />} tone="bg-rose-50" />
        <Card label="Utilisateurs au total" value={t.users} icon={<Users className="w-5 h-5 text-cyan-700" />} tone="bg-cyan-50" />
      </div>
      <div className="grid lg:grid-cols-2 gap-6">
        {[['Dernières inscriptions', stats.recentSchools], ['Écoles les plus importantes', stats.topSchools]].map(([title, list]) => (
          <div key={title as string} className="bg-white rounded-2xl border border-slate-200 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 px-5 py-4 border-b border-slate-100">{title as string}</h2>
            <ul className="divide-y divide-slate-100">
              {(list as PlatformStats['recentSchools']).map((s) => (
                <li key={s.id} className="px-5 py-3 flex items-center justify-between gap-3 text-sm">
                  <div className="min-w-0"><p className="font-semibold text-slate-900 truncate">{s.name}</p><p className="text-xs text-slate-500">{s.studentsCount} élèves · {s.teachersCount} enseignants</p></div>
                  <StatusBadge status={s.status} />
                </li>
              ))}
              {(list as unknown[]).length === 0 && <li className="px-5 py-6 text-center text-xs text-slate-400">Aucune école.</li>}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
};
