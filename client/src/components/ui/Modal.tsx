import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface Props { title: string; onClose: () => void; children: React.ReactNode; maxWidth?: string; tone?: string }

export const Modal: React.FC<Props> = ({ title, onClose, children, maxWidth = 'max-w-lg', tone = 'bg-slate-900' }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className={`bg-white w-full ${maxWidth} rounded-2xl shadow-xl overflow-hidden max-h-[92vh] flex flex-col`}>
        <div className={`${tone} text-white px-6 py-4 flex justify-between items-center`}>
          <h3 className="font-bold text-sm">{title}</h3>
          <button onClick={onClose} aria-label="Fermer" className="opacity-70 hover:opacity-100"><X className="w-4 h-4" /></button>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  );
};
