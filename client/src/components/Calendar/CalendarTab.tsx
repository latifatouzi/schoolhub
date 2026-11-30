import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarRange, ChevronLeft, ChevronRight, Plus, Trash2, Pencil, Loader2, List, LayoutGrid } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { api, errorMessage, fieldErrors, nullToUndef } from '../../services/api';
import { toast } from '../ui/Toast';
import { Modal } from '../ui/Modal';
import { inputClass } from '../ui/Field';
import { CalendarItem, SchoolEvent, SchoolEventType, isManager } from '../../types';

/** Couleur et libellé de chaque type d'échéance (une seule légende pour le mois et la liste). */
export const KINDS: Record<string, { label: string; color: string }> = {
  DEVOIR: { label: 'Devoir à rendre', color: '#7c3aed' },
  CONTROLE: { label: 'Contrôle', color: '#2563eb' },
  DEVOIR_SURVEILLE: { label: 'Devoir surveillé', color: '#d97706' },
  EXAMEN: { label: 'Examen', color: '#e11d48' },
  ORAL: { label: 'Oral', color: '#0891b2' },
  ORAL_SYNTHESE: { label: 'Oral de synthèse', color: '#c026d3' },
  VACANCES: { label: 'Vacances', color: '#059669' },
  FERIE: { label: 'Jour férié', color: '#0d9488' },
  REUNION: { label: 'Réunion', color: '#475569' },
  SORTIE: { label: 'Sortie', color: '#65a30d' },
  EVENEMENT: { label: 'Événement', color: '#6b7280' }
};
const EVENT_TYPES: SchoolEventType[] = ['EVENEMENT', 'VACANCES', 'FERIE', 'REUNION', 'SORTIE'];
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fmt = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

type EventForm = Omit<SchoolEvent, 'id'> & { id?: string };

