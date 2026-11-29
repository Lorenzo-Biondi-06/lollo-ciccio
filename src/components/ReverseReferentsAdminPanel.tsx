import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Crown,
  Eye,
  KeyRound,
  ListChecks,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Target,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { AppleModal, AppleSwitch, SegmentedControl } from './ui/AppleControls';
import { ReferentAvatar } from './ui/ReferentAvatar';
import { LinkifiedText } from './LinkifiedText';
import { compressAvatarFile } from '../lib/avatar';
import { formatDateDayMonth } from '../lib/format';
import type { useReverseReferentsAdmin } from '../hooks/useReverseReferentsAdmin';
import type { FullEvent, Venue } from '../types';
import type { StaffMember } from '../types/staff';
import type {
  ReverseReferent,
  ReverseTask,
  ReverseTaskCategory,
  ReverseTaskPriority,
} from '../types/referents';

type AdminSubTab = 'my_tasks' | 'audit' | 'tasks' | 'accounts';

const AVATAR_COLORS = [
  '#34C759',
  '#0071E3',
  '#5856D6',
  '#FF9500',
  '#FF2D55',
  '#AF52DE',
  '#00C7BE',
  '#FF3B30',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'RV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function generateRandomPin(): string {
  const arr = new Uint32Array(1);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

function getMemberDisplayName(member: StaffMember): string {
  return member.nickname?.trim() || member.full_name.trim();
}

const CATEGORY_META: Record<ReverseTaskCategory, { label: string; bg: string; color: string }> = {
  lista_pr: { label: 'Lista PR', bg: 'rgba(88, 86, 214, 0.14)', color: '#5856D6' },
  compito: { label: 'Task', bg: 'var(--accent-subtle)', color: 'var(--accent)' },
  avviso: { label: 'Avviso', bg: 'var(--status-amber-bg)', color: 'var(--status-amber)' },
};

const STATUS_META: Record<ReverseTask['status'], { label: string; bg: string; color: string }> = {
  da_fare: { label: 'Da fare', bg: 'var(--bg-surface-secondary)', color: 'var(--ink-secondary)' },
  in_corso: { label: 'In corso', bg: 'var(--accent-subtle)', color: 'var(--accent)' },
  in_attesa: { label: 'In attesa terzi', bg: 'var(--status-amber-bg)', color: 'var(--status-amber)' },
  completato: { label: 'Completato', bg: 'var(--status-green-bg)', color: 'var(--status-green)' },
  respinto: { label: 'Respinto', bg: 'var(--status-red-bg)', color: 'var(--status-red)' },
};

const PRIORITY_META: Record<ReverseTaskPriority, { label: string; bg: string; color: string; rank: number }> = {
  alta: { label: 'Alta', bg: 'var(--status-red-bg)', color: 'var(--status-red)', rank: 0 },
  normale: { label: 'Normale', bg: 'var(--accent-subtle)', color: 'var(--accent)', rank: 1 },
  bassa: { label: 'Bassa', bg: 'var(--bg-surface-secondary)', color: 'var(--ink-secondary)', rank: 2 },
};

export function ReverseReferentsAdminPanel({
  admin,
  members,
  venues,
  events,
  onPreviewReferent,
}: {
  admin: ReturnType<typeof useReverseReferentsAdmin>;
  members: StaffMember[];
  venues: Venue[];
  events: FullEvent[];
  onPreviewReferent: (referentId: string) => void;
}) {
  const [subTab, setSubTab] = useState<AdminSubTab>(() =>
    admin.pendingAuditCount > 0 ? 'audit' : 'my_tasks'
  );

  // Referent Modal State
  const [refModalOpen, setRefModalOpen] = useState(false);
  const [editingRef, setEditingRef] = useState<ReverseReferent | null>(null);
  const [refName, setRefName] = useState('');
  const [refPin, setRefPin] = useState('');
  const [refMemberId, setRefMemberId] = useState<string>('');
  const [prSearch, setPrSearch] = useState('');
  const [refColor, setRefColor] = useState(AVATAR_COLORS[0]);
  const [refAvatarUrl, setRefAvatarUrl] = useState<string | null>(null);
  const [refIsManager, setRefIsManager] = useState(false);
  const [refVenueIds, setRefVenueIds] = useState<string[]>([]);
  const [refAuditRate, setRefAuditRate] = useState(25);
  const [refActive, setRefActive] = useState(true);
  const [refSaving, setRefSaving] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [createdCreds, setCreatedCreds] = useState<{
    displayName: string;
    pin: string;
    isReset?: boolean;
  } | null>(null);

  // Task Modal State
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ReverseTask | null>(null);
  const [taskIsPersonal, setTaskIsPersonal] = useState(false);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskCategory, setTaskCategory] = useState<ReverseTaskCategory>('compito');
  const [taskPriority, setTaskPriority] = useState<ReverseTaskPriority>('normale');
  const [taskStatus, setTaskStatus] = useState<ReverseTask['status']>('da_fare');
  const [taskSortOrder, setTaskSortOrder] = useState<string>('');
  const [taskArea, setTaskArea] = useState('');
  const [taskTargetVenue, setTaskTargetVenue] = useState('');
  const [taskMarketingGoal, setTaskMarketingGoal] = useState('');
  const [taskWaitingOn, setTaskWaitingOn] = useState('');
  const [taskAssignee, setTaskAssignee] = useState<string>('');
  const [taskEventId, setTaskEventId] = useState<string>('');
  const [taskDueDate, setTaskDueDate] = useState<string>('');
  const [taskSaving, setTaskSaving] = useState(false);

  // Audit Rejection Note State
  const [rejectingTaskId, setRejectingTaskId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState('');

  // Task filters
  const [myTaskFilter, setMyTaskFilter] = useState<'OPEN' | 'WAITING' | 'DONE' | 'ALL'>('OPEN');
  const [taskFilter, setTaskFilter] = useState<'OPEN' | 'DONE' | 'ALL'>('OPEN');

  const activeVenues = useMemo(() => venues.filter((v) => !v.is_archived), [venues]);
  const membersById = useMemo(() => {
    const m = new Map<string, StaffMember>();
    for (const row of members) m.set(row.id, row);
    return m;
  }, [members]);
  const referentsById = useMemo(() => {
    const m = new Map<string, ReverseReferent>();
    for (const r of admin.referents) m.set(r.id, r);
    return m;
  }, [admin.referents]);
  const venuesById = useMemo(() => {
    const m = new Map<string, Venue>();
    for (const v of venues) m.set(v.id, v);
    return m;
  }, [venues]);

  const existingReferentMemberIds = useMemo(() => {
    const s = new Set<string>();
    for (const r of admin.referents) {
      if (r.staff_member_id) s.add(r.staff_member_id);
    }
    return s;
  }, [admin.referents]);

  const searchableMembers = useMemo(() => {
    const q = prSearch.trim().toLowerCase();
    return members
      .filter((m) => !m.is_self)
      .filter((m) => {
        if (!q) return true;
        if (m.full_name.toLowerCase().includes(q)) return true;
        if (m.nickname && m.nickname.toLowerCase().includes(q)) return true;
        if (Array.isArray(m.aliases) && m.aliases.some((a) => a.toLowerCase().includes(q))) {
          return true;
        }
        return false;
      })
      .sort((a, b) => getMemberDisplayName(a).localeCompare(getMemberDisplayName(b), 'it'));
  }, [members, prSearch]);

  const selectedMember = refMemberId ? membersById.get(refMemberId) || null : null;

  const openCreateReferent = () => {
    setEditingRef(null);
    setRefName('');
    setRefPin(generateRandomPin());
    setRefMemberId('');
    setPrSearch('');
    setRefColor(AVATAR_COLORS[admin.referents.length % AVATAR_COLORS.length]);
    setRefAvatarUrl(null);
    setRefIsManager(false);
    setRefVenueIds(activeVenues.map((v) => v.id));
    setRefAuditRate(25);
    setRefActive(true);
    setRefModalOpen(true);
  };

  const openEditReferent = (ref: ReverseReferent) => {
    setEditingRef(ref);
    setRefName(ref.display_name);
    setRefPin('');
    setRefMemberId(ref.staff_member_id || '');
    setPrSearch('');
    setRefColor(ref.color || AVATAR_COLORS[0]);
    setRefAvatarUrl(ref.avatar_url || null);
    setRefIsManager(Boolean(ref.is_manager));
    setRefVenueIds(ref.assigned_venue_ids || []);
    setRefAuditRate(Math.round((ref.audit_sample_rate ?? 0.25) * 100));
    setRefActive(ref.is_active);
    setRefModalOpen(true);
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressAvatarFile(file);
      setRefAvatarUrl(compressed);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Errore caricamento foto');
    }
  };

  const toggleVenue = (id: string) => {
    setRefVenueIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSaveReferent = async () => {
    setRefSaving(true);
    try {
      if (editingRef) {
        const finalName = refName.trim() || editingRef.display_name;
        const nextPin = refPin.trim();
        const ok = await admin.updateReferent({
          id: editingRef.id,
          display_name: finalName,
          pin: nextPin || undefined,
          staff_member_id: refMemberId || null,
          color: refColor,
          avatar_url: refAvatarUrl,
          is_manager: refIsManager,
          assigned_venue_ids: refVenueIds,
          audit_sample_rate: Math.min(1, Math.max(0, refAuditRate / 100)),
          is_active: refActive,
        });
        if (ok) {
          setRefModalOpen(false);
          if (nextPin) {
            setCreatedCreds({ displayName: finalName, pin: nextPin, isReset: true });
          }
        }
      } else {
        if (!selectedMember) return;
        const autoName = getMemberDisplayName(selectedMember);
        const pinToUse = refPin.trim() || generateRandomPin();
        const created = await admin.createReferent({
          display_name: autoName,
          pin: pinToUse,
          staff_member_id: selectedMember.id,
          color: refColor,
          avatar_url: refAvatarUrl,
          is_manager: refIsManager,
          assigned_venue_ids: refVenueIds,
          audit_sample_rate: Math.min(1, Math.max(0, refAuditRate / 100)),
        });
        if (created) {
          setRefModalOpen(false);
          setCreatedCreds({ displayName: autoName, pin: pinToUse });
        }
      }
    } finally {
      setRefSaving(false);
    }
  };

  const copyCredentialsMessage = async (displayName: string, pin: string) => {
    const msg = `Ciao ${displayName}! Ecco l’accesso al Portale Referenti Reverse:\n🔗 https://lorenzo-biondi-06.github.io/lollo-ciccio/\n👤 Seleziona "Referenti Reverse" → ${displayName}\n🔑 PIN: ${pin}`;
    try {
      await navigator.clipboard.writeText(msg);
      toast.success('Messaggio di accesso copiato!');
    } catch {
      toast.error('Impossibile copiare negli appunti');
    }
  };

  const openCreateTask = (personalDefault = subTab === 'my_tasks') => {
    setEditingTask(null);
    setTaskIsPersonal(personalDefault);
    setTaskTitle('');
    setTaskDesc('');
    setTaskCategory(personalDefault ? 'compito' : 'lista_pr');
    setTaskPriority('normale');
    setTaskStatus('da_fare');
    setTaskSortOrder(
      personalDefault ? String(personalTasks.length + 1) : ''
    );
    setTaskArea('');
    setTaskTargetVenue('');
    setTaskMarketingGoal('');
    setTaskWaitingOn('');
    setTaskAssignee('');
    setTaskEventId('');
    setTaskDueDate('');
    setTaskModalOpen(true);
  };

  const openEditTask = (t: ReverseTask, forceDelegateToReferents = false) => {
    setEditingTask(t);
    setTaskIsPersonal(forceDelegateToReferents ? false : Boolean(t.is_personal));
    setTaskTitle(t.title);
    setTaskDesc(t.description);
    setTaskCategory(t.category);
    setTaskPriority(t.priority);
    setTaskStatus(forceDelegateToReferents ? 'da_fare' : t.status);
    setTaskSortOrder(t.sort_order && t.sort_order > 0 ? String(t.sort_order) : '');
    setTaskArea(t.area || '');
    setTaskTargetVenue(t.target_venue || '');
    setTaskMarketingGoal(t.marketing_goal || '');
    setTaskWaitingOn(t.waiting_on || '');
    setTaskAssignee(t.assigned_referent_id || '');
    setTaskEventId(t.event_id || '');
    setTaskDueDate(t.due_date || '');
    setTaskModalOpen(true);
  };

  const handleSaveTask = async () => {
    if (!taskTitle.trim()) return;
    setTaskSaving(true);
    try {
      const parsedOrder = parseInt(taskSortOrder, 10);
      const sortOrderVal = Number.isFinite(parsedOrder) && parsedOrder >= 0 ? parsedOrder : 0;

      if (editingTask) {
        const ok = await admin.updateTask(editingTask.id, {
          is_personal: taskIsPersonal,
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          category: taskIsPersonal ? 'compito' : taskCategory,
          priority: taskPriority,
          status: taskIsPersonal ? taskStatus : editingTask.is_personal ? 'da_fare' : editingTask.status,
          sort_order: sortOrderVal,
          area: taskArea.trim(),
          target_venue: taskTargetVenue.trim(),
          marketing_goal: taskMarketingGoal.trim(),
          waiting_on: taskWaitingOn.trim(),
          assigned_referent_id: taskIsPersonal ? null : taskAssignee || null,
          event_id: taskIsPersonal ? null : taskEventId || null,
          due_date: taskIsPersonal ? null : taskDueDate || null,
        });
        if (ok) {
          if (editingTask.is_personal && !taskIsPersonal) {
            toast.success('Task assegnato ai referenti Reverse!');
          }
          setTaskModalOpen(false);
        }
      } else {
        const ok = await admin.createTask({
          is_personal: taskIsPersonal,
          title: taskTitle.trim(),
          description: taskDesc.trim(),
          category: taskIsPersonal ? 'compito' : taskCategory,
          priority: taskPriority,
          status: taskIsPersonal ? taskStatus : 'da_fare',
          sort_order: sortOrderVal,
          area: taskArea.trim(),
          target_venue: taskTargetVenue.trim(),
          marketing_goal: taskMarketingGoal.trim(),
          waiting_on: taskWaitingOn.trim(),
          assigned_referent_id: taskIsPersonal ? null : taskAssignee || null,
          event_id: taskIsPersonal ? null : taskEventId || null,
          due_date: taskIsPersonal ? null : taskDueDate || null,
        });
        if (ok) setTaskModalOpen(false);
      }
    } finally {
      setTaskSaving(false);
    }
  };

  const personalTasks = useMemo(() => {
    return admin.tasks
      .filter((t) => Boolean(t.is_personal))
      .slice()
      .sort((a, b) => {
        const aDone = a.status === 'completato' ? 1 : 0;
        const bDone = b.status === 'completato' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        const aOrd = a.sort_order && a.sort_order > 0 ? a.sort_order : 9999;
        const bOrd = b.sort_order && b.sort_order > 0 ? b.sort_order : 9999;
        if (aOrd !== bOrd) return aOrd - bOrd;
        return PRIORITY_META[a.priority].rank - PRIORITY_META[b.priority].rank;
      });
  }, [admin.tasks]);

  const filteredPersonalTasks = useMemo(() => {
    return personalTasks.filter((t) => {
      if (myTaskFilter === 'OPEN') return t.status !== 'completato';
      if (myTaskFilter === 'WAITING') return t.status === 'in_attesa' || Boolean(t.waiting_on?.trim());
      if (myTaskFilter === 'DONE') return t.status === 'completato';
      return true;
    });
  }, [personalTasks, myTaskFilter]);

  const referentTasks = useMemo(
    () => admin.tasks.filter((t) => !t.is_personal),
    [admin.tasks]
  );

  const filteredTasks = useMemo(() => {
    return referentTasks.filter((t) => {
      if (taskFilter === 'OPEN') return t.status !== 'completato';
      if (taskFilter === 'DONE') return t.status === 'completato';
      return true;
    });
  }, [referentTasks, taskFilter]);

  const auditedHistory = useMemo(
    () => admin.tasks.filter((t) => t.audit_status === 'verified' || t.audit_status === 'rejected'),
    [admin.tasks]
  );

  return (
    <div className="space-y-4">
      {/* Header & Sub-tab Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SegmentedControl
          value={subTab}
          onChange={setSubTab}
          options={[
            {
              value: 'my_tasks',
              label: `Mie Task (${personalTasks.filter((t) => t.status !== 'completato').length})`,
            },
            {
              value: 'tasks',
              label: `Task Ref (${referentTasks.filter((t) => t.status !== 'completato').length})`,
            },
            {
              value: 'audit',
              label:
                admin.pendingAuditCount > 0
                  ? `Supervisione (${admin.pendingAuditCount})`
                  : 'Supervisione',
            },
            { value: 'accounts', label: `Account (${admin.referents.length})` },
          ]}
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openCreateTask(subTab === 'my_tasks')}
            className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-[13px] font-semibold apple-press cursor-pointer"
            style={{
              backgroundColor: 'var(--bg-surface)',
              color: 'var(--ink-primary)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nuovo task
          </button>
          <button
            type="button"
            onClick={openCreateReferent}
            className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-[13px] font-semibold text-white apple-press cursor-pointer"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            <UserPlus className="h-4 w-4" aria-hidden="true" />
            Nuovo referente
          </button>
        </div>
      </div>

      {/* 0. LE MIE TASK (SOLO LOLLO) */}
      {subTab === 'my_tasks' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="inline-flex items-center gap-1 rounded-[10px] p-1 overflow-x-auto max-w-full"
              style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
            >
              {(
                [
                  { id: 'OPEN', label: 'Attive' },
                  { id: 'WAITING', label: 'Attese terze' },
                  { id: 'DONE', label: 'Completate' },
                  { id: 'ALL', label: 'Tutte' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMyTaskFilter(f.id)}
                  className="rounded-[8px] px-2.5 py-1 text-[12px] font-semibold cursor-pointer apple-press whitespace-nowrap"
                  style={{
                    backgroundColor: myTaskFilter === f.id ? 'var(--bg-surface)' : 'transparent',
                    color: myTaskFilter === f.id ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                    boxShadow: myTaskFilter === f.id ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="inline-flex items-center gap-1.5 text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
              <Clock className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              Ordine strategico: avvia prima le attese terze
            </span>
          </div>

          {filteredPersonalTasks.length === 0 ? (
            <div
              className="rounded-[16px] p-8 text-center"
              style={{
                backgroundColor: 'var(--bg-surface)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <ListChecks className="mx-auto h-8 w-8 opacity-40" aria-hidden="true" />
              <div className="mt-2 text-[15px] font-semibold">Nessun task personale in questa vista</div>
              <p className="mt-1 text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                Le tue task personali sono visibili solo a te. Quando vuoi, puoi assegnarle ai referenti.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredPersonalTasks.map((task) => {
                const st = STATUS_META[task.status];
                const pr = PRIORITY_META[task.priority];
                const isDone = task.status === 'completato';

                return (
                  <div
                    key={task.id}
                    className="rounded-[15px] p-4 space-y-2.5"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      boxShadow: 'var(--shadow-card)',
                      opacity: isDone ? 0.72 : 1,
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {Boolean(task.sort_order && task.sort_order > 0) && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums"
                              style={{
                                backgroundColor: 'var(--ink-primary)',
                                color: 'var(--bg-surface)',
                              }}
                            >
                              #{task.sort_order}
                            </span>
                          )}
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{ backgroundColor: pr.bg, color: pr.color }}
                          >
                            Priorità {pr.label}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{ backgroundColor: st.bg, color: st.color }}
                          >
                            {st.label}
                          </span>
                          {task.area && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                              style={{
                                backgroundColor: 'var(--bg-surface-secondary)',
                                color: 'var(--ink-secondary)',
                              }}
                            >
                              {task.area}
                            </span>
                          )}
                        </div>

                        <h4
                          className={`mt-1.5 text-[15px] font-semibold ${
                            isDone ? 'line-through' : ''
                          }`}
                        >
                          {task.title}
                        </h4>

                        {task.description && (
                          <p
                            className="mt-1 whitespace-pre-wrap text-[13px]"
                            style={{ color: 'var(--ink-secondary)' }}
                          >
                            <LinkifiedText text={task.description} />
                          </p>
                        )}

                        {(task.waiting_on || task.target_venue || task.marketing_goal) && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11.5px]">
                            {task.waiting_on && (
                              <span
                                className="inline-flex items-center gap-1 rounded-[8px] px-2 py-1 font-semibold"
                                style={{
                                  backgroundColor: 'var(--status-amber-bg)',
                                  color: 'var(--status-amber)',
                                }}
                              >
                                <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                Attesa terza: {task.waiting_on}
                              </span>
                            )}
                            {task.target_venue && (
                              <span
                                className="inline-flex items-center gap-1 rounded-[8px] px-2 py-1 font-medium"
                                style={{
                                  backgroundColor: 'var(--bg-surface-secondary)',
                                  color: 'var(--ink-secondary)',
                                }}
                              >
                                <Target className="h-3 w-3 shrink-0" aria-hidden="true" />
                                {task.target_venue}
                              </span>
                            )}
                            {task.marketing_goal && (
                              <span
                                className="rounded-[8px] px-2 py-1 font-medium"
                                style={{
                                  backgroundColor: 'var(--bg-surface-secondary)',
                                  color: 'var(--ink-secondary)',
                                }}
                              >
                                Obiettivo: {task.marketing_goal}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditTask(task, true)}
                          title="Assegna a Referenti Reverse"
                          aria-label="Assegna a Referenti Reverse"
                          className="flex h-8 w-8 items-center justify-center rounded-[8px] apple-press cursor-pointer"
                          style={{
                            backgroundColor: 'var(--accent-subtle)',
                            color: 'var(--accent)',
                          }}
                        >
                          <Send className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditTask(task)}
                          aria-label="Modifica task"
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
                          onClick={() => admin.deleteTask(task.id)}
                          aria-label="Elimina task"
                          className="flex h-8 w-8 items-center justify-center rounded-[8px] apple-press cursor-pointer"
                          style={{
                            backgroundColor: 'var(--status-red-bg)',
                            color: 'var(--status-red)',
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {/* Quick Status Switcher */}
                    <div
                      className="pt-2 flex flex-wrap items-center justify-between gap-2"
                      style={{ borderTop: '0.5px solid var(--separator)' }}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            { id: 'da_fare', label: 'Da fare' },
                            { id: 'in_corso', label: 'In corso' },
                            { id: 'in_attesa', label: 'In attesa terzi' },
                            { id: 'completato', label: 'Completato' },
                          ] as const
                        ).map((opt) => {
                          const active = task.status === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => admin.updateTask(task.id, { status: opt.id })}
                              className="inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 text-[11.5px] font-semibold apple-press cursor-pointer"
                              style={{
                                backgroundColor: active
                                  ? opt.id === 'completato'
                                    ? 'var(--status-green-bg)'
                                    : opt.id === 'in_attesa'
                                      ? 'var(--status-amber-bg)'
                                      : 'var(--accent-subtle)'
                                  : 'var(--bg-surface-secondary)',
                                color: active
                                  ? opt.id === 'completato'
                                    ? 'var(--status-green)'
                                    : opt.id === 'in_attesa'
                                      ? 'var(--status-amber)'
                                      : 'var(--accent)'
                                  : 'var(--ink-secondary)',
                              }}
                            >
                              {opt.id === 'completato' && (
                                <Check className="h-3 w-3" aria-hidden="true" />
                              )}
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => openEditTask(task, true)}
                        className="inline-flex items-center gap-1 rounded-[8px] px-2.5 py-1 text-[11.5px] font-semibold apple-press cursor-pointer"
                        style={{
                          backgroundColor: 'var(--accent-subtle)',
                          color: 'var(--accent)',
                        }}
                      >
                        <Send className="h-3 w-3" aria-hidden="true" />
                        Passa ai Referenti
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 1. SUPERVISIONE A CAMPIONE */}
      {subTab === 'audit' && (
        <div className="space-y-4">
          <div
            className="rounded-[16px] p-4"
            style={{
              backgroundColor:
                admin.pendingAuditCount > 0 ? 'var(--status-amber-bg)' : 'var(--bg-surface)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div className="flex items-start gap-3">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px]"
                style={{
                  backgroundColor:
                    admin.pendingAuditCount > 0 ? 'rgba(255,149,0,0.18)' : 'var(--bg-surface-secondary)',
                  color: admin.pendingAuditCount > 0 ? 'var(--status-amber)' : 'var(--ink-secondary)',
                }}
              >
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-[15px] font-semibold">
                  {admin.pendingAuditCount > 0
                    ? `${admin.pendingAuditCount} controll${admin.pendingAuditCount === 1 ? 'o' : 'i'} a campione da verificare`
                    : 'Nessun controllo a campione in attesa'}
                </h3>
                <p className="mt-0.5 text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                  Quando un referente spunta un task come completato, il sistema ne estrae
                  casualmente una percentuale (es. 25%) senza avvisarlo, così puoi verificare che
                  l’abbia svolto davvero.
                </p>
              </div>
            </div>
          </div>

          {admin.pendingAuditTasks.length > 0 && (
            <div className="space-y-2.5">
              {admin.pendingAuditTasks.map((task) => {
                const ref =
                  (task.completed_by_referent_id &&
                    referentsById.get(task.completed_by_referent_id)) ||
                  (task.assigned_referent_id && referentsById.get(task.assigned_referent_id)) ||
                  null;
                const isRejecting = rejectingTaskId === task.id;

                return (
                  <div
                    key={task.id}
                    className="rounded-[16px] p-4 space-y-3"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      boxShadow: 'var(--shadow-card)',
                      border: '1px solid rgba(255, 149, 0, 0.35)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{
                              backgroundColor: 'var(--status-amber-bg)',
                              color: 'var(--status-amber)',
                            }}
                          >
                            Verifica a campione
                          </span>
                          {ref && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white"
                              style={{ backgroundColor: ref.color }}
                            >
                              {ref.display_name}
                            </span>
                          )}
                          {task.completed_at && (
                            <span className="text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                              Spuntato il {new Date(task.completed_at).toLocaleString('it-IT', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          )}
                        </div>
                        <h4 className="mt-1.5 text-[15px] font-semibold">{task.title}</h4>
                        {task.description && (
                          <p
                            className="mt-1 whitespace-pre-wrap text-[13px]"
                            style={{ color: 'var(--ink-secondary)' }}
                          >
                            <LinkifiedText text={task.description} />
                          </p>
                        )}
                      </div>
                    </div>

                    {task.referent_notes && (
                      <div
                        className="rounded-[10px] px-3 py-2 text-[13px]"
                        style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
                      >
                        <span className="font-semibold">Nota referente: </span>
                        <span style={{ color: 'var(--ink-secondary)' }}>{task.referent_notes}</span>
                      </div>
                    )}

                    {isRejecting ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={rejectNote}
                          onChange={(e) => setRejectNote(e.target.value)}
                          placeholder="Motivo del respingimento (visibile al referente)…"
                          className="w-full rounded-[10px] px-3 py-2 text-[16px] md:text-[13px] outline-none"
                          style={{
                            backgroundColor: 'var(--bg-surface-secondary)',
                            color: 'var(--ink-primary)',
                          }}
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await admin.rejectAuditTask(
                                task.id,
                                rejectNote.trim() || 'Controllo non superato: ricontrolla e completa.'
                              );
                              setRejectingTaskId(null);
                              setRejectNote('');
                            }}
                            className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-[13px] font-semibold text-white apple-press cursor-pointer"
                            style={{ backgroundColor: 'var(--status-red)' }}
                          >
                            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                            Conferma respingimento
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingTaskId(null);
                              setRejectNote('');
                            }}
                            className="rounded-[10px] px-3 py-2 text-[13px] font-medium cursor-pointer"
                            style={{ color: 'var(--ink-secondary)' }}
                          >
                            Annulla
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => admin.verifyAuditTask(task.id, '')}
                          className="inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[13px] font-semibold text-white apple-press cursor-pointer"
                          style={{ backgroundColor: '#34C759' }}
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Verificato OK
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectingTaskId(task.id);
                            setRejectNote('');
                          }}
                          className="inline-flex items-center gap-1.5 rounded-[10px] px-3.5 py-2 text-[13px] font-semibold apple-press cursor-pointer"
                          style={{
                            backgroundColor: 'var(--status-red-bg)',
                            color: 'var(--status-red)',
                          }}
                        >
                          <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                          Non svolto · Riapri
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {auditedHistory.length > 0 && (
            <div className="space-y-2">
              <div className="text-[12px] font-semibold px-1" style={{ color: 'var(--ink-tertiary)' }}>
                Storico controlli recenti
              </div>
              <div className="space-y-1.5">
                {auditedHistory.slice(0, 8).map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-[12px] px-3.5 py-2.5 text-[13px]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <div className="min-w-0 truncate font-medium">{t.title}</div>
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                      style={{
                        backgroundColor:
                          t.audit_status === 'verified'
                            ? 'var(--status-green-bg)'
                            : 'var(--status-red-bg)',
                        color:
                          t.audit_status === 'verified'
                            ? 'var(--status-green)'
                            : 'var(--status-red)',
                      }}
                    >
                      {t.audit_status === 'verified' ? 'Verificato OK' : 'Respinto'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. COMPITI & LISTE PR */}
      {subTab === 'tasks' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-[10px] p-1" style={{ backgroundColor: 'var(--bg-surface-secondary)' }}>
              {(['OPEN', 'DONE', 'ALL'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTaskFilter(f)}
                  className="rounded-[8px] px-2.5 py-1 text-[12px] font-semibold cursor-pointer apple-press"
                  style={{
                    backgroundColor: taskFilter === f ? 'var(--bg-surface)' : 'transparent',
                    color: taskFilter === f ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                    boxShadow: taskFilter === f ? 'var(--shadow-card)' : 'none',
                  }}
                >
                  {f === 'OPEN' ? 'Attivi' : f === 'DONE' ? 'Completati' : 'Tutti'}
                </button>
              ))}
            </div>
            <span className="inline-flex items-center gap-1.5 text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
              <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              Puoi anche dettarli ad Antigravity in chat
            </span>
          </div>

          {filteredTasks.length === 0 ? (
            <div
              className="rounded-[16px] p-8 text-center"
              style={{
                backgroundColor: 'var(--bg-surface)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <ListChecks className="mx-auto h-8 w-8 opacity-40" aria-hidden="true" />
              <div className="mt-2 text-[15px] font-semibold">Nessun task in questa vista</div>
              <p className="mt-1 text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                Aggiungi un task o una lista PR da qui, oppure dettali in chat ad Antigravity.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredTasks.map((task) => {
                const cat = CATEGORY_META[task.category];
                const st = STATUS_META[task.status];
                const assignee = task.assigned_referent_id
                  ? referentsById.get(task.assigned_referent_id)
                  : null;

                return (
                  <div
                    key={task.id}
                    className="rounded-[15px] p-4 space-y-2"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      boxShadow: 'var(--shadow-card)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{ backgroundColor: cat.bg, color: cat.color }}
                          >
                            {cat.label}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                            style={{ backgroundColor: st.bg, color: st.color }}
                          >
                            {st.label}
                          </span>
                          <span
                            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: 'var(--bg-surface-secondary)',
                              color: 'var(--ink-secondary)',
                            }}
                          >
                            {assignee ? assignee.display_name : 'Tutti i referenti'}
                          </span>
                          {task.created_by === 'antigravity' && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: 'rgba(0, 113, 227, 0.12)',
                                color: 'var(--accent)',
                              }}
                            >
                              <Bot className="h-3 w-3" aria-hidden="true" />
                              Antigravity
                            </span>
                          )}
                          {task.audit_status === 'pending' && (
                            <span
                              className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                              style={{
                                backgroundColor: 'var(--status-amber-bg)',
                                color: 'var(--status-amber)',
                              }}
                            >
                              Estratto per controllo
                            </span>
                          )}
                        </div>
                        <h4 className="mt-1.5 text-[15px] font-semibold">{task.title}</h4>
                        {task.description && (
                          <p
                            className="mt-1 whitespace-pre-wrap text-[13px]"
                            style={{ color: 'var(--ink-secondary)' }}
                          >
                            <LinkifiedText text={task.description} />
                          </p>
                        )}
                        {task.referent_notes && (
                          <p
                            className="mt-1.5 rounded-[8px] px-2.5 py-1.5 text-[12px]"
                            style={{
                              backgroundColor: 'var(--bg-surface-secondary)',
                              color: 'var(--ink-secondary)',
                            }}
                          >
                            <strong>Nota referente:</strong> {task.referent_notes}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditTask(task)}
                          aria-label="Modifica task"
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
                          onClick={() => admin.deleteTask(task.id)}
                          aria-label="Elimina task"
                          className="flex h-8 w-8 items-center justify-center rounded-[8px] apple-press cursor-pointer"
                          style={{
                            backgroundColor: 'var(--status-red-bg)',
                            color: 'var(--status-red)',
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. ACCOUNT REFERENTI */}
      {subTab === 'accounts' && (
        <div className="space-y-3">
          {admin.referents.length === 0 ? (
            <div
              className="rounded-[16px] p-8 text-center"
              style={{
                backgroundColor: 'var(--bg-surface)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <Users className="mx-auto h-8 w-8 opacity-40" aria-hidden="true" />
              <div className="mt-2 text-[15px] font-semibold">Nessun referente configurato</div>
              <p className="mt-1 text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
                Crea il primo account referente con PIN a 6 cifre, collegalo al suo profilo PR su
                Reverse e seleziona i locali in cui lavora.
              </p>
              <button
                type="button"
                onClick={openCreateReferent}
                className="mt-4 inline-flex items-center gap-1.5 rounded-[11px] px-4 py-2.5 text-[14px] font-semibold text-white apple-press cursor-pointer"
                style={{ backgroundColor: 'var(--accent)' }}
              >
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Crea primo referente
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {admin.referents.map((ref) => {
                const linkedMember = ref.staff_member_id
                  ? membersById.get(ref.staff_member_id)
                  : null;
                const parentRef = ref.parent_referent_id
                  ? referentsById.get(ref.parent_referent_id)
                  : null;
                const assignedNames = ref.assigned_venue_ids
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
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h4 className="text-[15px] font-semibold truncate">
                              {ref.display_name}
                            </h4>
                            {ref.is_manager && (
                              <span
                                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                style={{
                                  backgroundColor: 'rgba(255, 149, 0, 0.16)',
                                  color: '#FF9500',
                                }}
                              >
                                <Crown className="h-2.5 w-2.5" aria-hidden="true" />
                                Gestore
                              </span>
                            )}
                            {parentRef && (
                              <span
                                className="rounded-full px-2 py-0.5 text-[10px] font-medium"
                                style={{
                                  backgroundColor: 'var(--accent-subtle)',
                                  color: 'var(--accent)',
                                }}
                              >
                                Da {parentRef.display_name}
                              </span>
                            )}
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
                          <div className="text-[12px] truncate" style={{ color: 'var(--ink-secondary)' }}>
                            {ref.email}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onPreviewReferent(ref.id)}
                          title="Anteprima portale referente"
                          aria-label="Anteprima portale referente"
                          className="flex h-8 w-8 items-center justify-center rounded-[8px] apple-press cursor-pointer"
                          style={{
                            backgroundColor: 'var(--accent-subtle)',
                            color: 'var(--accent)',
                          }}
                        >
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditReferent(ref)}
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
                              admin.deleteReferent(ref.id);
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
                    </div>

                    <div className="space-y-1.5 text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                      <div className="flex items-center justify-between">
                        <span>Profilo PR Reverse (Buste):</span>
                        <span className="font-semibold" style={{ color: 'var(--ink-primary)' }}>
                          {linkedMember ? linkedMember.full_name : 'Non collegato'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Controllo a campione:</span>
                        <span className="font-semibold tabular-nums" style={{ color: 'var(--ink-primary)' }}>
                          {Math.round((ref.audit_sample_rate ?? 0.25) * 100)}%
                        </span>
                      </div>
                      <div className="pt-1 flex flex-wrap items-center gap-1">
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
                          <span>Tutti i locali (nessun filtro impostato)</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODAL: CREATE / EDIT REFERENT */}
      <AppleModal
        open={refModalOpen}
        onClose={() => setRefModalOpen(false)}
        title={editingRef ? `Modifica ${editingRef.display_name}` : 'Scegli PR da rendere Referente'}
      >
        <div className="space-y-4">
          {!editingRef ? (
            /* FAST CREATE MODE: Searchable PR Picker + Auto-Generated PIN */
            <>
              <div className="space-y-2">
                <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                  Seleziona un PR dallo staff Reverse
                </label>

                {selectedMember ? (
                  <div
                    className="flex items-center justify-between gap-2 rounded-[13px] p-3"
                    style={{
                      backgroundColor: 'var(--accent-subtle)',
                      border: '1px solid var(--accent)',
                    }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white"
                        style={{ backgroundColor: refColor }}
                      >
                        {getInitials(getMemberDisplayName(selectedMember))}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[15px] font-bold truncate">
                          {getMemberDisplayName(selectedMember)}
                        </div>
                        {selectedMember.nickname &&
                          selectedMember.nickname !== selectedMember.full_name && (
                            <div
                              className="text-[12px] truncate"
                              style={{ color: 'var(--ink-secondary)' }}
                            >
                              {selectedMember.full_name}
                            </div>
                          )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRefMemberId('')}
                      className="shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold cursor-pointer apple-press"
                      style={{
                        backgroundColor: 'var(--bg-surface)',
                        color: 'var(--ink-primary)',
                      }}
                    >
                      Cambia PR
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div
                      className="flex items-center gap-2 rounded-[11px] px-3 py-2"
                      style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
                    >
                      <Search
                        className="h-4 w-4 shrink-0"
                        style={{ color: 'var(--ink-tertiary)' }}
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={prSearch}
                        onChange={(e) => setPrSearch(e.target.value)}
                        placeholder="Cerca PR per nome o soprannome (es. Cristo)…"
                        className="w-full bg-transparent text-[16px] md:text-[14px] outline-none"
                        style={{ color: 'var(--ink-primary)' }}
                      />
                      {prSearch && (
                        <button
                          type="button"
                          onClick={() => setPrSearch('')}
                          aria-label="Cancella ricerca"
                          className="p-0.5 cursor-pointer"
                          style={{ color: 'var(--ink-tertiary)' }}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div
                      className="max-h-[210px] overflow-y-auto rounded-[12px] p-1 space-y-1"
                      style={{
                        backgroundColor: 'var(--bg-surface-secondary)',
                      }}
                    >
                      {searchableMembers.length === 0 ? (
                        <div
                          className="py-5 text-center text-[13px]"
                          style={{ color: 'var(--ink-tertiary)' }}
                        >
                          Nessun PR trovato per “{prSearch}”
                        </div>
                      ) : (
                        searchableMembers.map((m) => {
                          const alreadyRef = existingReferentMemberIds.has(m.id);
                          const label = getMemberDisplayName(m);
                          return (
                            <button
                              key={m.id}
                              type="button"
                              disabled={alreadyRef}
                              onClick={() => setRefMemberId(m.id)}
                              className="w-full flex items-center justify-between gap-2 rounded-[9px] px-3 py-2 text-left transition-colors apple-press cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed hover:bg-[var(--bg-surface)]"
                            >
                              <div className="min-w-0">
                                <div className="text-[14px] font-semibold truncate">{label}</div>
                                {m.nickname && m.nickname !== m.full_name && (
                                  <div
                                    className="text-[11px] truncate"
                                    style={{ color: 'var(--ink-secondary)' }}
                                  >
                                    {m.full_name}
                                  </div>
                                )}
                              </div>
                              {alreadyRef ? (
                                <span
                                  className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                                  style={{
                                    backgroundColor: 'var(--status-green-bg)',
                                    color: 'var(--status-green)',
                                  }}
                                >
                                  Già referente
                                </span>
                              ) : (
                                <span
                                  className="shrink-0 text-[12px] font-semibold"
                                  style={{ color: 'var(--accent)' }}
                                >
                                  Seleziona
                                </span>
                              )}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Auto-Generated PIN Display */}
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
                    {refPin}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRefPin(generateRandomPin())}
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
            /* EDIT MODE */
            <>
              <div className="space-y-1.5">
                <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                  Nome visualizzato
                </label>
                <input
                  type="text"
                  value={refName}
                  onChange={(e) => setRefName(e.target.value)}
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
                    onClick={() => setRefPin(generateRandomPin())}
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
                  value={refPin}
                  onChange={(e) => setRefPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Lascia vuoto per mantenere l’attuale"
                  className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] tabular-nums tracking-[0.2em] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface-secondary)',
                    color: 'var(--ink-primary)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                  PR Reverse collegato
                </label>
                <select
                  value={refMemberId}
                  onChange={(e) => setRefMemberId(e.target.value)}
                  className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface-secondary)',
                    color: 'var(--ink-primary)',
                  }}
                >
                  <option value="">— Seleziona PR dallo staff Reverse —</option>
                  {members
                    .filter((m) => !m.is_self)
                    .map((m) => (
                      <option key={m.id} value={m.id}>
                        {getMemberDisplayName(m)}
                        {m.nickname && m.nickname !== m.full_name ? ` (${m.full_name})` : ''}
                      </option>
                    ))}
                </select>
              </div>
            </>
          )}

          {/* Assigned Venues */}
          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              Locali in cui lavora (per calcolo medie personali)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {activeVenues.map((v) => {
                const selected = refVenueIds.includes(v.id);
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => toggleVenue(v.id)}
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
            <p className="text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
              Il referente vedrà comunque tutte le serate in “Numeri Reverse”, ma le sue medie
              personali conteranno solo i locali selezionati qui.
            </p>
          </div>

          {/* Audit Sample Rate */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[12px] font-semibold">
              <span style={{ color: 'var(--ink-secondary)' }}>
                Probabilità controllo a campione sui task
              </span>
              <span className="tabular-nums">{refAuditRate}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={refAuditRate}
              onChange={(e) => setRefAuditRate(Number(e.target.value))}
              className="w-full accent-[var(--accent)]"
            />
          </div>

          {/* Avatar Photo & Color */}
          <div className="space-y-2.5">
            <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              Immagine profilo &amp; colore
            </label>
            <div className="flex items-center gap-3">
              <ReferentAvatar
                name={
                  editingRef
                    ? refName || editingRef.display_name
                    : selectedMember
                      ? getMemberDisplayName(selectedMember)
                      : 'RV'
                }
                color={refColor}
                avatarUrl={refAvatarUrl}
                sizeClass="h-14 w-14"
                textClass="text-[16px]"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-[12px] font-semibold apple-press cursor-pointer"
                  style={{
                    backgroundColor: 'var(--accent-subtle)',
                    color: 'var(--accent)',
                  }}
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  {refAvatarUrl ? 'Cambia foto' : 'Carica foto'}
                </button>
                {refAvatarUrl && (
                  <button
                    type="button"
                    onClick={() => setRefAvatarUrl(null)}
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
              {AVATAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setRefColor(c)}
                  aria-label={`Colore ${c}`}
                  className="h-7 w-7 rounded-full cursor-pointer apple-press"
                  style={{
                    backgroundColor: c,
                    boxShadow: refColor === c ? `0 0 0 2px var(--bg-surface), 0 0 0 4px ${c}` : 'none',
                  }}
                />
              ))}
            </div>
          </div>

          {/* Manager / Gestore Toggle */}
          <div
            className="flex items-center justify-between rounded-[12px] px-3.5 py-2.5"
            style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
          >
            <div className="pr-3">
              <div className="text-[14px] font-medium flex items-center gap-1.5">
                <Crown className="h-4 w-4" style={{ color: '#FF9500' }} aria-hidden="true" />
                Ruolo Gestore
              </div>
              <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                Può abilitare e gestire nuovi referenti (visibili anche a te e in classifica)
              </div>
            </div>
            <AppleSwitch checked={refIsManager} onChange={setRefIsManager} />
          </div>

          {editingRef && (
            <div
              className="flex items-center justify-between rounded-[12px] px-3.5 py-2.5"
              style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
            >
              <div>
                <div className="text-[14px] font-medium">Account attivo</div>
                <div className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                  Se disattivo non può accedere né con PIN né con Face ID
                </div>
              </div>
              <AppleSwitch checked={refActive} onChange={setRefActive} />
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setRefModalOpen(false)}
              className="rounded-[11px] px-4 py-2.5 text-[14px] font-medium cursor-pointer"
              style={{ color: 'var(--ink-secondary)' }}
            >
              Annulla
            </button>
            <button
              type="button"
              disabled={
                refSaving ||
                (!editingRef && !selectedMember) ||
                (Boolean(editingRef) && !refName.trim())
              }
              onClick={handleSaveReferent}
              className="inline-flex items-center gap-1.5 rounded-[11px] px-4 py-2.5 text-[14px] font-semibold text-white apple-press cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
              {refSaving
                ? 'Salvataggio…'
                : editingRef
                  ? 'Salva modifiche'
                  : selectedMember
                    ? `Rendi referente ${getMemberDisplayName(selectedMember)}`
                    : 'Seleziona un PR'}
            </button>
          </div>
        </div>
      </AppleModal>

      {/* MODAL: SHOW GENERATED PIN & COPY WHATSAPP INVITE */}
      <AppleModal
        open={Boolean(createdCreds)}
        onClose={() => setCreatedCreds(null)}
        title={
          createdCreds?.isReset
            ? `Nuovo PIN per ${createdCreds.displayName}`
            : `${createdCreds?.displayName || 'Referente'} è ora Referente!`
        }
      >
        {createdCreds && (
          <div className="space-y-4">
            <p className="text-[13px]" style={{ color: 'var(--ink-secondary)' }}>
              Condividi questo PIN con <strong>{createdCreds.displayName}</strong>: dopo il primo
              accesso potrà attivare Face ID o Impronta sul proprio telefono.
            </p>

            <div
              className="rounded-[14px] p-4 text-center space-y-1"
              style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
            >
              <div className="text-[11px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                PIN DI ACCESSO (6 CIFRE)
              </div>
              <div className="text-[32px] font-bold tracking-[0.26em] tabular-nums">
                {createdCreds.pin}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => copyCredentialsMessage(createdCreds.displayName, createdCreds.pin)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-[11px] px-4 py-2.5 text-[14px] font-semibold text-white apple-press cursor-pointer"
                style={{ backgroundColor: '#34C759' }}
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copia messaggio WhatsApp
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(createdCreds.pin);
                    toast.success('PIN copiato!');
                  } catch {
                    toast.error('Impossibile copiare');
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-[11px] px-4 py-2.5 text-[14px] font-semibold apple-press cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface-secondary)',
                  color: 'var(--ink-primary)',
                }}
              >
                Copia solo PIN
              </button>
            </div>
          </div>
        )}
      </AppleModal>

      {/* MODAL: CREATE / EDIT TASK */}
      <AppleModal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title={
          editingTask
            ? taskIsPersonal
              ? 'Modifica task personale'
              : 'Assegna / Modifica task referenti'
            : taskIsPersonal
              ? 'Nuovo task personale'
              : 'Nuovo task / Lista PR'
        }
      >
        <div className="space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              Destinatario
            </span>
            <SegmentedControl
              size="sm"
              value={taskIsPersonal ? 'personal' : 'referents'}
              onChange={(val) => setTaskIsPersonal(val === 'personal')}
              options={[
                { value: 'personal', label: 'Mie Task (Solo io)' },
                { value: 'referents', label: 'Referenti Reverse' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              Titolo
            </label>
            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder={
                taskIsPersonal
                  ? 'Es. Acquistare macchinina per uscita bottiglie'
                  : 'Es. Lista PR nuovi da contattare per sabato'
              }
              className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] outline-none"
              style={{
                backgroundColor: 'var(--bg-surface-secondary)',
                color: 'var(--ink-primary)',
              }}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
              {taskIsPersonal ? 'Dettagli operativi' : 'Dettagli / Elenco PR'}
            </label>
            <textarea
              rows={3}
              value={taskDesc}
              onChange={(e) => setTaskDesc(e.target.value)}
              placeholder={
                taskIsPersonal
                  ? 'Note operative, dipendenze o istruzioni…'
                  : 'Scrivi istruzioni o incolla l’elenco nomi da contattare…'
              }
              className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] outline-none resize-y"
              style={{
                backgroundColor: 'var(--bg-surface-secondary)',
                color: 'var(--ink-primary)',
              }}
            />
          </div>

          {taskIsPersonal ? (
            <>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Ordine (#)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={taskSortOrder}
                    onChange={(e) => setTaskSortOrder(e.target.value)}
                    placeholder="1"
                    className="w-full rounded-[11px] px-3 py-2.5 text-[16px] md:text-[14px] outline-none tabular-nums"
                    style={{
                      backgroundColor: 'var(--bg-surface-secondary)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Priorità
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as ReverseTaskPriority)}
                    className="w-full rounded-[11px] px-3 py-2.5 text-[16px] md:text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface-secondary)',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    <option value="alta">Alta</option>
                    <option value="normale">Normale</option>
                    <option value="bassa">Bassa</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Stato
                  </label>
                  <select
                    value={taskStatus}
                    onChange={(e) => setTaskStatus(e.target.value as ReverseTask['status'])}
                    className="w-full rounded-[11px] px-3 py-2.5 text-[16px] md:text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface-secondary)',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    <option value="da_fare">Da fare</option>
                    <option value="in_corso">In corso</option>
                    <option value="in_attesa">In attesa terzi</option>
                    <option value="completato">Completato</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Area / Fase
                  </label>
                  <input
                    type="text"
                    value={taskArea}
                    onChange={(e) => setTaskArea(e.target.value)}
                    placeholder="Es. 1. Strategia & Posizionamento"
                    className="w-full rounded-[11px] px-3 py-2.5 text-[16px] md:text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface-secondary)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Target / Locale
                  </label>
                  <input
                    type="text"
                    value={taskTargetVenue}
                    onChange={(e) => setTaskTargetVenue(e.target.value)}
                    placeholder="Es. Forlì (Central)"
                    className="w-full rounded-[11px] px-3 py-2.5 text-[16px] md:text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface-secondary)',
                      color: 'var(--ink-primary)',
                    }}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                  Attesa terza (opzionale)
                </label>
                <input
                  type="text"
                  value={taskWaitingOn}
                  onChange={(e) => setTaskWaitingOn(e.target.value)}
                  placeholder="Es. Spedizione fornitore, Tipografia, Risposta Cristo…"
                  className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface-secondary)',
                    color: 'var(--ink-primary)',
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                  Obiettivo Marketing (opzionale)
                </label>
                <input
                  type="text"
                  value={taskMarketingGoal}
                  onChange={(e) => setTaskMarketingGoal(e.target.value)}
                  placeholder="Es. Coerenza IMC e difesa della Brand Image"
                  className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface-secondary)',
                    color: 'var(--ink-primary)',
                  }}
                />
              </div>
            </>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Categoria
                  </label>
                  <select
                    value={taskCategory}
                    onChange={(e) => setTaskCategory(e.target.value as ReverseTaskCategory)}
                    className="w-full rounded-[11px] px-3 py-2.5 text-[16px] md:text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface-secondary)',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    <option value="lista_pr">Lista PR</option>
                    <option value="compito">Task</option>
                    <option value="avviso">Avviso</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Priorità
                  </label>
                  <select
                    value={taskPriority}
                    onChange={(e) => setTaskPriority(e.target.value as ReverseTaskPriority)}
                    className="w-full rounded-[11px] px-3 py-2.5 text-[16px] md:text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface-secondary)',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    <option value="bassa">Bassa</option>
                    <option value="normale">Normale</option>
                    <option value="alta">Alta</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Assegnato a
                  </label>
                  <select
                    value={taskAssignee}
                    onChange={(e) => setTaskAssignee(e.target.value)}
                    className="w-full rounded-[11px] px-3 py-2.5 text-[16px] md:text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface-secondary)',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    <option value="">Tutti i referenti Reverse</option>
                    {admin.referents.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.display_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                    Serata collegata (opzionale)
                  </label>
                  <select
                    value={taskEventId}
                    onChange={(e) => setTaskEventId(e.target.value)}
                    className="w-full rounded-[11px] px-3 py-2.5 text-[16px] md:text-[14px] outline-none"
                    style={{
                      backgroundColor: 'var(--bg-surface-secondary)',
                      color: 'var(--ink-primary)',
                    }}
                  >
                    <option value="">Nessuna serata specifica</option>
                    {events.slice(0, 20).map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {formatDateDayMonth(ev.event_date)} · {ev.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[12px] font-semibold" style={{ color: 'var(--ink-secondary)' }}>
                  Scadenza (opzionale)
                </label>
                <input
                  type="date"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                  className="w-full rounded-[11px] px-3.5 py-2.5 text-[16px] md:text-[14px] outline-none"
                  style={{
                    backgroundColor: 'var(--bg-surface-secondary)',
                    color: 'var(--ink-primary)',
                  }}
                />
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setTaskModalOpen(false)}
              className="rounded-[11px] px-4 py-2.5 text-[14px] font-medium cursor-pointer"
              style={{ color: 'var(--ink-secondary)' }}
            >
              Annulla
            </button>
            <button
              type="button"
              disabled={taskSaving || !taskTitle.trim()}
              onClick={handleSaveTask}
              className="inline-flex items-center gap-1.5 rounded-[11px] px-4 py-2.5 text-[14px] font-semibold text-white apple-press cursor-pointer disabled:opacity-50"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              {taskSaving
                ? 'Salvataggio…'
                : editingTask
                  ? 'Salva modifiche'
                  : taskIsPersonal
                    ? 'Salva task personale'
                    : 'Pubblica task'}
            </button>
          </div>
        </div>
      </AppleModal>
    </div>
  );
}
