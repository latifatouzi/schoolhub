import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ScatterChart, Scatter, PieChart, Pie, Cell, ReferenceLine
} from 'recharts';
import { BarChart3, AlertTriangle, CheckCircle2, Loader2, Printer, Lightbulb } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { api, errorMessage } from '../../services/api';

// Palette catégorielle validée (contraste + daltonisme), utilisée dans un ordre fixe
const C = ['#6d28d9', '#db2777', '#2563eb', '#059669', '#ea580c', '#0891b2'];
const TND = (v?: number | null) => `${Number(v || 0).toLocaleString('fr-FR', { maximumFractionDigits: 0 })} TND`;
const pct = (v?: number | null) => (v == null ? '—' : `${v} %`);
const num = (v?: number | null) => (v == null ? '—' : Number(v).toFixed(2));

const TABS = [
  ['general', '1. Vue générale'], ['finance', '2. Financier'], ['pedagogy', '3. Pédagogique'], ['absences', '4. Absences'], ['teachers', '5. Enseignants'],
  ['enrollments', '6. Inscriptions'], ['communication', '7. Communication'], ['resources', '8. Ressources'], ['risks', '9. Alertes précoces'], ['strategy', '10. Stratégie']
] as const;
type TabName = typeof TABS[number][0];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

function useBI(name: TabName, academicYear: string, extra = '') {
  const [data, setData] = useState<Any>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setData(null); setError('');
    api.get(`/bi/${name}?academicYear=${academicYear}${extra}`).then((r) => live && setData(r.data)).catch((e) => live && setError(errorMessage(e)));
    return () => { live = false; };
  }, [name, academicYear, extra]);
  return { data, error };
}

