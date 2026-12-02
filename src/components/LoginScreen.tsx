import React, { useEffect, useState } from 'react';
import { Lock, User, Eye, EyeOff, AlertTriangle, Zap } from 'lucide-react';
import { Usuario } from '../types';

export const DEMO_TOKEN_KEY = 'electro_demo_token';
export const DEMO_USER_KEY = 'electro_demo_user';

export function obtenerTokenSesion(): string | null {
  try {
    return sessionStorage.getItem(DEMO_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function limpiarSesionActiva(): void {
  try {
    sessionStorage.removeItem(DEMO_TOKEN_KEY);
    sessionStorage.removeItem(DEMO_USER_KEY);
  } catch {}
  try {
    localStorage.removeItem(DEMO_TOKEN_KEY);
    localStorage.removeItem(DEMO_USER_KEY);
  } catch {}
}

export function guardarSesionActiva(usuario: Usuario, token: string): void {
  try {
    localStorage.removeItem(DEMO_TOKEN_KEY);
    localStorage.removeItem(DEMO_USER_KEY);
  } catch {}
  try {
    sessionStorage.setItem(DEMO_TOKEN_KEY, token);
    sessionStorage.setItem(DEMO_USER_KEY, JSON.stringify(usuario));
  } catch {}
}

export function restaurarSesionSoloEnRecarga(): Usuario | null {
  // Limpiar siempre cualquier sesión antigua que haya quedado en localStorage
  try {
    localStorage.removeItem(DEMO_TOKEN_KEY);
    localStorage.removeItem(DEMO_USER_KEY);
  } catch {}

  try {
    const token = sessionStorage.getItem(DEMO_TOKEN_KEY);
    const saved = sessionStorage.getItem(DEMO_USER_KEY);
    if (!token || !saved) return null;

    // Si el navegador restauró una pestaña tras cerrarse por completo (navType !== 'reload'),
    // destruimos la sesión y revocamos el token en el servidor para exigir credenciales de nuevo.
    const navEntries =
      typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function'
        ? (performance.getEntriesByType('navigation') as PerformanceNavigationTiming[])
        : [];
    const navType = navEntries[0]?.type;

    if (navType && navType !== 'reload') {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
      limpiarSesionActiva();
      return null;
    }

    return JSON.parse(saved) as Usuario;
  } catch {
    limpiarSesionActiva();
    return null;
  }
}

interface LoginScreenProps {
  onLoginSuccess: (usuario: Usuario, token: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [errorMensaje, setErrorMensaje] = useState<string | null>(null);
  const [nombreAlmacen, setNombreAlmacen] = useState('AUDIO LUCES SUR-OESTE');

  useEffect(() => {
    fetch('/api/public-brand')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.nombreComercial) {
          setNombreAlmacen(d.nombreComercial);
          document.title = `${d.nombreComercial} — POS e Inventario`;
        }
      })
      .catch(() => {});
  }, []);

  const iniciarSesionConDatos = async (userVal: string, passVal: string) => {
    setErrorMensaje(null);
    if (!userVal.trim() || !passVal) {
      setErrorMensaje('Ingresa tu usuario y contraseña.');
      return;
    }

    setCargando(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: userVal.trim(),
          password: passVal,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setErrorMensaje(data.error || 'Error al iniciar sesión.');
      } else {
        guardarSesionActiva(data.usuario, data.token);
        onLoginSuccess(data.usuario, data.token);
      }
    } catch {
      setErrorMensaje('No se pudo conectar con el servidor. Verifica tu conexión.');
    } finally {
      setCargando(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await iniciarSesionConDatos(username, password);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-sky-950 via-slate-900 to-cyan-950 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-sky-200/60 overflow-hidden">
        {/* Cabecera Azul Tablero Eléctrico */}
        <div className="bg-sky-950 px-6 py-7 text-center text-white border-b-4 border-orange-500">
          <div className="w-28 h-28 mx-auto rounded-2xl bg-[#191e26] shadow-xl border-2 border-sky-400/80 overflow-hidden flex items-center justify-center mb-3.5">
            <img
              src="/logo-andes.png"
              alt={nombreAlmacen}
              className="w-full h-full object-cover"
            />
          </div>

          <h1 className="text-xl font-extrabold tracking-tight text-white">
            {nombreAlmacen}
          </h1>
          <p className="text-xs text-sky-300 font-semibold mt-1">
            Punto de venta, inventario, cotizaciones y caja diaria
          </p>
        </div>

        {/* Formulario */}
        <div className="p-6 sm:p-8 space-y-5">
          {errorMensaje && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2.5 font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1">{errorMensaje}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Usuario</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-sky-600">
                  <User className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  autoFocus
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ingresa tu usuario"
                  className="w-full pl-10 pr-4 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600 bg-white"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-700">Contraseña</label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-sky-600">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  type={mostrarPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 text-sm font-semibold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600 bg-white"
                  required
                />
                <button
                  type="button"
                  onClick={() => setMostrarPassword(!mostrarPassword)}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {mostrarPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={cargando}
              className="w-full py-3.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 active:scale-[0.99] text-white font-extrabold text-sm shadow-md transition cursor-pointer flex items-center justify-center gap-2 mt-2"
            >
              <Zap className="w-4 h-4 text-orange-300" />
              <span>{cargando ? 'Validando acceso...' : 'Entrar al Punto de Venta'}</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
