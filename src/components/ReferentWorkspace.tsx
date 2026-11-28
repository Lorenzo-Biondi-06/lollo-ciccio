import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  CheckSquare,
  Clock,
  Copy,
  Crown,
  Eye,
  Fingerprint,
  KeyRound,
  LayoutDashboard,
  LogOut,
  MapPin,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  ScanFace,
  Search,
  ShieldCheck,
  Sun,
  Trash2,
  Trophy,
  User,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppleModal, AppleSwitch, MancantiBadge, SegmentedControl } from './ui/AppleControls';
import { ReferentAvatar } from './ui/ReferentAvatar';
import { StaffEventDetail } from './StaffEventDetail';
import { CashCollectionView } from './CashCollectionView';
import { TicketSmsIosModal } from './TicketSmsIosModal';
import { useReferentPortal } from '../hooks/useReferentPortal';
import { LinkifiedText } from './LinkifiedText';
import { compressAvatarFile } from '../lib/avatar';
import { isEventActive, splitActiveAndPastEvents } from '../lib/events';
import { formatDateDayMonth, formatEur, formatInt } from '../lib/format';
import type { BiometricCapability } from '../lib/biometrics';
import type { ReverseReferent, ReverseTask, ReverseTaskCategory } from '../types/referents';
import type { FullEvent } from '../types';

type ReferentTab = 'dashboard' | 'events' | 'buste' | 'referents' | 'tasks';
type EventListFilter = 'ALL' | 'OPEN_MANCANTI' | 'UNPAID_BUSTA';
type RankingMode = 'average' | 'total' | 'event';
type RankingMetric = 'people' | 'presales' | 'tables';
type BusteFilter = 'UNPAID' | 'PAID' | 'ALL';
type TaskFilter = 'OPEN' | 'DONE' | 'ALL';

const CATEGORY_META: Record<ReverseTaskCategory, { label: string; bg: string; color: string }> = {
  lista_pr: { label: 'Lista PR', bg: 'rgba(88, 86, 214, 0.14)', color: '#5856D6' },
  compito: { label: 'Task', bg: 'var(--accent-subtle)', color: 'var(--accent)' },
  avviso: { label: 'Avviso', bg: 'var(--status-amber-bg)', color: 'var(--status-amber)' },
};

const RANK_BADGES: Record<number, { label: string; emoji: string; bg: string; color: string }> = {
  1: { label: 'GOAT', emoji: '🐐', bg: 'rgba(255, 149, 0, 0.16)', color: '#FF9500' },
  2: { label: 'Bomber', emoji: '💣', bg: 'rgba(88, 86, 214, 0.16)', color: '#5856D6' },
  3: { label: 'Cavallo', emoji: '🐎', bg: 'rgba(184, 115, 51, 0.16)', color: '#B87333' },
  4: { label: 'Toro', emoji: '🐂', bg: 'rgba(255, 69, 58, 0.16)', color: '#FF453A' },
  5: { label: 'Tonno', emoji: '🐟', bg: 'rgba(0, 199, 190, 0.16)', color: '#00A39B' },
  6: { label: 'Pollo', emoji: '🐔', bg: 'rgba(255, 59, 48, 0.14)', color: '#FF3B30' },
};

const MANAGER_AVATAR_COLORS = [
  '#34C759',
  '#0071E3',
  '#5856D6',
  '#FF9500',
  '#FF2D55',
  '#AF52DE',
  '#00C7BE',
  '#FF3B30',
];

