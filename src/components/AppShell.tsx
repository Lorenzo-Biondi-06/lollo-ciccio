import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Banknote,
  BarChart3,
  CalendarRange,
  ChevronsUpDown,
  Moon,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sun,
  Undo2,
  Users,
  Wallet,
} from 'lucide-react';
import type { SyncState } from '../hooks/useAppData';
import { APPLE_SPRING_SNAPPY } from './ui/AppleControls';

export type AppWorkspace = 'team' | 'staff';

export type NavTab =
  | 'events'
  | 'dashboard'
  | 'ledger'
  | 'staff_events'
  | 'staff_cash'
  | 'staff_ledger'
  | 'staff_team'
  | 'staff_referents'
  | 'settings';

function WorkspaceBrandSwitcher({
  workspace,
  onToggleWorkspace,
  teamName,
  staffName,
  ownerPromoterId,
  syncDotColor,
  syncLabel,
  otherWorkspaceBadgeCount,
  compact = false,
}: {
  workspace: AppWorkspace;
  onToggleWorkspace: (dir?: 1 | -1) => void;
  teamName: string;
  staffName: string;
  ownerPromoterId: 'lollo' | 'ciccio';
  syncDotColor: string;
  syncLabel: string;
  otherWorkspaceBadgeCount: number;
  compact?: boolean;
}) {
  const [flipDir, setFlipDir] = useState<1 | -1>(1);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const swipedRef = useRef(false);
  const lastWheelAtRef = useRef(0);

  const triggerSwitch = (dir: 1 | -1) => {
    setFlipDir(dir);
    onToggleWorkspace(dir);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    swipedRef.current = false;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const start = pointerStartRef.current;
    if (!start || swipedRef.current) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dy) >= 16 || Math.abs(dx) >= 20) {
      swipedRef.current = true;
      pointerStartRef.current = null;
      const dir: 1 | -1 = Math.abs(dy) >= Math.abs(dx) ? (dy < 0 ? 1 : -1) : dx < 0 ? 1 : -1;
      triggerSwitch(dir);
    }
  };

  const handlePointerUp = () => {
    pointerStartRef.current = null;
  };

  const handleClick = () => {
    if (swipedRef.current) {
      swipedRef.current = false;
      return;
    }
    triggerSwitch(1);
  };

  const handleWheel = (e: React.WheelEvent<HTMLButtonElement>) => {
    const absY = Math.abs(e.deltaY);
    const absX = Math.abs(e.deltaX);
    if (absY < 8 && absX < 8) return;
    const now = Date.now();
    if (now - lastWheelAtRef.current < 320) return;
    lastWheelAtRef.current = now;
    const dir: 1 | -1 = absY >= absX ? (e.deltaY > 0 ? 1 : -1) : e.deltaX > 0 ? 1 : -1;
    triggerSwitch(dir);
  };

  const isStaff = workspace === 'staff';
  const activeTitle = isStaff ? staffName : teamName;
  const nextTitle = isStaff ? teamName : staffName;
  const initials = isStaff ? staffName.slice(0, 2).toUpperCase() : 'LC';
  const badgeGradient = isStaff
    ? ownerPromoterId === 'ciccio'
      ? 'linear-gradient(135deg, #32ADE6 0%, #0071E3 100%)'
      : 'linear-gradient(135deg, #5856D6 0%, #AF52DE 100%)'
    : 'linear-gradient(135deg, #0071E3 0%, #5856D6 100%)';

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onClick={handleClick}
      onWheel={handleWheel}
      aria-label={`Area attiva: ${activeTitle}. Scorri o tocca per passare a ${nextTitle}`}
      title={`Scorri o clicca per passare a ${nextTitle}`}
      className={`group relative flex items-center gap-2 min-w-0 rounded-[12px] touch-none select-none apple-press cursor-pointer transition-colors ${
        compact ? 'pl-1 pr-2 py-1' : 'w-full px-2 py-1.5 justify-between'
      }`}
      style={{
        backgroundColor: 'var(--bg-surface-secondary)',
      }}
    >
      <div className="flex items-center gap-2 min-w-0 overflow-hidden">
        <AnimatePresence mode="popLayout" initial={false} custom={flipDir}>
          <motion.span
            key={workspace}
            custom={flipDir}
            initial={{ y: flipDir * 14, opacity: 0, scale: 0.9 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: flipDir * -14, opacity: 0, scale: 0.9 }}
            transition={APPLE_SPRING_SNAPPY}
            className={`flex shrink-0 items-center justify-center rounded-[8px] font-bold text-white ${
              compact ? 'h-7 w-7 text-[11px]' : 'h-8 w-8 text-[12px]'
            }`}
            style={{
              background:
                isStaff && ownerPromoterId === 'lollo'
                  ? 'rgba(191, 90, 242, 0.14)'
                  : badgeGradient,
            }}
          >
            {isStaff && ownerPromoterId === 'lollo' ? (
              <img
                src={`${import.meta.env.BASE_URL}logos/reverse-s.png`}
                alt="Reverse"
                className="h-5 w-5 object-contain"
              />
            ) : (
              initials
            )}
          </motion.span>
        </AnimatePresence>

        <div className="min-w-0 text-left overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false} custom={flipDir}>
            <motion.div
              key={workspace}
              custom={flipDir}
              initial={{ y: flipDir * 14, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: flipDir * -14, opacity: 0 }}
              transition={APPLE_SPRING_SNAPPY}
              className={`font-bold tracking-tight truncate leading-tight ${
                compact ? 'text-[14px]' : 'text-[14px]'
              }`}
            >
              {activeTitle}
            </motion.div>
          </AnimatePresence>

          {!compact && (
            <div
              className="flex items-center gap-1.5 text-[11px]"
              style={{ color: 'var(--ink-secondary)' }}
            >
              <span
                className="h-1.5 w-1.5 rounded-full shrink-0"
                style={{ backgroundColor: syncDotColor }}
              />
              <span className="truncate">{syncLabel}</span>
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {compact && (
          <span
            className="h-1.5 w-1.5 rounded-full shrink-0"
            style={{ backgroundColor: syncDotColor }}
            title={syncLabel}
          />
        )}
        {otherWorkspaceBadgeCount > 0 && (
          <span
            className="h-2 w-2 rounded-full shrink-0"
            style={{ backgroundColor: '#FF3B30' }}
            title={`${otherWorkspaceBadgeCount} avvisi in ${nextTitle}`}
          />
        )}
        <ChevronsUpDown
          className="h-3.5 w-3.5 shrink-0 opacity-65 group-hover:opacity-100 transition-opacity"
          style={{ color: 'var(--ink-secondary)' }}
          aria-hidden="true"
        />
      </div>
    </button>
  );
}

