import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Crown,
  History,
  KeyRound,
  LogIn,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { User as FirebaseUser } from 'firebase/auth';
import type {
  AccountHistoryResponse,
  BillingStatus,
  LoginHistoryEventType,
} from '../types';
import type { CloudLoginEventRecord } from '../utils/cloudSync';
import { resilientFetch, safeJson } from '../utils/apiClient';

interface AccountHistoryModalProps {
  open: boolean;
  billing: BillingStatus;
  cloudUser?: FirebaseUser | null;
  cloudLoginEvents?: CloudLoginEventRecord[];
  onClose: () => void;
  onOpenPlans: () => void;
  onLogout: () => Promise<void> | void;
  onBillingUpdate?: (billing: BillingStatus) => void;
}

function formatDateTime(ts: number): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toLocaleString();
  }
}

function formatPlanLabel(plan: string | null | undefined): string {
  if (!plan) return 'Free Plan';
  if (plan === 'lifetime') return 'Lifetime Pro';
  if (plan === 'annual') return 'Annual Pro';
  if (plan === 'monthly') return 'Monthly Pro';
  if (plan === 'pass') return '30-Day Exam Pass';
  return plan;
}

function eventMeta(event: LoginHistoryEventType): {
  label: string;
  Icon: typeof LogIn;
  tone: string;
} {
  switch (event) {
    case 'signup':
      return {
        label: 'Account created',
        Icon: Sparkles,
        tone: 'bg-[var(--ok)] text-[var(--ok-ink)]',
      };
    case 'login':
      return {
        label: 'Signed in',
        Icon: LogIn,
        tone: 'bg-[var(--card-subtle)] text-[var(--acc)]',
      };
    case 'logout':
      return {
        label: 'Signed out',
        Icon: LogOut,
        tone: 'bg-[var(--card-subtle)] text-[var(--ink-muted)]',
      };
    case 'code_redeemed':
      return {
        label: 'Lifetime unlocked',
        Icon: KeyRound,
        tone: 'bg-[var(--gold-soft)] text-[var(--gold)]',
      };
    case 'plan_activated':
      return {
        label: 'Plan activated',
        Icon: Crown,
        tone: 'bg-[var(--ok)] text-[var(--ok-ink)]',
      };
    default:
      return {
        label: 'Activity',
        Icon: Clock,
        tone: 'bg-[var(--card-subtle)] text-[var(--ink-muted)]',
      };
  }
}

