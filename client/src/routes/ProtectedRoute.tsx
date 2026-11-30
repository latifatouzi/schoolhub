import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

/** Redirige vers /login si non connecté, et vers l'espace adapté si le rôle n'est pas autorisé. */
export const ProtectedRoute: React.FC<{ superAdmin?: boolean }> = ({ superAdmin = false }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-slate-500 gap-2 text-sm"><Loader2 className="w-5 h-5 animate-spin" /> Chargement…</div>;
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  const isSuper = user.role === 'SUPER_ADMIN';
  if (superAdmin && !isSuper) return <Navigate to="/app/dashboard" replace />;
  if (!superAdmin && isSuper) return <Navigate to="/admin" replace />;
  return <Outlet />;
};
