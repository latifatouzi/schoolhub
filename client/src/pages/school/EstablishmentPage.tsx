import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { schoolService, SchoolStats } from '../../services/platform.service';
import { authService } from '../../services/auth.service';
import { errorMessage, fieldErrors } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { toast } from '../../components/ui/Toast';
import { Field } from '../../components/ui/Field';

const Stat: React.FC<{ label: string; value: string | number }> = ({ label, value }) => (
  <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs"><p className="text-2xl font-extrabold text-slate-900">{value}</p><p className="text-xs text-slate-500 mt-0.5">{label}</p></div>
);

export const EstablishmentPage: React.FC = () => {
  const { school, reloadAll } = useApp();
  const [stats, setStats] = useState<SchoolStats | null>(null);
  const [form, setForm] = useState({ name: '', address: '', email: '', phone: '', managerName: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwErr, setPwErr] = useState<Record<string, string>>({});

  useEffect(() => { schoolService.stats().then(setStats).catch((e) => toast.error(errorMessage(e))); }, []);
  useEffect(() => { if (school) setForm({ name: school.name, address: school.address, email: school.email, phone: school.phone, managerName: school.managerName }); }, [school]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setSaving(true); setErrors({});
    try { await schoolService.updateProfile(form); toast.success("Informations de l'établissement enregistrées."); await reloadAll(); }
    catch (err) { setErrors(fieldErrors(err)); toast.error(errorMessage(err)); } finally { setSaving(false); }
  };
  const changePw = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!pw.current) errs.current = 'Requis';
    if (pw.next.length < 8 || !/[a-z]/.test(pw.next) || !/[A-Z]/.test(pw.next) || !/\d/.test(pw.next)) errs.next = '8 car. min., majuscule, minuscule et chiffre';
    if (pw.next !== pw.confirm) errs.confirm = 'Ne correspond pas';
    setPwErr(errs); if (Object.keys(errs).length) return;
    try { await authService.changePassword(pw.current, pw.next); toast.success('Mot de passe modifié.'); setPw({ current: '', next: '', confirm: '' }); }
    catch (err) { toast.error(errorMessage(err)); }
  };

  if (!stats) return <div className="flex justify-center py-20 text-slate-400"><Loader2 className="w-5 h-5 animate-spin" /></div>;
  return (
    <div className="space-y-6">
      <div><h1 className="text-xl font-extrabold text-slate-900">Mon établissement</h1><p className="text-sm text-slate-500">Informations générales et statistiques de votre école.</p></div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Élèves actifs" value={stats.students} /><Stat label="Pré-inscriptions" value={stats.preRegistrations} />
        <Stat label="Enseignants" value={stats.teachers} /><Stat label="Comptes parents" value={stats.parents} />
        <Stat label="Classes" value={stats.classes} /><Stat label="Matières" value={stats.subjects} />
        <Stat label="Encaissements" value={`${stats.revenue.toLocaleString('fr-FR')} TND`} /><Stat label="Absences non justifiées" value={stats.unjustifiedAbsences} />
      </div>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5">
        <h2 className="text-sm font-bold text-slate-900 mb-4">Remplissage des classes</h2>
        <div className="space-y-3">{stats.byClass.map((c) => { const pct = Math.min(100, Math.round((c.students / c.maxCapacity) * 100)); return (
          <div key={c.id}><div className="flex justify-between text-xs mb-1"><span className="font-semibold text-slate-700">{c.name}</span><span className="text-slate-500">{c.students} / {c.maxCapacity}</span></div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden"><div className={`h-full rounded-full ${pct >= 100 ? 'bg-rose-500' : pct >= 85 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} /></div></div>); })}
          {stats.byClass.length === 0 && <p className="text-xs text-slate-400">Aucune classe créée pour le moment.</p>}</div>
      </div>
      <div className="grid lg:grid-cols-2 gap-6">
        <form onSubmit={save} className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4" noValidate>
          <h2 className="text-sm font-bold text-slate-900">Informations de l'établissement</h2>
          <Field label="Nom" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} error={errors.name} required />
          <Field label="Adresse" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} error={errors.address} required />
          <div className="grid sm:grid-cols-2 gap-4"><Field label="Email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} error={errors.email} required />
            <Field label="Téléphone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} error={errors.phone} required /></div>
          <Field label="Responsable" value={form.managerName} onChange={(e) => setForm({ ...form, managerName: e.target.value })} error={errors.managerName} required />
          <button type="submit" disabled={saving} className="px-4 py-2.5 text-xs font-bold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-xl">{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
        </form>
        <form onSubmit={changePw} className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-4 self-start" noValidate>
          <h2 className="text-sm font-bold text-slate-900">Changer mon mot de passe</h2>
          <Field label="Mot de passe actuel" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} error={pwErr.current} />
          <Field label="Nouveau mot de passe" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} error={pwErr.next} />
          <Field label="Confirmation" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} error={pwErr.confirm} />
          <button type="submit" className="px-4 py-2.5 text-xs font-bold text-white bg-slate-800 hover:bg-slate-900 rounded-xl">Modifier</button>
        </form>
      </div>
    </div>
  );
};
