import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Loader2, School } from 'lucide-react';
import { authService } from '../../services/auth.service';
import { errorMessage, fieldErrors } from '../../services/api';
import { Field } from '../../components/ui/Field';
import { AuthShell } from './AuthShell';

const EMPTY = { schoolName: '', address: '', email: '', phone: '', managerName: '', password: '', confirmPassword: '' };

export function validateRegistration(f: typeof EMPTY): Record<string, string> {
  const e: Record<string, string> = {};
  if (!f.schoolName.trim()) e.schoolName = "Le nom de l'établissement est obligatoire";
  if (!f.address.trim()) e.address = "L'adresse est obligatoire";
  if (!/^\S+@\S+\.\S+$/.test(f.email)) e.email = 'Email professionnel invalide';
  if (f.phone.replace(/\D/g, '').length < 6) e.phone = 'Téléphone invalide';
  if (!f.managerName.trim()) e.managerName = 'Le nom du responsable est obligatoire';
  if (f.password.length < 8) e.password = '8 caractères minimum';
  else if (!/[a-z]/.test(f.password) || !/[A-Z]/.test(f.password) || !/\d/.test(f.password)) e.password = 'Au moins une majuscule, une minuscule et un chiffre';
  if (f.confirmPassword !== f.password) e.confirmPassword = 'Les mots de passe ne correspondent pas';
  return e;
}

export const RegisterSchoolPage: React.FC = () => {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateRegistration(form);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true); setServerError(null);
    try { setDone(await authService.registerSchool({ ...form, email: form.email.trim().toLowerCase() })); }
    catch (err) { setServerError(errorMessage(err)); setErrors(fieldErrors(err)); }
    finally { setBusy(false); }
  };

  if (done) {
    return (
      <AuthShell title="Demande envoyée" subtitle="Merci pour votre confiance.">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-900">
          <CheckCircle2 className="w-8 h-8 text-emerald-600 mb-3" />
          <p className="text-sm leading-relaxed">{done}</p>
          <p className="text-xs mt-3 text-emerald-800/80">Statut actuel : <b>En attente d'approbation</b>. Vous serez autorisé à vous connecter dès la validation par l'administration de la plateforme.</p>
        </div>
        <Link to="/login" className="mt-6 inline-block text-sm font-bold text-blue-700 hover:underline">← Retour à la connexion</Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell wide title="Inscrire mon établissement" subtitle="Créez l'espace de votre école. Un compte administrateur sera créé avec ces informations.">
      {serverError && <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-sm p-3 mb-5" role="alert">{serverError}</div>}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Nom de l'établissement" value={form.schoolName} onChange={set('schoolName')} error={errors.schoolName} required />
        <Field label="Adresse" value={form.address} onChange={set('address')} error={errors.address} required />
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Email professionnel" type="email" value={form.email} onChange={set('email')} error={errors.email} required />
          <Field label="Téléphone" type="tel" value={form.phone} onChange={set('phone')} error={errors.phone} required />
        </div>
        <Field label="Nom du responsable" value={form.managerName} onChange={set('managerName')} error={errors.managerName} required />
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Mot de passe" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} error={errors.password}
            hint="8 caractères min., majuscule, minuscule et chiffre" required />
          <Field label="Confirmation" type="password" autoComplete="new-password" value={form.confirmPassword} onChange={set('confirmPassword')} error={errors.confirmPassword} required />
        </div>
        <button type="submit" disabled={busy}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-bold rounded-xl transition">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <School className="w-4 h-4" />} Envoyer ma demande d'inscription
        </button>
      </form>
      <p className="text-sm text-slate-600 mt-6 text-center">Déjà inscrit ? <Link to="/login" className="text-blue-700 font-bold hover:underline">Se connecter</Link></p>
    </AuthShell>
  );
};
