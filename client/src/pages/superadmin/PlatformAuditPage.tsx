import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { platformService, PlatformAuditLog } from '../../services/platform.service';
import { errorMessage } from '../../services/api';
import { toast } from '../../components/ui/Toast';
import { Pagination, paginate } from '../../components/ui/Pagination';

export const PlatformAuditPage: React.FC = () => {
  const [logs, setLogs] = useState<PlatformAuditLog[] | null>(null);
  const [page, setPage] = useState(1);
  useEffect(() => { platformService.audit().then(setLogs).catch((e) => toast.error(errorMessage(e))); }, []);
  if (!logs) return <div className="flex justify-center py-20 text-slate-400"><Loader2 className="w-5 h-5 animate-spin" /></div>;
  const { rows, pages, current } = paginate(logs, page, 15);
  return (
    <div className="space-y-5">
      <div><h1 className="text-xl font-extrabold text-slate-900">Journal de la plateforme</h1><p className="text-sm text-slate-500">Actions du Super Admin (approbations, activations, réinitialisations…).</p></div>
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto"><table className="w-full text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="text-left px-4 py-3">Date</th><th className="text-left px-4 py-3">Auteur</th><th className="text-left px-4 py-3">Action</th><th className="text-left px-4 py-3">Détails</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{rows.map((l) => (
            <tr key={l.id}><td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">{new Date(l.timestamp).toLocaleString('fr-FR')}</td>
              <td className="px-4 py-3 text-slate-700">{l.userName}</td><td className="px-4 py-3"><span className="text-[11px] font-mono font-semibold text-blue-700">{l.action} · {l.entity}</span></td>
              <td className="px-4 py-3 text-slate-600">{l.details}</td></tr>))}
            {rows.length === 0 && <tr><td colSpan={4} className="py-12 text-center text-slate-400">Aucun événement.</td></tr>}</tbody></table></div>
        <Pagination page={current} pages={pages} total={logs.length} onChange={setPage} />
      </div>
    </div>
  );
};
