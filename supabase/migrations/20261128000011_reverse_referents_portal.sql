-- Reverse Referents Portal: Roles, Strict RLS Isolation, Transparent Stats,
-- Shared Leaderboard, Personal Venue-Filtered Averages, Already-Calculated Buste,
-- Tasks & Random Supervision Audit (Lollo-only).

-- ============================================================================
-- 1. Harden current_promoter_id() and Role Helpers (CRITICAL SECURITY)
-- ============================================================================
-- Previously current_promoter_id() defaulted ELSE 'lollo', which would leak
-- Lollo's private data to any newly added referent user. Now it returns NULL
-- for anyone who is not strictly Lollo or Ciccio.

CREATE OR REPLACE FUNCTION public.current_promoter_id()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN lower(COALESCE(auth.jwt() -> 'user_metadata' ->> 'promoter_id', '')) = 'lollo'
      OR lower(COALESCE(auth.jwt() ->> 'email', '')) = 'lollo@lollociccio.app'
    THEN 'lollo'
    WHEN lower(COALESCE(auth.jwt() -> 'user_metadata' ->> 'promoter_id', '')) = 'ciccio'
      OR lower(COALESCE(auth.jwt() ->> 'email', '')) = 'ciccio@lollociccio.app'
    THEN 'ciccio'
    ELSE NULL
  END;
$$;

CREATE OR REPLACE FUNCTION public.is_team_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT public.current_promoter_id() IN ('lollo', 'ciccio');
$$;

CREATE OR REPLACE FUNCTION public.is_lollo()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT public.current_promoter_id() = 'lollo';
$$;

-- Tighten RLS on all Lollo & Ciccio team tables so Referents have ZERO direct access
DROP POLICY IF EXISTS "auth_all_app_settings" ON public.app_settings;
CREATE POLICY "team_admin_all_app_settings" ON public.app_settings
  FOR ALL TO authenticated
  USING ((SELECT public.is_team_admin()))
  WITH CHECK ((SELECT public.is_team_admin()));

DROP POLICY IF EXISTS "auth_all_promoters" ON public.promoters;
CREATE POLICY "team_admin_all_promoters" ON public.promoters
  FOR ALL TO authenticated
  USING ((SELECT public.is_team_admin()))
  WITH CHECK ((SELECT public.is_team_admin()));

DROP POLICY IF EXISTS "auth_all_venues" ON public.venues;
CREATE POLICY "team_admin_all_venues" ON public.venues
  FOR ALL TO authenticated
  USING ((SELECT public.is_team_admin()))
  WITH CHECK ((SELECT public.is_team_admin()));

DROP POLICY IF EXISTS "auth_all_events" ON public.events;
CREATE POLICY "team_admin_all_events" ON public.events
  FOR ALL TO authenticated
  USING ((SELECT public.is_team_admin()))
  WITH CHECK ((SELECT public.is_team_admin()));

DROP POLICY IF EXISTS "auth_all_event_presales" ON public.event_presales;
CREATE POLICY "team_admin_all_event_presales" ON public.event_presales
  FOR ALL TO authenticated
  USING ((SELECT public.is_team_admin()))
  WITH CHECK ((SELECT public.is_team_admin()));

DROP POLICY IF EXISTS "auth_all_event_tables" ON public.event_tables;
CREATE POLICY "team_admin_all_event_tables" ON public.event_tables
  FOR ALL TO authenticated
  USING ((SELECT public.is_team_admin()))
  WITH CHECK ((SELECT public.is_team_admin()));

DROP POLICY IF EXISTS "auth_all_event_pr_reconciliations" ON public.event_pr_reconciliations;
CREATE POLICY "team_admin_all_event_pr_reconciliations" ON public.event_pr_reconciliations
  FOR ALL TO authenticated
  USING ((SELECT public.is_team_admin()))
  WITH CHECK ((SELECT public.is_team_admin()));

-- ============================================================================
-- 2. Reverse Referents Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reverse_referents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  staff_member_id uuid REFERENCES public.staff_members(id) ON DELETE SET NULL,
  display_name text NOT NULL,
  email text NOT NULL UNIQUE,
  color text NOT NULL DEFAULT '#34C759',
  assigned_venue_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  audit_sample_rate numeric(4, 3) NOT NULL DEFAULT 0.250
    CHECK (audit_sample_rate >= 0 AND audit_sample_rate <= 1),
  is_active boolean NOT NULL DEFAULT true,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reverse_referents_user_id ON public.reverse_referents (user_id);
