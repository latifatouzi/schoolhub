import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

type Kind = 'success' | 'error' | 'info';
interface ToastItem { id: number; kind: Kind; message: string }

let items: ToastItem[] = [];
let counter = 0;
const listeners = new Set<(t: ToastItem[]) => void>();
const emit = () => listeners.forEach((l) => l(items));

function push(kind: Kind, message: string) {
  const id = ++counter;
  items = [...items, { id, kind, message }];
  emit();
  setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 4500);
}
function dismiss(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

/** Notifications utilisables partout (composants ou services) : toast.success('…'), toast.error('…'). */
export const toast = {
  success: (m: string) => push('success', m),
  error: (m: string) => push('error', m),
  info: (m: string) => push('info', m)
};

const STYLE: Record<Kind, { box: string; Icon: typeof Info }> = {
  success: { box: 'bg-emerald-50 border-emerald-200 text-emerald-900', Icon: CheckCircle2 },
  error: { box: 'bg-rose-50 border-rose-200 text-rose-900', Icon: AlertCircle },
  info: { box: 'bg-blue-50 border-blue-200 text-blue-900', Icon: Info }
};

export const ToastViewport: React.FC = () => {
  const [list, setList] = useState<ToastItem[]>(items);
  useEffect(() => { listeners.add(setList); return () => { listeners.delete(setList); }; }, []);
  return (
    <div className="no-print fixed top-4 right-4 z-[100] flex flex-col gap-2 w-[min(92vw,380px)]" role="status" aria-live="polite">
      {list.map((t) => {
        const { box, Icon } = STYLE[t.kind];
        return (
          <div key={t.id} className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 shadow-lg text-sm ${box}`}>
            <Icon className="w-4 h-4 mt-0.5 shrink-0" />
            <p className="flex-1 leading-snug whitespace-pre-line">{t.message}</p>
            <button onClick={() => dismiss(t.id)} aria-label="Fermer" className="opacity-60 hover:opacity-100"><X className="w-4 h-4" /></button>
          </div>
        );
      })}
    </div>
  );
};
