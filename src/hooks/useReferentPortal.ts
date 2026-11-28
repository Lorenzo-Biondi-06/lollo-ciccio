import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import { computeStaffEventSummary } from '../lib/staffCalculations';
import { isEventActive } from '../lib/events';
import type {
  ReferentPortalData,
  ReverseTaskStatus,
} from '../types/referents';
import type { StaffEventPresale, StaffEventTable } from '../types/staff';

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
        toast.error(updErr.message || 'Impossibile aggiornare il compito');
        return false;
      }
      toast.success(
        status === 'completato'
          ? 'Compito completato!'
          : status === 'in_corso'
            ? 'Compito segnato in corso'
            : 'Compito aggiornato'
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

  return {
    data,
    loading,
    error,
    myEventBuste,
    fetchPortal,
    updateMyTask,
  };
}
