import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, Users } from 'lucide-react';
import {
  AppleModal,
  AppleSwitch,
  NumericCellInput,
  SegmentedControl,
} from './ui/AppleControls';
import { StaffMemberPickerButton } from './ui/StaffMemberPicker';
import { round2 } from '../lib/calculations';
import { formatEur } from '../lib/format';
import type {
  ComputedStaffTable,
  StaffEventTable,
  StaffMember,
  StaffTableCollaborator,
} from '../types/staff';

type SplitMode = 'equal' | 'manual';

interface DraftCollab {
  key: string;
  staff_member_id: string | null;
  promoter_name: string;
  share_percent: number;
  share_credito: number;
  share_px: number;
  is_busta_paid: boolean;
  busta_override: number | null;
}

export function TableCollaboratorsModal({
  open,
  table,
  members,
  prioritizedIds,
  usageScores,
  onQuickCreateMember,
  onClose,
  onSave,
}: {
  open: boolean;
  table: ComputedStaffTable | null;
  members: StaffMember[];
  prioritizedIds: string[];
  usageScores: Map<string, number>;
  onQuickCreateMember: (fullName: string) => Promise<StaffMember | null>;
  onClose: () => void;
  onSave: (tableId: string, patch: Partial<StaffEventTable>) => Promise<void>;
}) {
  const [mode, setMode] = useState<SplitMode>('equal');
  const [drafts, setDrafts] = useState<DraftCollab[]>([]);
  const [saving, setSaving] = useState(false);

  const tableCredito = table?.credito ?? 0;
  const tablePx = table?.px ?? 0;

  useEffect(() => {
    if (!open || !table) return;
    const existing = Array.isArray(table.row.collaborators) ? table.row.collaborators : [];
    if (existing.length >= 2) {
      const hasManual = existing.some(
        (c) =>
          (c.share_credito !== null && c.share_credito !== undefined) ||
          Math.abs((c.share_percent || 0) - 100 / existing.length) > 0.5
      );
      setMode(hasManual ? 'manual' : 'equal');
      setDrafts(
        existing.map((c, idx) => {
          const split = table.splits[idx];
          return {
            key: `c-${idx}-${c.staff_member_id || c.promoter_name}`,
            staff_member_id: c.staff_member_id,
            promoter_name: c.promoter_name,
            share_percent: split?.sharePercent ?? c.share_percent ?? 100 / existing.length,
            share_credito: split?.credito ?? round2((table.credito * (c.share_percent || 50)) / 100),
            share_px: split?.px ?? Math.round((table.px * (c.share_percent || 50)) / 10) / 10,
            is_busta_paid: Boolean(c.is_busta_paid),
            busta_override: c.busta_override ?? null,
          };
        })
      );
    } else {
      // Starting from a single-PR table: pre-seed current PR + let user pick 2nd PR!
      setMode('equal');
      const primaryName = table.member?.nickname || table.member?.full_name || table.row.promoter_name;
      const otherCandidate = members.find(
        (m) => m.is_active && !m.is_self && m.id !== table.row.staff_member_id
      );
      const halfCredito = round2(table.credito / 2);
      const halfPx = Math.round((table.px / 2) * 10) / 10;
      setDrafts([
        {
          key: 'c-0',
          staff_member_id: table.row.staff_member_id,
          promoter_name: primaryName,
          share_percent: 50,
          share_credito: halfCredito,
          share_px: halfPx,
          is_busta_paid: Boolean(table.row.is_busta_paid),
          busta_override: null,
        },
        {
          key: 'c-1',
          staff_member_id: otherCandidate?.id ?? null,
          promoter_name: otherCandidate ? otherCandidate.nickname || otherCandidate.full_name : 'Seleziona PR',
          share_percent: 50,
          share_credito: round2(table.credito - halfCredito),
          share_px: Math.round((table.px - halfPx) * 10) / 10,
          is_busta_paid: false,
          busta_override: null,
        },
      ]);
    }
  }, [open, table, members]);

  const applyEqualShares = (list: DraftCollab[]): DraftCollab[] => {
    const n = list.length;
    if (n === 0) return list;
    const pct = Math.round((100 / n) * 100) / 100;
    let accC = 0;
    let accP = 0;
    return list.map((d, idx) => {
      const isLast = idx === n - 1;
      const c = isLast ? round2(tableCredito - accC) : round2(tableCredito / n);
      const p = isLast
        ? Math.round((tablePx - accP) * 10) / 10
        : Math.round((tablePx / n) * 10) / 10;
      accC = round2(accC + c);
      accP = Math.round((accP + p) * 10) / 10;
      return {
        ...d,
        share_percent: pct,
        share_credito: c,
        share_px: p,
      };
    });
  };

  const handleModeChange = (next: SplitMode) => {
    setMode(next);
    if (next === 'equal') {
      setDrafts((prev) => applyEqualShares(prev));
    }
  };

  const handleAddCollaborator = () => {
    const usedIds = new Set(drafts.map((d) => d.staff_member_id).filter(Boolean));
    const candidate = members.find((m) => m.is_active && !m.is_self && !usedIds.has(m.id));
    setDrafts((prev) => {
      const next: DraftCollab[] = [
        ...prev,
        {
          key: `c-${Date.now()}`,
          staff_member_id: candidate?.id ?? null,
          promoter_name: candidate ? candidate.nickname || candidate.full_name : 'Seleziona PR',
          share_percent: 0,
          share_credito: 0,
          share_px: 0,
          is_busta_paid: false,
          busta_override: null,
        },
      ];
      return mode === 'equal' ? applyEqualShares(next) : next;
    });
  };

  const handleRemoveCollaborator = (key: string) => {
    setDrafts((prev) => {
      const next = prev.filter((d) => d.key !== key);
      return mode === 'equal' ? applyEqualShares(next) : next;
    });
  };

  const handleManualCreditoChange = (key: string, nextCredito: number) => {
    setDrafts((prev) => {
      const clamped = Math.max(0, round2(nextCredito));
      const updated = prev.map((d) => {
        if (d.key !== key) return d;
        const pct = tableCredito > 0 ? Math.round((clamped / tableCredito) * 1000) / 10 : d.share_percent;
        const px = tableCredito > 0 ? Math.round((tablePx * (clamped / tableCredito)) * 10) / 10 : d.share_px;
        return { ...d, share_credito: clamped, share_percent: pct, share_px: px };
      });
      // For 2 collaborators, auto-balance the second one so sum === tableCredito effortlessly!
      if (updated.length === 2) {
        const otherIdx = updated[0].key === key ? 1 : 0;
        const remC = Math.max(0, round2(tableCredito - clamped));
        const remPct = tableCredito > 0 ? Math.round((remC / tableCredito) * 1000) / 10 : 50;
        const remPx = tableCredito > 0 ? Math.round((tablePx * (remC / tableCredito)) * 10) / 10 : Math.round((tablePx / 2) * 10) / 10;
        updated[otherIdx] = {
          ...updated[otherIdx],
          share_credito: remC,
          share_percent: remPct,
          share_px: remPx,
        };
      }
      return updated;
    });
  };

  const handleManualPxChange = (key: string, nextPx: number) => {
    setDrafts((prev) => {
      const clampedPx = Math.max(0, Math.round(nextPx * 10) / 10);
      const updated = prev.map((d) => {
        if (d.key !== key) return d;
        const ratio = tablePx > 0 ? clampedPx / tablePx : 1 / prev.length;
        return {
          ...d,
          share_px: clampedPx,
          share_percent: Math.round(ratio * 1000) / 10,
          share_credito: round2(tableCredito * ratio),
        };
      });
      if (updated.length === 2 && tablePx > 0) {
        const otherIdx = updated[0].key === key ? 1 : 0;
        const remPx = Math.max(0, Math.round((tablePx - clampedPx) * 10) / 10);
        const remRatio = remPx / tablePx;
        updated[otherIdx] = {
          ...updated[otherIdx],
          share_px: remPx,
          share_percent: Math.round(remRatio * 1000) / 10,
          share_credito: round2(tableCredito - updated[otherIdx === 0 ? 1 : 0].share_credito),
        };
      }
      return updated;
    });
  };

  const sumCredito = useMemo(
    () => round2(drafts.reduce((acc, d) => acc + d.share_credito, 0)),
    [drafts]
  );
  const diffCredito = round2(tableCredito - sumCredito);

  const handleSave = async () => {
    if (!table || drafts.length === 0) return;
    setSaving(true);
    try {
      if (drafts.length === 1) {
        const sole = drafts[0];
        await onSave(table.row.id, {
          staff_member_id: sole.staff_member_id,
          promoter_name: sole.promoter_name,
          collaborators: [],
          is_busta_paid: sole.is_busta_paid,
        });
        onClose();
        return;
      }

      const finalList = mode === 'equal' ? applyEqualShares(drafts) : drafts;
      const collaborators: StaffTableCollaborator[] = finalList.map((d) => ({
        staff_member_id: d.staff_member_id,
        promoter_name: d.promoter_name,
        share_percent: d.share_percent,
        share_credito: mode === 'manual' ? d.share_credito : null,
        share_px: mode === 'manual' ? d.share_px : null,
        is_busta_paid: d.is_busta_paid,
        busta_override: d.busta_override,
      }));

      await onSave(table.row.id, {
        staff_member_id: collaborators[0].staff_member_id,
        promoter_name: collaborators.map((c) => c.promoter_name).join(' + '),
        collaborators,
        is_busta_paid: collaborators.every((c) => Boolean(c.is_busta_paid)),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!table) return null;

  return (
    <AppleModal
      open={open}
      onClose={onClose}
      title={`Collaboratori · ${table.row.table_name}`}
    >
      <div className="space-y-4">
        {/* Table Total Summary */}
        <div
          className="rounded-[12px] px-3.5 py-2.5 flex items-center justify-between text-[13px]"
          style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
        >
          <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--ink-secondary)' }}>
            <Users className="h-4 w-4" aria-hidden="true" />
            Totale tavolo (unico)
          </span>
          <span className="font-bold tabular-nums">
            {tablePx} px · {formatEur(tableCredito, true)}
          </span>
        </div>

        {/* Split Mode */}
        {drafts.length >= 2 && (
          <SegmentedControl
            size="sm"
            value={mode}
            onChange={handleModeChange}
            options={[
              { value: 'equal', label: 'Dividi equo (50/50)' },
              { value: 'manual', label: 'Quote personalizzate' },
            ]}
          />
        )}

        {/* Collaborator Rows */}
        <div className="space-y-2.5">
          {drafts.map((d, idx) => (
            <div
              key={d.key}
              className="rounded-[13px] p-3 space-y-2.5"
              style={{ backgroundColor: 'var(--bg-surface-secondary)' }}
            >
              <div className="flex items-center justify-between gap-2">
                <StaffMemberPickerButton
                  members={members}
                  selectedMemberId={d.staff_member_id}
                  fallbackName={d.promoter_name}
                  prioritizedIds={prioritizedIds}
                  usageScores={usageScores}
                  subtitle={`Collaboratore #${idx + 1}`}
                  onQuickCreate={onQuickCreateMember}
                  onSelect={(m) =>
                    setDrafts((prev) =>
                      prev.map((item) =>
                        item.key === d.key
                          ? {
                              ...item,
                              staff_member_id: m.id,
                              promoter_name: m.nickname || m.full_name,
                            }
                          : item
                      )
                    )
                  }
                />

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className="rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--accent)',
                    }}
                  >
                    {Math.round(d.share_percent)}%
                  </span>
                  {drafts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveCollaborator(d.key)}
                      aria-label="Rimuovi collaboratore"
                      className="p-1.5 rounded-full cursor-pointer apple-press"
                      style={{ color: 'var(--status-red)' }}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {mode === 'manual' && drafts.length >= 2 ? (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="text-[10px] mb-0.5" style={{ color: 'var(--ink-tertiary)' }}>
                      Quota € (credito busta)
                    </div>
                    <NumericCellInput
                      value={d.share_credito}
                      prefix="€"
                      ariaLabel={`Quota euro ${d.promoter_name}`}
                      onCommit={(v) => handleManualCreditoChange(d.key, v)}
                    />
                  </div>
                  <div>
                    <div className="text-[10px] mb-0.5" style={{ color: 'var(--ink-tertiary)' }}>
                      Persone (px)
                    </div>
                    <NumericCellInput
                      value={d.share_px}
                      ariaLabel={`Persone ${d.promoter_name}`}
                      onCommit={(v) => handleManualPxChange(d.key, v)}
                    />
                  </div>
                </div>
              ) : (
                <div
                  className="flex items-center justify-between text-[12px] tabular-nums"
                  style={{ color: 'var(--ink-secondary)' }}
                >
                  <span>
                    Quota: <strong style={{ color: 'var(--ink-primary)' }}>{d.share_px} px</strong> ·{' '}
                    <strong style={{ color: 'var(--ink-primary)' }}>
                      {formatEur(d.share_credito, true)}
                    </strong>
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <span className="text-[12px]" style={{ color: 'var(--ink-secondary)' }}>
                  Busta pagata a {d.promoter_name}
                </span>
                <AppleSwitch
                  checked={d.is_busta_paid}
                  onChange={(checked) =>
                    setDrafts((prev) =>
                      prev.map((item) =>
                        item.key === d.key ? { ...item, is_busta_paid: checked } : item
                      )
                    )
                  }
                />
              </div>
            </div>
          ))}
        </div>

        {/* Balance check when manual & 3+ collaborators */}
        {mode === 'manual' && drafts.length >= 2 && Math.abs(diffCredito) > 0.05 && (
          <div
            className="rounded-[10px] px-3 py-2 text-[12px] font-medium"
            style={{
              backgroundColor: 'var(--status-amber-bg)',
              color: 'var(--status-amber)',
            }}
          >
            Attenzione: somma quote {formatEur(sumCredito, true)} rispetto al totale tavolo{' '}
            {formatEur(tableCredito, true)} (differenza {formatEur(diffCredito, true)}).
          </div>
        )}

        <button
          type="button"
          onClick={handleAddCollaborator}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-[11px] py-2.5 text-[13px] font-semibold apple-press cursor-pointer"
          style={{
            backgroundColor: 'var(--accent-subtle)',
            color: 'var(--accent)',
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Aggiungi altro collaboratore
        </button>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[11px] px-4 py-2 text-[14px] font-medium cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            Annulla
          </button>
          <button
            type="button"
            disabled={saving || drafts.length === 0}
            onClick={handleSave}
            className="rounded-[11px] px-4 py-2 text-[14px] font-semibold text-white apple-press cursor-pointer disabled:opacity-50"
            style={{ backgroundColor: 'var(--accent)' }}
          >
            {saving ? 'Salvataggio…' : 'Salva collaboratori'}
          </button>
        </div>
      </div>
    </AppleModal>
  );
}
