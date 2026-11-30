import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function paginate<T>(items: T[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(page, pages);
  return { rows: items.slice((current - 1) * size, current * size), pages, current };
}

export const Pagination: React.FC<{ page: number; pages: number; total: number; onChange: (p: number) => void }> = ({ page, pages, total, onChange }) => (
  <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 text-xs text-slate-500">
    <span>{total} résultat{total > 1 ? 's' : ''}</span>
    <div className="flex items-center gap-2">
      <button disabled={page <= 1} onClick={() => onChange(page - 1)} aria-label="Page précédente"
        className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"><ChevronLeft className="w-4 h-4" /></button>
      <span className="font-semibold text-slate-700">Page {page} / {pages}</span>
      <button disabled={page >= pages} onClick={() => onChange(page + 1)} aria-label="Page suivante"
        className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50"><ChevronRight className="w-4 h-4" /></button>
    </div>
  </div>
);