const Card: React.FC<{ title: string; children: React.ReactNode; className?: string; subtitle?: string }> = ({ title, subtitle, children, className = '' }) => (
  <div className={`bg-white rounded-2xl border border-slate-200 p-5 shadow-xs ${className}`}>
    <h3 className="text-sm font-bold text-slate-900">{title}</h3>
    {subtitle && <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>}
    <div className="mt-3">{children}</div>
  </div>
);
const Kpi: React.FC<{ label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: 'ok' | 'warn' | 'bad' }> = ({ label, value, sub, tone }) => (
  <div className={`bg-white rounded-2xl border border-slate-200 p-4 shadow-xs border-l-4 ${tone === 'ok' ? 'border-l-emerald-500' : tone === 'warn' ? 'border-l-amber-500' : tone === 'bad' ? 'border-l-rose-500' : 'border-l-blue-500'}`}>
    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
    <p className="text-2xl font-black text-slate-900 mt-1 tabular-nums">{value}</p>
    {sub && <p className="text-[11px] text-slate-500 mt-0.5">{sub}</p>}
  </div>
);
const Alerts: React.FC<{ items?: { level: string; text: string }[] }> = ({ items }) => (
  <div className="space-y-2">
    {items?.length ? items.map((a, i) => (
      <div key={i} className={`flex gap-2 items-start rounded-xl px-3 py-2 text-xs ${a.level === 'danger' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-800'}`}>
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />{a.text}
      </div>
    )) : <div className="flex gap-2 items-center rounded-xl px-3 py-2 text-xs bg-emerald-50 text-emerald-800"><CheckCircle2 className="w-4 h-4" />Aucune alerte.</div>}
  </div>
);
const Table: React.FC<{ cols: [string, (r: Any) => React.ReactNode, boolean?][]; rows?: Any[]; empty?: string; max?: number }> = ({ cols, rows, empty = 'Aucune donnée', max = 12 }) => (
  !rows?.length ? <p className="text-xs text-slate-400 py-4 text-center">{empty}</p> : (
    <div className="overflow-x-auto"><table className="w-full text-xs">
      <thead><tr className="text-left text-slate-500 border-b border-slate-100">{cols.map(([h, , n]) => <th key={h} className={`py-2 pr-3 font-semibold ${n ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
      <tbody>{rows.slice(0, max).map((r, i) => <tr key={i} className="border-b border-slate-50">{cols.map(([h, f, n]) => <td key={h} className={`py-2 pr-3 text-slate-700 ${n ? 'text-right tabular-nums' : ''}`}>{f(r)}</td>)}</tr>)}</tbody>
    </table>{rows.length > max && <p className="text-[11px] text-slate-400 mt-2">… et {rows.length - max} autre(s)</p>}</div>
  )
);
const Badge: React.FC<{ tone: 'ok' | 'warn' | 'bad' | 'info'; children: React.ReactNode }> = ({ tone, children }) => (
  <span className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${tone === 'ok' ? 'bg-emerald-50 text-emerald-700' : tone === 'warn' ? 'bg-amber-50 text-amber-800' : tone === 'bad' ? 'bg-rose-50 text-rose-700' : 'bg-blue-50 text-blue-700'}`}>{children}</span>
);
const axis = { fontSize: 11, fill: '#64748b' };
const grid = <CartesianGrid strokeDasharray="3 3" stroke="#eef0f4" vertical={false} />;
const tip = <Tooltip contentStyle={{ borderRadius: 10, fontSize: 12 }} />;
const Bars: React.FC<{ data: Any[]; x: string; bars: [string, string, string?][]; h?: number; horizontal?: boolean; stacked?: boolean; domain?: [number, number] }> = ({ data, x, bars, h = 260, horizontal, stacked, domain }) => (
  <ResponsiveContainer width="100%" height={h}>
    <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ left: horizontal ? 10 : -10, right: 10 }}>
      {grid}
      {horizontal ? <><XAxis type="number" tick={axis} domain={domain} /><YAxis type="category" dataKey={x} tick={axis} width={130} /></>
        : <><XAxis dataKey={x} tick={axis} interval={0} /><YAxis tick={axis} domain={domain} /></>}
      {tip}{bars.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
      {bars.map(([k, label, color], i) => <Bar key={k} dataKey={k} name={label} fill={color || C[i]} radius={stacked ? 0 : 4} stackId={stacked ? 's' : undefined} />)}
    </BarChart>
  </ResponsiveContainer>
);

export const BITab: React.FC = () => {
  const { currentUser, academicYear } = useApp();
  const tabs = currentUser.role === 'ACCOUNTANT' ? TABS.filter(([k]) => k === 'finance') : TABS;
  const [tab, setTab] = useState<TabName>(tabs[0][0]);
  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div>
          <div className="flex items-center gap-2"><BarChart3 className="w-5 h-5 text-blue-600" /><h1 className="text-xl font-black text-slate-900">Business Intelligence & aide à la décision</h1></div>
          <p className="text-xs text-slate-500 mt-1">Indicateurs calculés en temps réel sur les données de votre établissement uniquement — année {academicYear}.</p>
        </div>
        <button onClick={() => window.print()} className="no-print px-3 py-2 text-xs font-semibold border border-slate-200 rounded-xl bg-white hover:bg-slate-50 flex items-center gap-2"><Printer className="w-3.5 h-3.5" />Imprimer / PDF</button>
      </div>
      <div className="no-print flex gap-1 overflow-x-auto border-b border-slate-200">
        {tabs.map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-3 py-2 text-xs font-semibold whitespace-nowrap border-b-2 -mb-px ${tab === k ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{l}</button>
        ))}
      </div>
      {tab === 'general' && <General year={academicYear} />}
      {tab === 'finance' && <Finance year={academicYear} />}
      {tab === 'pedagogy' && <Pedagogy year={academicYear} />}
      {tab === 'absences' && <Absences year={academicYear} />}
      {tab === 'teachers' && <Teachers year={academicYear} />}
      {tab === 'enrollments' && <Enrollments year={academicYear} />}
      {tab === 'communication' && <Communication year={academicYear} />}
      {tab === 'resources' && <Resources year={academicYear} />}
      {tab === 'risks' && <Risks year={academicYear} />}
      {tab === 'strategy' && <Strategy year={academicYear} />}
    </div>
  );
};

const Wrap: React.FC<{ state: { data: Any; error: string }; children: (d: Any) => React.ReactNode }> = ({ state, children }) => {
  if (state.error) return <div className="bg-rose-50 text-rose-700 rounded-xl p-4 text-sm">{state.error}</div>;
  if (!state.data) return <div className="flex items-center justify-center py-16 text-slate-500 gap-2 text-sm"><Loader2 className="w-5 h-5 animate-spin" />Calcul des indicateurs…</div>;
  return <>{children(state.data)}</>;
};
const G2 = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">{children}</div>;
const G4 = ({ children }: { children: React.ReactNode }) => <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">{children}</div>;

