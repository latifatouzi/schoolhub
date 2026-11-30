import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Search, UserCheck, UserX, Loader2 } from 'lucide-react';
import { platformService } from '../../services/platform.service';
import { errorMessage } from '../../services/api';
import { AuthUser } from '../../types';
import { toast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Field } from '../../components/ui/Field';
import { Pagination, paginate } from '../../components/ui/Pagination';
import { ROLE_LABELS } from '../../components/ui/StatusBadge';

const PAGE = 15;

export const PlatformUsersPage: React.FC = () => {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [resetFor, setResetFor] = useState<AuthUser | null>(null);
  const [pwd, setPwd] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try { setUsers(await platformService.users({ role, q })); } catch (e) { toast.error(errorMessage(e)); } finally { setLoading(false); }
  }, [role, q]);
  useEffect(() => { const t = setTimeout(() => void load(), 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => setPage(1), [role, q]);

  const toggle = async (u: AuthUser) => {
    try { await platformService.setUserActive(u.id, !u.isActive); toast.success(u.isActive ? 'Compte désactivé.' : 'Compte activé.'); await load(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const { rows, pages, current } = paginate(users, page, PAGE);

  return (
    <div className="space-y-5">
      <div><h1 className="text-xl font-extrabold text-slate-900">Utilisateurs de la plateforme</h1><p className="text-sm text-slate-500">Comptes de toutes les écoles (500 résultats maximum par recherche).</p></div>
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou email…" aria-label="Rechercher"
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-200" /></div>
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Filtrer par rôle" className="px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white">
          <option value="">Tous les rôles</option>{Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr>
            <th className="text-left px-4 py-3">Utilisateur</th><th className="text-left px-4 py-3">Rôle</th><th className="text-left px-4 py-3">École</th>
            <th className="text-left px-4 py-3">Dernière connexion</th><th className="text-left px-4 py-3">État</th><th className="text-right px-4 py-3">Actions</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {loading && <tr><td colSpan={6} className="py-12 text-center"><Loader2 className="w-5 h-5 animate-spin inline text-slate-400" /></td></tr>}
            {!loading && rows.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3"><p className="font-semibold text-slate-900">{u.name}</p><p className="text-xs text-slate-500">{u.email}</p></td>
                <td className="px-4 py-3 text-slate-700">{ROLE_LABELS[u.role] || u.role}</td>
                <td className="px-4 py-3 text-slate-600">{u.schoolName || <span className="text-slate-400">Plateforme</span>}</td>
                <td className="px-4 py-3 text-xs text-slate-500">{(u as unknown as { lastLoginAt?: string }).lastLoginAt ? new Date((u as unknown as { lastLoginAt: string }).lastLoginAt).toLocaleString('fr-FR') : 'Jamais'}</td>
                <td className="px-4 py-3"><span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${u.isActive ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-300'}`}>{u.isActive ? 'Actif' : 'Désactivé'}</span></td>
                <td className="px-4 py-3"><div className="flex justify-end gap-1.5">
                  <button onClick={() => { setResetFor(u); setPwd(''); }} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50" title="Réinitialiser le mot de passe" aria-label="Réinitialiser le mot de passe"><KeyRound className="w-4 h-4 text-slate-600" /></button>
                  {u.role !== 'SUPER_ADMIN' && <button onClick={() => toggle(u)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50" title={u.isActive ? 'Désactiver' : 'Activer'} aria-label={u.isActive ? 'Désactiver' : 'Activer'}>{u.isActive ? <UserX className="w-4 h-4 text-rose-600" /> : <UserCheck className="w-4 h-4 text-emerald-600" />}</button>}
                </div></td>
              </tr>))}
            {!loading && rows.length === 0 && <tr><td colSpan={6} className="py-12 text-center text-sm text-slate-400">Aucun utilisateur trouvé.</td></tr>}
          </tbody></table></div>
        <Pagination page={current} pages={pages} total={users.length} onChange={setPage} />
      </div>
      {resetFor && (
        <Modal title={`Réinitialiser le mot de passe — ${resetFor.name}`} onClose={() => setResetFor(null)}>
          <form className="p-6 space-y-4" onSubmit={async (e) => { e.preventDefault(); try { await platformService.resetPassword(resetFor.id, pwd); toast.success('Mot de passe réinitialisé. Les sessions actives sont révoquées.'); setResetFor(null); } catch (err) { toast.error(errorMessage(err)); } }}>
            <Field label="Nouveau mot de passe" type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} hint="8 car. min., majuscule, minuscule, chiffre" required />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setResetFor(null)} className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-100">Annuler</button>
              <button type="submit" className="px-4 py-2 text-xs font-bold text-white rounded-xl bg-blue-700 hover:bg-blue-800">Réinitialiser</button></div>
          </form>
        </Modal>)}
    </div>
  );
};
