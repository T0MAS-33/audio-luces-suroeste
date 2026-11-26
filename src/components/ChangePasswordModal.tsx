import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, X } from 'lucide-react';
import { Usuario } from '../types';

interface ChangePasswordModalProps {
  usuarioActual: Usuario;
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onClose: () => void;
  onSuccess: (mensaje: string) => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  usuarioActual,
  authFetch,
  onClose,
  onSuccess,
}) => {
  const esAdmin = usuarioActual.rol === 'ADMIN';
  const [targetUsername, setTargetUsername] = useState<string>(usuarioActual.username);
  const [passwordActual, setPasswordActual] = useState('');
  const [nuevaPassword, setNuevaPassword] = useState('');
  const [confirmarPassword, setConfirmarPassword] = useState('');
  const [verClaves, setVerClaves] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!passwordActual) {
      setError('Ingresa tu contraseña actual para confirmar.');
      return;
    }
    if (nuevaPassword.length < 6) {
      setError('La nueva contraseña debe tener mínimo 6 caracteres.');
      return;
    }
    if (nuevaPassword !== confirmarPassword) {
      setError('La nueva contraseña y la confirmación no coinciden.');
      return;
    }

    setGuardando(true);
    try {
      const res = await authFetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passwordActual,
          nuevaPassword,
          targetUsername: esAdmin ? targetUsername : usuarioActual.username,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'No se pudo actualizar la contraseña.');
      } else {
        onSuccess(data.mensaje || 'Contraseña actualizada con éxito.');
        onClose();
      }
    } catch {
      setError('Error de conexión con el servidor.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-sky-950/65 backdrop-blur-xs p-4 cursor-pointer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-sky-200 overflow-hidden cursor-default"
      >
        <div className="bg-sky-950 text-white px-6 py-4 flex items-center justify-between border-b-2 border-sky-500">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/20 text-sky-300 flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-base">Cambiar Contraseña</h3>
              <p className="text-xs text-sky-200">Control de acceso al sistema</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-sky-900 text-sky-300 hover:text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
              {error}
            </div>
          )}

          {esAdmin && (
            <div>
              <label className="block text-xs font-bold text-slate-600 mb-1">
                Usuario a modificar
              </label>
              <select
                value={targetUsername}
                onChange={(e) => setTargetUsername(e.target.value)}
                className="w-full px-3 py-2.5 text-sm font-bold rounded-xl border border-slate-300 bg-sky-50/50 focus:outline-none focus:ring-2 focus:ring-sky-600 cursor-pointer"
              >
                <option value="admin">Administrador (usuario: admin)</option>
                <option value="cajero">Cajero Mostrador (usuario: cajero)</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Tu Contraseña Actual ({usuarioActual.username}) *
            </label>
            <input
              type={verClaves ? 'text' : 'password'}
              required
              autoFocus
              value={passwordActual}
              onChange={(e) => setPasswordActual(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Nueva Contraseña (mínimo 6 caracteres) *
            </label>
            <input
              type={verClaves ? 'text' : 'password'}
              required
              minLength={6}
              value={nuevaPassword}
              onChange={(e) => setNuevaPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Confirmar Nueva Contraseña *
            </label>
            <input
              type={verClaves ? 'text' : 'password'}
              required
              minLength={6}
              value={confirmarPassword}
              onChange={(e) => setConfirmarPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <button
            type="button"
            onClick={() => setVerClaves(!verClaves)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            {verClaves ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {verClaves ? 'Ocultar contraseñas' : 'Mostrar contraseñas'}
          </button>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={guardando}
              className="flex items-center gap-1.5 px-5 py-2.5 bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold shadow-md transition cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              {guardando ? 'Guardando...' : 'Actualizar Contraseña'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