const General: React.FC<{ year: string }> = ({ year }) => (
  <Wrap state={useBI('general', year)}>{(d) => (<div className="space-y-4">
    <G4>
      <Kpi label="Élèves" value={d.totals.students} sub={`${d.totals.pre} pré-inscription(s)`} />
      <Kpi label="Enseignants" value={d.totals.teachers} sub={`1 pour ${(d.totals.students / (d.totals.teachers || 1)).toFixed(1)} élèves`} />
      <Kpi label="Classes" value={d.totals.classes} />
      <Kpi label="Taux de remplissage" value={pct(Math.round((d.totals.students / (d.totals.capacity || 1)) * 100))} sub={`${d.totals.students} / ${d.totals.capacity} places`} />
    </G4>
    <G2>
      <Card title="Effectif actuel vs capacité d'accueil, par classe"><Bars data={d.classes} x="name" bars={[['students', 'Effectif'], ['capacity', 'Capacité', '#cbd5e1']]} /></Card>
      <Card title="Répartition des élèves par niveau"><Bars data={d.byLevel} x="level" bars={[['n', 'Élèves']]} /></Card>
      <Card title="Évolution des inscriptions par année scolaire">
        <ResponsiveContainer width="100%" height={240}><LineChart data={d.history} margin={{ left: -10, right: 10 }}>{grid}<XAxis dataKey="academic_year" tick={axis} /><YAxis tick={axis} />{tip}
          <Line dataKey="actifs" name="Élèves inscrits" stroke={C[0]} strokeWidth={2} dot={{ r: 4 }} /></LineChart></ResponsiveContainer>
      </Card>
      <Card title="Alertes : classes surchargées ou sous-remplies"><Alerts items={d.alerts} /></Card>
    </G2>
  </div>)}</Wrap>
);

