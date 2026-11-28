import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Delete, Fingerprint, Lock, ScanFace, ShieldCheck, Users } from 'lucide-react';
import { supabase, TEAM_ACCOUNTS } from '../lib/supabase';
import {
  getBiometricCapability,
  getLocalCredentialId,
  markSessionUnlockedThisVisit,
  unlockWithBiometrics,
  type BiometricCapability,
} from '../lib/biometrics';
import { APPLE_SPRING, APPLE_SPRING_SNAPPY } from './ui/AppleControls';
import type { ReverseLoginProfile } from '../types/referents';
import { ReferentAvatar } from './ui/ReferentAvatar';

const PIN_LENGTH = 6;

interface SelectableAccount {
  promoterId: string;
  email: string;
  displayName: string;
  initials: string;
  color: string;
  avatarUrl?: string | null;
  isReferent: boolean;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function LockScreen({
  onAuthenticated,
}: {
  onAuthenticated: (method: 'pin' | 'biometric', promoterId: string) => void;
}) {
  const [referentProfiles, setReferentProfiles] = useState<ReverseLoginProfile[]>([]);
  const [referentsLoaded, setReferentsLoaded] = useState(false);

  const [mode, setMode] = useState<'admin' | 'referent'>(() => {
    try {
      const saved = localStorage.getItem('lc_last_user') || '';
      if (saved.startsWith('ref:')) return 'referent';
    } catch {
      // ignore
    }
    return 'admin';
  });

  const [selectedId, setSelectedId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('lc_last_user');
      if (saved === 'ciccio' || saved === 'lollo' || (saved && saved.startsWith('ref:'))) {
        return saved;
      }
    } catch {
      // ignore
    }
    return 'lollo';
  });

  const [pin, setPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const [bioHint, setBioHint] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);
  const [capability, setCapability] = useState<BiometricCapability | null>(null);

  const autoTriedForRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    getBiometricCapability().then((cap) => {
      if (active) setCapability(cap);
    });
    supabase.rpc('list_reverse_login_profiles').then(({ data, error }) => {
      if (!active) return;
      if (!error && Array.isArray(data)) {
        const list = data as ReverseLoginProfile[];
        setReferentProfiles(list);
        // If user was on referent mode with a stale/deleted id, gracefully pick first or fallback to admin
        setSelectedId((prev) => {
          if (!prev.startsWith('ref:')) return prev;
          if (list.some((r) => r.promoter_id === prev)) return prev;
          if (list.length > 0) return list[0].promoter_id;
          setMode('admin');
          return 'lollo';
        });
      }
      setReferentsLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const allAccounts = useMemo<SelectableAccount[]>(() => {
    const admins: SelectableAccount[] = TEAM_ACCOUNTS.map((a) => ({
      promoterId: a.promoterId,
      email: a.email,
      displayName: a.displayName,
      initials: a.initials,
      color: a.color,
      isReferent: false,
    }));
    const refs: SelectableAccount[] = referentProfiles.map((r) => ({
      promoterId: r.promoter_id,
      email: r.email,
      displayName: r.display_name,
      initials: getInitials(r.display_name),
      color: r.color || '#34C759',
      avatarUrl: r.avatar_url || null,
      isReferent: true,
    }));
    return [...admins, ...refs];
  }, [referentProfiles]);

  const account = useMemo<SelectableAccount | null>(() => {
    const found = allAccounts.find((a) => a.promoterId === selectedId);
    if (found) return found;
    if (mode === 'referent') {
      return allAccounts.find((a) => a.isReferent) || null;
    }
    return allAccounts[0] || null;
  }, [allAccounts, selectedId, mode]);

  const activePromoterId = account?.promoterId || selectedId;
  const hasLocalPasskey = Boolean(account && getLocalCredentialId(activePromoterId));
  const showBioButton = Boolean(capability?.supported && account);
  const isFaceId = capability?.platform === 'ios';
  const BioIcon = isFaceId ? ScanFace : Fingerprint;

  const triggerBiometricUnlock = useCallback(
    async (promoterId: string, displayName: string, silentAuto: boolean) => {
      if (bioBusy || loading) return;
      setBioBusy(true);
      setErrorMsg(null);
      setBioHint(silentAuto ? null : `Verifica ${capability?.label || 'biometrica'} in corso…`);

      const res = await unlockWithBiometrics(promoterId, { silentAuto });
      setBioBusy(false);

      if (res.status === 'ok') {
        try {
          localStorage.setItem('lc_last_user', res.promoterId);
        } catch {
          // ignore
        }
        setBioHint(null);
        onAuthenticated('biometric', res.promoterId);
        return;
      }

      if (res.status === 'needs_gesture') {
        setBioHint(`Tocca ${capability?.label || 'Biometria'} per sbloccare subito`);
        return;
      }

      if (res.status === 'cancelled') {
        setBioHint(null);
        return;
      }

      if (res.status === 'not_enrolled') {
        setBioHint(null);
        if (!silentAuto) {
          setErrorMsg(
            `${capability?.label || 'Biometria'} non ancora attivo per ${displayName}: accedi con il PIN per attivarlo.`
          );
        }
        return;
      }

      setBioHint(null);
      if (!silentAuto) {
        setErrorMsg(res.message);
      }
    },
    [bioBusy, loading, capability?.label, onAuthenticated]
  );

  // Auto-prompt Face ID / Android Biometrics when already enrolled on this device
  useEffect(() => {
    if (!capability?.supported || !account) return;
    if (!hasLocalPasskey) return;
    if (autoTriedForRef.current === activePromoterId) return;
    autoTriedForRef.current = activePromoterId;

    const timer = window.setTimeout(() => {
      triggerBiometricUnlock(activePromoterId, account.displayName, true);
    }, 180);

    return () => window.clearTimeout(timer);
  }, [capability?.supported, account, hasLocalPasskey, activePromoterId, triggerBiometricUnlock]);

  const attemptPinLogin = useCallback(
    async (candidatePin: string) => {
      if (loading || !account) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const { error } = await supabase.auth.signInWithPassword({
          email: account.email,
          password: candidatePin,
        });
        if (error) {
          setShakeKey((k) => k + 1);
          setPin('');
          setErrorMsg('Codice non valido. Riprova.');
          setLoading(false);
          return;
        }
        try {
          localStorage.setItem('lc_last_user', account.promoterId);
        } catch {
          // ignore
        }
        markSessionUnlockedThisVisit(true);
        onAuthenticated('pin', account.promoterId);
      } catch {
        setShakeKey((k) => k + 1);
        setPin('');
        setErrorMsg('Connessione non riuscita. Verifica la rete.');
        setLoading(false);
      }
    },
    [account, loading, onAuthenticated]
  );

  const pushDigit = useCallback(
    (digit: string) => {
      if (loading || bioBusy || !account) return;
      setErrorMsg(null);
      setBioHint(null);
      setPin((prev) => {
        if (prev.length >= PIN_LENGTH) return prev;
        const next = prev + digit;
        if (next.length === PIN_LENGTH) {
          window.setTimeout(() => attemptPinLogin(next), 90);
        }
        return next;
      });
    },
    [loading, bioBusy, account, attemptPinLogin]
  );

  const popDigit = useCallback(() => {
    if (loading || bioBusy) return;
    setErrorMsg(null);
    setPin((prev) => prev.slice(0, -1));
  }, [loading, bioBusy]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'SELECT' || target.tagName === 'INPUT')) return;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        popDigit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pushDigit, popDigit]);

  const keypadRows = [
    ['1', '2', '3'],
    ['4', '5', '6'],
    ['7', '8', '9'],
  ];

  const switchToAdmin = () => {
    setMode('admin');
    if (selectedId.startsWith('ref:')) {
      setSelectedId('lollo');
    }
    setPin('');
    setErrorMsg(null);
    setBioHint(null);
  };

  const switchToReferent = () => {
    setMode('referent');
    if (!selectedId.startsWith('ref:') && referentProfiles.length > 0) {
      setSelectedId(referentProfiles[0].promoter_id);
    }
    setPin('');
    setErrorMsg(null);
    setBioHint(null);
  };

  return (
    <div
      className="min-h-dvh flex flex-col items-center justify-center px-5 py-6 select-none"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={APPLE_SPRING}
        className="w-full max-w-[360px] flex flex-col items-center"
      >
        {/* Minimal Brand Mark (clickable for Face ID when available) */}
        <button
          type="button"
          disabled={!showBioButton || bioBusy || loading || !account}
          onClick={() => account && triggerBiometricUnlock(account.promoterId, account.displayName, false)}
          aria-label={showBioButton ? `Sblocca con ${capability?.label}` : 'Accesso gestionale'}
          className="mb-4 flex h-14 w-14 items-center justify-center rounded-[16px] apple-press cursor-pointer disabled:cursor-default"
          style={{
            backgroundColor: hasLocalPasskey ? 'var(--accent-subtle)' : 'var(--bg-surface)',
            boxShadow: 'var(--shadow-card)',
            color: mode === 'referent' ? '#34C759' : 'var(--accent)',
          }}
        >
          {showBioButton && hasLocalPasskey ? (
            <BioIcon className="h-7 w-7" aria-hidden="true" />
          ) : mode === 'referent' ? (
            <img
              src={`${import.meta.env.BASE_URL}logos/reverse-s.png`}
              alt="Reverse"
              className="h-8 w-8 object-contain"
            />
          ) : (
            <Lock className="h-6 w-6" aria-hidden="true" />
          )}
        </button>

        <h1 className="text-[24px] font-bold tracking-tight text-center">
          {mode === 'referent' ? 'Reverse · Referenti' : 'Lollo & Ciccio'}
        </h1>
        <p className="mt-1 text-[14px] text-center" style={{ color: 'var(--ink-secondary)' }}>
          {hasLocalPasskey && showBioButton
            ? `Usa ${capability?.label} oppure inserisci il codice`
            : mode === 'referent'
              ? 'Seleziona il tuo nome e inserisci il PIN a 6 cifre'
              : 'Seleziona il profilo e inserisci il codice a 6 cifre'}
        </p>

        {/* Area Switcher (shown whenever at least 1 referent exists or already in referent mode) */}
        {(referentProfiles.length > 0 || mode === 'referent') && (
          <div
            className="mt-4 inline-flex items-center gap-1 rounded-full p-1"
            style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
          >
            <button
              type="button"
              onClick={switchToAdmin}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer apple-press transition-colors"
              style={{
                backgroundColor: mode === 'admin' ? 'var(--bg-surface)' : 'transparent',
                color: mode === 'admin' ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                boxShadow: mode === 'admin' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Team Admin
            </button>
            <button
              type="button"
              onClick={switchToReferent}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-semibold cursor-pointer apple-press transition-colors"
              style={{
                backgroundColor: mode === 'referent' ? 'var(--bg-surface)' : 'transparent',
                color: mode === 'referent' ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                boxShadow: mode === 'referent' ? 'var(--shadow-card)' : 'none',
              }}
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              Referenti Reverse
            </button>
          </div>
        )}

        {/* Profile Selector */}
        {mode === 'admin' ? (
          <div
            role="radiogroup"
            aria-label="Seleziona profilo"
            className="mt-4 grid w-full grid-cols-2 gap-1.5 rounded-[14px] p-1.5"
            style={{ backgroundColor: 'var(--seg-track)' }}
          >
            {TEAM_ACCOUNTS.map((acc) => {
              const active = acc.promoterId === activePromoterId;
              return (
                <button
                  key={acc.promoterId}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setSelectedId(acc.promoterId);
                    setPin('');
                    setErrorMsg(null);
                    setBioHint(null);
                  }}
                  className="relative flex items-center justify-center gap-2.5 rounded-[10px] py-2.5 px-3 text-[14px] font-semibold cursor-pointer apple-press"
                  style={{
                    color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="lock-profile-pill"
                      transition={APPLE_SPRING_SNAPPY}
                      className="absolute inset-0 rounded-[10px]"
                      style={{
                        backgroundColor: 'var(--seg-thumb)',
                        boxShadow: 'var(--seg-thumb-shadow)',
                      }}
                    />
                  )}
                  <span
                    className="relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold text-white"
                    style={{ backgroundColor: acc.color }}
                  >
                    {acc.initials}
                  </span>
                  <span className="relative z-10">{acc.displayName}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-4 w-full">
            {!referentsLoaded ? (
              <div
                className="rounded-[14px] px-4 py-3 text-center text-[13px]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-secondary)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                Caricamento profili Reverse…
              </div>
            ) : referentProfiles.length === 0 ? (
              <div
                className="rounded-[14px] px-4 py-3 text-center text-[13px]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--ink-secondary)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                Nessun account referente attivo al momento.
              </div>
            ) : referentProfiles.length <= 4 ? (
              <div
                role="radiogroup"
                aria-label="Seleziona referente Reverse"
                className="grid w-full grid-cols-2 gap-1.5 rounded-[14px] p-1.5"
                style={{ backgroundColor: 'var(--seg-track)' }}
              >
                {referentProfiles.map((ref) => {
                  const active = ref.promoter_id === activePromoterId;
                  return (
                    <button
                      key={ref.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setSelectedId(ref.promoter_id);
                        setPin('');
                        setErrorMsg(null);
                        setBioHint(null);
                      }}
                      className="relative flex items-center justify-center gap-2 rounded-[10px] py-2.5 px-2.5 text-[13px] font-semibold cursor-pointer apple-press min-w-0"
                      style={{
                        color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                      }}
                    >
                      {active && (
                        <motion.span
                          layoutId="lock-ref-pill"
                          transition={APPLE_SPRING_SNAPPY}
                          className="absolute inset-0 rounded-[10px]"
                          style={{
                            backgroundColor: 'var(--seg-thumb)',
                            boxShadow: 'var(--seg-thumb-shadow)',
                          }}
                        />
                      )}
                      <ReferentAvatar
                        name={ref.display_name}
                        color={ref.color || '#34C759'}
                        avatarUrl={ref.avatar_url}
                        sizeClass="h-6 w-6"
                        textClass="text-[10px]"
                        className="relative z-10"
                      />
                      <span className="relative z-10 truncate">{ref.display_name}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div
                className="flex items-center gap-2.5 rounded-[14px] px-3.5 py-2.5"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <ReferentAvatar
                  name={account?.displayName || 'RV'}
                  color={account?.color || '#34C759'}
                  avatarUrl={account?.avatarUrl}
                  sizeClass="h-8 w-8"
                  textClass="text-[11px]"
                />
                <select
                  aria-label="Seleziona referente Reverse"
                  value={activePromoterId}
                  onChange={(e) => {
                    setSelectedId(e.target.value);
                    setPin('');
                    setErrorMsg(null);
                    setBioHint(null);
                  }}
                  className="w-full bg-transparent text-[16px] font-semibold outline-none cursor-pointer"
                  style={{ color: 'var(--ink-primary)' }}
                >
                  {referentProfiles.map((ref) => (
                    <option key={ref.id} value={ref.promoter_id}>
                      {ref.display_name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Prominent Apple Face ID / Android Biometric Pill when enrolled */}
        {showBioButton && hasLocalPasskey && account && (
          <button
            type="button"
            disabled={bioBusy || loading}
            onClick={() => triggerBiometricUnlock(account.promoterId, account.displayName, false)}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-[13px] py-3 px-4 text-[15px] font-semibold text-white apple-press cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: mode === 'referent' ? '#34C759' : 'var(--accent)' }}
          >
            <BioIcon className="h-5 w-5" aria-hidden="true" />
            {bioBusy ? 'Verifica in corso…' : `Sblocca con ${capability?.label}`}
          </button>
        )}

        {/* Passcode Dots */}
        <motion.div
          key={shakeKey}
          animate={shakeKey > 0 ? { x: [0, -10, 10, -7, 7, -3, 3, 0] } : { x: 0 }}
          transition={{ duration: 0.36 }}
          className="mt-6 mb-2 flex items-center gap-4"
          aria-live="polite"
          aria-label={`Inserite ${pin.length} cifre su ${PIN_LENGTH}`}
        >
          {Array.from({ length: PIN_LENGTH }).map((_, i) => {
            const filled = i < pin.length;
            return (
              <motion.span
                key={i}
                animate={{ scale: filled ? 1.1 : 1 }}
                transition={APPLE_SPRING_SNAPPY}
                className="h-3.5 w-3.5 rounded-full transition-colors duration-150"
                style={{
                  backgroundColor: filled ? 'var(--ink-primary)' : 'transparent',
                  border: `1.5px solid ${filled ? 'var(--ink-primary)' : 'var(--separator-strong)'}`,
                }}
              />
            );
          })}
        </motion.div>

        <div className="min-h-[24px] px-2 flex items-center justify-center text-center">
          {loading || bioBusy ? (
            <span className="text-[13px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
              {bioBusy ? `Verifica ${capability?.label}…` : 'Accesso in corso…'}
            </span>
          ) : errorMsg ? (
            <span className="text-[13px] font-medium" style={{ color: 'var(--status-red)' }}>
              {errorMsg}
            </span>
          ) : bioHint ? (
            <span className="text-[13px] font-medium" style={{ color: 'var(--accent)' }}>
              {bioHint}
            </span>
          ) : (
            <span className="text-[12px]" style={{ color: 'var(--ink-tertiary)' }}>
              Inserisci il codice a 6 cifre
            </span>
          )}
        </div>

        {/* Apple Numeric Keypad */}
        <div className="mt-3.5 grid grid-cols-3 gap-x-6 gap-y-3">
          {keypadRows.flat().map((digit) => (
            <button
              key={digit}
              type="button"
              disabled={loading || bioBusy || !account}
              onClick={() => pushDigit(digit)}
              className="flex h-[66px] w-[66px] items-center justify-center rounded-full text-[26px] font-medium tabular-nums apple-surface apple-press cursor-pointer disabled:opacity-45 hover:brightness-[0.98] dark:hover:brightness-110"
            >
              {digit}
            </button>
          ))}

          {showBioButton && account ? (
            <button
              type="button"
              disabled={loading || bioBusy}
              onClick={() => triggerBiometricUnlock(account.promoterId, account.displayName, false)}
              aria-label={`Sblocca con ${capability?.label}`}
              title={`Sblocca con ${capability?.label}`}
              className="flex h-[66px] w-[66px] items-center justify-center rounded-full apple-press cursor-pointer disabled:opacity-40"
              style={{ color: mode === 'referent' ? '#34C759' : 'var(--accent)' }}
            >
              <BioIcon className="h-7 w-7" aria-hidden="true" />
            </button>
          ) : (
            <div />
          )}

          <button
            type="button"
            disabled={loading || bioBusy || !account}
            onClick={() => pushDigit('0')}
            className="flex h-[66px] w-[66px] items-center justify-center rounded-full text-[26px] font-medium tabular-nums apple-surface apple-press cursor-pointer disabled:opacity-45 hover:brightness-[0.98] dark:hover:brightness-110"
          >
            0
          </button>

          <button
            type="button"
            disabled={loading || bioBusy || pin.length === 0}
            onClick={popDigit}
            aria-label="Cancella ultima cifra"
            className="flex h-[66px] w-[66px] items-center justify-center rounded-full apple-press cursor-pointer disabled:opacity-30"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <Delete className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        <p className="mt-6 text-[12px] text-center" style={{ color: 'var(--ink-tertiary)' }}>
          Passkey WebAuthn · Face ID &amp; Biometria Android
        </p>
      </motion.div>
    </div>
  );
}
