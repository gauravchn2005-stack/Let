import { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Cloud, Eye, EyeOff, Loader2, Lock, ShieldCheck, X } from 'lucide-react';
import { auth, googleProvider } from '../firebase';
import type { BillingStatus } from '../types';

export type AuthMode = 'login' | 'signup';

interface AuthModalProps {
  open: boolean;
  initialMode?: AuthMode;
  onClose: () => void;
  onAuthenticated: (billing: BillingStatus) => void;
}

const CLIENT_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

async function safeReadJson<T>(res: Response): Promise<Partial<T>> {
  try {
    return (await res.json()) as Partial<T>;
  } catch {
    return {};
  }
}

export function AuthModal({
  open,
  initialMode = 'login',
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [missingAccount, setMissingAccount] = useState(false);

  async function handleGoogleSignIn() {
    setGoogleSubmitting(true);
    setError('');
    setMissingAccount(false);
    try {
      await signInWithPopup(auth, googleProvider);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.includes('popup-closed-by-user') || msg.includes('cancelled-popup-request')) {
        // User dismissed popup — no harsh error needed
      } else {
        setError('Could not complete Google sign-in. Please allow popups and try again.');
      }
    } finally {
      setGoogleSubmitting(false);
    }
  }

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError('');
      setMissingAccount(false);
      setPassword('');
      setConfirmPassword('');
      setShowPassword(false);
    }
  }, [open, initialMode]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!CLIENT_EMAIL_PATTERN.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (mode === 'signup') {
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    setError('');
    setMissingAccount(false);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const body =
        mode === 'signup'
          ? { email: cleanEmail, password, name: name.trim() || undefined }
          : { email: cleanEmail, password };

      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'fetch',
        },
        body: JSON.stringify(body),
      });
      const data = await safeReadJson<{
        loggedIn?: boolean;
        billing?: BillingStatus;
        code?: string;
        error?: string;
      }>(res);

      if (!res.ok || !data.billing) {
        if (res.status === 409 && data.code === 'ACCOUNT_EXISTS') {
          setMode('login');
          setMissingAccount(false);
        } else if (data.code === 'ACCOUNT_NOT_FOUND') {
          setMissingAccount(true);
        } else {
          setMissingAccount(false);
        }
        setError(data.error || 'Could not complete request. Please try again.');
        return;
      }

      onAuthenticated(data.billing);
      onClose();
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[var(--ink)]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-heading"
      onClick={onClose}
    >
      <div
        className="relative my-auto w-full max-w-md rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 shadow-xl sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-start justify-between gap-4 border-b border-[var(--line)] pb-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--gold)]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Plan protected under your email
            </p>
            <h2
              id="auth-modal-heading"
              className="mt-1 text-2xl font-semibold tracking-tight text-[var(--ink)]"
            >
              {mode === 'login' ? 'Log in to your account' : 'Create your account'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account window"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] transition-colors hover:border-[var(--gold)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Google Cloud Sync Sign-In */}
        <button
          type="button"
          onClick={() => void handleGoogleSignIn()}
          disabled={googleSubmitting || submitting}
          className="mb-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] transition-colors hover:border-[var(--acc)] disabled:opacity-60"
        >
          {googleSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin text-[var(--acc)]" aria-hidden="true" />
          ) : (
            <Cloud className="h-4 w-4 text-[var(--acc)]" aria-hidden="true" />
          )}
          {googleSubmitting ? 'Connecting Google...' : 'Continue with Google (Cloud Sync)'}
        </button>

        <div className="mb-4 flex items-center gap-3 text-[11px] font-medium text-[var(--ink-muted)]">
          <span className="h-px flex-1 bg-[var(--line)]" />
          <span>or use email &amp; password</span>
          <span className="h-px flex-1 bg-[var(--line)]" />
        </div>

        <div
          className="mb-5 grid grid-cols-2 rounded-xl bg-[var(--card-subtle)] p-1"
          role="tablist"
          aria-label="Account mode"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login');
              setError('');
              setMissingAccount(false);
            }}
            className={`min-h-9 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
              mode === 'login'
                ? 'bg-[var(--card)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            onClick={() => {
              setMode('signup');
              setError('');
              setMissingAccount(false);
            }}
            className={`min-h-9 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
              mode === 'signup'
                ? 'bg-[var(--card)] text-[var(--ink)] shadow-sm'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
            }`}
          >
            Create account
          </button>
        </div>

        <p className="mb-4 text-xs leading-relaxed text-[var(--ink-muted)]">
          {mode === 'login'
            ? 'Log in with your registered email and password to restore your saved plan immediately.'
            : 'Register with your email and a password so your plan stays safely saved on your email — even after you log out.'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          {mode === 'signup' && (
            <div>
              <label
                htmlFor="auth-name"
                className="mb-1 block text-xs font-semibold text-[var(--ink)]"
              >
                Name (optional)
              </label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your full name"
                className="min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--gold)] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-email"
              className="mb-1 block text-xs font-semibold text-[var(--ink)]"
            >
              Email address
            </label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (error) setError('');
                if (missingAccount) setMissingAccount(false);
              }}
              placeholder="you@example.com"
              className="min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--gold)] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1 block text-xs font-semibold text-[var(--ink)]"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="auth-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
                className="min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 py-2 pr-10 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--gold)] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {mode === 'signup' && (
            <div>
              <label
                htmlFor="auth-confirm-password"
                className="mb-1 block text-xs font-semibold text-[var(--ink)]"
              >
                Confirm password
              </label>
              <input
                id="auth-confirm-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Re-enter your password"
                className="min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] px-3.5 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--gold)] focus:outline-none"
              />
            </div>
          )}

          {password.length > 0 && password !== password.trim() && (
            <p className="text-[11px] text-[var(--gold)]">
              Heads up: your password starts or ends with a space.
            </p>
          )}

          {error && (
            <div
              role="alert"
              className="space-y-2 rounded-xl border border-[var(--no-border)] bg-[var(--no)] px-3.5 py-2.5 text-xs font-medium text-[var(--no-ink)]"
            >
              <p>{error}</p>
              {missingAccount && mode === 'login' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError('');
                    setMissingAccount(false);
                    setConfirmPassword('');
                  }}
                  className="inline-flex min-h-8 items-center rounded-lg border border-[var(--no-border)] bg-[var(--card)] px-3 py-1 text-xs font-semibold text-[var(--ink)] transition-colors hover:border-[var(--gold)]"
                >
                  Create account with this email
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--acc)] px-4 py-2.5 text-sm font-semibold text-[var(--on)] transition-colors hover:bg-[var(--acc-hover)] disabled:opacity-60"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            {submitting
              ? mode === 'signup'
                ? 'Creating account…'
                : 'Logging in…'
              : mode === 'signup'
                ? 'Create account & save plan'
                : 'Log in'}
          </button>
        </form>
      </div>
    </div>
  );
}
