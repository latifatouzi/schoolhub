import React from 'react';
import { GraduationCap, ShieldCheck, Building2, BarChart3 } from 'lucide-react';

export const AuthShell: React.FC<{ title: string; subtitle: string; children: React.ReactNode; wide?: boolean }> = ({ title, subtitle, children, wide }) => (
  <div className="min-h-screen grid lg:grid-cols-[1fr_minmax(0,560px)] bg-slate-50 antialiased">
    <aside className="hidden lg:flex flex-col justify-between bg-gradient-to-br from-blue-950 via-blue-900 to-slate-900 text-white p-12">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center"><GraduationCap className="w-6 h-6 text-amber-400" /></div>
        <span className="font-extrabold text-xl tracking-tight">SchoolHub</span>
      </div>
      <div className="space-y-8 max-w-md">
        <h2 className="text-3xl font-extrabold leading-tight">La plateforme de gestion scolaire de votre établissement.</h2>
        <ul className="space-y-5 text-sm text-blue-100">
          <li className="flex gap-3"><Building2 className="w-5 h-5 text-amber-400 shrink-0" /><span><b className="text-white">Un espace par école.</b> Vos élèves, enseignants, classes et statistiques restent strictement privés.</span></li>
          <li className="flex gap-3"><ShieldCheck className="w-5 h-5 text-amber-400 shrink-0" /><span><b className="text-white">Sécurité des rôles.</b> Direction, enseignants, parents, élèves et comptabilité : chacun voit uniquement ce qui le concerne.</span></li>
          <li className="flex gap-3"><BarChart3 className="w-5 h-5 text-amber-400 shrink-0" /><span><b className="text-white">Pilotage complet.</b> Notes, bulletins, absences, finances, devoirs et messagerie.</span></li>
        </ul>
      </div>
      <p className="text-xs text-blue-200/70">© {new Date().getFullYear()} SchoolHub</p>
    </aside>
    <main className="flex items-center justify-center p-6 sm:p-10">
      <div className={`w-full ${wide ? 'max-w-xl' : 'max-w-md'}`}>
        <div className="lg:hidden flex items-center gap-2 mb-8">
          <div className="w-10 h-10 rounded-xl bg-blue-900 flex items-center justify-center"><GraduationCap className="w-5 h-5 text-amber-400" /></div>
          <span className="font-extrabold text-lg text-slate-900">SchoolHub</span>
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900">{title}</h1>
        <p className="text-sm text-slate-500 mt-1 mb-6">{subtitle}</p>
        {children}
      </div>
    </main>
  </div>
);
