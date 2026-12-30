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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-3xl border border-[var(--border-soft)] bg-[var(--bg-surface)] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {isSupabaseConfigured ? (
              <Cloud className="h-5 w-5 text-[var(--accent)]" />
            ) : (
              <CloudOff className="h-5 w-5 text-[var(--accent-warm)]" />
            )}
            <h3 className="text-lg font-black text-[var(--text-primary)]">Sincronización en la nube</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div className="mt-4 space-y-3 text-sm text-[var(--text-secondary)]">
            <p className="rounded-2xl border border-[var(--accent-warm)]/30 bg-[var(--accent-warm-soft)] p-3.5 text-[var(--text-primary)]">
              Estás usando <strong>Modo Local</strong> (todo se guarda en este dispositivo).
            </p>
          </div>
        ) : user ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] p-4">
              <p className="text-xs font-semibold text-[var(--accent)] uppercase">Conectado como</p>
              <p className="mt-1 text-sm font-bold text-[var(--text-primary)]">{user.email}</p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Tu colección se sincroniza automáticamente con la nube en Web y Android.
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await onSignOut();
                onClose();
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2.5 text-sm font-bold text-red-500 hover:bg-red-500/15"
            >
              <LogOut className="h-4 w-4" />
              Cerrar sesión
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            <div className="grid grid-cols-2 rounded-xl bg-[var(--bg-subtle)] p-1">
              <button
                type="button"
                onClick={() => setMode('login')}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  mode === 'login'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => setMode('register')}
                className={`rounded-lg py-1.5 text-xs font-bold transition ${
                  mode === 'register'
                    ? 'bg-[var(--accent)] text-[var(--accent-fg)] shadow-xs'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                }`}
              >
                Crear cuenta
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="coleccionista@ohara.com"
                className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[var(--text-muted)]">Contraseña</label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full rounded-xl border border-[var(--border-soft)] bg-[var(--bg-subtle)] py-2 pr-10 pl-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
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
                    ? 'bg-red-500/15 text-red-500'
                    : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                }`}
              >
                {feedback.text}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-black text-[var(--accent-fg)] transition hover:opacity-90 disabled:opacity-60"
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
