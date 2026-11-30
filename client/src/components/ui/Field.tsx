import React from 'react';

interface FieldProps extends React.InputHTMLAttributes<HTMLInputElement> { label: string; error?: string; hint?: string }

export const inputClass = (error?: string) =>
  `w-full px-3 py-2.5 text-sm border rounded-xl bg-white focus:outline-hidden focus:ring-2 transition ${
    error ? 'border-rose-400 focus:ring-rose-200' : 'border-slate-200 focus:ring-blue-200 focus:border-blue-400'}`;

export const Field: React.FC<FieldProps> = ({ label, error, hint, id, ...rest }) => {
  const fid = id || `f-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div>
      <label htmlFor={fid} className="block text-xs font-bold text-slate-700 mb-1">{label}{rest.required ? ' *' : ''}</label>
      <input id={fid} aria-invalid={!!error} className={inputClass(error)} {...rest} />
      {hint && !error && <p className="text-[11px] text-slate-400 mt-1">{hint}</p>}
      {error && <p className="text-[11px] text-rose-600 mt-1" role="alert">{error}</p>}
    </div>
  );
};
