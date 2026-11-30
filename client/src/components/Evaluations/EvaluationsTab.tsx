import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ClipboardList, Plus, Pencil, Trash2, Clock, MapPin, CalendarClock, Loader2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { api, errorMessage, fieldErrors, nullToUndef } from '../../services/api';
import { toast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { inputClass } from '../ui/Field';
import { Evaluation, EvaluationType, isManager } from '../../types';

export const EVAL_TYPES: Record<EvaluationType, { label: string; badge: string; dot: string }> = {
  CONTROLE: { label: 'Contrôle', badge: 'bg-blue-50 text-blue-700 border-blue-200', dot: '#7c3aed' },
  DEVOIR_SURVEILLE: { label: 'Devoir surveillé', badge: 'bg-amber-50 text-amber-800 border-amber-200', dot: '#d97706' },
  EXAMEN: { label: 'Examen', badge: 'bg-rose-50 text-rose-700 border-rose-200', dot: '#e11d48' },
  ORAL: { label: 'Oral', badge: 'bg-sky-50 text-sky-700 border-sky-200', dot: '#0284c7' },
  ORAL_SYNTHESE: { label: 'Oral de synthèse', badge: 'bg-fuchsia-50 text-fuchsia-700 border-fuchsia-200', dot: '#c026d3' }
};
const TERMS = ['Trimestre 1', 'Trimestre 2', 'Trimestre 3'] as const;
const today = () => new Date().toISOString().slice(0, 10);
const daysUntil = (d: string) => Math.round((new Date(`${d}T12:00:00`).getTime() - new Date(`${today()}T12:00:00`).getTime()) / 864e5);
const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });

type Form = Omit<Evaluation, 'id'> & { id?: string };