export const CalendarTab: React.FC = () => {
  const { currentUser, classes, students, academicYear } = useApp();
  const manager = isManager(currentUser.role);
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [view, setView] = useState<'month' | 'list'>('month');
  const [classId, setClassId] = useState('');
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [items, setItems] = useState<CalendarItem[] | null>(null);
  const [detail, setDetail] = useState<{ item?: CalendarItem; day?: string; list?: CalendarItem[] } | null>(null);
  const [form, setForm] = useState<EventForm | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const start = useMemo(() => { const s = new Date(month); s.setDate(1 - ((month.getDay() + 6) % 7)); return s; }, [month]);
  const days = useMemo(() => Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; }), [start]);
  const range = view === 'month' ? [iso(days[0]), iso(days[41])] : [iso(new Date()), iso(new Date(Date.now() + 150 * 864e5))];

  const load = useCallback(async () => {
    setItems(null);
    try {
      const params: Record<string, string> = { from: range[0], to: range[1] };
      if (classId) params.classId = classId;
      setItems(nullToUndef((await api.get<CalendarItem[]>('/calendar', { params })).data));
    } catch (e) { toast.error(errorMessage(e)); setItems([]); }
  }, [range[0], range[1], classId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);

  const visible = (items || []).filter((i) => !hidden[i.type]);
  const byDay = useMemo(() => {
    const m: Record<string, CalendarItem[]> = {};
    for (const e of visible) {
      for (let d = new Date(`${e.start}T12:00:00`); iso(d) <= e.end; d.setDate(d.getDate() + 1)) (m[iso(d)] ||= []).push(e);
    }
    return m;
  }, [visible]);
  const usedTypes = [...new Set((items || []).map((i) => i.type))];
  const todayIso = iso(new Date());

  const classOptions = useMemo(() => {
    if (currentUser.role === 'PARENT' || currentUser.role === 'STUDENT') return [];
    if (currentUser.role === 'TEACHER') {
      const ids = new Set([...(currentUser.assignedClasses || []), ...classes.filter((c) => c.mainTeacherId === currentUser.id).map((c) => c.id)]);
      return classes.filter((c) => ids.has(c.id));
    }
    return classes;
  }, [classes, currentUser]);
  const childClass = classes.find((c) => c.id === students.find((s) => s.id === currentUser.linkedStudentId)?.classId);

  const saveEvent = async () => {
    if (!form) return;
    setErrors({});
    const { id, ...body } = form;
    try {
      if (id) await api.put(`/events/${id}`, body); else await api.post('/events', body);
      toast.success(id ? 'Événement modifié.' : 'Événement ajouté au calendrier.');
      setForm(null); await load();
    } catch (e) { setErrors(fieldErrors(e)); toast.error(errorMessage(e)); }
  };
  const removeEvent = async (it: CalendarItem) => {
    if (!window.confirm(`Supprimer « ${it.title} » du calendrier ?`)) return;
    try { await api.delete(`/events/${it.id}`); toast.success('Événement supprimé.'); setDetail(null); await load(); } catch (e) { toast.error(errorMessage(e)); }
  };
  const editEvent = (it: CalendarItem) => {
    setDetail(null); setErrors({});
    setForm({ id: it.id, title: it.title, eventType: it.type as SchoolEventType, startDate: it.start, endDate: it.end, classId: it.classId || '', academicYear, description: it.description || '' });
  };
  const Pill: React.FC<{ it: CalendarItem }> = ({ it }) => (
    <button onClick={() => setDetail({ item: it })} title={`${KINDS[it.type]?.label} — ${it.title}${it.className ? ` (${it.className})` : ''}`}
      className="w-full text-left text-[10px] leading-tight text-white rounded-md px-1.5 py-0.5 truncate hover:opacity-90" style={{ backgroundColor: KINDS[it.type]?.color || '#64748b' }}>
      {it.startTime ? `${it.startTime} ` : ''}{it.subject ? `${it.subject.replace(/^Langue /, '').split(/[ &]/)[0]} · ` : ''}{it.title}
    </button>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-2">
            <CalendarRange className="w-5 h-5 text-blue-600" />
            <h1 className="text-xl font-black text-slate-900">Calendrier scolaire</h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Toutes les échéances au même endroit : devoirs, contrôles, devoirs surveillés, examens, oraux de synthèse, vacances et événements
            {childClass ? ` — classe ${childClass.name}` : ''}.
          </p>
        </div>
        {manager && (
          <button onClick={() => { setErrors({}); setForm({ title: '', eventType: 'EVENEMENT', startDate: todayIso, endDate: '', classId: '', academicYear, description: '' }); }}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-xl flex items-center gap-2 shadow-xs transition">
            <Plus className="w-3.5 h-3.5" /><span>Ajouter un événement</span>
          </button>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-slate-200 overflow-hidden">
            <button onClick={() => setView('month')} className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1 ${view === 'month' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600'}`}><LayoutGrid className="w-3.5 h-3.5" />Mois</button>
            <button onClick={() => setView('list')} className={`px-3 py-1.5 text-xs font-semibold flex items-center gap-1 ${view === 'list' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600'}`}><List className="w-3.5 h-3.5" />Prochaines échéances</button>
          </div>
          {view === 'month' && (
            <div className="flex items-center gap-1">
              <button aria-label="Mois précédent" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50"><ChevronLeft className="w-4 h-4" /></button>
              <span className="text-sm font-bold text-slate-800 w-40 text-center capitalize">{month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}</span>
              <button aria-label="Mois suivant" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="p-1.5 border border-slate-200 rounded-lg hover:bg-slate-50"><ChevronRight className="w-4 h-4" /></button>
              <button onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }} className="px-2 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded-lg">Aujourd'hui</button>
            </div>
          )}
          {classOptions.length > 0 && (
            <select aria-label="Classe" value={classId} onChange={(e) => setClassId(e.target.value)} className="ml-auto px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white">
              <option value="">{currentUser.role === 'TEACHER' ? 'Toutes mes classes' : 'Toutes les classes'}</option>
              {classOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {usedTypes.map((t) => (
            <button key={t} onClick={() => setHidden({ ...hidden, [t]: !hidden[t] })} aria-pressed={!hidden[t]}
              className={`flex items-center gap-1.5 text-[11px] font-semibold px-2 py-1 rounded-md border border-slate-200 ${hidden[t] ? 'opacity-40' : ''}`}>
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: KINDS[t]?.color }} />{KINDS[t]?.label || t}
            </button>
          ))}
        </div>

        {items === null ? (
          <div className="flex items-center justify-center py-16 text-slate-500 gap-2 text-sm"><Loader2 className="w-5 h-5 animate-spin" /> Chargement…</div>
        ) : view === 'month' ? (
          <div className="overflow-x-auto">
            <div className="grid grid-cols-7 min-w-[720px] border border-slate-200 rounded-xl overflow-hidden">
              {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map((d) => <div key={d} className="bg-blue-50 text-blue-800 text-[11px] font-bold text-center py-2">{d}</div>)}
              {days.map((d) => {
                const k = iso(d);
                const ev = byDay[k] || [];
                const out = d.getMonth() !== month.getMonth();
                return (
                  <div key={k} className={`min-h-[104px] border-t border-l border-slate-100 p-1 space-y-0.5 ${out ? 'bg-slate-50/70' : 'bg-white'} ${k === todayIso ? 'ring-2 ring-inset ring-blue-400' : ''}`}>
                    <div className={`text-[11px] font-bold ${out ? 'text-slate-300' : 'text-slate-600'}`}>{d.getDate()}</div>
                    {ev.slice(0, 3).map((it) => <Pill key={`${it.source}${it.id}${k}`} it={it} />)}
                    {ev.length > 3 && <button onClick={() => setDetail({ day: k, list: ev })} className="text-[10px] font-semibold text-blue-700 hover:underline">+ {ev.length - 3} autre(s)</button>}
                  </div>
                );
              })}
            </div>
          </div>
        ) : visible.length === 0 ? (
          <p className="text-center text-slate-400 text-xs py-10">Aucune échéance dans les prochains mois.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((it) => (
              <li key={`${it.source}${it.id}`}>
                <button onClick={() => setDetail({ item: it })} className="w-full flex items-center gap-3 py-2.5 text-left hover:bg-slate-50 px-2 rounded-lg">
                  <span className="text-xs font-bold text-slate-700 w-44 shrink-0">{fmt(it.start)}</span>
                  <span className="text-[11px] font-bold text-white px-2 py-0.5 rounded-md shrink-0" style={{ backgroundColor: KINDS[it.type]?.color }}>{KINDS[it.type]?.label}</span>
                  <span className="text-sm text-slate-800 truncate">{it.title}</span>
                  <span className="ml-auto text-[11px] text-slate-500 shrink-0">{[it.subject, it.className || (it.source === 'EVENEMENT' ? "Toute l'école" : '')].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {detail && (
        <Modal title={detail.item ? detail.item.title : `Échéances du ${fmt(detail.day!)}`} onClose={() => setDetail(null)} tone="bg-blue-700">
          <div className="p-6 space-y-3 text-sm">
            {detail.list ? (
              detail.list.map((it) => <Pill key={`${it.source}${it.id}`} it={it} />)
            ) : detail.item && (
              <>
                <span className="inline-block text-[11px] font-bold text-white px-2 py-0.5 rounded-md" style={{ backgroundColor: KINDS[detail.item.type]?.color }}>{KINDS[detail.item.type]?.label}</span>
                <p><b>Date :</b> {fmt(detail.item.start)}{detail.item.end !== detail.item.start && ` → ${fmt(detail.item.end)}`}{detail.item.startTime && ` à ${detail.item.startTime}`}{detail.item.durationMinutes ? ` (${detail.item.durationMinutes} min)` : ''}</p>
                {detail.item.subject && <p><b>Matière :</b> {detail.item.subject}</p>}
                <p><b>Classe :</b> {detail.item.className || "Toute l'école"}</p>
                {detail.item.room && <p><b>Salle :</b> {detail.item.room}</p>}
                {detail.item.description && <p className="bg-slate-50 rounded-xl p-3 text-slate-700 whitespace-pre-line">{detail.item.description}</p>}
                <p className="text-[11px] text-slate-400">
                  {detail.item.source === 'DEVOIR' ? 'Détails et dépôt dans « Devoirs ».' : detail.item.source === 'EVALUATION' ? 'Géré dans « Contrôles & Examens ».' : 'Événement du calendrier de l’école.'}
                </p>
                {manager && detail.item.source === 'EVENEMENT' && (
                  <div className="flex gap-2 pt-2">
                    <button onClick={() => editEvent(detail.item!)} className="px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center gap-1"><Pencil className="w-3.5 h-3.5" />Modifier</button>
                    <button onClick={() => removeEvent(detail.item!)} className="px-3 py-1.5 text-xs font-semibold border border-rose-200 text-rose-600 rounded-lg hover:bg-rose-50 flex items-center gap-1"><Trash2 className="w-3.5 h-3.5" />Supprimer</button>
                  </div>
                )}
              </>
            )}
          </div>
        </Modal>
      )}

      {form && (
        <Modal title={form.id ? "Modifier l'événement" : 'Nouvel événement du calendrier'} onClose={() => setForm(null)} tone="bg-blue-700">
          <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="evt-title" className="block text-xs font-bold text-slate-700 mb-1">Intitulé *</label>
              <input id="evt-title" className={inputClass(errors.title)} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="ex. Réunion parents – enseignants" />
            </div>
            <div>
              <label htmlFor="evt-type" className="block text-xs font-bold text-slate-700 mb-1">Type</label>
              <select id="evt-type" className={inputClass()} value={form.eventType} onChange={(e) => setForm({ ...form, eventType: e.target.value as SchoolEventType })}>
                {EVENT_TYPES.map((t) => <option key={t} value={t}>{KINDS[t].label}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="evt-class" className="block text-xs font-bold text-slate-700 mb-1">Classe concernée</label>
              <select id="evt-class" className={inputClass()} value={form.classId || ''} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                <option value="">Toute l'école</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="evt-start" className="block text-xs font-bold text-slate-700 mb-1">Début *</label>
              <input id="evt-start" type="date" className={inputClass(errors.startDate)} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} />
            </div>
            <div>
              <label htmlFor="evt-end" className="block text-xs font-bold text-slate-700 mb-1">Fin (facultatif)</label>
              <input id="evt-end" type="date" className={inputClass(errors.endDate)} value={form.endDate || ''} onChange={(e) => setForm({ ...form, endDate: e.target.value })} />
              {errors.endDate && <p className="text-[11px] text-rose-600 mt-1">{errors.endDate}</p>}
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="evt-desc" className="block text-xs font-bold text-slate-700 mb-1">Description</label>
              <textarea id="evt-desc" rows={3} className={inputClass()} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </div>
            <p className="sm:col-span-2 text-[11px] text-slate-400">Les devoirs et les contrôles s'ajoutent automatiquement au calendrier depuis leurs onglets.</p>
          </div>
          <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex justify-end gap-2">
            <button onClick={() => setForm(null)} className="px-4 py-2 text-xs font-semibold text-slate-600 border border-slate-200 rounded-xl bg-white hover:bg-slate-50">Annuler</button>
            <button onClick={saveEvent} className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-xl">Enregistrer</button>
          </div>
        </Modal>
      )}
    </div>
  );
};
