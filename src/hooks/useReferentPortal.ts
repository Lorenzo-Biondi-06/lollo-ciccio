import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { computeStaffEventSummary, DEFAULT_PRESALE_TIERS, DEFAULT_TABLE_TIERS } from '../lib/staffCalculations';
import { round2 } from '../lib/calculations';
import { isEventActive } from '../lib/events';
import type { FullEvent, ScaricoStatus, Venue } from '../types';
import type {
  ReferentPortalData,
  ReverseTaskStatus,
} from '../types/referents';
import type {
  StaffCashAllocation,
  StaffCashPaymentMethod,
  StaffCashTransaction,
  StaffEventPresale,
  StaffEventSummary,
  StaffEventTable,
  StaffGroup,
  StaffMember,
  StaffMemberEventRollup,
} from '../types/staff';
import type { useStaffData } from './useStaffData';

export interface ReferentEventBustaItem {
  eventId: string;
  eventTitle: string;
  eventDate: string;
  venueId: string | null;
  venueName: string;
  isActiveEvent: boolean;
  presalesQty: number;
  tablesCount: number;
  tablePx: number;
  totalPeople: number;
  bustaPresales: number;
  bustaTables: number;
  bustaTotal: number;
  bustaPaid: number;
  bustaUnpaid: number;
  allPaid: boolean;
}

