import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  CheckSquare,
  Clock,
  Eye,
  Fingerprint,
  LogOut,
  MapPin,
  Moon,
  RefreshCw,
  ScanFace,
  Sun,
  TrendingUp,
  Trophy,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SegmentedControl } from './ui/AppleControls';
import { useReferentPortal } from '../hooks/useReferentPortal';
import { isEventActive } from '../lib/events';
import { formatDateDayMonth, formatEur, formatInt } from '../lib/format';
import type { BiometricCapability } from '../lib/biometrics';
import type { ReverseTask, ReverseTaskCategory } from '../types/referents';

type ReferentTab = 'reverse' | 'personal' | 'buste' | 'ranking' | 'tasks';
type RankingMode = 'average' | 'total' | 'event';
type RankingMetric = 'people' | 'presales' | 'tables';
type BusteFilter = 'UNPAID' | 'PAID' | 'ALL';
type TaskFilter = 'OPEN' | 'DONE' | 'ALL';

const CATEGORY_META: Record<ReverseTaskCategory, { label: string; bg: string; color: string }> = {
  lista_pr: { label: 'Lista PR', bg: 'rgba(88, 86, 214, 0.14)', color: '#5856D6' },
  compito: { label: 'Compito', bg: 'var(--accent-subtle)', color: 'var(--accent)' },
  avviso: { label: 'Avviso', bg: 'var(--status-amber-bg)', color: 'var(--status-amber)' },
};

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ReferentWorkspace({
  previewReferentId = null,
  onExitPreview,
  isDark,
  onToggleTheme,
  bioCap,
  hasLocalPasskey,
  onOpenBiometricSetup,
  onLogout,
}: {
  previewReferentId?: string | null;
  onExitPreview?: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  bioCap: BiometricCapability | null;
  hasLocalPasskey: boolean;
  onOpenBiometricSetup?: () => void;
  onLogout: () => void;
}) {
  const portal = useReferentPortal(true, previewReferentId);
  const [activeTab, setActiveTab] = useState<ReferentTab>('reverse');

  // Tab 1: Numeri Reverse filters
  const [reverseVenueFilter, setReverseVenueFilter] = useState<string>('ALL');
  const [reversePeriodFilter, setReversePeriodFilter] = useState<'ALL' | 'ACTIVE' | 'PAST'>('ALL');

  // Tab 3: Buste filters
  const [busteFilter, setBusteFilter] = useState<BusteFilter>('UNPAID');

  // Tab 4: Classifica filters
  const [rankingMode, setRankingMode] = useState<RankingMode>('average');
  const [rankingMetric, setRankingMetric] = useState<RankingMetric>('people');
  const [rankingEventId, setRankingEventId] = useState<string>('');

  // Tab 5: Compiti state
  const [taskFilter, setTaskFilter] = useState<TaskFilter>('OPEN');
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);

  const data = portal.data;
  const profile = data?.profile ?? null;
  const venues = data?.venues ?? [];
  const reverseEvents = data?.reverse_events ?? [];
  const tasks = data?.tasks ?? [];

  const venuesById = useMemo(() => {
    const m = new Map<string, { id: string; name: string; color: string }>();
    for (const v of venues) m.set(v.id, v);
    return m;
  }, [venues]);

  const openTasksCount = useMemo(
    () => tasks.filter((t) => t.status !== 'completato').length,
    [tasks]
  );

  // ============================================================================
  // TAB 1: NUMERI REVERSE (Transparent staff-wide numbers, ZERO Lollo euro!)
  // ============================================================================
  const filteredReverseEvents = useMemo(() => {
    return reverseEvents.filter((ev) => {
      if (reverseVenueFilter !== 'ALL' && ev.venue_id !== reverseVenueFilter) return false;
      const active = isEventActive({ event_date: ev.event_date });
      if (reversePeriodFilter === 'ACTIVE' && !active) return false;
      if (reversePeriodFilter === 'PAST' && active) return false;
      return true;
    });
  }, [reverseEvents, reverseVenueFilter, reversePeriodFilter]);

  const reverseTotals = useMemo(() => {
    let people = 0;
    let presales = 0;
    let tables = 0;
    let tablePx = 0;
    for (const ev of filteredReverseEvents) {
      people += ev.reverse_total_people;
      presales += ev.reverse_presales_qty;
      tables += ev.reverse_tables_count;
      tablePx += ev.reverse_table_px;
    }
    const count = filteredReverseEvents.length;
    return {
      count,
      people,
      presales,
      tables,
      tablePx,
      avgPeople: count > 0 ? Math.round((people / count) * 10) / 10 : 0,
    };
  }, [filteredReverseEvents]);

  const reverseChartData = useMemo(() => {
    return [...filteredReverseEvents]
      .slice(0, 10)
      .reverse()
      .map((ev) => ({
        name: formatDateDayMonth(ev.event_date),
        fullTitle: `${ev.title} (${ev.venue_name})`,
        Prevendite: ev.reverse_presales_qty,
        'Persone Tavoli': ev.reverse_table_px,
      }));
  }, [filteredReverseEvents]);

  // ============================================================================
  // TAB 2: IL MIO ANDAMENTO (Filtered STRICTLY to assigned_venue_ids for averages!)
  // ============================================================================
  const assignedVenueSet = useMemo(() => {
    return new Set(profile?.assigned_venue_ids || []);
  }, [profile?.assigned_venue_ids]);

  const myStatsByEventId = useMemo(() => {
    const m = new Map<
      string,
      { presalesQty: number; tablesCount: number; tablePx: number; totalPeople: number }
    >();
    for (const item of portal.myEventBuste) {
      m.set(item.eventId, {
        presalesQty: item.presalesQty,
        tablesCount: item.tablesCount,
        tablePx: item.tablePx,
        totalPeople: item.totalPeople,
      });
    }
    return m;
  }, [portal.myEventBuste]);

  // Eligible nights for personal stats & averages = ONLY events at referent's assigned venues
  // (if no venues are explicitly assigned yet, fallback to all Reverse events)
  const myEligibleEvents = useMemo(() => {
    const hasVenueFilter = assignedVenueSet.size > 0;
    return reverseEvents
      .filter((ev) => {
        if (!hasVenueFilter) return true;
        return Boolean(ev.venue_id && assignedVenueSet.has(ev.venue_id));
      })
      .map((ev) => {
        const mine = myStatsByEventId.get(ev.id) || {
          presalesQty: 0,
          tablesCount: 0,
          tablePx: 0,
          totalPeople: 0,
        };
        return {
          ...ev,
          myPresales: mine.presalesQty,
          myTables: mine.tablesCount,
          myTablePx: mine.tablePx,
          myPeople: mine.totalPeople,
        };
      });
  }, [reverseEvents, assignedVenueSet, myStatsByEventId]);

  const myPersonalKpis = useMemo(() => {
    let people = 0;
    let presales = 0;
    let tables = 0;
    let tablePx = 0;
    for (const ev of myEligibleEvents) {
      people += ev.myPeople;
      presales += ev.myPresales;
      tables += ev.myTables;
      tablePx += ev.myTablePx;
    }
    const nights = myEligibleEvents.length;
    return {
      nights,
      people,
      presales,
      tables,
      tablePx,
      avgPeople: nights > 0 ? Math.round((people / nights) * 10) / 10 : 0,
      avgPresales: nights > 0 ? Math.round((presales / nights) * 10) / 10 : 0,
    };
  }, [myEligibleEvents]);

  const myPersonalChartData = useMemo(() => {
    return [...myEligibleEvents]
      .slice(0, 10)
      .reverse()
      .map((ev) => ({
        name: formatDateDayMonth(ev.event_date),
        fullTitle: `${ev.title} (${ev.venue_name})`,
        Prevendite: ev.myPresales,
        'Persone Tavoli': ev.myTablePx,
      }));
  }, [myEligibleEvents]);

  // ============================================================================
  // TAB 3: BUSTE & SALDI (Already calculated 1:1 from Reverse)
  // ============================================================================
  const busteTotals = useMemo(() => {
    let unpaidDefinitive = 0;
    let unpaidProvisional = 0;
    let paid = 0;
    let total = 0;
    for (const item of portal.myEventBuste) {
      total += item.bustaTotal;
      paid += item.bustaPaid;
      if (item.bustaUnpaid > 0.01) {
        if (item.isActiveEvent) unpaidProvisional += item.bustaUnpaid;
        else unpaidDefinitive += item.bustaUnpaid;
      }
    }
    return {
      unpaidTotal: unpaidDefinitive + unpaidProvisional,
      unpaidDefinitive,
      unpaidProvisional,
      paid,
      total,
    };
  }, [portal.myEventBuste]);

  const filteredBuste = useMemo(() => {
    return portal.myEventBuste.filter((item) => {
      if (busteFilter === 'UNPAID') return item.bustaUnpaid > 0.01;
      if (busteFilter === 'PAID') return item.bustaPaid > 0.01 && item.bustaUnpaid <= 0.01;
      return true;
    });
  }, [portal.myEventBuste, busteFilter]);

  // ============================================================================
  // TAB 4: CLASSIFICA CONDIVISA TRA REFERENTI (Fair venue-filtered averages!)
  // ============================================================================
  const effectiveRankingEventId = rankingEventId || reverseEvents[0]?.id || '';

  const leaderboardRows = useMemo(() => {
    if (!data) return [];
    const stats = data.leaderboard_stats || [];

    return data.referents
      .map((peer) => {
        const peerVenues = new Set(peer.assigned_venue_ids || []);
        const hasPeerVenues = peerVenues.size > 0;

        if (rankingMode === 'event') {
          const row = stats.find(
            (s) => s.referent_id === peer.id && s.event_id === effectiveRankingEventId
          );
          const presales = row?.presales_qty ?? 0;
          const tables = row?.tables_count ?? 0;
          const tablePx = row?.table_px ?? 0;
          const people = row?.total_people ?? 0;
          return {
            peer,
            nights: 1,
            presales,
            tables,
            tablePx,
            people,
            score:
              rankingMetric === 'people'
                ? people
                : rankingMetric === 'presales'
                  ? presales
                  : tables,
          };
        }

        // Eligible nights for this peer based on THEIR assigned venues!
        const eligibleEventIds = new Set(
          reverseEvents
            .filter((ev) => !hasPeerVenues || Boolean(ev.venue_id && peerVenues.has(ev.venue_id)))
            .map((ev) => ev.id)
        );

        let presales = 0;
        let tables = 0;
        let tablePx = 0;
        let people = 0;

        for (const s of stats) {
          if (s.referent_id !== peer.id) continue;
          if (rankingMode === 'average' && !eligibleEventIds.has(s.event_id)) continue;
          presales += s.presales_qty;
          tables += s.tables_count;
          tablePx += s.table_px;
          people += s.total_people;
        }

        const nights = Math.max(eligibleEventIds.size, 0);
        const rawMetric =
          rankingMetric === 'people' ? people : rankingMetric === 'presales' ? presales : tables;
        const score =
          rankingMode === 'average'
            ? nights > 0
              ? Math.round((rawMetric / nights) * 10) / 10
              : 0
            : rawMetric;

        return {
          peer,
          nights,
          presales,
          tables,
          tablePx,
          people,
          score,
        };
      })
      .sort((a, b) => b.score - a.score || b.people - a.people);
  }, [data, reverseEvents, rankingMode, rankingMetric, effectiveRankingEventId]);

  // ============================================================================
  // TAB 5: COMPITI
  // ============================================================================
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      if (taskFilter === 'OPEN') return t.status !== 'completato';
      if (taskFilter === 'DONE') return t.status === 'completato';
      return true;
    });
  }, [tasks, taskFilter]);

  const handleTaskAction = async (
    task: ReverseTask,
    nextStatus: 'da_fare' | 'in_corso' | 'completato'
  ) => {
    if (previewReferentId) return; // Read-only in admin preview
    setSavingTaskId(task.id);
    try {
      const notes = draftNotes[task.id] ?? task.referent_notes ?? '';
      await portal.updateMyTask(task.id, nextStatus, notes.trim());
    } finally {
      setSavingTaskId(null);
    }
  };

  const navItems: {
    id: ReferentTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    { id: 'reverse', label: 'Numeri Reverse', shortLabel: 'Reverse', icon: BarChart3 },
    { id: 'personal', label: 'Il Mio Andamento', shortLabel: 'Andamento', icon: TrendingUp },
    { id: 'buste', label: 'Buste & Saldi', shortLabel: 'Buste', icon: Wallet },
    { id: 'ranking', label: 'Classifica', shortLabel: 'Classifica', icon: Trophy },
    {
      id: 'tasks',
      label: 'Compiti',
      shortLabel: 'Compiti',
      icon: CheckSquare,
      badge: openTasksCount > 0 ? openTasksCount : undefined,
    },
  ];

  const isFaceId = bioCap?.platform === 'ios';
  const BioIcon = isFaceId ? ScanFace : Fingerprint;

  if (portal.loading && !data) {
    return (
      <div
        className="min-h-dvh flex items-center justify-center"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <div
          className="h-6 w-6 animate-spin rounded-full border-2 border-t-transparent"
          style={{ borderColor: 'var(--accent)', borderTopColor: 'transparent' }}
        />
      </div>
    );
  }

  if (portal.error && !data) {
    return (
      <div
        className="min-h-dvh flex flex-col items-center justify-center px-6 text-center gap-3"
        style={{ backgroundColor: 'var(--bg-canvas)' }}
      >
        <AlertCircle className="h-9 w-9" style={{ color: 'var(--status-red)' }} />
        <h2 className="text-[18px] font-bold">Accesso Portale Referenti</h2>
        <p className="max-w-sm text-[14px]" style={{ color: 'var(--ink-secondary)' }}>
          {portal.error}
        </p>
        <div className="flex items-center gap-2 pt-2">
          {onExitPreview ? (
            <button
              type="button"
              onClick={onExitPreview}
              className="rounded-[11px] px-4 py-2 text-[14px] font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Torna a Reverse
            </button>
          ) : (
            <button
              type="button"
              onClick={onLogout}
              className="rounded-[11px] px-4 py-2 text-[14px] font-semibold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              Torna al login
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-svh w-full max-w-full flex flex-col lg:flex-row"
      style={{ backgroundColor: 'var(--bg-canvas)' }}
    >
      {/* Desktop Sidebar */}
      <aside
        className="hidden lg:flex lg:w-[244px] shrink-0 flex-col justify-between h-dvh sticky top-0 apple-sidebar select-none"
        style={{ borderRight: '0.5px solid var(--separator)' }}
      >
        <div className="p-3.5 space-y-4">
          <div className="flex items-center gap-2.5 px-2 pt-1">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-[12px] font-bold text-white"
              style={{
                background: 'linear-gradient(135deg, #5856D6 0%, #34C759 100%)',
              }}
            >
              RV
            </div>
            <div className="min-w-0">
              <div className="text-[14px] font-bold tracking-tight truncate">Reverse Staff</div>
              <div className="text-[11px] truncate" style={{ color: 'var(--ink-secondary)' }}>
                Portale Referenti
              </div>
            </div>
          </div>

          <nav aria-label="Navigazione Referenti" className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setActiveTab(item.id)}
                  className="w-full flex items-center justify-between gap-2.5 rounded-[10px] px-3 py-2.5 text-[14px] font-medium apple-press cursor-pointer transition-colors"
                  style={{
                    backgroundColor: active ? 'var(--bg-active)' : 'transparent',
                    color: active ? 'var(--accent)' : 'var(--ink-primary)',
                  }}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="h-[17px] w-[17px] shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-none"
                      style={{
                        backgroundColor: 'var(--status-red-bg)',
                        color: 'var(--status-red)',
                      }}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Footer Controls */}
        <div
          className="p-3.5 space-y-2"
          style={{ borderTop: '0.5px solid var(--separator)' }}
        >
          {!previewReferentId && bioCap?.supported && !hasLocalPasskey && onOpenBiometricSetup && (
            <button
              type="button"
              onClick={onOpenBiometricSetup}
              className="w-full flex items-center justify-center gap-1.5 rounded-[10px] py-2 px-3 text-[12px] font-semibold apple-press cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-subtle)',
                color: 'var(--accent)',
              }}
            >
              <BioIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Attiva {bioCap.label}
            </button>
          )}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                style={{ backgroundColor: profile?.color || '#34C759' }}
              >
                {getInitials(profile?.display_name || 'RV')}
              </span>
              <span className="text-[13px] font-semibold truncate">
                {profile?.display_name || 'Referente'}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label="Cambia tema"
                className="flex h-8 w-8 items-center justify-center rounded-[8px] apple-press cursor-pointer"
                style={{ color: 'var(--ink-secondary)' }}
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={onExitPreview || onLogout}
                aria-label={onExitPreview ? 'Chiudi anteprima' : 'Esci'}
                title={onExitPreview ? 'Chiudi anteprima' : 'Esci'}
                className="flex h-8 w-8 items-center justify-center rounded-[8px] apple-press cursor-pointer"
                style={{ color: 'var(--status-red)' }}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header
        className="lg:hidden sticky top-0 z-30 apple-chrome flex items-center justify-between px-4 py-2.5"
        style={{
          paddingTop: 'calc(env(safe-area-inset-top) + 8px)',
          borderBottom: '0.5px solid var(--separator)',
        }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
            style={{ backgroundColor: profile?.color || '#34C759' }}
          >
            {getInitials(profile?.display_name || 'RV')}
          </span>
          <div className="min-w-0">
            <div className="text-[14px] font-bold leading-tight truncate">
              {profile?.display_name || 'Reverse'}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
              Portale Referenti Reverse
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => portal.fetchPortal(false)}
            aria-label="Aggiorna dati"
            className="flex h-8 w-8 items-center justify-center rounded-full apple-press cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface-secondary)',
              color: 'var(--ink-secondary)',
            }}
          >
            <RefreshCw className="h-4 w-4" />
          </button>
          {!previewReferentId && bioCap?.supported && !hasLocalPasskey && onOpenBiometricSetup && (
            <button
              type="button"
              onClick={onOpenBiometricSetup}
              aria-label={`Attiva ${bioCap.label}`}
              className="flex h-8 w-8 items-center justify-center rounded-full apple-press cursor-pointer"
              style={{
                backgroundColor: 'var(--accent-subtle)',
                color: 'var(--accent)',
              }}
            >
              <BioIcon className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Cambia tema"
            className="flex h-8 w-8 items-center justify-center rounded-full apple-press cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface-secondary)',
              color: 'var(--ink-secondary)',
            }}
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onExitPreview || onLogout}
            aria-label={onExitPreview ? 'Chiudi anteprima' : 'Esci'}
            className="flex h-8 w-8 items-center justify-center rounded-full apple-press cursor-pointer"
            style={{
              backgroundColor: 'var(--status-red-bg)',
              color: 'var(--status-red)',
            }}
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-w-0 pb-[calc(84px+env(safe-area-inset-bottom))] lg:pb-8">
        {previewReferentId && onExitPreview && (
          <div
            className="px-4 py-2.5 flex items-center justify-between gap-2 text-[13px] font-medium"
            style={{
              backgroundColor: 'var(--accent)',
              color: '#fff',
            }}
          >
            <span className="inline-flex items-center gap-2 min-w-0 truncate">
              <Eye className="h-4 w-4 shrink-0" />
              Anteprima portale di {profile?.display_name} (sola lettura)
            </span>
            <button
              type="button"
              onClick={onExitPreview}
              className="shrink-0 rounded-full bg-white/20 px-3 py-1 text-[12px] font-semibold cursor-pointer"
            >
              Esci anteprima
            </button>
          </div>
        )}

        <div className="mx-auto max-w-5xl px-4 lg:px-7 py-5 space-y-5">
          {/* ================================================================== */}
          {/* TAB 1: NUMERI REVERSE (Dashboard Trasparente Staff)                */}
          {/* ================================================================== */}
          {activeTab === 'reverse' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h1 className="text-[22px] font-bold tracking-tight">Numeri Reverse</h1>
                  <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                    Andamento trasparente di tutto lo staff Reverse serata per serata
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filtra per locale"
                    value={reverseVenueFilter}
                    onChange={(e) => setReverseVenueFilter(e.target.value)}
                    className="rounded-[10px] px-3 py-2 text-[16px] md:text-[13px] font-medium outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--ink-primary)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <option value="ALL">Tutti i locali</option>
                    {venues.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>

                  <SegmentedControl
                    size="sm"
                    value={reversePeriodFilter}
                    onChange={setReversePeriodFilter}
                    options={[
                      { value: 'ALL', label: 'Tutte' },
                      { value: 'ACTIVE', label: 'Attive' },
                      { value: 'PAST', label: 'Passate' },
                    ]}
                  />
                </div>
              </div>

              {/* KPI Grid */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[
                  {
                    label: 'Persone totali',
                    value: formatInt(reverseTotals.people),
                    sub: `${reverseTotals.count} serate`,
                  },
                  {
                    label: 'Prevendite',
                    value: formatInt(reverseTotals.presales),
                    sub: 'Ingressi TicketSMS / staff',
                  },
                  {
                    label: 'Tavoli',
                    value: formatInt(reverseTotals.tables),
                    sub: `${formatInt(reverseTotals.tablePx)} persone ai tavoli`,
                  },
                  {
                    label: 'Media / serata',
                    value: String(reverseTotals.avgPeople),
                    sub: 'Persone medie Reverse',
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-[16px] p-4"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <div className="text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                      {kpi.label}
                    </div>
                    <div className="mt-1 text-[24px] font-bold tracking-tight tabular-nums">
                      {kpi.value}
                    </div>
                    <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                      {kpi.sub}
                    </div>
                  </div>
                ))}
              </div>

              {/* Chart */}
              {reverseChartData.length > 0 && (
                <div
                  className="rounded-[16px] p-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <div className="mb-3 flex items-center justify-between">
                    <h2 className="text-[14px] font-semibold">Ultime serate Reverse</h2>
                    <span className="text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                      Prevendite + Persone tavoli
                    </span>
                  </div>
                  <div className="h-[210px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={reverseChartData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--separator)" vertical={false} />
                        <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--ink-tertiary)' }} />
                        <YAxis tick={{ fontSize: 11, fill: 'var(--ink-tertiary)' }} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--bg-surface)',
                            border: '0.5px solid var(--separator)',
                            borderRadius: '12px',
                            fontSize: '12px',
                          }}
                          labelFormatter={(_label, payload) =>
                            payload?.[0]?.payload?.fullTitle || ''
                          }
                        />
                        <Bar dataKey="Prevendite" stackId="a" fill="#0071E3" radius={[0, 0, 4, 4]} />
                        <Bar dataKey="Persone Tavoli" stackId="a" fill="#5856D6" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              {/* Event List */}
              <div className="space-y-2">
                {filteredReverseEvents.map((ev) => {
                  const active = isEventActive({ event_date: ev.event_date });
                  return (
                    <div
                      key={ev.id}
                      className="rounded-[15px] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        boxShadow: 'var(--shadow-card)',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                            {formatDateDayMonth(ev.event_date)}
                          </span>
                          <span className="text-[12px] truncate" style={{ color: 'var(--ink-secondary)' }}>
                            {ev.venue_name}
                          </span>
                          {active && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: 'var(--status-green-bg)',
                                color: 'var(--status-green)',
                              }}
                            >
                              In corso
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[15px] font-semibold truncate">{ev.title}</div>
                      </div>

                      <div className="flex items-center gap-4 tabular-nums">
                        <div className="text-right">
                          <div className="text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                            Preve
                          </div>
                          <div className="text-[14px] font-semibold">
                            {formatInt(ev.reverse_presales_qty)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                            Tavoli
                          </div>
                          <div className="text-[14px] font-semibold">
                            {formatInt(ev.reverse_tables_count)}
                            <span className="text-[11px] font-normal" style={{ color: 'var(--ink-tertiary)' }}>
                              {' '}({formatInt(ev.reverse_table_px)} px)
                            </span>
                          </div>
                        </div>
                        <div className="text-right min-w-[54px]">
                          <div className="text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                            Totale
                          </div>
                          <div className="text-[16px] font-bold" style={{ color: 'var(--accent)' }}>
                            {formatInt(ev.reverse_total_people)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================================================================== */}
          {/* TAB 2: IL MIO ANDAMENTO (Personal Stats + Assigned Venues Rule)    */}
          {/* ================================================================== */}
          {activeTab === 'personal' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-[22px] font-bold tracking-tight">Il Mio Andamento</h1>
                <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                  I tuoi numeri personali calcolati esclusivamente sui locali in cui lavori
                </p>
              </div>

              {/* Assigned Venues Info Pill */}
              <div
                className="rounded-[14px] p-3.5 flex flex-wrap items-center gap-2 text-[12px]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  boxShadow: 'var(--shadow-card)',
                }}
              >
                <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                  <MapPin className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                  Locali inclusi nelle tue medie:
                </span>
                {assignedVenueSet.size > 0 ? (
                  Array.from(assignedVenueSet).map((vid) => (
                    <span
                      key={vid}
                      className="rounded-full px-2.5 py-0.5 font-semibold"
                      style={{
                        backgroundColor: 'var(--accent-subtle)',
                        color: 'var(--accent)',
                      }}
                    >
                      {venuesById.get(vid)?.name || 'Locale'}
                    </span>
                  ))
                ) : (
                  <span style={{ color: 'var(--ink-primary)' }}>Tutti i locali Reverse</span>
                )}
              </div>

              {!data?.my_member ? (
                <div
                  className="rounded-[16px] p-6 text-center text-[14px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-secondary)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  Il tuo account non è ancora collegato a un profilo PR su Reverse. Chiedi a
                  Lorenzo di collegarlo dalle impostazioni Referenti.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {[
                      {
                        label: 'Media persone / serata',
                        value: String(myPersonalKpis.avgPeople),
                        sub: `Su ${myPersonalKpis.nights} serate dei tuoi locali`,
                        accent: true,
                      },
                      {
                        label: 'Media preve / serata',
                        value: String(myPersonalKpis.avgPresales),
                        sub: `${formatInt(myPersonalKpis.presales)} preve totali`,
                      },
                      {
                        label: 'Persone totali',
                        value: formatInt(myPersonalKpis.people),
                        sub: 'Prevendite + coperti tavoli',
                      },
                      {
                        label: 'Tavoli portati',
                        value: formatInt(myPersonalKpis.tables),
                        sub: `${formatInt(myPersonalKpis.tablePx)} persone ai tavoli`,
                      },
                    ].map((kpi) => (
                      <div
                        key={kpi.label}
                        className="rounded-[16px] p-4"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          boxShadow: 'var(--shadow-card)',
                        }}
                      >
                        <div className="text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                          {kpi.label}
                        </div>
                        <div
                          className="mt-1 text-[24px] font-bold tracking-tight tabular-nums"
                          style={{ color: kpi.accent ? 'var(--accent)' : 'var(--ink-primary)' }}
                        >
                          {kpi.value}
                        </div>
                        <div className="mt-0.5 text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                          {kpi.sub}
                        </div>
                      </div>
                    ))}
                  </div>

                  {myPersonalChartData.length > 0 && (
                    <div
                      className="rounded-[16px] p-4"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        boxShadow: 'var(--shadow-card)',
                      }}
                    >
                      <h2 className="mb-3 text-[14px] font-semibold">
                        Trend personale (solo i tuoi locali)
                      </h2>
                      <div className="h-[200px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={myPersonalChartData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="var(--separator)" vertical={false} />
                            <XAxis dataKey="name" tick={{ fontSize: 11, fill: 'var(--ink-tertiary)' }} />
                            <YAxis tick={{ fontSize: 11, fill: 'var(--ink-tertiary)' }} />
                            <Tooltip
                              contentStyle={{
                                backgroundColor: 'var(--bg-surface)',
                                border: '0.5px solid var(--separator)',
                                borderRadius: '12px',
                                fontSize: '12px',
                              }}
                              labelFormatter={(_label, payload) =>
                                payload?.[0]?.payload?.fullTitle || ''
                              }
                            />
                            <Bar dataKey="Prevendite" stackId="a" fill="#34C759" radius={[0, 0, 4, 4]} />
                            <Bar dataKey="Persone Tavoli" stackId="a" fill="#0071E3" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2">
                    {myEligibleEvents.map((ev) => (
                      <div
                        key={ev.id}
                        className="rounded-[14px] px-4 py-3 flex items-center justify-between gap-3"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          boxShadow: 'var(--shadow-card)',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[12px]">
                            <span className="font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                              {formatDateDayMonth(ev.event_date)}
                            </span>
                            <span style={{ color: 'var(--ink-secondary)' }}>{ev.venue_name}</span>
                          </div>
                          <div className="text-[14px] font-semibold truncate">{ev.title}</div>
                        </div>
                        <div className="flex items-center gap-4 tabular-nums shrink-0">
                          <div className="text-right">
                            <div className="text-[10px]" style={{ color: 'var(--ink-tertiary)' }}>
                              Preve
                            </div>
                            <div className="text-[14px] font-semibold">{formatInt(ev.myPresales)}</div>
                          </div>
                          <div className="text-right">
                            <div className="text-[10px]" style={{ color: 'var(--ink-tertiary)' }}>
                              Tavoli
                            </div>
                            <div className="text-[14px] font-semibold">
                              {formatInt(ev.myTables)}
                            </div>
                          </div>
                          <div className="text-right min-w-[42px]">
                            <div className="text-[10px]" style={{ color: 'var(--ink-tertiary)' }}>
                              Persone
                            </div>
                            <div
                              className="text-[15px] font-bold"
                              style={{ color: ev.myPeople > 0 ? '#34C759' : 'var(--ink-tertiary)' }}
                            >
                              {formatInt(ev.myPeople)}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* ================================================================== */}
          {/* TAB 3: BUSTE & SALDI (Already-calculated Reverse buste)            */}
          {/* ================================================================== */}
          {activeTab === 'buste' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h1 className="text-[22px] font-bold tracking-tight">Buste &amp; Saldi</h1>
                  <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                    Riepilogo delle tue buste in arrivo e di quelle già saldate
                  </p>
                </div>

                <SegmentedControl
                  size="sm"
                  value={busteFilter}
                  onChange={setBusteFilter}
                  options={[
                    { value: 'UNPAID', label: 'In arrivo' },
                    { value: 'PAID', label: 'Già arrivate' },
                    { value: 'ALL', label: 'Tutte' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div
                  className="rounded-[16px] p-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <div className="text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                    Buste in arrivo
                  </div>
                  <div className="mt-1 text-[26px] font-bold tabular-nums" style={{ color: 'var(--status-amber)' }}>
                    {formatEur(busteTotals.unpaidTotal, true)}
                  </div>
                  <div className="mt-1 text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                    Definitive: {formatEur(busteTotals.unpaidDefinitive, true)} · In corso:{' '}
                    {formatEur(busteTotals.unpaidProvisional, true)}
                  </div>
                </div>

                <div
                  className="rounded-[16px] p-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <div className="text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                    Buste già arrivate
                  </div>
                  <div className="mt-1 text-[26px] font-bold tabular-nums" style={{ color: 'var(--status-green)' }}>
                    {formatEur(busteTotals.paid, true)}
                  </div>
                  <div className="mt-1 text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                    Saldate e chiuse
                  </div>
                </div>

                <div
                  className="rounded-[16px] p-4"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <div className="text-[12px] font-medium" style={{ color: 'var(--ink-secondary)' }}>
                    Totale maturato
                  </div>
                  <div className="mt-1 text-[26px] font-bold tabular-nums">
                    {formatEur(busteTotals.total, true)}
                  </div>
                  <div className="mt-1 text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                    Su {portal.myEventBuste.length} serate registrate
                  </div>
                </div>
              </div>

              {filteredBuste.length === 0 ? (
                <div
                  className="rounded-[16px] p-8 text-center text-[14px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-secondary)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  Nessuna busta in questa categoria.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredBuste.map((item) => (
                    <div
                      key={item.eventId}
                      className="rounded-[15px] p-4 flex flex-wrap items-center justify-between gap-3"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        boxShadow: 'var(--shadow-card)',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[12px] font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
                            {formatDateDayMonth(item.eventDate)}
                          </span>
                          <span className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                            {item.venueName}
                          </span>
                          {item.allPaid && item.bustaTotal > 0 ? (
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: 'var(--status-green-bg)',
                                color: 'var(--status-green)',
                              }}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Arrivata
                            </span>
                          ) : item.isActiveEvent ? (
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: 'var(--accent-subtle)',
                                color: 'var(--accent)',
                              }}
                            >
                              <Clock className="h-3 w-3" />
                              Provvisoria
                            </span>
                          ) : (
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: 'var(--status-amber-bg)',
                                color: 'var(--status-amber)',
                              }}
                            >
                              In arrivo
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[15px] font-semibold truncate">
                          {item.eventTitle}
                        </div>
                        <div className="mt-1 text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                          {formatInt(item.presalesQty)} preve ({formatEur(item.bustaPresales, true)}) ·{' '}
                          {formatInt(item.tablesCount)} tavoli ({formatEur(item.bustaTables, true)})
                        </div>
                      </div>

                      <div className="text-right tabular-nums shrink-0">
                        <div className="text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                          {item.bustaUnpaid > 0.01 ? 'Da ricevere' : 'Saldata'}
                        </div>
                        <div
                          className="text-[18px] font-bold"
                          style={{
                            color:
                              item.bustaUnpaid > 0.01
                                ? 'var(--status-amber)'
                                : 'var(--status-green)',
                          }}
                        >
                          {formatEur(
                            item.bustaUnpaid > 0.01 ? item.bustaUnpaid : item.bustaPaid,
                            true
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================================================================== */}
          {/* TAB 4: CLASSIFICA CONDIVISA TRA REFERENTI                          */}
          {/* ================================================================== */}
          {activeTab === 'ranking' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h1 className="text-[22px] font-bold tracking-tight">Classifica Referenti</h1>
                  <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                    Confronto diretto tra tutti i referenti Reverse
                  </p>
                </div>

                <SegmentedControl
                  size="sm"
                  value={rankingMode}
                  onChange={setRankingMode}
                  options={[
                    { value: 'average', label: 'Media / Serata' },
                    { value: 'total', label: 'Totale' },
                    { value: 'event', label: 'Serata' },
                  ]}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  className="inline-flex items-center gap-1 rounded-[10px] p-1"
                  style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
                >
                  {(
                    [
                      { id: 'people', label: 'Persone' },
                      { id: 'presales', label: 'Prevendite' },
                      { id: 'tables', label: 'Tavoli' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setRankingMetric(m.id)}
                      className="rounded-[8px] px-3 py-1.5 text-[12px] font-semibold cursor-pointer apple-press"
                      style={{
                        backgroundColor: rankingMetric === m.id ? 'var(--bg-surface)' : 'transparent',
                        color: rankingMetric === m.id ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                        boxShadow: rankingMetric === m.id ? 'var(--shadow-card)' : 'none',
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>

                {rankingMode === 'event' && (
                  <select
                    aria-label="Seleziona serata"
                    value={effectiveRankingEventId}
                    onChange={(e) => setRankingEventId(e.target.value)}
                    className="rounded-[10px] px-3 py-2 text-[16px] md:text-[13px] font-medium outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--ink-primary)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    {reverseEvents.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {formatDateDayMonth(ev.event_date)} · {ev.title} ({ev.venue_name})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {rankingMode === 'average' && (
                <p className="text-[12px]" style={{ color: 'var(--ink-tertiary)' }}>
                  La media di ciascun referente è calcolata solo sulle serate dei locali in cui
                  lavora.
                </p>
              )}

              <div className="space-y-2.5">
                {leaderboardRows.map((row, idx) => {
                  const pos = idx + 1;
                  const medalColor =
                    pos === 1
                      ? '#FF9500'
                      : pos === 2
                        ? '#8E8E93'
                        : pos === 3
                          ? '#B87333'
                          : 'var(--ink-tertiary)';

                  return (
                    <div
                      key={row.peer.id}
                      className="rounded-[15px] p-4 flex items-center justify-between gap-3"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        boxShadow: 'var(--shadow-card)',
                        border: row.peer.is_me ? '1.5px solid var(--accent)' : 'none',
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className="w-7 text-center text-[16px] font-bold tabular-nums shrink-0"
                          style={{ color: medalColor }}
                        >
                          #{pos}
                        </span>
                        <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-bold text-white"
                          style={{ backgroundColor: row.peer.color }}
                        >
                          {getInitials(row.peer.display_name)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[15px] font-semibold truncate">
                              {row.peer.display_name}
                            </span>
                            {row.peer.is_me && (
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--accent-subtle)',
                                  color: 'var(--accent)',
                                }}
                              >
                                Tu
                              </span>
                            )}
                          </div>
                          <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                            {formatInt(row.presales)} preve · {formatInt(row.tables)} tavoli
                            {rankingMode === 'average' && ` · ${row.nights} serate`}
                          </div>
                        </div>
                      </div>

                      <div className="text-right tabular-nums shrink-0">
                        <div className="text-[10px]" style={{ color: 'var(--ink-tertiary)' }}>
                          {rankingMode === 'average' ? 'Media' : 'Totale'}
                        </div>
                        <div className="text-[20px] font-bold" style={{ color: 'var(--accent)' }}>
                          {row.score}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* ================================================================== */}
          {/* TAB 5: COMPITI & LISTE PR                                          */}
          {/* ================================================================== */}
          {activeTab === 'tasks' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h1 className="text-[22px] font-bold tracking-tight">Compiti &amp; Liste PR</h1>
                  <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                    Spunta i compiti completati e aggiungi eventuali note di aggiornamento
                  </p>
                </div>

                <SegmentedControl
                  size="sm"
                  value={taskFilter}
                  onChange={setTaskFilter}
                  options={[
                    { value: 'OPEN', label: `Da fare (${openTasksCount})` },
                    { value: 'DONE', label: 'Completati' },
                    { value: 'ALL', label: 'Tutti' },
                  ]}
                />
              </div>

              {filteredTasks.length === 0 ? (
                <div
                  className="rounded-[16px] p-8 text-center"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <CheckCircle2 className="mx-auto h-8 w-8 opacity-40" />
                  <div className="mt-2 text-[15px] font-semibold">Tutto completato!</div>
                  <p className="mt-1 text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                    Non ci sono altri compiti in questa sezione al momento.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredTasks.map((task) => {
                    const cat = CATEGORY_META[task.category];
                    const noteVal = draftNotes[task.id] ?? task.referent_notes ?? '';
                    const isBusy = savingTaskId === task.id;
                    const isDone = task.status === 'completato';
                    const isRejected = task.status === 'respinto';

                    return (
                      <div
                        key={task.id}
                        className="rounded-[16px] p-4 space-y-3"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          boxShadow: 'var(--shadow-card)',
                          border: isRejected ? '1.5px solid var(--status-red)' : 'none',
                        }}
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{ backgroundColor: cat.bg, color: cat.color }}
                          >
                            {cat.label}
                          </span>
                          {task.priority === 'alta' && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'var(--status-red-bg)',
                                color: 'var(--status-red)',
                              }}
                            >
                              Priorità alta
                            </span>
                          )}
                          {isRejected && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'var(--status-red-bg)',
                                color: 'var(--status-red)',
                              }}
                            >
                              Da ricontrollare
                            </span>
                          )}
                          {task.audit_status === 'verified' && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                              style={{
                                backgroundColor: 'var(--status-green-bg)',
                                color: 'var(--status-green)',
                              }}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              Verificato
                            </span>
                          )}
                          {task.due_date && (
                            <span className="text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                              Entro il {formatDateDayMonth(task.due_date)}
                            </span>
                          )}
                        </div>

                        <div>
                          <h3
                            className={`text-[16px] font-semibold ${isDone ? 'line-through opacity-70' : ''}`}
                          >
                            {task.title}
                          </h3>
                          {task.description && (
                            <p
                              className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed"
                              style={{ color: 'var(--ink-secondary)' }}
                            >
                              {task.description}
                            </p>
                          )}
                        </div>

                        {isRejected && task.admin_notes && (
                          <div
                            className="rounded-[10px] px-3 py-2 text-[13px]"
                            style={{
                              backgroundColor: 'var(--status-red-bg)',
                              color: 'var(--status-red)',
                            }}
                          >
                            <strong>Nota di Lorenzo:</strong> {task.admin_notes}
                          </div>
                        )}

                        {!previewReferentId && (
                          <div className="space-y-2.5 pt-1">
                            <textarea
                              rows={2}
                              value={noteVal}
                              onChange={(e) =>
                                setDraftNotes((prev) => ({ ...prev, [task.id]: e.target.value }))
                              }
                              placeholder="Aggiungi una nota (es. chi hai contattato, aggiornamenti)…"
                              className="w-full rounded-[11px] px-3 py-2 text-[16px] md:text-[13px] outline-none resize-none"
                              style={{
                                backgroundColor: 'var(--bg-surface-secondary)',
                                color: 'var(--ink-primary)',
                              }}
                            />

                            <div className="flex flex-wrap items-center gap-2">
                              {!isDone ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => handleTaskAction(task, 'completato')}
                                    className="inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[13px] font-semibold text-white apple-press cursor-pointer disabled:opacity-50"
                                    style={{ backgroundColor: '#34C759' }}
                                  >
                                    <CheckCircle2 className="h-4 w-4" />
                                    Segna completato
                                  </button>
                                  {task.status !== 'in_corso' && (
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleTaskAction(task, 'in_corso')}
                                      className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-[13px] font-semibold apple-press cursor-pointer disabled:opacity-50"
                                      style={{
                                        backgroundColor: 'var(--accent-subtle)',
                                        color: 'var(--accent)',
                                      }}
                                    >
                                      In corso
                                    </button>
                                  )}
                                </>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleTaskAction(task, 'da_fare')}
                                  className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-[13px] font-medium apple-press cursor-pointer disabled:opacity-50"
                                  style={{
                                    backgroundColor: 'var(--bg-surface-secondary)',
                                    color: 'var(--ink-secondary)',
                                  }}
                                >
                                  Riapri compito
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Mobile 5-Tab Apple Bottom Bar */}
      <nav
        aria-label="Navigazione inferiore Referenti"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 apple-chrome grid grid-cols-5 px-1 pt-1.5"
        style={{
          paddingBottom: 'calc(env(safe-area-inset-bottom) + 6px)',
          borderTop: '0.5px solid var(--separator)',
        }}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className="relative flex flex-col items-center justify-center gap-0.5 py-1 apple-press cursor-pointer"
              style={{
                color: active ? 'var(--accent)' : 'var(--ink-secondary)',
              }}
            >
              <div className="relative">
                <Icon className="h-[21px] w-[21px]" aria-hidden="true" />
                {item.badge !== undefined && (
                  <span
                    className="absolute -top-1 -right-2 min-w-[16px] rounded-full px-1 text-[10px] font-bold text-white text-center leading-[16px]"
                    style={{ backgroundColor: '#FF3B30' }}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[10px] font-semibold tracking-tight truncate max-w-full">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
