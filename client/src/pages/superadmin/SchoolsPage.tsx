import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Check, X, Ban, Power, Trash2, UserPlus, Search, Loader2 } from 'lucide-react';
import { platformService } from '../../services/platform.service';
import { errorMessage, fieldErrors } from '../../services/api';
import { School, SchoolStatus } from '../../types';
import { toast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Field } from '../../components/ui/Field';
import { Pagination, paginate } from '../../components/ui/Pagination';
import { StatusBadge } from '../../components/ui/StatusBadge';

const PAGE = 10;
const FILTERS: { v: SchoolStatus | ''; l: string }[] = [
  { v: '', l: 'Toutes' }, { v: 'PENDING', l: 'En attente' }, { v: 'APPROVED', l: 'Actives' }, { v: 'SUSPENDED', l: 'Désactivées' }, { v: 'REJECTED', l: 'Refusées' }
];

export const SchoolsPage: React.FC = () => {
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') || '') as SchoolStatus | '';
  const [q, setQ] = useState('');
  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [rejecting, setRejecting] = useState<School | null>(null);
  const [reason, setReason] = useState('');
  const [adminFor, setAdminFor] = useState<School | null>(null);
  const [adminForm, setAdminForm] = useState({ name: '', email: '', password: '', phone: '' });
  const [adminErrors, setAdminErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try { setSchools(await platformService.schools({ status, q })); }
    catch (e) { toast.error(errorMessage(e)); }
    finally { setLoading(false); }
  }, [status, q]);
  useEffect(() => { const t = setTimeout(() => void load(), 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => setPage(1), [status, q]);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast.success(ok); await load(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const { rows, pages, current } = paginate(schools, page, PAGE);

  const submitAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminFor) return;
    try {
      await platformService.createSchoolAdmin(adminFor.id, adminForm);
      toast.success('Administrateur créé.'); setAdminFor(null); setAdminForm({ name: '', email: '', password: '', phone: '' }); setAdminErrors({}); await load();
    } catch (err) { setAdminErrors(fieldErrors(err)); toast.error(errorMessage(err)); }
  };

  const btn = 'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition';
  return (
    <div className="space-y-5">
      <div><h1 className="text-xl font-extrabold text-slate-900">Établissements</h1><p className="text-sm text-slate-500">Approuvez les demandes, activez ou désactivez les écoles de la plateforme.</p></div>
      <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button key={f.v} onClick={() => setParams(f.v ? { status: f.v } : {})}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${status === f.v ? 'bg-blue-700 text-white border-blue-700' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>{f.l}</button>
          ))}
        </div>
        <div className="relative md:w-72"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une école, un email…" aria-label="Rechercher"
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-200" /></div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr>
              <th className="text-left px-4 py-3">Établissement</th><th className="text-left px-4 py-3">Responsable</th>
              <th className="text-center px-4 py-3">Élèves</th><th className="text-center px-4 py-3">Ens.</th>
              <th className="text-left px-4 py-3">Statut</th><th className="text-right px-4 py-3">Actions</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {loading && <tr><td colSpan={6} className="py-12 text-center text-slate-400"><Loader2 className="w-5 h-5 animate-spin inline" /></td></tr>}
              {!loading && rows.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/60 align-top">
                  <td className="px-4 py-3"><p className="font-semibold text-slate-900">{s.name}</p><p className="text-xs text-slate-500">{s.email} · {s.phone}</p><p className="text-xs text-slate-400">{s.address}</p>
                    {s.rejectionReason && <p className="text-xs text-rose-600 mt-1">Motif : {s.rejectionReason}</p>}</td>
                  <td className="px-4 py-3 text-slate-700">{s.managerName}<p className="text-[11px] text-slate-400">Inscrite le {s.createdAt ? new Date(s.createdAt).toLocaleDateString('fr-FR') : '—'}</p></td>
                  <td className="px-4 py-3 text-center font-mono">{s.studentsCount}</td><td className="px-4 py-3 text-center font-mono">{s.teachersCount}</td>
                  <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                  <td className="px-4 py-3"><div className="flex flex-wrap justify-end gap-1.5">
                    {(s.status === 'PENDING' || s.status === 'REJECTED') && <button className={`${btn} bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100`} onClick={() => act(() => platformService.approve(s.id), `« ${s.name} » approuvée.`)}><Check className="w-3.5 h-3.5" />Approuver</button>}
                    {s.status === 'PENDING' && <button className={`${btn} bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100`} onClick={() => { setRejecting(s); setReason(''); }}><X className="w-3.5 h-3.5" />Refuser</button>}
                    {s.status === 'APPROVED' && <button className={`${btn} bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100`} onClick={() => window.confirm(`Désactiver « ${s.name} » ? Ses utilisateurs ne pourront plus se connecter.`) && act(() => platformService.suspend(s.id), 'École désactivée.')}><Ban className="w-3.5 h-3.5" />Désactiver</button>}
                    {s.status === 'SUSPENDED' && <button className={`${btn} bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100`} onClick={() => act(() => platformService.activate(s.id), 'École réactivée.')}><Power className="w-3.5 h-3.5" />Réactiver</button>}
                    <button className={`${btn} bg-white text-slate-700 border-slate-200 hover:bg-slate-50`} onClick={() => setAdminFor(s)}><UserPlus className="w-3.5 h-3.5" />Admin</button>
                    {s.status !== 'APPROVED' && <button className={`${btn} bg-white text-rose-600 border-rose-200 hover:bg-rose-50`} aria-label="Supprimer" onClick={() => window.confirm(`Supprimer définitivement « ${s.name} » et toutes ses données ?`) && act(() => platformService.remove(s.id), 'École supprimée.')}><Trash2 className="w-3.5 h-3.5" /></button>}
                  </div></td>
                </tr>
              ))}
              {!loading && rows.length === 0 && <tr><td colSpan={6} className="py-12 text-center text-sm text-slate-400">Aucun établissement ne correspond à votre recherche.</td></tr>}
            </tbody>
          </table>
        </div>
        <Pagination page={current} pages={pages} total={schools.length} onChange={setPage} />
      </div>

      {rejecting && (
        <Modal title={`Refuser « ${rejecting.name} »`} onClose={() => setRejecting(null)} tone="bg-rose-700">
          <form className="p-6 space-y-4" onSubmit={(e) => { e.preventDefault(); void act(() => platformService.reject(rejecting.id, reason), 'Demande refusée.').then(() => setRejecting(null)); }}>
            <div><label htmlFor="reason" className="block text-xs font-bold text-slate-700 mb-1">Motif (affiché à l'établissement)</label>
              <textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={500} className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-xl" /></div>
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setRejecting(null)} className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200">Annuler</button>
              <button type="submit" className="px-4 py-2 text-xs font-bold text-white rounded-xl bg-rose-700 hover:bg-rose-800">Confirmer le refus</button></div>
          </form>
        </Modal>
      )}
      {adminFor && (
        <Modal title={`Nouvel administrateur — ${adminFor.name}`} onClose={() => setAdminFor(null)}>
          <form className="p-6 space-y-4" onSubmit={submitAdmin}>
            <Field label="Nom complet" value={adminForm.name} onChange={(e) => setAdminForm({ ...adminForm, name: e.target.value })} error={adminErrors.name} required />
            <Field label="Email" type="email" value={adminForm.email} onChange={(e) => setAdminForm({ ...adminForm, email: e.target.value })} error={adminErrors.email} required />
            <Field label="Téléphone" value={adminForm.phone} onChange={(e) => setAdminForm({ ...adminForm, phone: e.target.value })} error={adminErrors.phone} />
            <Field label="Mot de passe initial" type="password" value={adminForm.password} onChange={(e) => setAdminForm({ ...adminForm, password: e.target.value })} error={adminErrors.password} hint="8 car. min., majuscule, minuscule, chiffre" required />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setAdminFor(null)} className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-100">Annuler</button>
              <button type="submit" className="px-4 py-2 text-xs font-bold text-white rounded-xl bg-blue-700 hover:bg-blue-800">Créer</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
};