const Finance: React.FC<{ year: string }> = ({ year }) => (
  <Wrap state={useBI('finance', year)}>{(d) => (<div className="space-y-4">
    {!d.hasFeePlan && <div className="bg-amber-50 text-amber-800 rounded-xl p-3 text-xs">Aucun barème de frais n'est défini pour {year} : saisissez-le dans « Gestion financière ».</div>}
    <G4>
      <Kpi label="Frais attendus (année)" value={TND(d.expected)} sub={`dont échus à ce jour : ${TND(d.dueToDate)}`} />
      <Kpi label="Montant encaissé" value={TND(d.collected)} tone="ok" />
      <Kpi label="Reste à payer" value={TND(d.remaining)} tone="bad" sub={`${d.lateCount} élève(s) en retard`} />
      <Kpi label="Taux de recouvrement" value={pct(d.recoveryRate)} sub="encaissé / échu" tone={d.recoveryRate >= 85 ? 'ok' : 'warn'} />
    </G4>
    <G2>
      <Card title="Évolution mensuelle des recettes et prévision (3 mois)" subtitle="Prévision : tendance des derniers mois, plafonnée au reste à encaisser">
        <Bars data={[...d.monthly.map((m: Any) => ({ month: m.month, encaisse: m.total })), ...d.forecast.map((f: Any) => ({ month: f.month, prevision: f.value }))]} x="month" bars={[['encaisse', 'Encaissé'], ['prevision', 'Prévision']]} stacked />
      </Card>
      <Card title="Répartition par mode de paiement">
        <ResponsiveContainer width="100%" height={260}><PieChart><Pie data={d.methods} dataKey="total" nameKey="method" innerRadius={55} outerRadius={95} paddingAngle={2}>
          {d.methods.map((_: Any, i: number) => <Cell key={i} fill={C[i % C.length]} />)}</Pie>{tip}<Legend wrapperStyle={{ fontSize: 11 }} /></PieChart></ResponsiveContainer>
      </Card>
      <Card title="Recettes encaissées par année scolaire"><Bars data={d.byYear} x="year" bars={[['total', 'Total (TND)']]} /></Card>
      <Card title="Parents en retard de paiement" subtitle="Montant échu non réglé">
        <Table rows={d.late} cols={[['Élève', (r) => r.name], ['Classe', (r) => r.class_name], ['Parent', (r) => r.parent_name], ['Retard', (r) => <Badge tone="bad">{TND(r.late)}</Badge>, true]]} />
      </Card>
    </G2>
  </div>)}</Wrap>
);

const Pedagogy: React.FC<{ year: string }> = ({ year }) => {
  const [term, setTerm] = useState('');
  const state = useBI('pedagogy', year, term ? `&term=${encodeURIComponent(term)}` : '');
  return (<div className="space-y-4">
    <select aria-label="Trimestre" value={term} onChange={(e) => setTerm(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
      <option value="">Année entière</option>{['Trimestre 1', 'Trimestre 2', 'Trimestre 3'].map((t) => <option key={t}>{t}</option>)}
    </select>
    <Wrap state={state}>{(d) => (<div className="space-y-4">
      <G4>
        <Kpi label="Moyenne générale" value={num(d.generalAvg)} sub="/20" />
        <Kpi label="Taux de réussite" value={pct(d.successRate)} tone="ok" sub="moyenne ≥ 10" />
        <Kpi label="Taux d'échec" value={pct(d.failureRate)} tone="bad" />
        <Kpi label="Élèves en difficulté" value={d.struggling.length} tone="warn" sub={`${d.declining.length} en baisse vs l'an dernier`} />
      </G4>
      <G2>
        <Card title="Moyenne générale par classe (/20)" subtitle="Le taux de réussite par classe figure dans l'infobulle et dans le tableau par niveau"><Bars data={d.byClass.map((c: Any) => ({ ...c, label: c.name }))} x="name" bars={[['avg', 'Moyenne /20']]} domain={[0, 20]} /></Card>
        <Card title="Classement des matières selon les performances"><Bars data={d.bySubject} x="name" bars={[['avg', 'Moyenne /20']]} horizontal domain={[0, 20]} h={300} /></Card>
        <Card title="Évolution des résultats entre les trimestres" subtitle="Année précédente puis année en cours">
          <ResponsiveContainer width="100%" height={250}><LineChart data={d.evolution} margin={{ left: -10, right: 10 }}>{grid}<XAxis dataKey="label" tick={axis} /><YAxis tick={axis} domain={[8, 16]} />{tip}
            <ReferenceLine y={10} stroke="#e11d48" strokeDasharray="4 4" /><Line dataKey="avg" name="Moyenne" stroke={C[0]} strokeWidth={2} dot={{ r: 4 }} connectNulls={false} /></LineChart></ResponsiveContainer>
        </Card>
        <Card title="Distribution des moyennes"><Bars data={d.distribution} x="range" bars={[['n', 'Élèves']]} /></Card>
        <Card title="Moyenne par niveau"><Table rows={d.byLevel} cols={[['Niveau', (r) => r.name], ['Élèves', (r) => r.n, true], ['Moyenne', (r) => num(r.avg), true], ['Réussite', (r) => pct(r.success), true]]} /></Card>
        <Card title="Élèves en difficulté (moyenne < 10)"><Table rows={d.struggling} cols={[['Élève', (r) => r.name], ['Classe', (r) => r.class_name], ['Moyenne', (r) => <Badge tone="bad">{num(r.avg)}</Badge>, true]]} /></Card>
        <Card title="Élèves nécessitant un accompagnement pédagogique" className="lg:col-span-2">
          <Table rows={d.support} cols={[['Élève', (r) => r.name], ['Classe', (r) => r.class_name], ['Moyenne', (r) => num(r.avg), true], ['Motif', (r) => <Badge tone="warn">{r.reason}</Badge>]]} />
        </Card>
      </G2>
    </div>)}</Wrap>
  </div>);
};

const Absences: React.FC<{ year: string }> = ({ year }) => (
  <Wrap state={useBI('absences', year)}>{(d) => (<div className="space-y-4">
    <G4>
      <Kpi label="Taux d'absentéisme" value={pct(d.rate)} sub={`heures manquées / heures de cours (${d.weeks} semaines)`} />
      <Kpi label="Absences" value={d.totals.n} sub={`${d.totals.hours} h au total`} />
      <Kpi label="Justifiées" value={d.totals.justified} tone="ok" sub={`${d.totals.pending} en attente de validation`} />
      <Kpi label="Non justifiées" value={d.totals.unjustified} tone="bad" />
    </G4>
    <G2>
      <Card title="Taux d'absentéisme par classe (%)"><Bars data={d.byClass} x="name" bars={[['rate', 'Taux %']]} /></Card>
      <Card title="Évolution des absences par mois">
        <ResponsiveContainer width="100%" height={260}><LineChart data={d.monthly} margin={{ left: -10, right: 10 }}>{grid}<XAxis dataKey="month" tick={axis} /><YAxis tick={axis} />{tip}<Legend wrapperStyle={{ fontSize: 11 }} />
          <Line dataKey="n" name="Absences" stroke={C[0]} strokeWidth={2} /><Line dataKey="hours" name="Heures" stroke={C[1]} strokeWidth={2} /></LineChart></ResponsiveContainer>
      </Card>
      <Card title="Absentéisme et résultats scolaires" subtitle={`Coefficient de corrélation r = ${d.correlation.r ?? '—'} — ${d.correlation.text}`}>
        <ResponsiveContainer width="100%" height={260}><ScatterChart margin={{ left: -10, right: 10 }}>{grid}
          <XAxis type="number" dataKey="x" name="Heures d'absence" tick={axis} /><YAxis type="number" dataKey="y" name="Moyenne" domain={[0, 20]} tick={axis} />
          <Tooltip cursor={{ strokeDasharray: '3 3' }} contentStyle={{ borderRadius: 10, fontSize: 12 }} /><Scatter data={d.correlation.points} fill={C[0]} /></ScatterChart></ResponsiveContainer>
      </Card>
      <Card title="Élèves aux absences répétées (3 ou plus)">
        <Table rows={d.repeated} cols={[['Élève', (r) => r.name], ['Classe', (r) => r.class_name], ['Absences', (r) => r.n, true], ['Heures', (r) => r.hours, true], ['Non justifiées', (r) => <Badge tone="bad">{r.unjustified}</Badge>, true]]} />
      </Card>
    </G2>
  </div>)}</Wrap>
);

const Teachers: React.FC<{ year: string }> = ({ year }) => (
  <Wrap state={useBI('teachers', year)}>{(d) => (<div className="space-y-4">
    <G4>
      <Kpi label="Enseignants" value={d.load.length} /><Kpi label="Charge moyenne" value={`${d.avgHours} h`} sub="par semaine" />
      <Kpi label="En surcharge (> 24 h)" value={d.overloaded.length} tone="bad" /><Kpi label="En sous-charge (< 8 h)" value={d.underloaded.length} tone="warn" />
    </G4>
    <G2>
      <Card title="Charge horaire hebdomadaire de chaque enseignant"><Bars data={d.load} x="name" bars={[['hours', 'Heures / semaine']]} horizontal h={Math.max(260, d.load.length * 30)} /></Card>
      <Card title="Répartition des heures d'enseignement par matière"><Bars data={d.bySubject} x="name" bars={[['hours', 'Heures / semaine']]} horizontal h={300} /></Card>
      <Card title="Nombre d'enseignants par matière et par niveau">
        <div className="grid grid-cols-2 gap-4">
          <Table rows={d.bySubject} cols={[['Matière', (r) => r.name], ['Ens.', (r) => r.teachers, true]]} />
          <Table rows={d.byLevel} cols={[['Niveau', (r) => r.level], ['Ens.', (r) => r.teachers, true]]} />
        </div>
      </Card>
      <Card title="Détail et statut de charge" subtitle={d.note}>
        <Table rows={d.load} cols={[['Enseignant', (r) => r.name], ['Classes', (r) => r.classes, true], ['Heures', (r) => r.hours, true],
          ['Statut', (r) => <Badge tone={r.status === 'surcharge' ? 'bad' : r.status === 'sous-charge' ? 'warn' : 'ok'}>{r.status}</Badge>]]} />
      </Card>
    </G2>
  </div>)}</Wrap>
);

const Enrollments: React.FC<{ year: string }> = ({ year }) => (
  <Wrap state={useBI('enrollments', year)}>{(d) => (<div className="space-y-4">
    <G4>
      <Kpi label="Nouvelles inscriptions" value={d.current.nouvelles} /><Kpi label="Réinscriptions" value={d.current.reinscriptions} />
      <Kpi label="Taux de renouvellement" value={pct(d.history.find((h: Any) => h.academic_year === year)?.renewalRate)} tone="ok" />
      <Kpi label={`Prévision ${d.forecast.year}`} value={d.forecast.value} sub={`tendance ${d.forecast.trend > 0 ? '+' : ''}${d.forecast.trend} élève(s)/an`} />
    </G4>
    <G2>
      <Card title="Nouvelles inscriptions et réinscriptions"><Bars data={d.history} x="academic_year" bars={[['reinscriptions', 'Réinscriptions'], ['nouvelles', 'Nouvelles']]} stacked /></Card>
      <Card title="Répartition des élèves par origine géographique"><Bars data={d.origin} x="city" bars={[['n', 'Élèves']]} horizontal /></Card>
      <Card title="Départs et abandons par année"><Bars data={d.history} x="academic_year" bars={[['departs', 'Départs / abandons']]} /></Card>
      <Card title="Derniers départs" subtitle={`${d.preRegistrations} pré-inscription(s) en attente de validation`}>
        <Table rows={d.departures} cols={[['Élève', (r) => r.name], ['Année', (r) => r.academic_year], ['Classe', (r) => r.class_name || '—']]} empty="Aucun départ" />
      </Card>
    </G2>
  </div>)}</Wrap>
);

const Communication: React.FC<{ year: string }> = ({ year }) => (
  <Wrap state={useBI('communication', year)}>{(d) => (<div className="space-y-4">
    <G4>
      <Kpi label="Messages envoyés aux parents" value={d.sent} sub={`${d.notifications} notification(s) émises`} />
      <Kpi label="Taux de lecture" value={pct(d.readRate)} tone={d.readRate >= 70 ? 'ok' : 'warn'} />
      <Kpi label="Parents qui ne consultent pas" value={d.nonReaders.length} tone="warn" sub={`sur ${d.parents} comptes parents`} />
      <Kpi label="Demandes sans réponse" value={d.openRequests} tone="bad" />
    </G4>
    <G2>
      <Card title="Messages échangés par mois"><Bars data={d.monthly} x="month" bars={[['to_parents', 'Vers les parents'], ['from_parents', 'Des parents']]} /></Card>
      <Card title="Situations nécessitant un renforcement du suivi parental" subtitle="Enfant en difficulté (moyenne < 10) et parent qui ne lit pas les messages">
        <Table rows={d.reinforce} cols={[['Parent', (r) => r.name], ['Non lus', (r) => r.unread, true], ['Moyenne enfant', (r) => <Badge tone="bad">{num(r.childAvg)}</Badge>, true]]} empty="Aucune situation détectée" />
      </Card>
      <Card title="Parents qui ne consultent pas les messages">
        <Table rows={d.nonReaders} cols={[['Parent', (r) => r.name], ['Reçus', (r) => r.received, true], ['Non lus', (r) => r.unread, true],
          ['Dernière connexion', (r) => (r.last_login_at ? new Date(r.last_login_at).toLocaleDateString('fr-FR') : <Badge tone="bad">jamais</Badge>)]]} />
      </Card>
      <Card title="Suivi des réclamations et demandes des parents">
        <Table rows={d.requests} cols={[['Parent', (r) => r.parent], ['Objet', (r) => r.subject], ['Date', (r) => new Date(r.sent_at).toLocaleDateString('fr-FR')],
          ['Statut', (r) => <Badge tone={r.answered ? 'ok' : 'warn'}>{r.answered ? 'Répondu' : 'En attente'}</Badge>]]} empty="Aucune demande" />
      </Card>
    </G2>
  </div>)}</Wrap>
);

const Resources: React.FC<{ year: string }> = ({ year }) => (
  <Wrap state={useBI('resources', year)}>{(d) => (<div className="space-y-4">
    <G4>
      <Kpi label="Occupation moyenne des salles" value={pct(d.avgRate)} sub={`base ${d.available} h / semaine`} />
      <Kpi label="Salles sous-utilisées (< 30 %)" value={d.underused.length} tone="warn" />
      <Kpi label="Conflits d'horaires" value={d.conflicts.length} tone={d.conflicts.length ? 'bad' : 'ok'} />
      <Kpi label="Classes planifiées" value={d.balance.length} />
    </G4>
    <G2>
      <Card title="Taux d'occupation des salles (%)"><Bars data={d.rooms} x="name" bars={[['rate', 'Occupation %']]} horizontal domain={[0, 100]} /></Card>
      <Card title="Répartition des heures par enseignant"><Bars data={d.teacherHours} x="name" bars={[['hours', 'Heures']]} horizontal h={Math.max(260, d.teacherHours.length * 28)} /></Card>
      <Card title="Équilibre des emplois du temps (heures par jour)" subtitle="Un écart-type élevé signale des journées déséquilibrées" className="lg:col-span-2">
        <Table rows={d.balance} cols={[['Classe', (r) => r.name], ...d.days.map((day: string, i: number) => [day.slice(0, 3), (r: Any) => r.days[i], true] as [string, (r: Any) => React.ReactNode, boolean]),
          ['Total', (r) => r.total, true], ['Écart-type', (r) => <Badge tone={r.stdDev > 1.5 ? 'warn' : 'ok'}>{r.stdDev}</Badge>, true]]} />
      </Card>
      <Card title="Conflits d'horaires" className="lg:col-span-2">
        {d.conflicts.length ? <Table rows={d.conflicts} cols={[['Jour', (r) => r.day], ['Horaire', (r) => `${r.start_time}–${r.end_time}`], ['Type', (r) => r.kind], ['Classes', (r) => `${r.class_a} / ${r.class_b}`]]} />
          : <div className="flex gap-2 items-center rounded-xl px-3 py-2 text-xs bg-emerald-50 text-emerald-800"><CheckCircle2 className="w-4 h-4" />Aucun conflit : la détection automatique bloque les doublons à la saisie.</div>}
      </Card>
    </G2>
  </div>)}</Wrap>
);

const Risks: React.FC<{ year: string }> = ({ year }) => {
  const [list, setList] = useState<'failure' | 'dropout' | 'combined' | 'payment'>('failure');
  return (
    <Wrap state={useBI('risks', year)}>{(d) => (<div className="space-y-4">
      <Alerts items={d.alerts} />
      <G4>
        <Kpi label="Risque d'échec" value={d.failure.length} tone="bad" /><Kpi label="Risque de décrochage" value={d.dropout.length} tone="bad" />
        <Kpi label="Absences + baisse des résultats" value={d.combined.length} tone="warn" /><Kpi label="Risque d'impayés" value={d.payment.length} tone="warn" />
      </G4>
      <Card title="Élèves signalés" subtitle="Score calculé à partir de la moyenne, de l'évolution vs l'an dernier, des absences et de la situation financière. Intervenez tôt : entretien, soutien, échéancier.">
        <div className="flex flex-wrap gap-2 mb-3">
          {([['failure', 'Échec scolaire'], ['dropout', 'Abandon'], ['combined', 'Absences + baisse'], ['payment', 'Impayés']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setList(k)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${list === k ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200'}`}>{l} ({d[k].length})</button>
          ))}
        </div>
        <Table max={30} rows={d[list]} cols={[['Élève', (r) => r.name], ['Classe', (r) => r.class_name], ['Moyenne', (r) => num(r.avg), true], ['Absences (h)', (r) => r.absenceHours, true],
          ['Score', (r) => { const v = list === 'payment' ? r.paymentRisk : list === 'dropout' ? r.dropoutRisk : r.failRisk; return <Badge tone={v >= 70 ? 'bad' : 'warn'}>{Math.round(v)}/100</Badge>; }, true],
          ['Signaux', (r) => (list === 'payment' ? `${TND(r.late)} en retard` : r.reasons.join(' · '))]]} empty="Aucun élève dans cette catégorie" />
      </Card>
    </div>)}</Wrap>
  );
};

const Strategy: React.FC<{ year: string }> = ({ year }) => {
  const [scenario, setScenario] = useState(0);
  const [salary, setSalary] = useState(1400);
  const [fixed, setFixed] = useState(60000);
  return (
    <Wrap state={useBI('strategy', year)}>{(d) => {
      const students = Math.round(d.forecast.value * (1 + scenario / 100));
      const revenue = students * d.feePerStudent * ((d.recoveryRate || 90) / 100);
      const classes = Math.ceil(students / d.needs.classSize);
      const teachers = classes + Math.ceil(classes / 3);
      const costs = teachers * salary * 12 + fixed;
      return (<div className="space-y-4">
        <G4>
          <Kpi label={`Effectif prévu ${d.forecast.year}`} value={d.forecast.value} sub={`actuel : ${d.current.students}`} />
          <Kpi label="Besoin en classes" value={d.needs.classes} sub={`actuel : ${d.current.classes} (≈ ${d.needs.classSize} élèves/classe)`} />
          <Kpi label="Besoin en enseignants" value={d.needs.teachers} tone={d.needs.missingTeachers ? 'warn' : 'ok'} sub={d.needs.missingTeachers ? `${d.needs.missingTeachers} à recruter` : `actuel : ${d.current.teachers}`} />
          <Kpi label="Besoin en salles" value={d.needs.rooms} tone={d.needs.missingRooms ? 'warn' : 'ok'} sub={d.needs.missingRooms ? `${d.needs.missingRooms} salle(s) manquante(s)` : `actuel : ${d.current.rooms}`} />
        </G4>
        <Card title="Recommandations automatiques pour la direction">
          <ul className="space-y-2">{d.recommendations.map((r: string) => <li key={r} className="flex gap-2 text-xs text-slate-700"><Lightbulb className="w-4 h-4 text-amber-500 shrink-0" />{r}</li>)}</ul>
        </Card>
        <G2>
          <Card title="Prévision des inscriptions pour l'année prochaine">
            <ResponsiveContainer width="100%" height={250}><LineChart data={[...d.history.map((h: Any) => ({ y: h.academic_year, reel: h.actifs })), { y: d.forecast.year, prevision: d.forecast.value }].map((p, i, a) => (i === a.length - 2 ? { ...p, prevision: p.reel } : p))} margin={{ left: -10, right: 10 }}>
              {grid}<XAxis dataKey="y" tick={axis} /><YAxis tick={axis} />{tip}<Legend wrapperStyle={{ fontSize: 11 }} />
              <Line dataKey="reel" name="Réel" stroke={C[0]} strokeWidth={2} dot={{ r: 4 }} /><Line dataKey="prevision" name="Prévision" stroke={C[1]} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 4 }} /></LineChart></ResponsiveContainer>
          </Card>
          <Card title="Comparaison des performances entre années scolaires">
            <Table rows={d.gradesByYear.map((g: Any) => ({ ...g, revenue: d.revenueByYear.find((r: Any) => r.year === g.year)?.total, students: d.history.find((h: Any) => h.academic_year === g.year)?.actifs,
              abs: d.absByYear.find((a: Any) => a.year === g.year)?.hours }))}
              cols={[['Année', (r) => r.year], ['Élèves', (r) => r.students ?? '—', true], ['Moyenne', (r) => num(r.avg), true], ['Réussite', (r) => pct(r.success), true], ['Absences (h)', (r) => r.abs ?? 0, true], ['Recettes', (r) => (r.revenue ? TND(r.revenue) : '—'), true]]} />
          </Card>
          <Card title="Simulation de scénarios d'effectifs : prévision des recettes et des dépenses" className="lg:col-span-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
              <label className="text-xs font-bold text-slate-700">Variation des effectifs : {scenario > 0 ? '+' : ''}{scenario} %
                <input type="range" min={-30} max={30} step={5} value={scenario} onChange={(e) => setScenario(Number(e.target.value))} className="w-full accent-blue-600 mt-2" /></label>
              <label className="text-xs font-bold text-slate-700">Salaire mensuel moyen (TND)
                <input type="number" value={salary} onChange={(e) => setSalary(Number(e.target.value))} className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" /></label>
              <label className="text-xs font-bold text-slate-700">Charges fixes annuelles (TND)
                <input type="number" value={fixed} onChange={(e) => setFixed(Number(e.target.value))} className="mt-1 w-full px-3 py-2 text-sm border border-slate-200 rounded-xl" /></label>
            </div>
            <G4>
              <Kpi label="Élèves" value={students} />
              <Kpi label="Recettes prévues" value={TND(revenue)} tone="ok" sub={`${TND(d.feePerStudent)}/élève × recouvrement ${d.recoveryRate} %`} />
              <Kpi label="Dépenses estimées" value={TND(costs)} sub={`${classes} classes · ${teachers} enseignants`} />
              <Kpi label="Résultat" value={TND(revenue - costs)} tone={revenue >= costs ? 'ok' : 'bad'} />
            </G4>
          </Card>
        </G2>
      </div>);
    }}</Wrap>
  );
};