export function AppShell({
  workspace,
  onToggleWorkspace,
  activeTab,
  onSelectTab,
  teamName,
  staffName,
  ownerPromoterId,
  userDisplayName,
  userColor,
  syncState,
  openMancantiCount,
  openStaffMancantiCount,
  pendingAuditCount,
  canUndo,
  undoCount,
  lastUndoLabel,
  onUndo,
  isDark,
  onToggleTheme,
  onOpenSearch,
  onOpenNewEvent,
  children,
}: {
  workspace: AppWorkspace;
  onToggleWorkspace: () => void;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  teamName: string;
  staffName: string;
  ownerPromoterId: 'lollo' | 'ciccio';
  userDisplayName: string;
  userColor: string;
  syncState: SyncState;
  openMancantiCount: number;
  openStaffMancantiCount: number;
  pendingAuditCount: number;
  canUndo: boolean;
  undoCount: number;
  lastUndoLabel: string | null;
  onUndo: () => Promise<void>;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onOpenNewEvent: () => void;
  children: React.ReactNode;
}) {
  const isStaffWorkspace = workspace === 'staff';

  const workspaceNavItems: {
    id: NavTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = isStaffWorkspace
    ? [
        {
          id: 'staff_events',
          label: 'Serate',
          shortLabel: 'Serate',
          icon: CalendarRange,
          badge: openStaffMancantiCount > 0 ? openStaffMancantiCount : undefined,
        },
        {
          id: 'staff_cash',
          label: 'Raccolta soldi',
          shortLabel: 'Raccolta',
          icon: Banknote,
        },
        {
          id: 'staff_ledger',
          label: 'Saldi & Buste',
          shortLabel: 'Saldi',
          icon: Wallet,
        },
        {
          id: 'staff_team',
          label: 'Staff & Piani',
          shortLabel: 'Staff',
          icon: Users,
        },
        ...(ownerPromoterId === 'lollo'
          ? [
              {
                id: 'staff_referents' as const,
                label: 'Referenti',
                shortLabel: 'Referenti',
                icon: ShieldCheck,
                badge: pendingAuditCount > 0 ? pendingAuditCount : undefined,
              },
            ]
          : []),
      ]
    : [
        { id: 'events', label: 'Serate', shortLabel: 'Serate', icon: CalendarRange },
        { id: 'dashboard', label: 'Dashboard', shortLabel: 'Stats', icon: BarChart3 },
        {
          id: 'ledger',
          label: 'Saldi & Buste',
          shortLabel: 'Saldi',
          icon: Wallet,
          badge: openMancantiCount > 0 ? openMancantiCount : undefined,
        },
      ];

  const desktopNavItems: {
    id: NavTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }[] = [
    ...workspaceNavItems,
    { id: 'settings' as const, label: 'Impostazioni', shortLabel: 'Altro', icon: Settings },
  ];

  const mobileNavItems = workspaceNavItems;
  const mobileGridCols =
    mobileNavItems.length === 5
      ? 'grid-cols-5'
      : mobileNavItems.length === 4
        ? 'grid-cols-4'
        : 'grid-cols-3';

  const otherWorkspaceBadgeCount = isStaffWorkspace
    ? openMancantiCount
    : openStaffMancantiCount + (ownerPromoterId === 'lollo' ? pendingAuditCount : 0);

  const syncLabel =
    syncState === 'live'
      ? 'Cloud live'
      : syncState === 'saving'
        ? 'Salvataggio…'
        : syncState === 'connecting'
          ? 'Connessione…'
          : 'Offline';

  const syncDotColor =
    syncState === 'live'
      ? '#34C759'
      : syncState === 'saving'
        ? '#0071E3'
        : syncState === 'connecting'
          ? '#FF9500'
          : '#FF3B30';

  return (
    <div className="min-h-svh w-full max-w-full flex flex-col lg:flex-row">
      {/* Desktop macOS Translucent Sidebar */}
      <aside
        className="hidden lg:flex lg:w-[240px] shrink-0 flex-col justify-between h-dvh sticky top-0 apple-sidebar select-none"
        style={{ borderRight: '0.5px solid var(--separator)' }}
      >
        <div className="p-3.5 space-y-4">
          {/* Interactive Scroll / Swipe / Click Brand Switcher */}
          <div className="space-y-1">
            <WorkspaceBrandSwitcher
              workspace={workspace}
              onToggleWorkspace={onToggleWorkspace}
              teamName={teamName}
              staffName={staffName}
              ownerPromoterId={ownerPromoterId}
              syncDotColor={syncDotColor}
              syncLabel={syncLabel}
              otherWorkspaceBadgeCount={otherWorkspaceBadgeCount}
            />
            <div className="px-2 text-[10px]" style={{ color: 'var(--ink-tertiary)' }}>
              Scorri o clicca sul titolo per passare a {isStaffWorkspace ? teamName : staffName}
            </div>
          </div>

          {/* Spotlight Quick Search Trigger */}
          <button
            type="button"
            onClick={onOpenSearch}
            className="w-full flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[13px] apple-press cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--bg-surface-secondary)',
              color: 'var(--ink-secondary)',
            }}
          >
            <span className="inline-flex items-center gap-2">
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              Cerca…
            </span>
            <kbd
              className="rounded-[5px] px-1.5 py-0.5 text-[10px] font-semibold"
              style={{
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--ink-tertiary)',
              }}
            >
              ⌘K
            </kbd>
          </button>

          {/* Primary Navigation (scoped strictly to active workspace!) */}
          <nav aria-label="Navigazione principale" className="space-y-1">
            {desktopNavItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectTab(item.id)}
                  className="w-full flex items-center justify-between gap-2.5 rounded-[10px] px-3 py-2 text-[14px] font-medium apple-press cursor-pointer transition-colors"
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

          {/* New Event Action + Quick Global Undo */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={onOpenNewEvent}
              className="w-full flex items-center justify-center gap-1.5 rounded-[11px] py-2.5 px-3 text-[13px] font-semibold text-white apple-press cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nuova serata
            </button>

            {canUndo && (
              <button
                type="button"
                onClick={() => onUndo()}
                title={lastUndoLabel ? `Annulla: ${lastUndoLabel}` : 'Annulla ultima modifica'}
                className="w-full flex items-center justify-between gap-2 rounded-[10px] py-2 px-3 text-[12px] font-semibold apple-press cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-subtle)',
                  color: 'var(--accent)',
                }}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Undo2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Annulla ({undoCount})</span>
                </span>
                <kbd className="text-[10px] opacity-75">⌘Z</kbd>
              </button>
            )}
          </div>
        </div>

        {/* Sidebar Footer: Active PR + Theme Quick Toggle */}
        <div
          className="p-3.5 flex items-center justify-between gap-2"
          style={{ borderTop: '0.5px solid var(--separator)' }}
        >
          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            className="flex items-center gap-2.5 min-w-0 cursor-pointer"
          >
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
              style={{ backgroundColor: userColor }}
            >
              {userDisplayName.slice(0, 2).toUpperCase()}
            </span>
            <div className="min-w-0 text-left">
              <div className="text-[13px] font-semibold truncate leading-tight">
                {userDisplayName}
              </div>
              <div className="text-[11px]" style={{ color: 'var(--ink-tertiary)' }}>
                Profilo attivo
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Passa a tema chiaro' : 'Passa a tema scuro'}
            className="flex h-8 w-8 items-center justify-center rounded-full apple-press cursor-pointer hover:bg-[var(--bg-hover)]"
            style={{ color: 'var(--ink-secondary)' }}
          >
            {isDark ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </aside>

      {/* Mobile Translucent Top Header */}
      <header
        className="lg:hidden sticky top-0 z-30 apple-chrome w-full max-w-full"
        style={{
          borderBottom: '0.5px solid var(--separator)',
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="flex items-center justify-between gap-2 px-3 h-[54px]">
          <WorkspaceBrandSwitcher
            workspace={workspace}
            onToggleWorkspace={onToggleWorkspace}
            teamName={teamName}
            staffName={staffName}
            ownerPromoterId={ownerPromoterId}
            syncDotColor={syncDotColor}
            syncLabel={syncLabel}
            otherWorkspaceBadgeCount={otherWorkspaceBadgeCount}
            compact
          />

          <div className="flex items-center gap-1.5 shrink-0">
            {canUndo && (
              <button
                type="button"
                onClick={() => onUndo()}
                aria-label={lastUndoLabel ? `Annulla: ${lastUndoLabel}` : 'Annulla ultima modifica'}
                title={lastUndoLabel ? `Annulla: ${lastUndoLabel}` : 'Annulla'}
                className="relative flex h-8 items-center justify-center gap-1 rounded-full px-2.5 text-[12px] font-semibold apple-press cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-subtle)',
                  color: 'var(--accent)',
                }}
              >
                <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">{undoCount}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label="Cerca serate"
              className="flex h-8 w-8 items-center justify-center rounded-full apple-press cursor-pointer"
              style={{ backgroundColor: 'var(--bg-surface-secondary)', color: 'var(--ink-primary)' }}
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Passa a tema chiaro' : 'Passa a tema scuro'}
              className="flex h-8 w-8 items-center justify-center rounded-full apple-press cursor-pointer"
              style={{ backgroundColor: 'var(--bg-surface-secondary)', color: 'var(--ink-primary)' }}
            >
              {isDark ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => onSelectTab('settings')}
              aria-label="Impostazioni e profilo"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[11px] font-bold text-white apple-press cursor-pointer"
              style={{
                backgroundColor: userColor,
                boxShadow:
                  activeTab === 'settings'
                    ? '0 0 0 2px var(--bg-surface), 0 0 0 4px var(--accent)'
                    : 'none',
              }}
            >
              {userDisplayName.slice(0, 2).toUpperCase()}
            </button>
            <button
              type="button"
              onClick={onOpenNewEvent}
              aria-label="Nuova serata"
              className="flex h-8 w-8 items-center justify-center rounded-full text-white apple-press cursor-pointer"
              style={{ backgroundColor: 'var(--accent)' }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main id="main-content" className="flex-1 min-w-0 w-full max-w-full">
        {children}
      </main>

      {/* Mobile Translucent iOS Bottom Tab Bar (Cleanly scoped to active workspace!) */}
      <nav
        aria-label="Navigazione inferiore"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 apple-chrome"
        style={{
          borderTop: '0.5px solid var(--separator)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        <div className={`grid ${mobileGridCols} h-[58px]`}>
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectTab(item.id)}
                className="relative min-w-0 flex flex-col items-center justify-center gap-0.5 px-0.5 apple-press cursor-pointer"
                style={{
                  color: active ? 'var(--accent)' : 'var(--ink-secondary)',
                }}
              >
                <div className="relative">
                  <Icon className="h-[20px] w-[20px]" aria-hidden="true" />
                  {item.badge !== undefined && (
                    <span
                      className="absolute -top-1 -right-2.5 min-w-[16px] h-[16px] flex items-center justify-center rounded-full px-1 text-[10px] font-bold text-white tabular-nums"
                      style={{ backgroundColor: '#FF3B30' }}
                    >
                      {item.badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-medium truncate max-w-full">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
