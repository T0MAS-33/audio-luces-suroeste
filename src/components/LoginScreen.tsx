import React, { useEffect, useState } from 'react';
import { Lock, User, Eye, EyeOff, AlertTriangle, Zap, ShieldCheck } from 'lucide-react';
import { Usuario } from '../types';

export const DEMO_TOKEN_KEY = 'electro_demo_token';
export const DEMO_USER_KEY = 'electro_demo_user';

interface LoginScreenProps {
  onLoginSuccess: (usuario: Usuario, token: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mostrarPassword, setMostrarPassword] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [errorMensaje, setErrorMensaje] = useState<string | null>(null);
  const [nombreAlmacen, setNombreAlmacen] = useState('ElectroVolt Materiales Eléctricos');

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
        localStorage.setItem(DEMO_TOKEN_KEY, data.token);
        localStorage.setItem(DEMO_USER_KEY, JSON.stringify(data.usuario));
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
            Punto de venta, metraje de cable, inventario y caja diaria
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
                  placeholder="admin o cajero"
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

          {/* Accesos rápidos de demostración comercial */}
          <div className="pt-4 border-t border-slate-200 space-y-2">
            <p className="text-xs font-bold text-slate-500 text-center flex items-center justify-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-sky-600" />
              Acceso rápido para demostración en vivo
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={cargando}
                onClick={() => {
                  setUsername('admin');
                  setPassword('Electro2026*');
                  iniciarSesionConDatos('admin', 'Electro2026*');
                }}
                className="py-2 px-3 rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-900 border border-sky-200 text-xs font-bold transition cursor-pointer"
              >
                Entrar como Admin
              </button>
              <button
                type="button"
                disabled={cargando}
                onClick={() => {
                  setUsername('cajero');
                  setPassword('Cajero2026*');
                  iniciarSesionConDatos('cajero', 'Cajero2026*');
                }}
                className="py-2 px-3 rounded-xl bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold transition cursor-pointer"
              >
                Entrar como Cajero
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