function generateRandomPin(): string {
  const arr = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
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
  const [activeTab, setActiveTab] = useState<ReferentTab>('dashboard');

  // Serate & Raccolta state
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [cashEventId, setCashEventId] = useState<string | null>(null);
  const [eventSearch, setEventSearch] = useState('');
  const [eventListFilter, setEventListFilter] = useState<EventListFilter>('ALL');
  const [ticketSmsModalOpen, setTicketSmsModalOpen] = useState(false);

  // Dashboard: Numeri Reverse filters
  const [reverseVenueFilter, setReverseVenueFilter] = useState<string>('ALL');
  const [reversePeriodFilter, setReversePeriodFilter] = useState<'ALL' | 'ACTIVE' | 'PAST'>('ALL');

  // Tab 3: Buste filters
  const [busteFilter, setBusteFilter] = useState<BusteFilter>('UNPAID');

  // Tab 4: Classifica filters
  const [rankingMode, setRankingMode] = useState<RankingMode>('average');
  const [rankingMetric, setRankingMetric] = useState<RankingMetric>('people');
  const [rankingEventId, setRankingEventId] = useState<string>('');

  // Tab 5: Task state
  const [taskFilter, setTaskFilter] = useState<TaskFilter>('OPEN');
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [savingTaskId, setSavingTaskId] = useState<string | null>(null);

  // Gestore: Managed Referents Modal State
  const [mgrModalOpen, setMgrModalOpen] = useState(false);
  const [editingMgrRef, setEditingMgrRef] = useState<ReverseReferent | null>(null);
  const [mgrName, setMgrName] = useState('');
  const [mgrPin, setMgrPin] = useState('');
  const [mgrMemberId, setMgrMemberId] = useState('');
  const [mgrNewPrName, setMgrNewPrName] = useState('');
  const [mgrColor, setMgrColor] = useState(MANAGER_AVATAR_COLORS[0]);
  const [mgrAvatarUrl, setMgrAvatarUrl] = useState<string | null>(null);
  const [mgrVenueIds, setMgrVenueIds] = useState<string[]>([]);
  const [mgrActive, setMgrActive] = useState(true);
  const [mgrSaving, setMgrSaving] = useState(false);
  const [mgrCreds, setMgrCreds] = useState<{
    displayName: string;
    pin: string;
    isReset?: boolean;
  } | null>(null);
  const mgrAvatarInputRef = useRef<HTMLInputElement | null>(null);

  // Quick Create PR Modal State (for Referenti & Gestori)
  const [newPrModalOpen, setNewPrModalOpen] = useState(false);
  const [newPrNameInput, setNewPrNameInput] = useState('');
  const [creatingPr, setCreatingPr] = useState(false);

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
        id: ev.id,
        dateLabel: formatDateDayMonth(ev.event_date),
        fullTitle: `${ev.title} (${ev.venue_name})`,
        Prevendite: ev.reverse_presales_qty,
        'Persone Tavoli': ev.reverse_table_px,
      }));
  }, [filteredReverseEvents]);

  const reverseChartLabelById = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of reverseChartData) m.set(d.id, d.dateLabel);
    return m;
  }, [reverseChartData]);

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
    const recent10 = myEligibleEvents
      .filter((ev) => !isEventActive({ event_date: ev.event_date }))
      .slice(0, 10);
    let recentPeople = 0;
    let recentPresales = 0;
    for (const ev of recent10) {
      recentPeople += ev.myPeople;
      recentPresales += ev.myPresales;
    }
    const nights = myEligibleEvents.length;
    const avgNights = recent10.length;
    return {
      nights,
      avgNights,
      people,
      presales,
      tables,
      tablePx,
      avgPeople: avgNights > 0 ? Math.round((recentPeople / avgNights) * 10) / 10 : 0,
      avgPresales: avgNights > 0 ? Math.round((recentPresales / avgNights) * 10) / 10 : 0,
    };
  }, [myEligibleEvents]);

  const myPersonalChartData = useMemo(() => {
    return [...myEligibleEvents]
      .slice(0, 10)
      .reverse()
      .map((ev) => ({
        id: ev.id,
        dateLabel: formatDateDayMonth(ev.event_date),
        fullTitle: `${ev.title} (${ev.venue_name})`,
        Prevendite: ev.myPresales,
        'Persone Tavoli': ev.myTablePx,
      }));
  }, [myEligibleEvents]);

  const myPersonalChartLabelById = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of myPersonalChartData) m.set(d.id, d.dateLabel);
    return m;
  }, [myPersonalChartData]);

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

        // Eligible nights for this peer based on THEIR assigned venues (last 10 past events for average)!
        const eligibleEventIds = new Set(
          reverseEvents
            .filter(
              (ev) =>
                !isEventActive({ event_date: ev.event_date }) &&
                (!hasPeerVenues || Boolean(ev.venue_id && peerVenues.has(ev.venue_id)))
            )
            .slice(0, 10)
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

  // Compute the referent with the most 1st-place finishes across all leaderboards
  const crownReferentId = useMemo<string | null>(() => {
    if (!data || data.referents.length === 0) return null;
    const stats = data.leaderboard_stats || [];
    const firstPlaces = new Map<string, number>();
    const totalPeopleByRef = new Map<string, number>();

    const awardWinner = (scores: Map<string, number>) => {
      let bestScore = 0;
      let winnerId: string | null = null;
      let tie = false;
      for (const [refId, val] of scores.entries()) {
        if (val <= 0) continue;
        if (val > bestScore) {
          bestScore = val;
          winnerId = refId;
          tie = false;
        } else if (val === bestScore) {
          tie = true;
        }
      }
      if (winnerId && !tie) {
        firstPlaces.set(winnerId, (firstPlaces.get(winnerId) || 0) + 1);
      }
    };

    // 1) Per-event leaderboards (people, presales, tables)
    for (const ev of reverseEvents) {
      const evStats = stats.filter((s) => s.event_id === ev.id);
      if (evStats.length === 0) continue;
      for (const metric of ['total_people', 'presales_qty', 'tables_count'] as const) {
        const m = new Map<string, number>();
        for (const s of evStats) {
          m.set(s.referent_id, (m.get(s.referent_id) || 0) + s[metric]);
        }
        awardWinner(m);
      }
    }

    // 2) Overall average & total leaderboards across the 3 metrics
    for (const mode of ['average', 'total'] as const) {
      for (const metric of ['people', 'presales', 'tables'] as const) {
        const m = new Map<string, number>();
        for (const peer of data.referents) {
          const peerVenues = new Set(peer.assigned_venue_ids || []);
          const hasPeerVenues = peerVenues.size > 0;
          const eligibleEventIds = new Set(
            reverseEvents
              .filter(
                (ev) =>
                  !isEventActive({ event_date: ev.event_date }) &&
                  (!hasPeerVenues || Boolean(ev.venue_id && peerVenues.has(ev.venue_id)))
              )
              .slice(0, 10)
              .map((ev) => ev.id)
          );
          let sum = 0;
          let totPeople = 0;
          for (const s of stats) {
            if (s.referent_id !== peer.id) continue;
            totPeople += s.total_people;
            if (mode === 'average' && !eligibleEventIds.has(s.event_id)) continue;
            sum +=
              metric === 'people'
                ? s.total_people
                : metric === 'presales'
                  ? s.presales_qty
                  : s.tables_count;
          }
          totalPeopleByRef.set(peer.id, totPeople);
          const val =
            mode === 'average'
              ? eligibleEventIds.size > 0
                ? Math.round((sum / eligibleEventIds.size) * 10) / 10
                : 0
              : sum;
          m.set(peer.id, val);
        }
        awardWinner(m);
      }
    }

    let topId: string | null = null;
    let topWins = 0;
    let topPeople = -1;
    for (const [refId, wins] of firstPlaces.entries()) {
      const ppl = totalPeopleByRef.get(refId) || 0;
      if (wins > topWins || (wins === topWins && ppl > topPeople)) {
        topId = refId;
        topWins = wins;
        topPeople = ppl;
      }
    }
    return topId;
  }, [data, reverseEvents]);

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
    { id: 'dashboard', label: 'Dashboard', shortLabel: 'Dashboard', icon: LayoutDashboard },
    { id: 'events', label: 'Serate', shortLabel: 'Serate', icon: CalendarDays },
    { id: 'buste', label: 'Buste & Saldi', shortLabel: 'Buste', icon: Wallet },
    ...(profile?.is_manager
      ? [
          {
            id: 'referents' as const,
            label: 'Referenti',
            shortLabel: 'Referenti',
            icon: ShieldCheck,
          },
        ]
      : []),
    {
      id: 'tasks',
      label: 'Task',
      shortLabel: 'Task',
      icon: CheckSquare,
      badge: openTasksCount > 0 ? openTasksCount : undefined,
    },
  ];

  // Serate tab computed data
  const filteredTeamEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return portal.fullEvents.filter((ev) => {
      if (q && !ev.title.toLowerCase().includes(q) && !ev.venue_name.toLowerCase().includes(q)) {
        return false;
      }
      const ss = portal.staffDataAdapter.summariesByEvent.get(ev.id);
      if (eventListFilter === 'OPEN_MANCANTI') return Boolean(ss && ss.totalMancanti > 0.01);
      if (eventListFilter === 'UNPAID_BUSTA') return Boolean(ss && ss.totalBustaUnpaid > 0.01);
      return true;
    });
  }, [portal.fullEvents, eventSearch, eventListFilter, portal.staffDataAdapter.summariesByEvent]);

  const { active: activeTeamEvents, past: pastTeamEvents } = useMemo(
    () => splitActiveAndPastEvents(filteredTeamEvents),
    [filteredTeamEvents]
  );

  const selectedTeamEvent = useMemo(
    () => (selectedEventId ? portal.fullEvents.find((e) => e.id === selectedEventId) || null : null),
    [selectedEventId, portal.fullEvents]
  );

  const venueColorMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const v of venues) m.set(v.name, v.color);
    return m;
  }, [venues]);

  const renderTeamEventCard = (ev: FullEvent, isActive: boolean) => {
    const ss = portal.staffDataAdapter.summariesByEvent.get(ev.id);
    const hasData = Boolean(ss && (ss.presales.length > 0 || ss.tables.length > 0));
    const vColor = venueColorMap.get(ev.venue_name) || '#0071E3';
    return (
      <button
        key={ev.id}
        type="button"
        onClick={() => setSelectedEventId(ev.id)}
        className="w-full text-left rounded-[16px] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 apple-press cursor-pointer transition-transform"
        style={{
          backgroundColor: 'var(--bg-surface)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="h-2 w-2 rounded-full shrink-0"
              style={{ backgroundColor: vColor }}
              aria-hidden="true"
            />
            <span className="text-[12px] font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
              {formatDateDayMonth(ev.event_date)}
            </span>
            <span className="text-[12px] truncate" style={{ color: 'var(--ink-secondary)' }}>
              {ev.venue_name}
            </span>
            {isActive && (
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
          <div className="mt-1 text-[16px] font-semibold truncate">{ev.title}</div>
          <div className="mt-0.5 text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
            {hasData && ss ? (
              <>
                {ss.membersRollup.length} PR · {formatInt(ss.pxPresales)} preve ·{' '}
                {formatInt(ss.tables.length)} tavoli ({formatInt(ss.pxTables)} px)
              </>
            ) : (
              'Nessuna prevendita o tavolo dei tuoi PR ancora registrato'
            )}
          </div>
        </div>

        {hasData && ss && (
          <div className="flex items-center gap-3 shrink-0 tabular-nums">
            <div className="text-right">
              <div className="text-[10px]" style={{ color: 'var(--ink-tertiary)' }}>
                Mancanti
              </div>
              <MancantiBadge value={ss.totalMancanti} />
            </div>
            <div className="text-right min-w-[68px]">
              <div className="text-[10px]" style={{ color: 'var(--ink-tertiary)' }}>
                Buste PR
              </div>
              <div className="text-[14px] font-bold" style={{ color: 'var(--accent)' }}>
                {formatEur(ss.totalBusta, true)}
              </div>
            </div>
          </div>
        )}
      </button>
    );
  };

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
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]"
              style={{
                backgroundColor: 'rgba(191, 90, 242, 0.14)',
              }}
            >
              <img
                src={`${import.meta.env.BASE_URL}logos/reverse-s.png`}
                alt="Reverse"
                className="h-6 w-6 object-contain"
              />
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
              <ReferentAvatar
                name={profile?.display_name || 'RV'}
                color={profile?.color || '#34C759'}
                avatarUrl={profile?.avatar_url}
                hasCrown={Boolean(profile?.id && profile.id === crownReferentId)}
                sizeClass="h-7 w-7"
                textClass="text-[11px]"
              />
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
          <ReferentAvatar
            name={profile?.display_name || 'RV'}
            color={profile?.color || '#34C759'}
            avatarUrl={profile?.avatar_url}
            hasCrown={Boolean(profile?.id && profile.id === crownReferentId)}
            sizeClass="h-8 w-8"
            textClass="text-[11px]"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-[14px] font-bold leading-tight truncate">
                {profile?.display_name || 'Reverse'}
              </span>
              {profile?.is_manager && (
                <span
                  className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold"
                  style={{
                    backgroundColor: 'rgba(255, 149, 0, 0.16)',
                    color: '#FF9500',
                  }}
                >
                  <Crown className="h-2.5 w-2.5" aria-hidden="true" />
                  Gestore
                </span>
              )}
            </div>
            <div className="text-[11px]" style={{ color: 'var(--ink-secondary)' }}>
              {profile?.is_manager ? 'Gestore Reverse' : 'Portale Referenti Reverse'}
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

        {/* ================================================================== */}
        {/* TAB 2 (DETAIL): SERATA SINGOLA O RACCOLTA SOLDI DA SERATA          */}
        {/* ================================================================== */}
        {activeTab === 'events' && selectedTeamEvent && cashEventId === selectedTeamEvent.id ? (
          <CashCollectionView
            events={portal.fullEvents}
            selectedEventId={cashEventId}
            onSelectEvent={setCashEventId}
            staffData={portal.staffDataAdapter}
            venues={portal.venuesList}
            canUndo={false}
            lastUndoLabel={null}
            onUndo={async () => {}}
            onOpenEventInStaff={() => setCashEventId(null)}
            onBack={() => setCashEventId(null)}
            hideEventSelector={true}
            excludeMemberId={profile?.staff_member_id || null}
          />
        ) : activeTab === 'events' && selectedTeamEvent ? (
          <StaffEventDetail
            event={selectedTeamEvent}
            mainSummary={undefined}
            ownerPromoterId="lollo"
            staffGroup={portal.staffDataAdapter.group}
            staffSummary={portal.staffDataAdapter.getEventSummary(selectedTeamEvent.id)}
            members={portal.staffDataAdapter.members}
            plans={portal.staffDataAdapter.plans}
            memberUsageScore={portal.staffDataAdapter.memberUsageScore}
            quickTablePrices={data?.quick_table_prices || [150, 200, 250, 300, 350, 400, 500]}
            canUndo={false}
            canRedo={false}
            lastUndoLabel={null}
            lastRedoLabel={null}
            onUndo={async () => {}}
            onRedo={async () => {}}
            onBack={() => {
              setCashEventId(null);
              setSelectedEventId(null);
            }}
            onTriggerTicketSmsSync={
              previewReferentId ? undefined : async () => setTicketSmsModalOpen(true)
            }
            onOpenCashCollection={() => setCashEventId(selectedTeamEvent.id)}
            onSyncPresalesToMain={async () => {}}
            onAddPresale={portal.staffDataAdapter.addStaffPresale}
            onUpdatePresale={portal.staffDataAdapter.updateStaffPresale}
            onDeletePresale={portal.staffDataAdapter.deleteStaffPresale}
            onAddTable={portal.staffDataAdapter.addStaffTable}
            onUpdateTable={portal.staffDataAdapter.updateStaffTable}
            onDeleteTable={portal.staffDataAdapter.deleteStaffTable}
            onSettleMemberCash={portal.staffDataAdapter.settleMemberCash}
            onToggleMemberBustaPaid={portal.staffDataAdapter.toggleMemberBustaPaid}
            onImportTicketSms={portal.staffDataAdapter.importTicketSmsPresales}
            onAssignMemberPlan={portal.assignMemberPlan}
            onQuickCreateMember={portal.quickCreateMember}
            hideOwnerMargin={true}
            ownStaffMemberId={profile?.staff_member_id || null}
          />
        ) : (
        <div className="mx-auto max-w-5xl px-4 lg:px-7 py-5 space-y-5">
          {/* ================================================================== */}
          {/* TAB 1: DASHBOARD (Classifica -> Dati Referente -> Reverse)         */}
          {/* ================================================================== */}
          {activeTab === 'dashboard' && (
            <div className="space-y-8">
              {/* --- 1. SEZIONE CLASSIFICA REFERENTI --- */}
              <section className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div>
                    <h1 className="text-[22px] font-bold tracking-tight flex items-center gap-2">
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px]"
                        style={{ backgroundColor: 'rgba(255, 149, 0, 0.14)' }}
                      >
                        <Trophy className="h-4.5 w-4.5" style={{ color: '#FF9500' }} aria-hidden="true" />
                      </span>
                      Classifica Referenti
                    </h1>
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
                      {reverseEvents.slice(0, 10).map((ev) => (
                        <option key={ev.id} value={ev.id}>
                          {formatDateDayMonth(ev.event_date)} · {ev.title} ({ev.venue_name})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {rankingMode === 'average' && (
                  <p className="text-[12px]" style={{ color: 'var(--ink-tertiary)' }}>
                    La media di ciascun referente è calcolata sugli ultimi 10 eventi passati dei
                    locali in cui lavora.
                  </p>
                )}

                <div className="space-y-2.5">
                  {leaderboardRows.map((row, idx) => {
                    const pos = idx + 1;
                    const rankBadge = RANK_BADGES[pos];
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
                          <ReferentAvatar
                            name={row.peer.display_name}
                            color={row.peer.color}
                            avatarUrl={row.peer.avatar_url}
                            hasCrown={row.peer.id === crownReferentId}
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[15px] font-semibold truncate">
                                {row.peer.display_name}
                              </span>
                              {rankBadge && (
                                <span
                                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold"
                                  style={{
                                    backgroundColor: `${row.peer.color || '#34C759'}22`,
                                    color: row.peer.color || '#34C759',
                                  }}
                                >
                                  <span aria-hidden="true">{rankBadge.emoji}</span>
                                  {rankBadge.label}
                                </span>
                              )}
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
              </section>

              {/* --- 2. SEZIONE DATI DEL REFERENTE (con soprannome + icona del suo colore) --- */}
              <section
                className="space-y-4 pt-6"
                style={{ borderTop: '0.5px solid var(--separator)' }}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px]"
                    style={{
                      backgroundColor: `${profile?.color || '#34C759'}22`,
                      color: profile?.color || '#34C759',
                    }}
                  >
                    <User className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-[19px] font-bold tracking-tight truncate">
                      {profile?.display_name || 'Il tuo andamento'}
                    </h2>
                  </div>
                </div>

                {/* Assigned Venues Badges */}
                <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
                  {assignedVenueSet.size > 0 ? (
                    Array.from(assignedVenueSet).map((vid) => (
                      <span
                        key={vid}
                        className="rounded-full px-3 py-1 font-semibold"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          color: 'var(--accent)',
                          boxShadow: 'var(--shadow-card)',
                        }}
                      >
                        {venuesById.get(vid)?.name || 'Locale'}
                      </span>
                    ))
                  ) : (
                    <span
                      className="rounded-full px-3 py-1 font-semibold"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--ink-primary)',
                        boxShadow: 'var(--shadow-card)',
                      }}
                    >
                      Tutti i locali
                    </span>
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
                          sub: `Ultime ${myPersonalKpis.avgNights} serate dei tuoi locali`,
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
                        <h3 className="mb-3 text-[14px] font-semibold">
                          Trend personale (solo i tuoi locali)
                        </h3>
                        <div className="h-[200px] w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={myPersonalChartData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                              <CartesianGrid strokeDasharray="3 3" stroke="var(--separator)" vertical={false} />
                              <XAxis
                                dataKey="id"
                                tickFormatter={(id) => myPersonalChartLabelById.get(String(id)) ?? ''}
                                tick={{ fontSize: 11, fill: 'var(--ink-tertiary)' }}
                              />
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
                  </>
                )}
              </section>

              {/* --- 3. SEZIONE REVERSE (con logo S viola acceso) --- */}
              <section
                className="space-y-4 pt-6"
                style={{ borderTop: '0.5px solid var(--separator)' }}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px]"
                      style={{
                        backgroundColor: 'rgba(191, 90, 242, 0.16)',
                        color: '#BF5AF2',
                      }}
                    >
                      <Users className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <h2 className="text-[19px] font-bold tracking-tight">Reverse</h2>
                    </div>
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
                      <h3 className="text-[14px] font-semibold">Ultime serate Reverse</h3>
                      <span className="text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                        Prevendite + Persone tavoli
                      </span>
                    </div>
                    <div className="h-[210px] w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={reverseChartData} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--separator)" vertical={false} />
                          <XAxis
                            dataKey="id"
                            tickFormatter={(id) => reverseChartLabelById.get(String(id)) ?? ''}
                            tick={{ fontSize: 11, fill: 'var(--ink-tertiary)' }}
                          />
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
              </section>
            </div>
          )}

          {/* ================================================================== */}
          {/* TAB 2 (LISTA): SERATE DEL REFERENTE E DEI SUOI PR                  */}
          {/* ================================================================== */}
          {activeTab === 'events' && !selectedTeamEvent && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h1 className="text-[22px] font-bold tracking-tight">Serate</h1>
                </div>

                {!previewReferentId && (
                  <button
                    type="button"
                    onClick={() => setTicketSmsModalOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[13px] font-semibold text-white apple-press cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    Aggiorna TicketSMS
                  </button>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <SegmentedControl<EventListFilter>
                  size="sm"
                  value={eventListFilter}
                  onChange={setEventListFilter}
                  options={[
                    { value: 'ALL', label: 'Tutte' },
                    { value: 'OPEN_MANCANTI', label: 'Mancanti aperti' },
                    { value: 'UNPAID_BUSTA', label: 'Buste da pagare' },
                  ]}
                />

                <div className="relative w-full sm:w-[260px]">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4"
                    style={{ color: 'var(--ink-tertiary)' }}
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    value={eventSearch}
                    onChange={(e) => setEventSearch(e.target.value)}
                    aria-label="Cerca serata o locale"
                    placeholder="Cerca serata o locale…"
                    className="apple-input w-full rounded-[10px] pl-9 pr-8 py-2 text-[16px] md:text-[13px]"
                  />
                  {eventSearch && (
                    <button
                      type="button"
                      onClick={() => setEventSearch('')}
                      aria-label="Svuota ricerca"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 cursor-pointer"
                      style={{ color: 'var(--ink-tertiary)' }}
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {activeTeamEvents.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-tertiary)' }}>
                    Serate attive ({activeTeamEvents.length})
                  </div>
                  {activeTeamEvents.map((ev) => renderTeamEventCard(ev, true))}
                </div>
              )}

              {pastTeamEvents.length > 0 && (
                <div className="space-y-2.5">
                  <div className="text-[12px] font-semibold uppercase tracking-wide" style={{ color: 'var(--ink-tertiary)' }}>
                    Serate passate ({pastTeamEvents.length})
                  </div>
                  {pastTeamEvents.map((ev) => renderTeamEventCard(ev, false))}
                </div>
              )}

              {filteredTeamEvents.length === 0 && (
                <div
                  className="rounded-[16px] p-8 text-center text-[14px]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-secondary)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  Nessuna serata trovata.
                </div>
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
          {/* TAB 4 (GESTORE): GESTIONE REFERENTI                                */}
          {/* ================================================================== */}
          {activeTab === 'referents' && profile?.is_manager && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h1 className="text-[22px] font-bold tracking-tight">Referenti &amp; PR</h1>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (previewReferentId) {
                        toast.info('Anteprima in sola lettura');
                        return;
                      }
                      setNewPrNameInput('');
                      setNewPrModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[13px] font-semibold apple-press cursor-pointer"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--ink-primary)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Nuovo PR
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (previewReferentId) {
                        toast.info('Anteprima in sola lettura');
                        return;
                      }
                      setEditingMgrRef(null);
                      setMgrName('');
                      setMgrPin(generateRandomPin());
                      setMgrMemberId('');
                      setMgrNewPrName('');
                      setMgrColor(
                        MANAGER_AVATAR_COLORS[
                          (data?.managed_referents?.length || 0) % MANAGER_AVATAR_COLORS.length
                        ]
                      );
                      setMgrAvatarUrl(null);
                      setMgrVenueIds(venues.filter((v) => !v.is_archived).map((v) => v.id));
                      setMgrActive(true);
                      setMgrModalOpen(true);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[13px] font-semibold text-white apple-press cursor-pointer"
                    style={{ backgroundColor: 'var(--accent)' }}
                  >
                    <UserPlus className="h-4 w-4" aria-hidden="true" />
                    Abilita referente
                  </button>
                </div>
              </div>

              {(data?.managed_referents || []).length === 0 ? (
                <div
                  className="rounded-[16px] p-8 text-center"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <Users className="mx-auto h-8 w-8 opacity-40" aria-hidden="true" />
                  <div className="mt-2 text-[15px] font-semibold">
                    Nessun referente abilitato da te
                  </div>
                  <p className="mt-1 text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                    Abilita uno dei tuoi PR per dargli accesso al Portale Referenti Reverse.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {(data?.managed_referents || []).map((ref) => {
                    const assignedNames = (ref.assigned_venue_ids || [])
                      .map((vid) => venuesById.get(vid)?.name)
                      .filter(Boolean) as string[];
                    return (
                      <div
                        key={ref.id}
                        className="rounded-[16px] p-4 space-y-3"
                        style={{
                          backgroundColor: 'var(--bg-surface)',
                          boxShadow: 'var(--shadow-card)',
                          opacity: ref.is_active ? 1 : 0.65,
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-3 min-w-0">
                            <ReferentAvatar
                              name={ref.display_name}
                              color={ref.color}
                              avatarUrl={ref.avatar_url}
                              hasCrown={ref.id === crownReferentId}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <h4 className="text-[15px] font-semibold truncate">
                                  {ref.display_name}
                                </h4>
                                {!ref.is_active && (
                                  <span
                                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                    style={{
                                      backgroundColor: 'var(--status-red-bg)',
                                      color: 'var(--status-red)',
                                    }}
                                  >
                                    Disattivo
                                  </span>
                                )}
                              </div>
                              <div
                                className="text-[12px] truncate"
                                style={{ color: 'var(--ink-secondary)' }}
                              >
                                {ref.email}
                              </div>
                            </div>
                          </div>

                          {!previewReferentId && (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMgrRef(ref);
                                  setMgrName(ref.display_name);
                                  setMgrPin('');
                                  setMgrMemberId(ref.staff_member_id || '');
                                  setMgrNewPrName('');
                                  setMgrColor(ref.color || MANAGER_AVATAR_COLORS[0]);
                                  setMgrAvatarUrl(ref.avatar_url || null);
                                  setMgrVenueIds(ref.assigned_venue_ids || []);
                                  setMgrActive(ref.is_active);
                                  setMgrModalOpen(true);
                                }}
                                aria-label="Modifica referente"
                                className="flex h-8 w-8 items-center justify-center rounded-[8px] apple-press cursor-pointer"
                                style={{
                                  backgroundColor: 'var(--bg-surface-secondary)',
                                  color: 'var(--ink-secondary)',
                                }}
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (
                                    window.confirm(
                                      `Eliminare definitivamente l'account referente "${ref.display_name}"?`
                                    )
                                  ) {
                                    portal.deleteManagedReferent(ref.id);
                                  }
                                }}
                                aria-label="Elimina referente"
                                className="flex h-8 w-8 items-center justify-center rounded-[8px] apple-press cursor-pointer"
                                style={{
                                  backgroundColor: 'var(--status-red-bg)',
                                  color: 'var(--status-red)',
                                }}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="pt-1 flex flex-wrap items-center gap-1 text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                          <MapPin className="h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                          {assignedNames.length > 0 ? (
                            assignedNames.map((name) => (
                              <span
                                key={name}
                                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                                style={{
                                  backgroundColor: 'var(--bg-surface-secondary)',
                                  color: 'var(--ink-primary)',
                                }}
                              >
                                {name}
                              </span>
                            ))
                          ) : (
                            <span>Tutti i locali</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* I miei PR (team del Gestore) */}
              <div
                className="space-y-3 pt-4"
                style={{ borderTop: '0.5px solid var(--separator)' }}
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-[16px] font-bold tracking-tight">
                    I miei PR (
                    {
                      portal.staffDataAdapter.members.filter(
                        (m) => !m.is_self && m.id !== profile?.staff_member_id
                      ).length
                    }
                    )
                  </h2>
                </div>
                {portal.staffDataAdapter.members.filter(
                  (m) => !m.is_self && m.id !== profile?.staff_member_id
                ).length === 0 ? (
                  <div
                    className="rounded-[14px] p-5 text-center text-[13px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--ink-secondary)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    Nessun PR nel tuo team. Tocca <strong>Nuovo PR</strong> per aggiungerne uno.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {portal.staffDataAdapter.members
                      .filter((m) => !m.is_self && m.id !== profile?.staff_member_id)
                      .map((m) => {
                        const isRef = (data?.managed_referents || []).some(
                          (r) => r.staff_member_id === m.id
                        );
                        return (
                          <div
                            key={m.id}
                            className="rounded-[13px] px-3.5 py-2.5 flex items-center justify-between gap-2"
                            style={{
                              backgroundColor: 'var(--bg-surface)',
                              boxShadow: 'var(--shadow-card)',
                            }}
                          >
                            <div className="min-w-0">
                              <div className="text-[14px] font-semibold truncate">
                                {m.nickname?.trim() || m.full_name}
                              </div>
                              {m.nickname && m.nickname !== m.full_name && (
                                <div
                                  className="text-[11px] truncate"
                                  style={{ color: 'var(--ink-tertiary)' }}
                                >
                                  {m.full_name}
                                </div>
                              )}
                            </div>
                            {isRef && (
                              <span
                                className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                style={{
                                  backgroundColor: 'var(--status-green-bg)',
                                  color: 'var(--status-green)',
                                }}
                              >
                                Referente
                              </span>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ================================================================== */}
          {/* TAB 5: TASK & LISTE PR                                             */}
          {/* ================================================================== */}
          {activeTab === 'tasks' && (
            <div className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h1 className="text-[22px] font-bold tracking-tight">Task &amp; Liste PR</h1>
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
                    Non ci sono altri task in questa sezione al momento.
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
                              <LinkifiedText text={task.description} />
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
                                  Riapri task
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
        )}
      </main>

      {/* Mobile Apple Bottom Bar */}
      <nav
        aria-label="Navigazione inferiore Referenti"
        className={`lg:hidden fixed bottom-0 inset-x-0 z-30 apple-chrome grid ${
          navItems.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
        } px-0.5 pt-1.5`}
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
              onClick={() => {
                if (item.id === 'events' && activeTab === 'events' && selectedEventId) {
                  setSelectedEventId(null);
                }
                setActiveTab(item.id);
              }}
              className="relative flex flex-col items-center justify-center gap-0.5 py-1 apple-press cursor-pointer"
              style={{
                color: active ? 'var(--accent)' : 'var(--ink-secondary)',
              }}
            >
              <div className="relative">
                <Icon className="h-[20px] w-[20px]" aria-hidden="true" />
                {item.badge !== undefined && (
                  <span
                    className="absolute -top-1 -right-2 min-w-[15px] rounded-full px-1 text-[9px] font-bold text-white text-center leading-[15px]"
                    style={{ backgroundColor: '#FF3B30' }}
                  >
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[9.5px] font-semibold tracking-tight truncate max-w-full px-0.5">
                {item.shortLabel}
              </span>
            </button>
          );
        })}
      </nav>

      <TicketSmsIosModal
        open={ticketSmsModalOpen}
        onClose={() => setTicketSmsModalOpen(false)}
        syncStatus={null}
        onRefreshNow={() => portal.fetchPortal(false)}
        referentName={profile?.display_name || 'Referente'}
      />

      {/* MODAL (GESTORE): CREATE / EDIT MANAGED REFERENT */}
      <AppleModal
        open={mgrModalOpen}
        onClose={() => setMgrModalOpen(false)}
        title={editingMgrRef ? `Modifica ${editingMgrRef.display_name}` : 'Abilita nuovo referente'}
      >
        <div className="space-y-4">
          {!editingMgrRef ? (
            <>
              {portal.staffDataAdapter.members.filter((m) => !m.is_self).length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Scegli un PR del tuo team (opzionale)
                  </label>
                  <select
                    value={mgrMemberId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setMgrMemberId(id);
                      const found = portal.staffDataAdapter.members.find((m) => m.id === id);
                      if (found) {
                        setMgrName(found.nickname?.trim() || found.full_name.trim());
                        setMgrNewPrName('');
                      }
                    }}
                    className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface-secondary)',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    <option value="">— Oppure crea un nuovo PR qui sotto —</option>
                    {portal.staffDataAdapter.members
                      .filter((m) => !m.is_self && m.id !== profile?.staff_member_id)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nickname?.trim() || m.full_name}
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {!mgrMemberId && (
                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Nome PR / Referente
                  </label>
                  <input
                    type="text"
                    value={mgrNewPrName}
                    onChange={(e) => {
                      setMgrNewPrName(e.target.value);
                      setMgrName(e.target.value);
                    }}
                    placeholder="Es. Marco Rossi"
                    className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface-secondary)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </div>
              )}

              <div
                className="rounded-[13px] p-3.5 flex items-center justify-between gap-3"
                style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
              >
                <div>
                  <div
                    className="text-[11px] font-semibold flex items-center gap-1"
                    style={{ color: 'var(--ink-secondary)' }}
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    PIN generato automaticamente
                  </div>
                  <div className="mt-0.5 text-[22px] font-bold tracking-[0.22em] tabular-nums">
                    {mgrPin}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMgrPin(generateRandomPin())}
                  className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-[12px] font-semibold apple-press cursor-pointer"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--ink-primary)',
                    boxShadow: 'var(--shadow-card)',
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Rigenera
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                  Nome visualizzato
                </label>
                <input
                  type="text"
                  value={mgrName}
                  onChange={(e) => setMgrName(e.target.value)}
                  className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface-secondary)',
                    color: 'var(--ink-primary)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label
                    className="text-[12px] font-semibold flex items-center gap-1.5"
                    style={{ color: 'var(--ink-secondary)' }}
                  >
                    <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                    Reimposta PIN (opzionale)
                  </label>
                  <button
                    type="button"
                    onClick={() => setMgrPin(generateRandomPin())}
                    className="inline-flex items-center gap-1 text-[12px] font-semibold cursor-pointer"
                    style={{ color: 'var(--accent)' }}
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    Genera nuovo PIN
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={mgrPin}
                  onChange={(e) => setMgrPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Lascia vuoto per mantenere l’attuale"
                  className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] tabular-nums tracking-[0.2em] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface-secondary)',
                    color: 'var(--ink-primary)',
                  }}
                />
              </div>
            </>
          )}

          {/* Avatar Photo & Color */}
          <div className="space-y-2.5">
            <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              Immagine profilo &amp; colore
            </label>
            <div className="flex items-center gap-3">
              <ReferentAvatar
                name={mgrName || mgrNewPrName || 'RV'}
                color={mgrColor}
                avatarUrl={mgrAvatarUrl}
                sizeClass="h-14 w-14"
                textClass="text-[16px]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={mgrAvatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    try {
                      const compressed = await compressAvatarFile(file);
                      setMgrAvatarUrl(compressed);
                    } catch (err) {
                      toast.error(err instanceof Error ? err.message : 'Errore caricamento foto');
                    }
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => mgrAvatarInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-[12px] font-semibold apple-press cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-subtle)',
                    color: 'var(--accent)',
                  }}
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  {mgrAvatarUrl ? 'Cambia foto' : 'Carica foto'}
                </button>
                {mgrAvatarUrl && (
                  <button
                    type="button"
                    onClick={() => setMgrAvatarUrl(null)}
                    className="inline-flex items-center gap-1 rounded-[10px] px-2.5 py-2 text-[12px] font-medium apple-press cursor-pointer"
                    style={{
                      backgroundColor: 'var(--status-red-bg)',
                      color: 'var(--status-red)',
                    }}
                  >
                    Rimuovi
                  </button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {MANAGER_AVATAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setMgrColor(c)}
                  aria-label={`Colore ${c}`}
                  className="h-7 w-7 rounded-full cursor-pointer apple-press"
                  style={{
                    backgroundColor: c,
                    boxShadow: mgrColor === c ? `0 0 0 2px var(--bg-surface), 0 0 0 4px ${c}` : 'none',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Assigned Venues */}
          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              Locali in cui lavora
            </label>
            <div className="flex flex-wrap gap-1.5">
              {venues
                .filter((v) => !v.is_archived)
                .map((v) => {
                  const selected = mgrVenueIds.includes(v.id);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() =>
                        setMgrVenueIds((prev) =>
                          prev.includes(v.id) ? prev.filter((x) => x !== v.id) : [...prev, v.id]
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium cursor-pointer apple-press transition-colors"
                      style={{
                        backgroundColor: selected ? 'var(--accent)' : 'var(--bg-surface-secondary)',
                        color: selected ? '#fff' : 'var(--ink-primary)',
                      }}
                    >
                      {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                      {v.name}
                    </button>
                  );
                })}
            </div>
          </div>

          {editingMgrRef && (
            <div
              className="flex items-center justify-between rounded-[12px] px-3.5 py-2.5"
              style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
            >
              <div>
                <div className="text-[14px] font-medium">Account attivo</div>
                <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                  Se disattivo non può accedere al portale
                </div>
              </div>
              <AppleSwitch checked={mgrActive} onChange={setMgrActive} />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setMgrModalOpen(false)}
              className="rounded-[11px] px-4 py-2.5 text-[14px] font-medium cursor-pointer"
              style={{ color: 'var(--ink-secondary)' }}
            >
              Annulla
            </button>
            <button
              type="button"
              disabled={mgrSaving || (!mgrName.trim() && !mgrNewPrName.trim())}
              onClick={async () => {
                setMgrSaving(true);
                try {
                  if (editingMgrRef) {
                    const finalName = mgrName.trim() || editingMgrRef.display_name;
                    const nextPin = mgrPin.trim();
                    const ok = await portal.updateManagedReferent({
                      id: editingMgrRef.id,
                      display_name: finalName,
                      pin: nextPin || undefined,
                      color: mgrColor,
                      avatar_url: mgrAvatarUrl,
                      assigned_venue_ids: mgrVenueIds,
                      is_active: mgrActive,
                    });
                    if (ok) {
                      setMgrModalOpen(false);
                      if (nextPin) {
                        setMgrCreds({ displayName: finalName, pin: nextPin, isReset: true });
                      }
                    }
                  } else {
                    const finalName = (mgrName || mgrNewPrName).trim();
                    const pinToUse = mgrPin.trim() || generateRandomPin();
                    const ok = await portal.createManagedReferent({
                      display_name: finalName,
                      pin: pinToUse,
                      staff_member_id: mgrMemberId || null,
                      new_pr_name: mgrMemberId ? undefined : mgrNewPrName.trim() || finalName,
                      color: mgrColor,
                      avatar_url: mgrAvatarUrl,
                      assigned_venue_ids: mgrVenueIds,
                    });
                    if (ok) {
                      setMgrModalOpen(false);
                      setMgrCreds({ displayName: finalName, pin: pinToUse });
                    }
                  }
                } finally {
                  setMgrSaving(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-[11px] px-4 py-2.5 text-[14px] font-semibold text-white apple-press cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {mgrSaving ? 'Salvataggio…' : editingMgrRef ? 'Salva modifiche' : 'Abilita referente'}
            </button>
          </div>
        </div>
      </AppleModal>

      {/* MODAL (GESTORE): SHOW PIN & COPY WHATSAPP INVITE */}
      <AppleModal
        open={Boolean(mgrCreds)}
        onClose={() => setMgrCreds(null)}
        title={
          mgrCreds?.isReset
            ? `Nuovo PIN per ${mgrCreds.displayName}`
            : `${mgrCreds?.displayName || 'Referente'} abilitato!`
        }
      >
        {mgrCreds && (
          <div className="space-y-4">
            <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
              Condividi questo PIN con <strong>{mgrCreds.displayName}</strong> per accedere al
              Portale Referenti Reverse.
            </p>
            <div
              className="rounded-[14px] p-4 text-center space-y-1"
              style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
            >
              <div className="text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                PIN DI ACCESSO (6 CIFRE)
              </div>
              <div className="text-[32px] font-bold tracking-[0.26em] tabular-nums">
                {mgrCreds.pin}
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                const msg = `Ciao ${mgrCreds.displayName}! Ecco l’accesso al Portale Referenti Reverse:\n🔗 https://lorenzo-biondi-06.github.io/lollo-ciccio/\n👤 Seleziona "Referenti Reverse" → ${mgrCreds.displayName}\n🔑 PIN: ${mgrCreds.pin}`;
                try {
                  await navigator.clipboard.writeText(msg);
                  toast.success('Messaggio di accesso copiato!');
                } catch {
                  toast.error('Impossibile copiare');
                }
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-[11px] px-4 py-2.5 text-[14px] font-semibold text-white apple-press cursor-pointer"
              style={{ backgroundColor: '#34C759' }}
            >
              <Copy className="h-4 w-4" aria-hidden="true" />
              Copia messaggio WhatsApp
            </button>
          </div>
        )}
      </AppleModal>

      {/* MODAL: NUOVO PR */}
      <AppleModal
        open={newPrModalOpen}
        onClose={() => setNewPrModalOpen(false)}
        title="Nuovo PR nel tuo team"
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              Nome e cognome / soprannome PR
            </label>
            <input
              type="text"
              value={newPrNameInput}
              onChange={(e) => setNewPrNameInput(e.target.value)}
              placeholder="Es. Marco Rossi"
              className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface-secondary)',
                color: 'var(--ink-primary)',
              }}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setNewPrModalOpen(false)}
              className="rounded-[11px] px-4 py-2.5 text-[14px] font-medium cursor-pointer"
              style={{ color: 'var(--ink-secondary)' }}
            >
              Annulla
            </button>
            <button
              type="button"
              disabled={creatingPr || !newPrNameInput.trim()}
              onClick={async () => {
                setCreatingPr(true);
                try {
                  const created = await portal.quickCreateMember(newPrNameInput.trim());
                  if (created) {
                    setNewPrModalOpen(false);
                    setNewPrNameInput('');
                  }
                } finally {
                  setCreatingPr(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-[11px] px-4 py-2.5 text-[14px] font-semibold text-white apple-press cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {creatingPr ? 'Creazione…' : 'Crea PR'}
            </button>
          </div>
        </div>
      </AppleModal>
    </div>
  );
}