CREATE INDEX IF NOT EXISTS idx_reverse_referents_staff_member_id ON public.reverse_referents (staff_member_id);
CREATE INDEX IF NOT EXISTS idx_reverse_referents_active ON public.reverse_referents (is_active) WHERE is_active = true;

CREATE TRIGGER trg_reverse_referents_updated_at
  BEFORE UPDATE ON public.reverse_referents
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.reverse_referents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "lollo_all_reverse_referents" ON public.reverse_referents
  FOR ALL TO authenticated
  USING ((SELECT public.is_lollo()))
  WITH CHECK ((SELECT public.is_lollo()));

CREATE POLICY "referent_read_own_profile" ON public.reverse_referents
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) AND is_active = true);

-- Helper: returns active referent UUID for current authenticated user
CREATE OR REPLACE FUNCTION public.current_referent_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM public.reverse_referents
  WHERE user_id = auth.uid()
    AND is_active = true
  LIMIT 1;
$$;

-- ============================================================================
-- 3. Reverse Tasks & Random Supervision Audit Table
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.reverse_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT 'compito'
    CHECK (category IN ('lista_pr', 'compito', 'avviso')),
  assigned_referent_id uuid REFERENCES public.reverse_referents(id) ON DELETE CASCADE,
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  due_date date,
  priority text NOT NULL DEFAULT 'normale'
    CHECK (priority IN ('bassa', 'normale', 'alta')),
  status text NOT NULL DEFAULT 'da_fare'
    CHECK (status IN ('da_fare', 'in_corso', 'completato', 'respinto')),
  referent_notes text NOT NULL DEFAULT '',
  completed_by_referent_id uuid REFERENCES public.reverse_referents(id) ON DELETE SET NULL,
  completed_at timestamptz,
  audit_status text NOT NULL DEFAULT 'none'
    CHECK (audit_status IN ('none', 'pending', 'verified', 'rejected')),
  admin_notes text NOT NULL DEFAULT '',
  audited_at timestamptz,
  created_by text NOT NULL DEFAULT 'lollo_app'
    CHECK (created_by IN ('lollo_app', 'antigravity')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reverse_tasks_assigned_status ON public.reverse_tasks (assigned_referent_id, status);
CREATE INDEX IF NOT EXISTS idx_reverse_tasks_event_id ON public.reverse_tasks (event_id);
CREATE INDEX IF NOT EXISTS idx_reverse_tasks_audit_pending ON public.reverse_tasks (audit_status) WHERE audit_status = 'pending';
CREATE INDEX IF NOT EXISTS idx_reverse_tasks_created_desc ON public.reverse_tasks (created_at DESC);

-- Workflow + Column-Guard + Random Audit Trigger
CREATE OR REPLACE FUNCTION public.handle_reverse_task_workflow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_id uuid;
  v_sample_rate numeric := 0.25;
BEGIN
  NEW.updated_at := now();

  -- Non-Lollo authenticated user (i.e. a Referent): guard admin columns & roll random audit on completion
  IF auth.uid() IS NOT NULL AND NOT public.is_lollo() THEN
    v_ref_id := public.current_referent_id();

    -- Prevent referents from modifying admin-owned fields
    NEW.title := OLD.title;
    NEW.description := OLD.description;
    NEW.category := OLD.category;
    NEW.assigned_referent_id := OLD.assigned_referent_id;
    NEW.event_id := OLD.event_id;
    NEW.due_date := OLD.due_date;
    NEW.priority := OLD.priority;
    NEW.admin_notes := OLD.admin_notes;
    NEW.audited_at := OLD.audited_at;
    NEW.created_by := OLD.created_by;

    IF NEW.status NOT IN ('da_fare', 'in_corso', 'completato') THEN
      NEW.status := OLD.status;
    END IF;

    IF NEW.status = 'completato' AND OLD.status IS DISTINCT FROM 'completato' THEN
      NEW.completed_at := now();
      NEW.completed_by_referent_id := v_ref_id;

      IF v_ref_id IS NOT NULL THEN
        SELECT COALESCE(audit_sample_rate, 0.25) INTO v_sample_rate
        FROM public.reverse_referents
        WHERE id = v_ref_id;
      END IF;

      -- If previously rejected, always require re-audit when re-completed; otherwise roll random sample
      IF OLD.status = 'respinto' OR OLD.audit_status = 'rejected' THEN
        NEW.audit_status := 'pending';
      ELSIF random() < v_sample_rate THEN
        NEW.audit_status := 'pending';
      ELSE
        NEW.audit_status := 'none';
      END IF;
    ELSIF NEW.status IN ('da_fare', 'in_corso') AND OLD.status = 'completato' THEN
      -- Reopened by referent: preserve pending audit if already flagged, else none
      NEW.completed_at := NULL;
      NEW.completed_by_referent_id := NULL;
      IF OLD.audit_status = 'verified' THEN
        NEW.audit_status := 'none';
      ELSE
        NEW.audit_status := OLD.audit_status;
      END IF;
    ELSE
      NEW.audit_status := OLD.audit_status;
      NEW.completed_at := OLD.completed_at;
      NEW.completed_by_referent_id := OLD.completed_by_referent_id;
    END IF;

    RETURN NEW;
  END IF;

  -- Lollo / Admin / Service Role transitions
  IF NEW.audit_status = 'rejected' AND OLD.audit_status IS DISTINCT FROM 'rejected' THEN
    NEW.status := 'respinto';
    NEW.audited_at := now();
  ELSIF NEW.audit_status = 'verified' AND OLD.audit_status IS DISTINCT FROM 'verified' THEN
    NEW.audited_at := now();
    IF NEW.status <> 'completato' THEN
      NEW.status := 'completato';
      NEW.completed_at := COALESCE(NEW.completed_at, now());
    END IF;
  END IF;

  IF NEW.status = 'completato' AND OLD.status IS DISTINCT FROM 'completato' AND NEW.completed_at IS NULL THEN
    NEW.completed_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reverse_tasks_workflow ON public.reverse_tasks;
CREATE TRIGGER trg_reverse_tasks_workflow
  BEFORE UPDATE ON public.reverse_tasks
  FOR EACH ROW EXECUTE FUNCTION public.handle_reverse_task_workflow();

ALTER TABLE public.reverse_tasks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "lollo_all_reverse_tasks" ON public.reverse_tasks
  FOR ALL TO authenticated
  USING ((SELECT public.is_lollo()))
  WITH CHECK ((SELECT public.is_lollo()));

CREATE POLICY "referent_select_assigned_tasks" ON public.reverse_tasks
  FOR SELECT TO authenticated
  USING (
    (SELECT public.current_referent_id()) IS NOT NULL
    AND (
      assigned_referent_id IS NULL
      OR assigned_referent_id = (SELECT public.current_referent_id())
    )
  );

CREATE POLICY "referent_update_assigned_tasks" ON public.reverse_tasks
  FOR UPDATE TO authenticated
  USING (
    (SELECT public.current_referent_id()) IS NOT NULL
    AND (
      assigned_referent_id IS NULL
      OR assigned_referent_id = (SELECT public.current_referent_id())
    )
  )
  WITH CHECK (
    (SELECT public.current_referent_id()) IS NOT NULL
    AND (
      assigned_referent_id IS NULL
      OR assigned_referent_id = (SELECT public.current_referent_id())
    )
  );

-- ============================================================================
-- 4. Public Login Profiles RPC (for LockScreen Referent Selector)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.list_reverse_login_profiles()
RETURNS TABLE (
  id uuid,
  promoter_id text,
  display_name text,
  email text,
  color text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    r.id,
    'ref:' || r.id::text AS promoter_id,
    r.display_name,
    r.email,
    r.color
  FROM public.reverse_referents r
  WHERE r.is_active = true
  ORDER BY lower(r.display_name);
$$;

REVOKE ALL ON FUNCTION public.list_reverse_login_profiles() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_reverse_login_profiles() TO anon, authenticated;

-- ============================================================================
-- 5. Unified Secure Portal Data RPC for Referents (Zero Lollo Euro Leaks!)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.get_referent_portal_data(p_preview_referent_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref public.reverse_referents%ROWTYPE;
  v_is_lollo boolean := public.is_lollo();
  v_venues jsonb;
  v_reverse_events jsonb;
  v_my_group jsonb;
  v_my_member jsonb;
  v_my_plan jsonb;
  v_my_presales jsonb;
  v_my_tables jsonb;
  v_referents jsonb;
  v_leaderboard_stats jsonb;
  v_tasks jsonb;
BEGIN
  IF v_is_lollo AND p_preview_referent_id IS NOT NULL THEN
    SELECT * INTO v_ref
    FROM public.reverse_referents
    WHERE id = p_preview_referent_id;
  ELSE
    SELECT * INTO v_ref
    FROM public.reverse_referents
    WHERE user_id = auth.uid()
      AND is_active = true;
  END IF;

  IF v_ref.id IS NULL THEN
    RAISE EXCEPTION 'Profilo referente non trovato o disattivato';
  END IF;

  -- Active venues
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', v.id,
      'name', v.name,
      'color', v.color
    ) ORDER BY v.name
  ), '[]'::jsonb)
  INTO v_venues
  FROM public.venues v
  WHERE v.is_archived = false OR v.id = ANY(v_ref.assigned_venue_ids);

  -- 1) Transparent Reverse numbers per event (ALL venues, ZERO Lollo busta/revenue!)
  WITH presale_agg AS (
    SELECT
      event_id,
      COALESCE(SUM(quantity), 0)::integer AS presales_qty,
      COUNT(DISTINCT COALESCE(staff_member_id::text, lower(trim(promoter_name)))) FILTER (WHERE quantity > 0)::integer AS active_presale_prs
    FROM public.staff_event_presales
    WHERE owner_promoter_id = 'lollo'
    GROUP BY event_id
  ),
  table_agg AS (
    SELECT
      event_id,
      COUNT(*)::integer AS tables_count,
      COALESCE(SUM(payers_count + surcharge_payers_count), 0)::integer AS table_px
    FROM public.staff_event_tables
    WHERE owner_promoter_id = 'lollo'
    GROUP BY event_id
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'title', e.title,
      'event_date', e.event_date,
      'venue_id', e.venue_id,
      'venue_name', e.venue_name,
      'reverse_presales_qty', COALESCE(p.presales_qty, 0),
      'reverse_tables_count', COALESCE(t.tables_count, 0),
      'reverse_table_px', COALESCE(t.table_px, 0),
      'reverse_total_people', COALESCE(p.presales_qty, 0) + COALESCE(t.table_px, 0),
      'active_prs_count', COALESCE(p.active_presale_prs, 0)
    ) ORDER BY e.event_date DESC, e.created_at DESC
  ), '[]'::jsonb)
  INTO v_reverse_events
  FROM public.events e
  LEFT JOIN presale_agg p ON p.event_id = e.id
  LEFT JOIN table_agg t ON t.event_id = e.id
  WHERE COALESCE(p.presales_qty, 0) > 0
     OR COALESCE(t.tables_count, 0) > 0
     OR e.event_date >= (CURRENT_DATE - INTERVAL '1 day');

  -- 2) Referent's own Reverse member/plan/rows for exact 1:1 Buste & Saldi parity
  SELECT jsonb_build_object(
    'owner_promoter_id', g.owner_promoter_id,
    'name', g.name,
    'default_presale_tiers', g.default_presale_tiers,
    'default_table_tiers', g.default_table_tiers,
    'sum_tables_per_pr', g.sum_tables_per_pr
  )
  INTO v_my_group
  FROM public.staff_groups g
  WHERE g.owner_promoter_id = 'lollo';

  IF v_ref.staff_member_id IS NOT NULL THEN
    SELECT to_jsonb(m.*) INTO v_my_member
    FROM public.staff_members m
    WHERE m.id = v_ref.staff_member_id
      AND m.owner_promoter_id = 'lollo';

    SELECT to_jsonb(pl.*) INTO v_my_plan
    FROM public.staff_commission_plans pl
    JOIN public.staff_members m ON m.plan_id = pl.id
    WHERE m.id = v_ref.staff_member_id
      AND pl.owner_promoter_id = 'lollo';

    SELECT COALESCE(jsonb_agg(to_jsonb(sp.*) ORDER BY sp.sort_order, sp.created_at), '[]'::jsonb)
    INTO v_my_presales
    FROM public.staff_event_presales sp
    WHERE sp.owner_promoter_id = 'lollo'
      AND sp.staff_member_id = v_ref.staff_member_id;

    SELECT COALESCE(jsonb_agg(to_jsonb(st.*) ORDER BY st.sort_order, st.created_at), '[]'::jsonb)
    INTO v_my_tables
    FROM public.staff_event_tables st
    WHERE st.owner_promoter_id = 'lollo'
      AND st.staff_member_id = v_ref.staff_member_id;
  ELSE
    v_my_member := NULL;
    v_my_plan := NULL;
    v_my_presales := '[]'::jsonb;
    v_my_tables := '[]'::jsonb;
  END IF;

  -- 3) Shared Referents Leaderboard (people/presales/tables ONLY — ZERO euro values)
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'display_name', r.display_name,
      'color', r.color,
      'assigned_venue_ids', r.assigned_venue_ids,
      'has_member', (r.staff_member_id IS NOT NULL),
      'is_me', (r.id = v_ref.id)
    ) ORDER BY lower(r.display_name)
  ), '[]'::jsonb)
  INTO v_referents
  FROM public.reverse_referents r
  WHERE r.is_active = true;

  WITH ref_presales AS (
    SELECT
      r.id AS referent_id,
      sp.event_id,
      COALESCE(SUM(sp.quantity), 0)::integer AS presales_qty
    FROM public.reverse_referents r
    JOIN public.staff_event_presales sp
      ON sp.staff_member_id = r.staff_member_id
     AND sp.owner_promoter_id = 'lollo'
    WHERE r.is_active = true
      AND r.staff_member_id IS NOT NULL
    GROUP BY r.id, sp.event_id
  ),
  ref_tables AS (
    SELECT
      r.id AS referent_id,
      st.event_id,
      COUNT(*)::integer AS tables_count,
      COALESCE(SUM(st.payers_count + st.surcharge_payers_count), 0)::integer AS table_px
    FROM public.reverse_referents r
    JOIN public.staff_event_tables st
      ON st.staff_member_id = r.staff_member_id
     AND st.owner_promoter_id = 'lollo'
    WHERE r.is_active = true
      AND r.staff_member_id IS NOT NULL
    GROUP BY r.id, st.event_id
  ),
  combined AS (
    SELECT
      COALESCE(p.referent_id, t.referent_id) AS referent_id,
      COALESCE(p.event_id, t.event_id) AS event_id,
      COALESCE(p.presales_qty, 0) AS presales_qty,
      COALESCE(t.tables_count, 0) AS tables_count,
      COALESCE(t.table_px, 0) AS table_px
    FROM ref_presales p
    FULL OUTER JOIN ref_tables t
      ON t.referent_id = p.referent_id
     AND t.event_id = p.event_id
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'referent_id', c.referent_id,
      'event_id', c.event_id,
      'venue_id', e.venue_id,
      'event_date', e.event_date,
      'presales_qty', c.presales_qty,
      'tables_count', c.tables_count,
      'table_px', c.table_px,
      'total_people', c.presales_qty + c.table_px
    )
  ), '[]'::jsonb)
  INTO v_leaderboard_stats
  FROM combined c
  JOIN public.events e ON e.id = c.event_id;

  -- 4) Tasks visible to this referent (hide 'pending' audit flag from referents so random check stays secret!)
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', tk.id,
      'title', tk.title,
      'description', tk.description,
      'category', tk.category,
      'assigned_referent_id', tk.assigned_referent_id,
      'event_id', tk.event_id,
      'due_date', tk.due_date,
      'priority', tk.priority,
      'status', tk.status,
      'referent_notes', tk.referent_notes,
      'completed_by_referent_id', tk.completed_by_referent_id,
      'completed_at', tk.completed_at,
      'audit_status', CASE
        WHEN v_is_lollo THEN tk.audit_status
        WHEN tk.audit_status = 'pending' THEN 'none'
        ELSE tk.audit_status
      END,
      'admin_notes', CASE
        WHEN v_is_lollo OR tk.status = 'respinto' OR tk.audit_status = 'verified' THEN tk.admin_notes
        ELSE ''
      END,
      'created_by', tk.created_by,
      'created_at', tk.created_at,
      'updated_at', tk.updated_at
    ) ORDER BY
      CASE tk.status
        WHEN 'respinto' THEN 0
        WHEN 'in_corso' THEN 1
        WHEN 'da_fare' THEN 2
        ELSE 3
      END,
      CASE tk.priority
        WHEN 'alta' THEN 0
        WHEN 'normale' THEN 1
        ELSE 2
      END,
      tk.created_at DESC
  ), '[]'::jsonb)
  INTO v_tasks
  FROM public.reverse_tasks tk
  WHERE tk.assigned_referent_id IS NULL
     OR tk.assigned_referent_id = v_ref.id;

  RETURN jsonb_build_object(
    'profile', jsonb_build_object(
      'id', v_ref.id,
      'display_name', v_ref.display_name,
      'email', v_ref.email,
      'color', v_ref.color,
      'staff_member_id', v_ref.staff_member_id,
      'assigned_venue_ids', v_ref.assigned_venue_ids,
      'is_active', v_ref.is_active
    ),
    'venues', v_venues,
    'reverse_events', v_reverse_events,
    'my_staff_group', v_my_group,
    'my_member', v_my_member,
    'my_plan', v_my_plan,
    'my_presales', v_my_presales,
    'my_tables', v_my_tables,
    'referents', v_referents,
    'leaderboard_stats', v_leaderboard_stats,
    'tasks', v_tasks
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_referent_portal_data(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_referent_portal_data(uuid) TO authenticated;

-- ============================================================================
-- 6. Enable Realtime on new Reverse Referent tables
-- ============================================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.reverse_referents;
ALTER PUBLICATION supabase_realtime ADD TABLE public.reverse_tasks;