export function useReferentPortal(
  enabled: boolean,
  previewReferentId: string | null = null
) {
  const [data, setData] = useState<ReferentPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPortal = useCallback(
    async (silent = false) => {
      if (!enabled) return;
      if (!silent) setLoading(true);
      setError(null);
      try {
        const { data: raw, error: rpcErr } = await supabase.rpc('get_referent_portal_data', {
          p_preview_referent_id: previewReferentId,
        });
        if (rpcErr) throw rpcErr;
        const parsed = raw as ReferentPortalData;
        setData({
          ...parsed,
          profile: {
            ...parsed.profile,
            assigned_venue_ids: Array.isArray(parsed.profile?.assigned_venue_ids)
              ? parsed.profile.assigned_venue_ids.map(String)
              : [],
          },
          referents: (parsed.referents || []).map((r) => ({
            ...r,
            assigned_venue_ids: Array.isArray(r.assigned_venue_ids)
              ? r.assigned_venue_ids.map(String)
              : [],
          })),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Errore caricamento portale Reverse';
        setError(msg);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [enabled, previewReferentId]
  );

  useEffect(() => {
    if (!enabled) {
      setData(null);
      setLoading(false);
      return;
    }
    fetchPortal(false);

    const ch = supabase
      .channel('lc-referent-portal-live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reverse_tasks' },
        () => fetchPortal(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reverse_referents' },
        () => fetchPortal(true)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [enabled, fetchPortal]);

  const updateMyTask = useCallback(
    async (
      taskId: string,
      status: Extract<ReverseTaskStatus, 'da_fare' | 'in_corso' | 'completato'>,
      referentNotes: string
    ): Promise<boolean> => {
      const { error: updErr } = await supabase
        .from('reverse_tasks')
        .update({ status, referent_notes: referentNotes })
        .eq('id', taskId);
      if (updErr) {
        toast.error(updErr.message || 'Impossibile aggiornare il task');
        return false;
      }
      toast.success(
        status === 'completato'
          ? 'Task completato!'
          : status === 'in_corso'
            ? 'Task segnato in corso'
            : 'Task aggiornato'
      );
      await fetchPortal(true);
      return true;
    },
    [fetchPortal]
  );

  // Exact 1:1 Buste & Saldi computed via computeStaffEventSummary (identical to Reverse!)
  const myEventBuste = useMemo<ReferentEventBustaItem[]>(() => {
    if (!data || !data.my_member) return [];

    const presalesByEvent = new Map<string, StaffEventPresale[]>();
    for (const p of data.my_presales || []) {
      const list = presalesByEvent.get(p.event_id) || [];
      list.push(p);
      presalesByEvent.set(p.event_id, list);
    }

    const tablesByEvent = new Map<string, StaffEventTable[]>();
    for (const t of data.my_tables || []) {
      const list = tablesByEvent.get(t.event_id) || [];
      list.push(t);
      tablesByEvent.set(t.event_id, list);
    }

    const members = [data.my_member];
    const plans = data.my_plan ? [data.my_plan] : [];

    const items: ReferentEventBustaItem[] = [];
    for (const ev of data.reverse_events || []) {
      const evPresales = presalesByEvent.get(ev.id) || [];
      const evTables = tablesByEvent.get(ev.id) || [];
      if (evPresales.length === 0 && evTables.length === 0) continue;

      const summary = computeStaffEventSummary(
        ev.id,
        evPresales,
        evTables,
        members,
        plans,
        data.my_staff_group
      );
      const rollup =
        summary.membersRollup.find((r) => r.member?.id === data.my_member!.id) ||
        summary.membersRollup[0];
      if (!rollup) continue;

      items.push({
        eventId: ev.id,
        eventTitle: ev.title,
        eventDate: ev.event_date,
        venueId: ev.venue_id,
        venueName: ev.venue_name,
        isActiveEvent: isEventActive({ event_date: ev.event_date }),
        presalesQty: rollup.pxPresales,
        tablesCount: rollup.tablesCount,
        tablePx: rollup.pxTables,
        totalPeople: rollup.pxPresales + rollup.pxTables,
        bustaPresales: rollup.presalesBusta,
        bustaTables: rollup.tablesBusta,
        bustaTotal: rollup.bustaTotal,
        bustaPaid: rollup.bustaPaidAmount,
        bustaUnpaid: rollup.bustaUnpaidAmount,
        allPaid: rollup.allBustaPaid,
      });
    }

    return items.sort((a, b) => b.eventDate.localeCompare(a.eventDate));
  }, [data]);

  // ============================================================================
  // Team Serate & Raccolta Soldi adapter (mirrors Lollo's StaffData 1:1)
  // ============================================================================
  const fullEvents = useMemo<FullEvent[]>(() => {
    return (data?.events || []).map((ev) => ({
      id: ev.id,
      title: ev.title,
      sheet_name: null,
      venue_id: ev.venue_id,
      venue_name: ev.venue_name,
      event_date: ev.event_date,
      mode: ev.mode || 'NO OSPITE',
      era: '2PX',
      is_busta_paid: false,
      lista_cost: Number(ev.lista_cost ?? 0),
      general_note_amount: 0,
      general_note_text: '',
      presale_input_mode: 'per_pr',
      busta_override: null,
      commission_config: null,
      ticketsms_event_id: ev.ticketsms_event_id ?? null,
      presales: [],
      tables: [],
      reconciliations: [],
    }));
  }, [data?.events]);

  const venuesList = useMemo<Venue[]>(() => {
    return (data?.venues || []).map((v) => ({
      id: v.id,
      name: v.name,
      color: v.color,
      default_mode: v.default_mode || 'NO OSPITE',
      default_table_price: 0,
      default_lista_cost: Number(v.default_lista_cost ?? 0),
      is_archived: Boolean(v.is_archived),
    }));
  }, [data?.venues]);

  const staffGroup = useMemo<StaffGroup>(() => {
    return (
      data?.my_staff_group || {
        owner_promoter_id: 'lollo',
        name: 'Reverse',
        default_presale_tiers: DEFAULT_PRESALE_TIERS,
        default_table_tiers: DEFAULT_TABLE_TIERS,
        sum_tables_per_pr: true,
      }
    );
  }, [data?.my_staff_group]);

  const teamMembers = useMemo(() => data?.team_members || [], [data?.team_members]);
  const staffPlans = useMemo(() => data?.staff_plans || [], [data?.staff_plans]);
  const teamPresales = useMemo(() => data?.team_presales || [], [data?.team_presales]);
  const teamTables = useMemo(() => data?.team_tables || [], [data?.team_tables]);
  const teamCashTx = useMemo(
    () => data?.team_cash_transactions || [],
    [data?.team_cash_transactions]
  );

  const summariesByEvent = useMemo(() => {
    const map = new Map<string, StaffEventSummary>();
    const preByEv = new Map<string, StaffEventPresale[]>();
    for (const p of teamPresales) {
      const list = preByEv.get(p.event_id) || [];
      list.push(p);
      preByEv.set(p.event_id, list);
    }
    const tavByEv = new Map<string, StaffEventTable[]>();
    for (const t of teamTables) {
      const list = tavByEv.get(t.event_id) || [];
      list.push(t);
      tavByEv.set(t.event_id, list);
    }
    const allIds = new Set([...preByEv.keys(), ...tavByEv.keys()]);
    for (const evId of allIds) {
      map.set(
        evId,
        computeStaffEventSummary(
          evId,
          preByEv.get(evId) || [],
          tavByEv.get(evId) || [],
          teamMembers,
          staffPlans,
          staffGroup
        )
      );
    }
    return map;
  }, [teamPresales, teamTables, teamMembers, staffPlans, staffGroup]);

  const getEventSummary = useCallback(
    (eventId: string): StaffEventSummary => {
      return (
        summariesByEvent.get(eventId) ||
        computeStaffEventSummary(eventId, [], [], teamMembers, staffPlans, staffGroup)
      );
    },
    [summariesByEvent, teamMembers, staffPlans, staffGroup]
  );

  const memberUsageScore = useMemo(() => {
    const score = new Map<string, number>();
    for (const p of teamPresales) {
      if (p.staff_member_id) {
        score.set(p.staff_member_id, (score.get(p.staff_member_id) || 0) + 1);
      }
    }
    for (const t of teamTables) {
      if (t.staff_member_id) {
        score.set(t.staff_member_id, (score.get(t.staff_member_id) || 0) + 1);
      }
    }
    return score;
  }, [teamPresales, teamTables]);

  const quickCreateMember = useCallback(
    async (fullName: string): Promise<StaffMember | null> => {
      if (previewReferentId) {
        toast.info('Anteprima in sola lettura');
        return null;
      }
      const { data: created, error: rpcErr } = await supabase.rpc('referent_create_staff_member', {
        p_full_name: fullName.trim(),
      });
      if (rpcErr) {
        toast.error(rpcErr.message || 'Impossibile creare il PR');
        return null;
      }
      toast.success(`PR “${fullName.trim()}” aggiunto al tuo team`);
      await fetchPortal(true);
      return created as StaffMember;
    },
    [previewReferentId, fetchPortal]
  );

  const assignMemberPlan = useCallback(
    async (member: StaffMember, planId: string | null) => {
      if (previewReferentId) return;
      const { error: rpcErr } = await supabase.rpc('referent_assign_member_plan', {
        p_member_id: member.id,
        p_plan_id: planId,
      });
      if (rpcErr) {
        toast.error(rpcErr.message || 'Impossibile aggiornare il piano');
        return;
      }
      await fetchPortal(true);
    },
    [previewReferentId, fetchPortal]
  );

  const addPresale = useCallback(
    async (
      eventId: string,
      payload: {
        staff_member_id: string | null;
        promoter_name: string;
        quantity: number;
        revenue: number;
        scarico: number;
        note_amount?: number;
        note_text?: string;
        paid_cash?: number;
      }
    ): Promise<StaffEventPresale | null> => {
      if (previewReferentId) return null;
      const { data: created, error: rpcErr } = await supabase.rpc('referent_upsert_presale', {
        p_id: null,
        p_event_id: eventId,
        p_staff_member_id: payload.staff_member_id,
        p_promoter_name: payload.promoter_name,
        p_quantity: payload.quantity,
        p_revenue: payload.revenue,
        p_scarico: payload.scarico,
        p_note_amount: payload.note_amount ?? 0,
        p_note_text: payload.note_text ?? '',
        p_paid_cash: payload.paid_cash ?? 0,
      });
      if (rpcErr) {
        toast.error(rpcErr.message || 'Errore aggiunta prevendita');
        return null;
      }
      await fetchPortal(true);
      return created as StaffEventPresale;
    },
    [previewReferentId, fetchPortal]
  );

  const updatePresale = useCallback(
    async (id: string, patch: Partial<StaffEventPresale>) => {
      if (previewReferentId) return;
      const { error: rpcErr } = await supabase.rpc('referent_upsert_presale', {
        p_id: id,
        p_staff_member_id: patch.staff_member_id ?? null,
        p_promoter_name: patch.promoter_name ?? null,
        p_quantity: patch.quantity ?? null,
        p_revenue: patch.revenue ?? null,
        p_scarico: patch.scarico ?? null,
        p_note_amount: patch.note_amount ?? null,
        p_note_text: patch.note_text ?? null,
        p_paid_cash: patch.paid_cash ?? null,
        p_busta_override: patch.busta_override !== undefined ? patch.busta_override : null,
        p_clear_busta_override: patch.busta_override === null,
        p_is_busta_paid: patch.is_busta_paid ?? null,
      });
      if (rpcErr) {
        toast.error(rpcErr.message || 'Errore aggiornamento prevendita');
        return;
      }
      await fetchPortal(true);
    },
    [previewReferentId, fetchPortal]
  );

  const deletePresale = useCallback(
    async (id: string) => {
      if (previewReferentId) return;
      const { error: rpcErr } = await supabase.rpc('referent_delete_presale', { p_id: id });
      if (rpcErr) {
        toast.error(rpcErr.message || 'Errore eliminazione prevendita');
        return;
      }
      await fetchPortal(true);
    },
    [previewReferentId, fetchPortal]
  );

  const addTable = useCallback(
    async (
      eventId: string,
      payload: {
        staff_member_id: string | null;
        promoter_name: string;
        table_name: string;
        payers_count: number;
        price: number;
        surcharge_payers_count?: number;
        surcharge_price?: number;
        extra?: number;
        extra_no_scarico?: number;
        scarico_status?: ScaricoStatus;
        paid_cash?: number;
      }
    ): Promise<StaffEventTable | null> => {
      if (previewReferentId) return null;
      const { data: created, error: rpcErr } = await supabase.rpc('referent_upsert_table', {
        p_id: null,
        p_event_id: eventId,
        p_staff_member_id: payload.staff_member_id,
        p_promoter_name: payload.promoter_name,
        p_table_name: payload.table_name,
        p_payers_count: payload.payers_count,
        p_price: payload.price,
        p_surcharge_payers_count: payload.surcharge_payers_count ?? 0,
        p_surcharge_price: payload.surcharge_price ?? 0,
        p_extra: payload.extra ?? 0,
        p_extra_no_scarico: payload.extra_no_scarico ?? 0,
        p_scarico_status: payload.scarico_status ?? 'DA SCARICARE',
        p_paid_cash: payload.paid_cash ?? 0,
      });
      if (rpcErr) {
        toast.error(rpcErr.message || 'Errore aggiunta tavolo');
        return null;
      }
      await fetchPortal(true);
      return created as StaffEventTable;
    },
    [previewReferentId, fetchPortal]
  );

  const updateTable = useCallback(
    async (id: string, patch: Partial<StaffEventTable>) => {
      if (previewReferentId) return;
      const { error: rpcErr } = await supabase.rpc('referent_upsert_table', {
        p_id: id,
        p_staff_member_id: patch.staff_member_id ?? null,
        p_promoter_name: patch.promoter_name ?? null,
        p_table_name: patch.table_name ?? null,
        p_payers_count: patch.payers_count ?? null,
        p_price: patch.price ?? null,
        p_surcharge_payers_count: patch.surcharge_payers_count ?? null,
        p_surcharge_price: patch.surcharge_price ?? null,
        p_extra: patch.extra ?? null,
        p_extra_no_scarico: patch.extra_no_scarico ?? null,
        p_scarico_status: patch.scarico_status ?? null,
        p_paid_cash: patch.paid_cash ?? null,
        p_busta_override: patch.busta_override !== undefined ? patch.busta_override : null,
        p_clear_busta_override: patch.busta_override === null,
        p_is_busta_paid: patch.is_busta_paid ?? null,
        p_collaborators: patch.collaborators ?? null,
      });
      if (rpcErr) {
        toast.error(rpcErr.message || 'Errore aggiornamento tavolo');
        return;
      }
      await fetchPortal(true);
    },
    [previewReferentId, fetchPortal]
  );

  const deleteTable = useCallback(
    async (id: string) => {
      if (previewReferentId) return;
      const { error: rpcErr } = await supabase.rpc('referent_delete_table', { p_id: id });
      if (rpcErr) {
        toast.error(rpcErr.message || 'Errore eliminazione tavolo');
        return;
      }
      await fetchPortal(true);
    },
    [previewReferentId, fetchPortal]
  );

  const recordCashTransaction = useCallback(
    async (params: {
      eventId: string;
      staffMemberId: string | null;
      promoterName: string;
      amount: number;
      paymentMethod?: StaffCashPaymentMethod;
      note?: string;
    }): Promise<StaffCashTransaction | null> => {
      if (previewReferentId) return null;
      const amount = round2(params.amount);
      if (Math.abs(amount) < 0.01) return null;

      const summary = getEventSummary(params.eventId);
      const targetKey = params.staffMemberId
        ? `id:${params.staffMemberId}`
        : `name:${params.promoterName.trim().toLowerCase()}`;
      const rollup = summary.membersRollup.find((r) => r.memberKey === targetKey);

      const allocations: StaffCashAllocation[] = [];
      let remaining = amount;

      if (rollup) {
        if (remaining > 0) {
          for (const p of rollup.presaleRows) {
            if (remaining <= 0.005) break;
            if (p.mancanti > 0.005) {
              const take = round2(Math.min(remaining, p.mancanti));
              if (take > 0) {
                allocations.push({ type: 'presale', id: p.row.id, delta: take });
                remaining = round2(remaining - take);
              }
            }
          }
          for (const t of rollup.tableRows) {
            if (remaining <= 0.005) break;
            if (t.mancanti > 0.005) {
              const take = round2(Math.min(remaining, t.mancanti));
              if (take > 0) {
                allocations.push({ type: 'table', id: t.row.id, delta: take });
                remaining = round2(remaining - take);
              }
            }
          }
          if (remaining > 0.005) {
            const firstPre = rollup.presaleRows[0];
            const firstTav = rollup.tableRows[0];
            if (firstPre) {
              allocations.push({ type: 'presale', id: firstPre.row.id, delta: remaining });
            } else if (firstTav) {
              allocations.push({ type: 'table', id: firstTav.row.id, delta: remaining });
            }
          }
        } else {
          let toSub = Math.abs(remaining);
          for (const t of [...rollup.tableRows].reverse()) {
            if (toSub <= 0.005) break;
            if (t.row.paid_cash > 0.005) {
              const drop = round2(Math.min(toSub, t.row.paid_cash));
              if (drop > 0) {
                allocations.push({ type: 'table', id: t.row.id, delta: -drop });
                toSub = round2(toSub - drop);
              }
            }
          }
          for (const p of [...rollup.presaleRows].reverse()) {
            if (toSub <= 0.005) break;
            if (p.row.paid_cash > 0.005) {
              const drop = round2(Math.min(toSub, p.row.paid_cash));
              if (drop > 0) {
                allocations.push({ type: 'presale', id: p.row.id, delta: -drop });
                toSub = round2(toSub - drop);
              }
            }
          }
        }
      }

      const { data: tx, error: rpcErr } = await supabase.rpc('referent_record_cash_tx', {
        p_event_id: params.eventId,
        p_staff_member_id: params.staffMemberId,
        p_promoter_name: params.promoterName,
        p_amount: amount,
        p_payment_method: params.paymentMethod ?? 'cash',
        p_note: params.note ?? '',
        p_allocations: allocations,
      });

      if (rpcErr) {
        toast.error(rpcErr.message || 'Errore registrazione incasso');
        return null;
      }
      await fetchPortal(true);
      return tx as StaffCashTransaction;
    },
    [previewReferentId, getEventSummary, fetchPortal]
  );

  const deleteCashTransaction = useCallback(
    async (txId: string) => {
      if (previewReferentId) return;
      const { error: rpcErr } = await supabase.rpc('referent_delete_cash_tx', { p_tx_id: txId });
      if (rpcErr) {
        toast.error(rpcErr.message || 'Errore annullamento movimento');
        return;
      }
      toast.success('Movimento annullato');
      await fetchPortal(true);
    },
    [previewReferentId, fetchPortal]
  );

  const settleMemberCash = useCallback(
    async (rollup: StaffMemberEventRollup) => {
      if (previewReferentId) return;
      if (rollup.mancantiTotal <= 0.01) return;
      const eventId =
        rollup.presaleRows[0]?.row.event_id || rollup.tableRows[0]?.row.event_id;
      if (!eventId) return;
      await recordCashTransaction({
        eventId,
        staffMemberId: rollup.member?.id || null,
        promoterName: rollup.displayName,
        amount: rollup.mancantiTotal,
        paymentMethod: 'cash',
        note: 'Saldo rapido',
      });
      toast.success(`Incasso saldato per ${rollup.displayName}`);
    },
    [previewReferentId, recordCashTransaction]
  );

  const toggleMemberBustaPaid = useCallback(
    async (rollup: StaffMemberEventRollup, paid: boolean) => {
      if (previewReferentId) return;
      const eventId =
        rollup.presaleRows[0]?.row.event_id || rollup.tableRows[0]?.row.event_id;
      if (!eventId) return;
      const { error: rpcErr } = await supabase.rpc('referent_toggle_member_busta_paid', {
        p_event_id: eventId,
        p_staff_member_id: rollup.member?.id || null,
        p_promoter_name: rollup.displayName,
        p_paid: paid,
      });
      if (rpcErr) {
        toast.error(rpcErr.message || 'Errore aggiornamento busta');
        return;
      }
      await fetchPortal(true);
    },
    [previewReferentId, fetchPortal]
  );

  const importTicketSmsReport = useCallback(
    async (
      eventId: string,
      rows: { promoterName: string; quantity: number; revenue: number; scarico: number }[]
    ) => {
      if (previewReferentId) return;
      const { error: rpcErr } = await supabase.rpc('referent_import_ticketsms_report', {
        p_event_id: eventId,
        p_rows: rows,
      });
      if (rpcErr) {
        toast.error(rpcErr.message || 'Errore importazione report TicketSMS');
        return;
      }
      toast.success('Report TicketSMS importato');
      await fetchPortal(true);
    },
    [previewReferentId, fetchPortal]
  );

  const staffDataAdapter = useMemo(
    () =>
      ({
        loading,
        group: staffGroup,
        plans: staffPlans,
        members: teamMembers,
        presales: teamPresales,
        tables: teamTables,
        cashTransactions: teamCashTx,
        summariesByEvent,
        getEventSummary,
        memberUsageScore,
        fetchStaff: async () => {
          await fetchPortal(false);
        },
        addStaffPresale: addPresale,
        updateStaffPresale: updatePresale,
        deleteStaffPresale: deletePresale,
        addStaffTable: addTable,
        updateStaffTable: updateTable,
        deleteStaffTable: deleteTable,
        recordCashTransaction,
        deleteCashTransaction,
        settleMemberCash,
        toggleMemberBustaPaid,
        importTicketSmsPresales: importTicketSmsReport,
        assignMemberPlan,
        quickCreateMember,
      }) as unknown as ReturnType<typeof useStaffData>,
    [
      loading,
      staffGroup,
      staffPlans,
      teamMembers,
      teamPresales,
      teamTables,
      teamCashTx,
      summariesByEvent,
      getEventSummary,
      memberUsageScore,
      fetchPortal,
      addPresale,
      updatePresale,
      deletePresale,
      addTable,
      updateTable,
      deleteTable,
      recordCashTransaction,
      deleteCashTransaction,
      settleMemberCash,
      toggleMemberBustaPaid,
      importTicketSmsReport,
      assignMemberPlan,
      quickCreateMember,
    ]
  );

  const createManagedReferent = useCallback(
    async (payload: {
      display_name: string;
      pin: string;
      staff_member_id: string | null;
      new_pr_name?: string;
      color: string;
      avatar_url?: string | null;
      assigned_venue_ids: string[];
    }): Promise<boolean> => {
      if (previewReferentId) {
        toast.info('Anteprima in sola lettura');
        return false;
      }
      const { data: res, error: fnErr } = await supabase.functions.invoke('manage-reverse-referents', {
        body: { action: 'create', ...payload },
      });
      if (fnErr || res?.error) {
        toast.error(res?.error || fnErr?.message || 'Impossibile abilitare il referente');
        return false;
      }
      toast.success(`Referente "${payload.display_name}" abilitato`);
      await fetchPortal(true);
      return true;
    },
    [previewReferentId, fetchPortal]
  );

  const updateManagedReferent = useCallback(
    async (payload: {
      id: string;
      display_name?: string;
      pin?: string;
      color?: string;
      avatar_url?: string | null;
      assigned_venue_ids?: string[];
      is_active?: boolean;
    }): Promise<boolean> => {
      if (previewReferentId) {
        toast.info('Anteprima in sola lettura');
        return false;
      }
      const { data: res, error: fnErr } = await supabase.functions.invoke('manage-reverse-referents', {
        body: { action: 'update', ...payload },
      });
      if (fnErr || res?.error) {
        toast.error(res?.error || fnErr?.message || 'Impossibile aggiornare il referente');
        return false;
      }
      toast.success('Referente aggiornato');
      await fetchPortal(true);
      return true;
    },
    [previewReferentId, fetchPortal]
  );

  const deleteManagedReferent = useCallback(
    async (id: string): Promise<boolean> => {
      if (previewReferentId) {
        toast.info('Anteprima in sola lettura');
        return false;
      }
      const { data: res, error: fnErr } = await supabase.functions.invoke('manage-reverse-referents', {
        body: { action: 'delete', id },
      });
      if (fnErr || res?.error) {
        toast.error(res?.error || fnErr?.message || 'Impossibile eliminare il referente');
        return false;
      }
      toast.success('Referente eliminato');
      await fetchPortal(true);
      return true;
    },
    [previewReferentId, fetchPortal]
  );

  return {
    data,
    loading,
    error,
    myEventBuste,
    fullEvents,
    venuesList,
    staffDataAdapter,
    assignMemberPlan,
    quickCreateMember,
    fetchPortal,
    updateMyTask,
    createManagedReferent,
    updateManagedReferent,
    deleteManagedReferent,
  };
}