export function AccountHistoryModal({
  open,
  billing,
  cloudUser = null,
  cloudLoginEvents = [],
  onClose,
  onOpenPlans,
  onLogout,
  onBillingUpdate,
}: AccountHistoryModalProps) {
  const [data, setData] = useState<AccountHistoryResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await resilientFetch('/api/account/history', {
        timeoutMs: 12000,
        retries: 1,
      });
      const json = await safeJson<AccountHistoryResponse & { error?: string }>(res);
      if (!res.ok) {
        setError(json.error || 'Could not load your account history right now.');
        return;
      }
      if (json.user && json.billing) {
        setData(json as AccountHistoryResponse);
        onBillingUpdate?.(json.billing);
      }
    } catch {
      setError('Connection hiccup while loading your history. Please retry.');
    } finally {
      setLoading(false);
    }
  }, [onBillingUpdate]);

  useEffect(() => {
    if (!open) return;
    if (billing.loggedIn) {
      void loadHistory();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, billing.loggedIn, loadHistory, onClose]);

  if (!open) return null;

  const isAdFree = Boolean(
    data?.billing.adFree ?? billing.adFree ?? billing.subscribed ?? billing.isLifetime,
  );
  const activePlan = data?.billing.plan ?? billing.plan;

  const handleLogoutClick = async () => {
    setLoggingOut(true);
    try {
      await onLogout();
      onClose();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[var(--ink)]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="account-history-heading"
      onClick={onClose}
    >
      <div
        className="relative my-auto w-full max-w-2xl rounded-2xl border border-[var(--line)] bg-[var(--card)] p-5 shadow-xl sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--line)] pb-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--acc)] text-[var(--on)]">
              <User className="h-5 w-5" />
            </span>
            <div>
              <h2
                id="account-history-heading"
                className="font-display text-xl font-bold text-[var(--ink)] sm:text-2xl"
              >
                {cloudUser?.displayName || data?.user.name || billing.registeredName || 'Your Account'}
              </h2>
              <p className="text-xs font-medium text-[var(--ink-muted)] sm:text-sm">
                {cloudUser?.email || data?.user.email || billing.registeredEmail || 'Signed-in student profile'}
                {cloudUser ? ' · Firebase Cloud Sync' : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close account history"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--card)] text-[var(--ink)] hover:border-[var(--acc)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Saved Plan Summary */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--line)] bg-[var(--card-subtle)] p-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
              Saved Plan
            </p>
            <p className="mt-0.5 flex items-center gap-2 text-base font-bold text-[var(--ink)]">
              {formatPlanLabel(activePlan)}
              {isAdFree && (
                <span className="inline-flex items-center gap-1 rounded-md border border-[var(--ok-border)] bg-[var(--ok)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ok-ink)]">
                  <ShieldCheck className="h-3 w-3" />
                  100% Ad-Free
                </span>
              )}
            </p>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              {billing.isLifetime || activePlan === 'lifetime'
                ? 'Permanent access saved to your email.'
                : data?.billing.activeUntil || billing.activeUntil
                  ? `Active until ${formatDateTime((data?.billing.activeUntil || billing.activeUntil)!)}`
                  : `${billing.trialDaysLeft} day${billing.trialDaysLeft === 1 ? '' : 's'} left in free trial`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPlans();
              }}
              className="rounded-xl bg-[var(--acc)] px-3.5 py-2 text-xs font-semibold text-[var(--on)] transition hover:bg-[var(--acc-hover)]"
            >
              Manage plan
            </button>
            <button
              type="button"
              onClick={handleLogoutClick}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--card)] px-3 py-2 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--no-border)] hover:text-[var(--no-ink)] disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" />
              {loggingOut ? 'Signing out...' : 'Log out'}
            </button>
          </div>
        </div>

        {/* Status / Refresh */}
        <div className="mt-5 flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-[var(--ink)]">
            <History className="h-4 w-4 text-[var(--acc)]" />
            Saved History
          </h3>
          <button
            type="button"
            onClick={() => void loadHistory()}
            disabled={loading}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-muted)] transition hover:text-[var(--ink)] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-[var(--no-border)] bg-[var(--no)] px-3.5 py-2.5 text-xs font-medium text-[var(--no-ink)]">
            {error}
          </div>
        )}

        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {/* Login Activity */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/50 p-3.5">
            <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-[var(--ink-muted)]">
              Login & Account Activity
            </p>
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {loading && !data && cloudLoginEvents.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--ink-muted)]">
                  Loading saved activity...
                </p>
              ) : (data?.loginHistory ?? []).length === 0 && cloudLoginEvents.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--ink-muted)]">
                  New sign-ins and account events will appear here automatically.
                </p>
              ) : (
                [
                  ...cloudLoginEvents.map((ev) => ({
                    id: `cloud-${ev.id}`,
                    event: (ev.event === 'google_logout' ? 'logout' : 'login') as LoginHistoryEventType,
                    device: ev.device,
                    timestamp: ev.timestamp,
                    note: 'Google Cloud Sync',
                  })),
                  ...(data?.loginHistory ?? []),
                ]
                  .sort((a, b) => b.timestamp - a.timestamp)
                  .slice(0, 30)
                  .map((item) => {
                  const meta = eventMeta(item.event);
                  const Icon = meta.Icon;
                  return (
                    <div
                      key={item.id}
                      className="flex items-start gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--card)] p-2.5"
                    >
                      <span
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${meta.tone}`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[var(--ink)]">
                          {meta.label}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-[var(--ink-muted)]">
                          <Smartphone className="h-3 w-3 shrink-0" />
                          {item.device}
                        </p>
                        <p className="mt-0.5 text-[10px] text-[var(--ink-muted)]">
                          {formatDateTime(item.timestamp)}
                          {item.note ? ` · ${item.note}` : ''}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Plan History */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--bg)]/50 p-3.5">
            <p className="mb-2.5 text-xs font-bold uppercase tracking-wide text-[var(--ink-muted)]">
              Saved Plan History
            </p>
            <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {loading && !data ? (
                <p className="py-6 text-center text-xs text-[var(--ink-muted)]">
                  Loading plan records...
                </p>
              ) : (data?.planHistory ?? []).length === 0 ? (
                <div className="py-6 text-center">
                  <p className="text-xs text-[var(--ink-muted)]">
                    No paid plans recorded yet.
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                    When you upgrade or redeem a code, it stays saved permanently here.
                  </p>
                </div>
              ) : (
                data!.planHistory.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-lg border border-[var(--line)] bg-[var(--card)] p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-bold text-[var(--ink)]">
                        <CheckCircle2 className="h-3.5 w-3.5 text-[var(--good)]" />
                        {formatPlanLabel(p.plan)}
                      </span>
                      <span className="text-[10px] font-semibold uppercase text-[var(--gold)]">
                        {p.provider}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                      Activated: {formatDateTime(p.activatedAt)}
                    </p>
                    <p className="text-[10px] text-[var(--ink-muted)]">
                      {p.status === 'lifetime'
                        ? 'Lifetime access · 100% Ad-Free'
                        : p.activeUntil
                          ? `Valid until ${formatDateTime(p.activeUntil)}`
                          : p.note || 'Saved on account'}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
