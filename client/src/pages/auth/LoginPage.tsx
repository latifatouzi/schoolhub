import React, { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Loader2, LogIn, Clock, Ban, XCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { errorCode, errorMessage, fieldErrors } from '../../services/api';
import { Field } from '../../components/ui/Field';
import { AuthShell } from './AuthShell';

const NOTICES: Record<string, { Icon: typeof Clock; cls: string; title: string }> = {
  SCHOOL_PENDING: { Icon: Clock, cls: 'bg-amber-50 border-amber-200 text-amber-900', title: "Établissement en attente d'approbation" },
  SCHOOL_REJECTED: { Icon: XCircle, cls: 'bg-rose-50 border-rose-200 text-rose-900', title: 'Demande refusée' },
  SCHOOL_SUSPENDED: { Icon: Ban, cls: 'bg-slate-100 border-slate-300 text-slate-800', title: 'Établissement désactivé' }
};

export const homeFor = (role: string) => (role === 'SUPER_ADMIN' ? '/admin' : '/app/dashboard');

// Comptes de démonstration (affichés uniquement en développement ou si VITE_SHOW_DEMO=true)
const DEMO = [
  ['Super Admin', 'superadmin@platform.tn', 'SuperAdmin#2026'],
  ['Chebbi · Admin', 'direction@ecole-chebbi.tn', 'Demo#2026'],
  ['Chebbi · Directeur', 'directeur@ecole-chebbi.tn', 'Demo#2026'],
  ['Chebbi · Enseignant', 'youssef.mansour@ecole-chebbi.tn', 'Demo#2026'],
  ['Chebbi · Comptable', 'compta@ecole-chebbi.tn', 'Demo#2026'],
  ['Chebbi · Parent', 'samira.bensalem@gmail.com', 'Demo#2026'],
  ['Chebbi · Élève', 'rayan.bensalem@eleve-chebbi.tn', 'Demo#2026'],
  ['Ibn Khaldoun · Admin', 'direction@ibn-khaldoun.tn', 'Demo#2026'],
  ['Ibn Khaldoun · Directeur', 'directeur@ibn-khaldoun.tn', 'Demo#2026'],
  ['Ibn Khaldoun · Enseignant', 'sami.jlassi@ibn-khaldoun.tn', 'Demo#2026'],
  ['Ibn Khaldoun · Comptable', 'compta@ibn-khaldoun.tn', 'Demo#2026'],
  ['Ibn Khaldoun · Parent', 'mourad.khelifi@gmail.com', 'Demo#2026'],
  ['Ibn Khaldoun · Élève', 'yassine.khelifi@eleve-ibnkhaldoun.tn', 'Demo#2026']
];

export const LoginPage: React.FC = () => {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation() as { state?: { from?: string } };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [code, setCode] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={location.state?.from || homeFor(user.role)} replace />;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!/^\S+@\S+\.\S+$/.test(email)) errs.email = 'Email invalide';
    if (!password) errs.password = 'Mot de passe requis';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true); setServerError(null); setCode(undefined);
    try {
      const u = await login(email.trim(), password);
      navigate(location.state?.from || homeFor(u.role), { replace: true });
    } catch (err) {
      setServerError(errorMessage(err)); setCode(errorCode(err)); setErrors(fieldErrors(err));
    } finally { setBusy(false); }
  };

  const notice = code ? NOTICES[code] : undefined;

  return (
    <AuthShell title="Connexion" subtitle="Accédez à l'espace de votre établissement.">
      {serverError && (
        notice ? (
          <div className={`flex gap-3 rounded-xl border p-4 mb-5 text-sm ${notice.cls}`} role="alert">
            <notice.Icon className="w-5 h-5 shrink-0 mt-0.5" />
            <div><p className="font-bold">{notice.title}</p><p className="mt-0.5 opacity-90">{serverError}</p></div>
          </div>
        ) : <div className="rounded-xl border border-rose-200 bg-rose-50 text-rose-800 text-sm p-3 mb-5" role="alert">{serverError}</div>
      )}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} required />
        <Field label="Mot de passe" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} required />
        <button type="submit" disabled={busy}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white text-sm font-bold rounded-xl transition">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />} Se connecter
        </button>
      </form>
      <p className="text-sm text-slate-600 mt-6 text-center">
        Votre établissement n'a pas encore de compte ? <Link to="/register" className="text-blue-700 font-bold hover:underline">Inscrire mon école</Link>
      </p>

      {(import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO === 'true') && (
        <div className="mt-8 border border-dashed border-slate-300 rounded-xl p-4 bg-white">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">Comptes de démonstration</p>
          <div className="flex flex-wrap gap-1.5">
            {DEMO.map(([label, em, pw]) => (
              <button key={em} type="button" onClick={() => { setEmail(em); setPassword(pw); }}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700">{label}</button>
            ))}
          </div>
        </div>
      )}
    </AuthShell>
  );
};