export const EvaluationsTab: React.FC = () => {
  const { currentUser, classes, subjects, rooms, users, students, academicYear } = useApp();
  const canEdit = isManager(currentUser.role) || currentUser.role === 'TEACHER';
  const [items, setItems] = useState<Evaluation[] | null>(null);
  const [scope, setScope] = useState<'upcoming' | 'past' | 'all'>('upcoming');
  const [classFilter, setClassFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try { setItems(nullToUndef((await api.get<Evaluation[]>('/evaluations')).data)); }
    catch (e) { toast.error(errorMessage(e)); setItems([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  // Classes que l'utilisateur peut cibler
  const myClasses = useMemo(() => {
    if (currentUser.role === 'TEACHER') {
      const ids = new Set([...(currentUser.assignedClasses || []), ...classes.filter((c) => c.mainTeacherId === currentUser.id).map((c) => c.id)]);
      return classes.filter((c) => ids.has(c.id));
    }
    if (currentUser.role === 'PARENT' || currentUser.role === 'STUDENT') {
      const st = students.find((s) => s.id === currentUser.linkedStudentId);
      return classes.filter((c) => c.id === st?.classId);
    }
    return classes;
  }, [classes, students, currentUser]);
  const teachers = users.filter((u) => u.role === 'TEACHER');

  const rows = (items || [])
    .filter((e) => e.academicYear === academicYear)
    .filter((e) => (scope === 'upcoming' ? e.date >= today() : scope === 'past' ? e.date < today() : true))
    .filter((e) => classFilter === 'ALL' || e.classId === classFilter)
    .filter((e) => typeFilter === 'ALL' || e.evalType === typeFilter)
    .sort((a, b) => (scope === 'past' ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || (a.startTime || '').localeCompare(b.startTime || ''));

  const upcoming = (items || []).filter((e) => e.academicYear === academicYear && e.date >= today());
  const thisWeek = upcoming.filter((e) => daysUntil(e.date) <= 7).length;

  const openNew = () => {
    setErrors({});
    setForm({ title: '', evalType: 'CONTROLE', classId: myClasses[0]?.id || '', subjectId: subjects[0]?.id || '', teacherId: currentUser.role === 'TEACHER' ? currentUser.id : '',
      roomId: '', date: today(), startTime: '08:00', durationMinutes: 60, term: 'Trimestre 1', academicYear, description: '' });
  };
  const save = async () => {
    if (!form) return;
    setSaving(true); setErrors({});
    const { id, ...body } = form;
    try {
      if (id) await api.put(`/evaluations/${id}`, body); else await api.post('/evaluations', body);
      toast.success(id ? 'Évaluation modifiée.' : 'Évaluation programmée : élèves et parents sont notifiés.');
      setForm(null); await load();
    } catch (e) { setErrors(fieldErrors(e)); toast.error(errorMessage(e)); } finally { setSaving(false); }
  };
  const remove = async (e: Evaluation) => {
    if (!window.confirm(`Supprimer « ${e.title} » du ${e.date} ?`)) return;
    try { await api.delete(`/evaluations/${e.id}`); toast.success('Évaluation supprimée.'); await load(); } catch (err) { toast.error(errorMessage(err)); }
  };
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => (f ? { ...f, [k]: v } : f));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-blue-600" />
            <h1 className="text-xl font-black text-slate-900">Contrôles, devoirs surveillés & examens</h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">Dates des évaluations ({academicYear}) — elles apparaissent automatiquement dans le calendrier scolaire.</p>
        </div>
        {canEdit && (
          <button onClick={openNew} className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-xl flex items-center gap-2 shadow-xs transition">
            <Plus className="w-3.5 h-3.5" /><span>Programmer une évaluation</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          ['À venir', upcoming.length, 'text-blue-700'],
          ['Dans les 7 jours', thisWeek, 'text-amber-600'],
          ['Examens à venir', upcoming.filter((e) => e.evalType === 'EXAMEN').length, 'text-rose-600'],
          ['Oraux à venir', upcoming.filter((e) => e.evalType.startsWith('ORAL')).length, 'text-sky-700']
        ].map(([label, value, color]) => (
          <div key={label as string} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">{label}</p>
            <p className={`text-2xl font-black mt-1 ${color}`}>{value}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-wrap gap-2 items-center">
        {(['upcoming', 'past', 'all'] as const).map((k) => (
          <button key={k} onClick={() => setScope(k)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${scope === k ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}>
            {k === 'upcoming' ? 'À venir' : k === 'past' ? 'Passées' : 'Toutes'}
          </button>
        ))}
        <select aria-label="Filtrer par classe" value={classFilter} onChange={(e) => setClassFilter(e.target.value)} className="ml-auto px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
          <option value="ALL">Toutes les classes</option>
          {myClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select aria-label="Filtrer par type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
          <option value="ALL">Tous les types</option>
          {Object.entries(EVAL_TYPES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>

      {items === null ? (
        <div className="flex items-center justify-center py-16 text-slate-500 gap-2 text-sm"><Loader2 className="w-5 h-5 animate-spin" /> Chargement…</div>
      ) : rows.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400 text-xs">Aucune évaluation pour ces critères.</div>
      ) : (
        <div className="space-y-3">
          {rows.map((e) => {
            const t = EVAL_TYPES[e.evalType];
            const sub = subjects.find((s) => s.id === e.subjectId);
            const cls = classes.find((c) => c.id === e.classId);
            const room = rooms.find((r) => r.id === e.roomId);
            const teacher = users.find((u) => u.id === e.teacherId);
            const n = daysUntil(e.date);
            const mine = isManager(currentUser.role) || (currentUser.role === 'TEACHER' && myClasses.some((c) => c.id === e.classId));
            return (
              <div key={e.id} className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs flex flex-col sm:flex-row gap-4 hover:border-slate-300 transition">
                <div className="sm:w-28 shrink-0 text-center bg-blue-50 border border-blue-100 rounded-xl py-2">
                  <p className="text-[10px] uppercase font-bold text-blue-600">{new Date(`${e.date}T12:00:00`).toLocaleDateString('fr-FR', { month: 'short' })}</p>
                  <p className="text-2xl font-black text-blue-800 leading-none">{e.date.slice(8, 10)}</p>
                  <p className="text-[10px] text-blue-600 mt-1">{n === 0 ? "aujourd'hui" : n > 0 ? `dans ${n} j` : `il y a ${-n} j`}</p>
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${t.badge}`}>{t.label}</span>
                    <span className="text-[11px] font-semibold text-slate-500">{sub?.name} · {cls?.name} · {e.term}</span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 mt-1">{e.title}</h3>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-[11px] text-slate-500">
                    <span className="flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5" />{fmt(e.date)}</span>
                    {e.startTime && <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{e.startTime} · {e.durationMinutes} min</span>}
                    {room && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{room.name}</span>}
                    {teacher && <span>{teacher.name}</span>}
                  </div>
                  {e.description && <p className="text-xs text-slate-600 mt-2">{e.description}</p>}
                </div>
                {canEdit && mine && (
                  <div className="flex sm:flex-col gap-2 shrink-0">
                    <button onClick={() => { setErrors({}); setForm({ ...e, startTime: e.startTime || '', roomId: e.roomId || '', teacherId: e.teacherId || '' }); }}
                      className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1"><Pencil className="w-3.5 h-3.5" />Modifier</button>
                    <button onClick={() => remove(e)} className="px-3 py-1.5 text-xs font-semibold border border-rose-200 text-rose-600 rounded-lg hover:bg-rose-50 flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" />Supprimer</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {form && (
        <Modal title={form.id ? "Modifier l'évaluation" : 'Programmer une évaluation'} onClose={() => setForm(null)} maxWidth="max-w-2xl" tone="bg-blue-700">
          <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="ev-title">Intitulé *</label>
              <input id="ev-title" className={inputClass(errors.title)} value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="ex. Contrôle n°3 – Les fractions" />
            </div>
            <Select label="Type *" value={form.evalType} onChange={(v) => set('evalType', v as EvaluationType)} options={Object.entries(EVAL_TYPES).map(([k, v]) => [k, v.label])} />
            <Select label="Trimestre *" value={form.term} onChange={(v) => set('term', v as Form['term'])} options={TERMS.map((t) => [t, t])} />
            <Select label="Classe *" value={form.classId} onChange={(v) => set('classId', v)} options={myClasses.map((c) => [c.id, c.name])} error={errors.classId} />
            <Select label="Matière *" value={form.subjectId} onChange={(v) => set('subjectId', v)} options={subjects.map((s) => [s.id, s.name])} error={errors.subjectId} />
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="ev-date">Date *</label>
              <input id="ev-date" type="date" className={inputClass(errors.date)} value={form.date} onChange={(e) => set('date', e.target.value)} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="ev-time">Heure</label>
                <input id="ev-time" type="time" className={inputClass(errors.startTime)} value={form.startTime || ''} onChange={(e) => set('startTime', e.target.value)} />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="ev-dur">Durée (min)</label>
                <input id="ev-dur" type="number" min={5} max={600} className={inputClass(errors.durationMinutes)} value={form.durationMinutes} onChange={(e) => set('durationMinutes', Number(e.target.value))} />
              </div>
            </div>
            <Select label="Salle" value={form.roomId || ''} onChange={(v) => set('roomId', v)} options={[['', '— Salle de classe habituelle —'], ...rooms.map((r) => [r.id, r.name] as [string, string])]} />
            {isManager(currentUser.role) && (
              <Select label="Enseignant responsable" value={form.teacherId || ''} onChange={(v) => set('teacherId', v)} options={[['', '— Non précisé —'], ...teachers.map((t) => [t.id, t.name] as [string, string])]} />
            )}
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-700 mb-1" htmlFor="ev-desc">Consignes / programme</label>
              <textarea id="ev-desc" rows={3} className={inputClass()} value={form.description} onChange={(e) => set('description', e.target.value)} placeholder="Chapitres révisés, matériel autorisé…" />
            </div>
          </div>
          <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
            <button onClick={() => setForm(null)} className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-200 rounded-xl bg-white hover:bg-slate-50">Annuler</button>
            <button onClick={save} disabled={saving} className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-xl disabled:opacity-60">{saving ? 'Enregistrement…' : 'Enregistrer'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
};

const Select: React.FC<{ label: string; value: string; onChange: (v: string) => void; options: [string, string][]; error?: string }> = ({ label, value, onChange, options, error }) => {
  const id = `sel-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-bold text-slate-700 mb-1">{label}</label>
      <select id={id} className={inputClass(error)} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      {error && <p className="text-[11px] text-rose-600 mt-1">{error}</p>}
    </div>
  );
};
