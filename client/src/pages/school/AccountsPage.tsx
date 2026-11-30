import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { KeyRound, Pencil, Plus, Search, Trash2, UserCheck, UserX, Loader2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { schoolService } from '../../services/platform.service';
import { errorMessage, fieldErrors } from '../../services/api';
import { AuthUser } from '../../types';
import { toast } from '../../components/ui/Toast';
import { Modal } from '../../components/ui/Modal';
import { Field, inputClass } from '../../components/ui/Field';
import { Pagination, paginate } from '../../components/ui/Pagination';
import { ROLE_LABELS } from '../../components/ui/StatusBadge';

type Role = 'ADMIN' | 'DIRECTOR' | 'TEACHER' | 'PARENT' | 'STUDENT' | 'ACCOUNTANT';
const ROLES: Role[] = ['ADMIN', 'DIRECTOR', 'TEACHER', 'PARENT', 'STUDENT', 'ACCOUNTANT'];
const blank = { name: '', email: '', password: '', phone: '', role: 'TEACHER' as Role, linkedStudentId: '', assignedSubjects: [] as string[], assignedClasses: [] as string[] };

export const AccountsPage: React.FC = () => {
  const { students, classes, subjects, currentUser, reloadAll } = useApp();
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<AuthUser | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [resetFor, setResetFor] = useState<AuthUser | null>(null);
  const [pwd, setPwd] = useState('');

  const load = useCallback(async () => {
    try { setUsers(await schoolService.users()); } catch (e) { toast.error(errorMessage(e)); } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => setPage(1), [q, role]);

  const filtered = useMemo(() => users.filter((u) =>
    (!role || u.role === role) && `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase())), [users, q, role]);
  const { rows, pages, current } = paginate(filtered, page, 10);

  const openCreate = () => { setEditing(null); setForm(blank); setErrors({}); setShowForm(true); };
  const openEdit = (u: AuthUser) => {
    setEditing(u); setErrors({});
    setForm({ name: u.name, email: u.email, password: '', phone: u.phone || '', role: u.role as Role, linkedStudentId: u.linkedStudentId || '',
      assignedSubjects: u.assignedSubjects || [], assignedClasses: u.assignedClasses || [] });
    setShowForm(true);
  };
  const toggleIn = (key: 'assignedSubjects' | 'assignedClasses', id: string) =>
    setForm((f) => ({ ...f, [key]: f[key].includes(id) ? f[key].filter((x) => x !== id) : [...f[key], id] }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = 'Nom obligatoire';
    if (!/^\S+@\S+\.\S+$/.test(form.email)) errs.email = 'Email invalide';
    if (!editing && (form.password.length < 8 || !/[a-z]/.test(form.password) || !/[A-Z]/.test(form.password) || !/\d/.test(form.password))) errs.password = '8 car. min., majuscule, minuscule et chiffre';
    if ((form.role === 'PARENT' || form.role === 'STUDENT') && !form.linkedStudentId) errs.linkedStudentId = 'Sélectionnez l’élève concerné';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const linked = form.role === 'PARENT' || form.role === 'STUDENT' ? form.linkedStudentId : null;
      if (editing) {
        await schoolService.updateUser(editing.id, { name: form.name, email: form.email, phone: form.phone, linkedStudentId: linked,
          ...(form.role === 'TEACHER' ? { assignedSubjects: form.assignedSubjects, assignedClasses: form.assignedClasses } : {}) });
        toast.success('Compte mis à jour.');
      } else {
        await schoolService.createUser({ ...form, linkedStudentId: linked || undefined, phone: form.phone || undefined });
        toast.success(`Compte ${ROLE_LABELS[form.role].toLowerCase()} créé.`);
      }
      setShowForm(false); await Promise.all([load(), reloadAll()]);
    } catch (err) { setErrors(fieldErrors(err)); toast.error(errorMessage(err)); } finally { setBusy(false); }
  };

  const toggleActive = async (u: AuthUser) => {
    try { await schoolService.updateUser(u.id, { isActive: !u.isActive }); toast.success(u.isActive ? 'Compte désactivé.' : 'Compte réactivé.'); await load(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const remove = async (u: AuthUser) => {
    if (!window.confirm(`Supprimer définitivement le compte de ${u.name} ?`)) return;
    try { await schoolService.deleteUser(u.id); toast.success('Compte supprimé.'); await Promise.all([load(), reloadAll()]); } catch (e) { toast.error(errorMessage(e)); }
  };
  const studentName = (id?: string | null) => { const s = students.find((x) => x.id === id); return s ? `${s.firstName} ${s.lastName}` : '—'; };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div><h1 className="text-xl font-extrabold text-slate-900">Comptes & Accès</h1><p className="text-sm text-slate-500">Créez et gérez les comptes de votre établissement. Ils ne sont visibles que par votre école.</p></div>
        <button onClick={openCreate} className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold rounded-xl"><Plus className="w-4 h-4" />Nouveau compte</button>
      </div>
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nom ou email…" aria-label="Rechercher" className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-200" /></div>
        <select value={role} onChange={(e) => setRole(e.target.value)} aria-label="Filtrer par rôle" className="px-3 py-2 text-sm border border-slate-200 rounded-xl bg-white">
          <option value="">Tous les rôles</option>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select>
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr>
            <th className="text-left px-4 py-3">Utilisateur</th><th className="text-left px-4 py-3">Rôle</th><th className="text-left px-4 py-3">Élève lié</th><th className="text-left px-4 py-3">État</th><th className="text-right px-4 py-3">Actions</th></tr></thead>
          <tbody className="divide-y divide-slate-100">
            {loading && <tr><td colSpan={5} className="py-12 text-center"><Loader2 className="w-5 h-5 animate-spin inline text-slate-400" /></td></tr>}
            {!loading && rows.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50/60">
                <td className="px-4 py-3"><p className="font-semibold text-slate-900">{u.name}</p><p className="text-xs text-slate-500">{u.email}{u.phone ? ` · ${u.phone}` : ''}</p></td>
                <td className="px-4 py-3 text-slate-700">{ROLE_LABELS[u.role]}</td>
                <td className="px-4 py-3 text-slate-600 text-xs">{u.role === 'PARENT' || u.role === 'STUDENT' ? studentName(u.linkedStudentId) : '—'}</td>
                <td className="px-4 py-3"><span className={`text-[11px] px-2 py-0.5 rounded-full border font-semibold ${u.isActive ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-300'}`}>{u.isActive ? 'Actif' : 'Désactivé'}</span></td>
                <td className="px-4 py-3"><div className="flex justify-end gap-1.5">
                  <button onClick={() => openEdit(u)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50" title="Modifier" aria-label="Modifier"><Pencil className="w-4 h-4 text-slate-600" /></button>
                  <button onClick={() => { setResetFor(u); setPwd(''); }} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50" title="Réinitialiser le mot de passe" aria-label="Réinitialiser le mot de passe"><KeyRound className="w-4 h-4 text-slate-600" /></button>
                  {u.id !== currentUser.id && <>
                    <button onClick={() => toggleActive(u)} className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50" title={u.isActive ? 'Désactiver' : 'Réactiver'} aria-label={u.isActive ? 'Désactiver' : 'Réactiver'}>{u.isActive ? <UserX className="w-4 h-4 text-amber-600" /> : <UserCheck className="w-4 h-4 text-emerald-600" />}</button>
                    <button onClick={() => remove(u)} className="p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50" title="Supprimer" aria-label="Supprimer"><Trash2 className="w-4 h-4 text-rose-600" /></button></>}
                </div></td>
              </tr>))}
            {!loading && rows.length === 0 && <tr><td colSpan={5} className="py-12 text-center text-sm text-slate-400">Aucun compte ne correspond.</td></tr>}
          </tbody></table></div>
        <Pagination page={current} pages={pages} total={filtered.length} onChange={setPage} />
      </div>

      {showForm && (
        <Modal title={editing ? `Modifier ${editing.name}` : 'Nouveau compte'} onClose={() => setShowForm(false)} maxWidth="max-w-xl">
          <form onSubmit={submit} className="p-6 space-y-4" noValidate>
            {!editing && <div><label htmlFor="acc-role" className="block text-xs font-bold text-slate-700 mb-1">Rôle *</label>
              <select id="acc-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })} className={inputClass()}>
                {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</select></div>}
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label="Nom complet" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name} required />
              <Field label="Téléphone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} error={errors.phone} />
            </div>
            <Field label="Email (identifiant de connexion)" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} required />
            {!editing && <Field label="Mot de passe initial" type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} error={errors.password} hint="8 car. min., majuscule, minuscule et chiffre" required />}
            {(form.role === 'PARENT' || form.role === 'STUDENT') && (
              <div><label htmlFor="acc-student" className="block text-xs font-bold text-slate-700 mb-1">Élève lié *</label>
                <select id="acc-student" value={form.linkedStudentId} onChange={(e) => setForm({ ...form, linkedStudentId: e.target.value })} className={inputClass(errors.linkedStudentId)}>
                  <option value="">— Sélectionner —</option>
                  {students.filter((s) => s.status !== 'RADIE').map((s) => <option key={s.id} value={s.id}>{s.lastName} {s.firstName} ({s.matricule})</option>)}</select>
                {errors.linkedStudentId && <p className="text-[11px] text-rose-600 mt-1">{errors.linkedStudentId}</p>}</div>)}
            {form.role === 'TEACHER' && (
              <div className="grid sm:grid-cols-2 gap-4">
                <fieldset><legend className="text-xs font-bold text-slate-700 mb-1">Classes affectées</legend>
                  <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
                    {classes.map((c) => <label key={c.id} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.assignedClasses.includes(c.id)} onChange={() => toggleIn('assignedClasses', c.id)} />{c.name}</label>)}
                    {classes.length === 0 && <p className="text-xs text-slate-400">Aucune classe.</p>}</div></fieldset>
                <fieldset><legend className="text-xs font-bold text-slate-700 mb-1">Matières enseignées</legend>
                  <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 space-y-1">
                    {subjects.map((s) => <label key={s.id} className="flex items-center gap-2 text-xs"><input type="checkbox" checked={form.assignedSubjects.includes(s.id)} onChange={() => toggleIn('assignedSubjects', s.id)} />{s.name}</label>)}
                    {subjects.length === 0 && <p className="text-xs text-slate-400">Aucune matière.</p>}</div></fieldset>
              </div>)}
            <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-100 hover:bg-slate-200">Annuler</button>
              <button type="submit" disabled={busy} className="px-4 py-2 text-xs font-bold text-white rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60">{busy ? 'Enregistrement…' : editing ? 'Enregistrer' : 'Créer le compte'}</button></div>
          </form>
        </Modal>)}

      {resetFor && (
        <Modal title={`Réinitialiser le mot de passe — ${resetFor.name}`} onClose={() => setResetFor(null)}>
          <form className="p-6 space-y-4" onSubmit={async (e) => { e.preventDefault(); try { await schoolService.resetUserPassword(resetFor.id, pwd); toast.success('Mot de passe réinitialisé.'); setResetFor(null); } catch (err) { toast.error(errorMessage(err)); } }}>
            <Field label="Nouveau mot de passe" type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} hint="8 car. min., majuscule, minuscule et chiffre" required />
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setResetFor(null)} className="px-4 py-2 text-xs font-semibold rounded-xl bg-slate-100">Annuler</button>
              <button type="submit" className="px-4 py-2 text-xs font-bold text-white rounded-xl bg-blue-700 hover:bg-blue-800">Réinitialiser</button></div>
          </form>
        </Modal>)}
    </div>
  );
};
