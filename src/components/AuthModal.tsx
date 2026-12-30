import { useEffect, useState, type FormEvent } from 'react';
import { Cloud, CloudOff, Eye, EyeOff, Loader2, LogOut, X } from 'lucide-react';
import type { User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

interface AuthModalProps {
  open: boolean;
  user: User | null;
  onClose: () => void;
  onSignOut: () => Promise<void>;
}

export function AuthModal({ open, user, onClose, onSignOut }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'ok'; text: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setLoading(true);
    setFeedback(null);

    try {
      if (mode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          setFeedback({ type: 'error', text: error.message });
        } else {
          setFeedback({ type: 'ok', text: '¡Sesión iniciada! Sincronizando colección...' });
          setTimeout(onClose, 700);
        }
      } else {
        const { error } = await supabase.auth.signUp({ email, password });
        if (error) {
          setFeedback({ type: 'error', text: error.message });
        } else {
          setFeedback({
            type: 'ok',
            text: 'Cuenta creada. Revisá tu email si Supabase pide confirmación, o iniciá sesión.',
          });
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-slate-800 bg-slate-900 p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {isSupabaseConfigured ? (
              <Cloud className="h-5 w-5 text-emerald-400" />
            ) : (
              <CloudOff className="h-5 w-5 text-amber-400" />
            )}
            <h3 className="text-lg font-black text-white">Sincronización en la nube</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div className="mt-4 space-y-3 text-sm text-slate-300">
            <p className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3.5 text-amber-200">
              Estás usando <strong>Modo Local</strong> (todo se guarda en este dispositivo). Para
              sincronizar gratis entre Android y Web con Supabase:
            </p>
            <ol className="list-decimal space-y-1.5 pl-5 text-xs text-slate-300">
              <li>
                Creá un proyecto gratis en <strong>supabase.com</strong>.
              </li>
              <li>
                Ejecutá <code className="rounded bg-slate-800 px-1 py-0.5">supabase/schema.sql</code>{' '}
                en el SQL Editor.
              </li>
              <li>
                Copiá <code className="rounded bg-slate-800 px-1 py-0.5">.env.example</code> a{' '}
                <code className="rounded bg-slate-800 px-1 py-0.5">.env</code> con tu{' '}
                <code className="rounded bg-slate-800 px-1 py-0.5">VITE_SUPABASE_URL</code> y{' '}
                <code className="rounded bg-slate-800 px-1 py-0.5">VITE_SUPABASE_ANON_KEY</code>.
              </li>
            </ol>
          </div>
        ) : user ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <p className="text-xs font-semibold text-emerald-300 uppercase">Conectado como</p>
              <p className="mt-1 text-sm font-bold text-white">{user.email}</p>
              <p className="mt-1 text-xs text-slate-300">
                Tu colección se sincroniza automáticamente con Supabase en Web y Android.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await onSignOut();
                onClose();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm font-bold text-red-300 hover:bg-red-500/20"
            >
              <LogOut className="h-4 w-4" />
              Cerrar sesión
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-2 rounded-xl bg-slate-950 p-1">
              <button
                type="button"
                onClick={() => setMode('login')}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  mode === 'login' ? 'bg-amber-400 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => setMode('register')}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  mode === 'register'
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Crear cuenta
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-400">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="pirata@grandline.com"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-400">Contraseña</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pr-10 pl-3 text-sm text-white outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:text-white"
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                  title={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {feedback && (
              <p
                className={`rounded-xl px-3 py-2 text-xs font-medium ${
                  feedback.type === 'error'
                    ? 'bg-red-500/15 text-red-300'
                    : 'bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {feedback.text}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 transition hover:bg-amber-300 disabled:opacity-60"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {mode === 'login' ? 'Entrar y sincronizar' : 'Crear cuenta gratis'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
