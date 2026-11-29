import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '../lib/supabase';
import type {
  ReverseReferent,
  ReverseTask,
  ReverseTaskCategory,
  ReverseTaskPriority,
  ReverseTaskStatus,
} from '../types/referents';

async function extractEdgeError(error: unknown, fallback: string): Promise<string> {
  if (!error || typeof error !== 'object') return fallback;
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try {
      const payload = await ctx.json();
      if (payload?.error) return String(payload.error);
    } catch {
      // ignore
    }
  }
  const msg = (error as { message?: string }).message;
  return msg || fallback;
}

export function useReverseReferentsAdmin(enabled: boolean) {
  const [referents, setReferents] = useState<ReverseReferent[]>([]);
  const [tasks, setTasks] = useState<ReverseTask[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchAll = useCallback(
    async (silent = false) => {
      if (!enabled) return;
      if (!silent) setLoading(true);
      try {
        const [refRes, taskRes] = await Promise.all([
          supabase.from('reverse_referents').select('*').order('display_name'),
          supabase
            .from('reverse_tasks')
            .select('*')
            .order('sort_order', { ascending: true })
            .order('created_at', { ascending: false }),
        ]);

        if (refRes.error) throw refRes.error;
        if (taskRes.error) throw taskRes.error;

        setReferents(
          (refRes.data || []).map((r) => ({
            ...r,
            assigned_venue_ids: Array.isArray(r.assigned_venue_ids)
              ? r.assigned_venue_ids.map(String)
              : [],
            audit_sample_rate: Number(r.audit_sample_rate ?? 0.25),
          })) as ReverseReferent[]
        );
        setTasks((taskRes.data || []) as ReverseTask[]);
      } catch (err) {
        console.error('Failed loading reverse referents admin data:', err);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [enabled]
  );

  useEffect(() => {
    if (!enabled) {
      setReferents([]);
      setTasks([]);
      return;
    }
    fetchAll(false);

    const ch = supabase
      .channel('lc-reverse-referents-admin')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reverse_referents' },
        () => fetchAll(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'reverse_tasks' },
        () => fetchAll(true)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [enabled, fetchAll]);

  const createReferent = useCallback(
    async (payload: {
      display_name: string;
      pin: string;
      email?: string;
      staff_member_id: string | null;
      color: string;
      avatar_url?: string | null;
      is_manager?: boolean;
      assigned_venue_ids: string[];
      audit_sample_rate: number;
      notes?: string;
    }): Promise<ReverseReferent | null> => {
      const { data, error } = await supabase.functions.invoke('manage-reverse-referents', {
        body: { action: 'create', ...payload },
      });
      if (error) {
        const msg = await extractEdgeError(error, 'Impossibile creare il referente');
        toast.error(msg);
        return null;
      }
      if (data?.error) {
        toast.error(String(data.error));
        return null;
      }
      toast.success(
        payload.is_manager
          ? `Gestore "${payload.display_name}" creato`
          : `Referente "${payload.display_name}" creato`
      );
      await fetchAll(true);
      return (data?.referent as ReverseReferent) || null;
    },
    [fetchAll]
  );

  const updateReferent = useCallback(
    async (payload: {
      id: string;
      display_name?: string;
      pin?: string;
      staff_member_id?: string | null;
      color?: string;
      avatar_url?: string | null;
      is_manager?: boolean;
      assigned_venue_ids?: string[];
      audit_sample_rate?: number;
      is_active?: boolean;
      notes?: string;
    }): Promise<boolean> => {
      const { data, error } = await supabase.functions.invoke('manage-reverse-referents', {
        body: { action: 'update', ...payload },
      });
      if (error) {
        const msg = await extractEdgeError(error, 'Impossibile aggiornare il referente');
        toast.error(msg);
        return false;
      }
      if (data?.error) {
        toast.error(String(data.error));
        return false;
      }
      toast.success('Referente aggiornato');
      await fetchAll(true);
      return true;
    },
    [fetchAll]
  );

  const deleteReferent = useCallback(
    async (id: string): Promise<boolean> => {
      const { data, error } = await supabase.functions.invoke('manage-reverse-referents', {
        body: { action: 'delete', id },
      });
      if (error) {
        const msg = await extractEdgeError(error, 'Impossibile eliminare il referente');
        toast.error(msg);
        return false;
      }
      if (data?.error) {
        toast.error(String(data.error));
        return false;
      }
      toast.success('Account referente eliminato');
      await fetchAll(true);
      return true;
    },
    [fetchAll]
  );

  const createTask = useCallback(
    async (payload: {
      title: string;
      description: string;
      category: ReverseTaskCategory;
      assigned_referent_id: string | null;
      event_id: string | null;
      due_date: string | null;
      priority: ReverseTaskPriority;
      is_personal?: boolean;
      sort_order?: number;
      area?: string;
      target_venue?: string;
      marketing_goal?: string;
      waiting_on?: string;
      status?: ReverseTaskStatus;
    }): Promise<boolean> => {
      const { error } = await supabase.from('reverse_tasks').insert({
        ...payload,
        created_by: 'lollo_app',
      });
      if (error) {
        toast.error(error.message || 'Errore creazione task');
        return false;
      }
      toast.success(payload.is_personal ? 'Task personale aggiunto' : 'Task aggiunto');
      await fetchAll(true);
      return true;
    },
    [fetchAll]
  );

  const updateTask = useCallback(
    async (
      id: string,
      patch: Partial<{
        title: string;
        description: string;
        category: ReverseTaskCategory;
        assigned_referent_id: string | null;
        event_id: string | null;
        due_date: string | null;
        priority: ReverseTaskPriority;
        status: ReverseTaskStatus;
        admin_notes: string;
        is_personal: boolean;
        sort_order: number;
        area: string;
        target_venue: string;
        marketing_goal: string;
        waiting_on: string;
      }>
    ): Promise<boolean> => {
      const { error } = await supabase.from('reverse_tasks').update(patch).eq('id', id);
      if (error) {
        toast.error(error.message || 'Errore aggiornamento task');
        return false;
      }
      await fetchAll(true);
      return true;
    },
    [fetchAll]
  );

  const deleteTask = useCallback(
    async (id: string): Promise<boolean> => {
      const { error } = await supabase.from('reverse_tasks').delete().eq('id', id);
      if (error) {
        toast.error(error.message || 'Errore eliminazione task');
        return false;
      }
      toast.success('Task eliminato');
      await fetchAll(true);
      return true;
    },
    [fetchAll]
  );

  const verifyAuditTask = useCallback(
    async (id: string, adminNotes = ''): Promise<boolean> => {
      const { error } = await supabase
        .from('reverse_tasks')
        .update({
          audit_status: 'verified',
          admin_notes: adminNotes,
        })
        .eq('id', id);
      if (error) {
        toast.error(error.message || 'Errore verifica controllo');
        return false;
      }
      toast.success('Controllo confermato OK');
      await fetchAll(true);
      return true;
    },
    [fetchAll]
  );

  const rejectAuditTask = useCallback(
    async (id: string, adminNotes: string): Promise<boolean> => {
      const { error } = await supabase
        .from('reverse_tasks')
        .update({
          audit_status: 'rejected',
          admin_notes: adminNotes,
        })
        .eq('id', id);
      if (error) {
        toast.error(error.message || 'Errore riapertura task');
        return false;
      }
      toast.success('Task respinto e rimandato al referente');
      await fetchAll(true);
      return true;
    },
    [fetchAll]
  );

  const pendingAuditTasks = useMemo(
    () => tasks.filter((t) => t.audit_status === 'pending'),
    [tasks]
  );

  return {
    referents,
    tasks,
    pendingAuditTasks,
    pendingAuditCount: pendingAuditTasks.length,
    loading,
    fetchAll,
    createReferent,
    updateReferent,
    deleteReferent,
    createTask,
    updateTask,
    deleteTask,
    verifyAuditTask,
    rejectAuditTask,
  };
}
