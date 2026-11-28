-- Referent Portal Expansion:
-- 1. Link staff_members -> reverse_referents (`referent_id`) so PRs created by referents
--    are visible to Lollo in Staff ("di chi sono") and scoped to each referent in Serate/Raccolta.
-- 2. Track `created_by_referent_id` on staff_event_presales, staff_event_tables, staff_cash_transactions.
-- 3. Expand `get_referent_portal_data` to return referent's team members, plans, events,
--    presales, tables, and cash transactions (zero Lollo/Ciccio margins or other referents' data).
-- 4. Add secure SECURITY DEFINER RPCs for Referent Serate, Raccolta Soldi, and PR creation.

ALTER TABLE public.staff_members
  ADD COLUMN IF NOT EXISTS referent_id uuid REFERENCES public.reverse_referents(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_staff_members_referent_id
  ON public.staff_members (referent_id)
  WHERE referent_id IS NOT NULL;

ALTER TABLE public.staff_event_presales
  ADD COLUMN IF NOT EXISTS created_by_referent_id uuid REFERENCES public.reverse_referents(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_staff_presales_created_by_ref
  ON public.staff_event_presales (created_by_referent_id)
  WHERE created_by_referent_id IS NOT NULL;

ALTER TABLE public.staff_event_tables
  ADD COLUMN IF NOT EXISTS created_by_referent_id uuid REFERENCES public.reverse_referents(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_staff_tables_created_by_ref
  ON public.staff_event_tables (created_by_referent_id)
  WHERE created_by_referent_id IS NOT NULL;

ALTER TABLE public.staff_cash_transactions
  ADD COLUMN IF NOT EXISTS created_by_referent_id uuid REFERENCES public.reverse_referents(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_staff_cash_tx_created_by_ref
  ON public.staff_cash_transactions (created_by_referent_id)
  WHERE created_by_referent_id IS NOT NULL;

-- Helper: check if a staff_member_id belongs to the current referent (their own PRs or themselves)
CREATE OR REPLACE FUNCTION public.referent_owns_member(p_ref_id uuid, p_member_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.reverse_referents r
    WHERE r.id = p_ref_id
      AND r.is_active = true
      AND (
        r.staff_member_id = p_member_id
        OR EXISTS (
          SELECT 1
          FROM public.staff_members m
          WHERE m.id = p_member_id
            AND m.owner_promoter_id = 'lollo'
            AND m.referent_id = p_ref_id
        )
      )
  );
$$;

-- ============================================================================
-- Update get_referent_portal_data() with team_members, staff_plans, events,
-- team_presales, team_tables, team_cash_transactions, quick_table_prices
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
  v_events jsonb;
  v_my_group jsonb;
  v_my_member jsonb;
  v_my_plan jsonb;
  v_my_presales jsonb;
  v_my_tables jsonb;
  v_staff_plans jsonb;
  v_team_members jsonb;
  v_team_presales jsonb;
  v_team_tables jsonb;
  v_team_cash_transactions jsonb;
  v_quick_table_prices jsonb;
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

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', v.id,
      'name', v.name,
      'color', v.color,
      'default_mode', v.default_mode,
      'default_lista_cost', v.default_lista_cost,
      'is_archived', v.is_archived
    ) ORDER BY v.name
  ), '[]'::jsonb)
  INTO v_venues
  FROM public.venues v
  WHERE v.is_archived = false OR v.id = ANY(v_ref.assigned_venue_ids);

  SELECT COALESCE(s.quick_table_prices, '[150, 200, 250, 300, 350, 400, 500]'::jsonb)
  INTO v_quick_table_prices
  FROM public.app_settings s
  WHERE s.id = 1;

  -- 1) Transparent Reverse numbers per event (physical tables counted ONCE — zero double-counting)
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

  -- Events list for Serate & Raccolta (metadata only, zero Lollo/Ciccio margins)
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'title', e.title,
      'venue_id', e.venue_id,
      'venue_name', e.venue_name,
      'event_date', e.event_date,
      'mode', e.mode,
      'lista_cost', e.lista_cost,
      'presale_commission', e.presale_commission,
      'notes', COALESCE(e.notes, ''),
      'is_closed', e.is_closed,
      'ticketsms_event_id', e.ticketsms_event_id
    ) ORDER BY e.event_date DESC, e.created_at DESC
  ), '[]'::jsonb)
  INTO v_events
  FROM public.events e;

  -- 2) Referent's own Reverse member/plan/rows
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

  SELECT COALESCE(jsonb_agg(to_jsonb(pl.*) ORDER BY pl.is_default DESC, pl.created_at ASC), '[]'::jsonb)
  INTO v_staff_plans
  FROM public.staff_commission_plans pl
  WHERE pl.owner_promoter_id = 'lollo';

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
      AND (
        (jsonb_array_length(COALESCE(st.collaborators, '[]'::jsonb)) < 2 AND st.staff_member_id = v_ref.staff_member_id)
        OR (
          jsonb_array_length(COALESCE(st.collaborators, '[]'::jsonb)) >= 2
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements(st.collaborators) c
            WHERE c ->> 'staff_member_id' = v_ref.staff_member_id::text
          )
        )
      );
  ELSE
    v_my_member := NULL;
    v_my_plan := NULL;
    v_my_presales := '[]'::jsonb;
    v_my_tables := '[]'::jsonb;
  END IF;

  -- Referent's team members (PRs created by or assigned to this referent + referent themselves)
  SELECT COALESCE(jsonb_agg(to_jsonb(m.*) ORDER BY m.is_self DESC, lower(m.full_name) ASC), '[]'::jsonb)
  INTO v_team_members
  FROM public.staff_members m
  WHERE m.owner_promoter_id = 'lollo'
    AND (
      m.referent_id = v_ref.id
      OR (v_ref.staff_member_id IS NOT NULL AND m.id = v_ref.staff_member_id)
    );

  SELECT COALESCE(jsonb_agg(to_jsonb(sp.*) ORDER BY sp.sort_order, sp.created_at), '[]'::jsonb)
  INTO v_team_presales
  FROM public.staff_event_presales sp
  WHERE sp.owner_promoter_id = 'lollo'
    AND (
      sp.created_by_referent_id = v_ref.id
      OR (v_ref.staff_member_id IS NOT NULL AND sp.staff_member_id = v_ref.staff_member_id)
      OR EXISTS (
        SELECT 1 FROM public.staff_members m
        WHERE m.id = sp.staff_member_id
          AND m.owner_promoter_id = 'lollo'
          AND m.referent_id = v_ref.id
      )
    );

  SELECT COALESCE(jsonb_agg(to_jsonb(st.*) ORDER BY st.sort_order, st.created_at), '[]'::jsonb)
  INTO v_team_tables
  FROM public.staff_event_tables st
  WHERE st.owner_promoter_id = 'lollo'
    AND (
      st.created_by_referent_id = v_ref.id
      OR (v_ref.staff_member_id IS NOT NULL AND st.staff_member_id = v_ref.staff_member_id)
      OR EXISTS (
        SELECT 1 FROM public.staff_members m
        WHERE m.id = st.staff_member_id
          AND m.owner_promoter_id = 'lollo'
          AND m.referent_id = v_ref.id
      )
      OR (
        v_ref.staff_member_id IS NOT NULL
        AND jsonb_array_length(COALESCE(st.collaborators, '[]'::jsonb)) >= 2
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(st.collaborators) c
          WHERE c ->> 'staff_member_id' = v_ref.staff_member_id::text
        )
      )
    );

  SELECT COALESCE(jsonb_agg(to_jsonb(tx.*) ORDER BY tx.recorded_at DESC), '[]'::jsonb)
  INTO v_team_cash_transactions
  FROM public.staff_cash_transactions tx
  WHERE tx.owner_promoter_id = 'lollo'
    AND (
      tx.created_by_referent_id = v_ref.id
      OR (v_ref.staff_member_id IS NOT NULL AND tx.staff_member_id = v_ref.staff_member_id)
      OR EXISTS (
        SELECT 1 FROM public.staff_members m
        WHERE m.id = tx.staff_member_id
          AND m.owner_promoter_id = 'lollo'
          AND m.referent_id = v_ref.id
      )
    );

  -- 3) Shared Referents Leaderboard (splits shared tables proportionally!)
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
      COALESCE(SUM(sp.quantity), 0)::numeric AS presales_qty
    FROM public.reverse_referents r
    JOIN public.staff_event_presales sp
      ON sp.staff_member_id = r.staff_member_id
     AND sp.owner_promoter_id = 'lollo'
    WHERE r.is_active = true
      AND r.staff_member_id IS NOT NULL
    GROUP BY r.id, sp.event_id
  ),
  table_shares AS (
    SELECT
      st.staff_member_id,
      st.event_id,
      1::numeric AS tables_count,
      (st.payers_count + st.surcharge_payers_count)::numeric AS table_px
    FROM public.staff_event_tables st
    WHERE st.owner_promoter_id = 'lollo'
      AND jsonb_array_length(COALESCE(st.collaborators, '[]'::jsonb)) < 2
      AND st.staff_member_id IS NOT NULL
    UNION ALL
    SELECT
      NULLIF(c ->> 'staff_member_id', '')::uuid AS staff_member_id,
      st.event_id,
      ROUND(COALESCE((c ->> 'share_percent')::numeric, 100.0 / jsonb_array_length(st.collaborators)) / 100.0, 2) AS tables_count,
      COALESCE(
        NULLIF(c ->> 'share_px', '')::numeric,
        ROUND(
          (st.payers_count + st.surcharge_payers_count)::numeric
          * COALESCE((c ->> 'share_percent')::numeric, 100.0 / jsonb_array_length(st.collaborators))
          / 100.0,
          1
        )
      ) AS table_px
    FROM public.staff_event_tables st
    CROSS JOIN LATERAL jsonb_array_elements(st.collaborators) c
    WHERE st.owner_promoter_id = 'lollo'
      AND jsonb_array_length(COALESCE(st.collaborators, '[]'::jsonb)) >= 2
      AND NULLIF(c ->> 'staff_member_id', '') IS NOT NULL
  ),
  ref_tables AS (
    SELECT
      r.id AS referent_id,
      ts.event_id,
      COALESCE(SUM(ts.tables_count), 0)::numeric AS tables_count,
      COALESCE(SUM(ts.table_px), 0)::numeric AS table_px
    FROM public.reverse_referents r
    JOIN table_shares ts ON ts.staff_member_id = r.staff_member_id
    WHERE r.is_active = true
      AND r.staff_member_id IS NOT NULL
    GROUP BY r.id, ts.event_id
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

  -- 4) Tasks visible to this referent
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
    'quick_table_prices', v_quick_table_prices,
    'reverse_events', v_reverse_events,
    'events', v_events,
    'my_staff_group', v_my_group,
    'my_member', v_my_member,
    'my_plan', v_my_plan,
    'my_presales', v_my_presales,
    'my_tables', v_my_tables,
    'staff_plans', v_staff_plans,
    'team_members', v_team_members,
    'team_presales', v_team_presales,
    'team_tables', v_team_tables,
    'team_cash_transactions', v_team_cash_transactions,
    'referents', v_referents,
    'leaderboard_stats', v_leaderboard_stats,
    'tasks', v_tasks
  );
END;
$$;

-- ============================================================================
-- Referent Write RPCs (SECURITY DEFINER, strictly scoped to current_referent_id)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.referent_create_staff_member(
  p_full_name text,
  p_nickname text DEFAULT '',
  p_plan_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_id uuid := public.current_referent_id();
  v_clean text := trim(COALESCE(p_full_name, ''));
  v_nick text := trim(COALESCE(p_nickname, ''));
  v_plan_id uuid := p_plan_id;
  v_existing public.staff_members%ROWTYPE;
  v_created public.staff_members%ROWTYPE;
BEGIN
  IF v_ref_id IS NULL THEN
    RAISE EXCEPTION 'Accesso riservato ai referenti attivi';
  END IF;
  IF v_clean = '' THEN
    RAISE EXCEPTION 'Nome PR obbligatorio';
  END IF;

  SELECT * INTO v_existing
  FROM public.staff_members
  WHERE owner_promoter_id = 'lollo'
    AND lower(trim(full_name)) = lower(v_clean)
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    IF v_existing.referent_id IS NULL OR v_existing.referent_id = v_ref_id THEN
      IF v_existing.referent_id IS NULL THEN
        UPDATE public.staff_members
        SET referent_id = v_ref_id
        WHERE id = v_existing.id
        RETURNING * INTO v_existing;
      END IF;
      RETURN to_jsonb(v_existing);
    ELSE
      RAISE EXCEPTION 'Esiste già un PR con questo nome assegnato a un altro referente';
    END IF;
  END IF;

  IF v_plan_id IS NULL THEN
    SELECT id INTO v_plan_id
    FROM public.staff_commission_plans
    WHERE owner_promoter_id = 'lollo'
    ORDER BY is_default DESC, created_at ASC
    LIMIT 1;
  END IF;

  INSERT INTO public.staff_members (
    owner_promoter_id,
    referent_id,
    full_name,
    nickname,
    aliases,
    plan_id,
    is_self,
    is_active
  ) VALUES (
    'lollo',
    v_ref_id,
    v_clean,
    CASE WHEN v_nick <> '' THEN v_nick ELSE split_part(v_clean, ' ', 1) END,
    jsonb_build_array(lower(v_clean)),
    v_plan_id,
    false,
    true
  )
  RETURNING * INTO v_created;

  RETURN to_jsonb(v_created);
END;
$$;

REVOKE ALL ON FUNCTION public.referent_create_staff_member(text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.referent_create_staff_member(text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.referent_assign_member_plan(
  p_member_id uuid,
  p_plan_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_id uuid := public.current_referent_id();
BEGIN
  IF v_ref_id IS NULL THEN
    RAISE EXCEPTION 'Accesso riservato ai referenti attivi';
  END IF;
  IF NOT public.referent_owns_member(v_ref_id, p_member_id) THEN
    RAISE EXCEPTION 'PR non appartenente al tuo team';
  END IF;

  UPDATE public.staff_members
  SET plan_id = p_plan_id
  WHERE id = p_member_id
    AND owner_promoter_id = 'lollo';
END;
$$;

REVOKE ALL ON FUNCTION public.referent_assign_member_plan(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.referent_assign_member_plan(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.referent_upsert_presale(
  p_id uuid DEFAULT NULL,
  p_event_id uuid DEFAULT NULL,
  p_staff_member_id uuid DEFAULT NULL,
  p_promoter_name text DEFAULT NULL,
  p_quantity integer DEFAULT NULL,
  p_revenue numeric DEFAULT NULL,
  p_scarico numeric DEFAULT NULL,
  p_note_amount numeric DEFAULT NULL,
  p_note_text text DEFAULT NULL,
  p_paid_cash numeric DEFAULT NULL,
  p_busta_override numeric DEFAULT NULL,
  p_clear_busta_override boolean DEFAULT false,
  p_is_busta_paid boolean DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_id uuid := public.current_referent_id();
  v_row public.staff_event_presales%ROWTYPE;
  v_next_sort integer;
BEGIN
  IF v_ref_id IS NULL THEN
    RAISE EXCEPTION 'Accesso riservato ai referenti attivi';
  END IF;

  IF p_staff_member_id IS NOT NULL AND NOT public.referent_owns_member(v_ref_id, p_staff_member_id) THEN
    RAISE EXCEPTION 'PR non appartenente al tuo team';
  END IF;

  IF p_id IS NULL THEN
    IF p_event_id IS NULL THEN
      RAISE EXCEPTION 'event_id obbligatorio';
    END IF;
    SELECT COALESCE(MAX(sort_order), -1) + 1 INTO v_next_sort
    FROM public.staff_event_presales
    WHERE owner_promoter_id = 'lollo' AND event_id = p_event_id;

    INSERT INTO public.staff_event_presales (
      owner_promoter_id,
      created_by_referent_id,
      event_id,
      staff_member_id,
      promoter_name,
      quantity,
      revenue,
      scarico,
      note_amount,
      note_text,
      paid_cash,
      busta_override,
      is_busta_paid,
      sort_order
    ) VALUES (
      'lollo',
      v_ref_id,
      p_event_id,
      p_staff_member_id,
      COALESCE(NULLIF(trim(p_promoter_name), ''), 'PR'),
      COALESCE(p_quantity, 0),
      COALESCE(p_revenue, 0),
      COALESCE(p_scarico, 0),
      COALESCE(p_note_amount, 0),
      COALESCE(p_note_text, ''),
      COALESCE(p_paid_cash, 0),
      p_busta_override,
      COALESCE(p_is_busta_paid, false),
      v_next_sort
    )
    RETURNING * INTO v_row;
    RETURN to_jsonb(v_row);
  END IF;

  SELECT * INTO v_row
  FROM public.staff_event_presales
  WHERE id = p_id
    AND owner_promoter_id = 'lollo'
    AND (
      created_by_referent_id = v_ref_id
      OR (staff_member_id IS NOT NULL AND public.referent_owns_member(v_ref_id, staff_member_id))
    );

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Riga prevendita non trovata o non autorizzata';
  END IF;

  UPDATE public.staff_event_presales
  SET
    staff_member_id = COALESCE(p_staff_member_id, staff_member_id),
    promoter_name = COALESCE(p_promoter_name, promoter_name),
    quantity = COALESCE(p_quantity, quantity),
    revenue = COALESCE(p_revenue, revenue),
    scarico = COALESCE(p_scarico, scarico),
    note_amount = COALESCE(p_note_amount, note_amount),
    note_text = COALESCE(p_note_text, note_text),
    paid_cash = COALESCE(p_paid_cash, paid_cash),
    busta_override = CASE
      WHEN p_clear_busta_override THEN NULL
      WHEN p_busta_override IS NOT NULL THEN p_busta_override
      ELSE busta_override
    END,
    is_busta_paid = COALESCE(p_is_busta_paid, is_busta_paid)
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.referent_upsert_presale(uuid, uuid, uuid, text, integer, numeric, numeric, numeric, text, numeric, numeric, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.referent_upsert_presale(uuid, uuid, uuid, text, integer, numeric, numeric, numeric, text, numeric, numeric, boolean, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.referent_delete_presale(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_id uuid := public.current_referent_id();
BEGIN
  IF v_ref_id IS NULL THEN
    RAISE EXCEPTION 'Accesso riservato ai referenti attivi';
  END IF;

  DELETE FROM public.staff_event_presales
  WHERE id = p_id
    AND owner_promoter_id = 'lollo'
    AND (
      created_by_referent_id = v_ref_id
      OR (staff_member_id IS NOT NULL AND public.referent_owns_member(v_ref_id, staff_member_id))
    );
END;
$$;

REVOKE ALL ON FUNCTION public.referent_delete_presale(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.referent_delete_presale(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.referent_upsert_table(
  p_id uuid DEFAULT NULL,
  p_event_id uuid DEFAULT NULL,
  p_staff_member_id uuid DEFAULT NULL,
  p_promoter_name text DEFAULT NULL,
  p_table_name text DEFAULT NULL,
  p_payers_count integer DEFAULT NULL,
  p_price numeric DEFAULT NULL,
  p_surcharge_payers_count integer DEFAULT NULL,
  p_surcharge_price numeric DEFAULT NULL,
  p_extra numeric DEFAULT NULL,
  p_extra_no_scarico numeric DEFAULT NULL,
  p_scarico_status text DEFAULT NULL,
  p_paid_cash numeric DEFAULT NULL,
  p_busta_override numeric DEFAULT NULL,
  p_clear_busta_override boolean DEFAULT false,
  p_is_busta_paid boolean DEFAULT NULL,
  p_collaborators jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_id uuid := public.current_referent_id();
  v_row public.staff_event_tables%ROWTYPE;
  v_next_sort integer;
BEGIN
  IF v_ref_id IS NULL THEN
    RAISE EXCEPTION 'Accesso riservato ai referenti attivi';
  END IF;

  IF p_staff_member_id IS NOT NULL AND NOT public.referent_owns_member(v_ref_id, p_staff_member_id) THEN
    RAISE EXCEPTION 'PR non appartenente al tuo team';
  END IF;

  IF p_id IS NULL THEN
    IF p_event_id IS NULL THEN
      RAISE EXCEPTION 'event_id obbligatorio';
    END IF;
    SELECT COALESCE(MAX(sort_order), -1) + 1 INTO v_next_sort
    FROM public.staff_event_tables
    WHERE owner_promoter_id = 'lollo' AND event_id = p_event_id;

    INSERT INTO public.staff_event_tables (
      owner_promoter_id,
      created_by_referent_id,
      event_id,
      staff_member_id,
      promoter_name,
      table_name,
      payers_count,
      price,
      surcharge_payers_count,
      surcharge_price,
      extra,
      extra_no_scarico,
      scarico_status,
      paid_cash,
      busta_override,
      is_busta_paid,
      collaborators,
      sort_order
    ) VALUES (
      'lollo',
      v_ref_id,
      p_event_id,
      p_staff_member_id,
      COALESCE(NULLIF(trim(p_promoter_name), ''), 'PR'),
      COALESCE(NULLIF(trim(p_table_name), ''), 'Tavolo'),
      COALESCE(p_payers_count, 0),
      COALESCE(p_price, 0),
      COALESCE(p_surcharge_payers_count, 0),
      COALESCE(p_surcharge_price, 0),
      COALESCE(p_extra, 0),
      COALESCE(p_extra_no_scarico, 0),
      COALESCE(p_scarico_status, 'DA SCARICARE'),
      COALESCE(p_paid_cash, 0),
      p_busta_override,
      COALESCE(p_is_busta_paid, false),
      COALESCE(p_collaborators, '[]'::jsonb),
      v_next_sort
    )
    RETURNING * INTO v_row;
    RETURN to_jsonb(v_row);
  END IF;

  SELECT * INTO v_row
  FROM public.staff_event_tables
  WHERE id = p_id
    AND owner_promoter_id = 'lollo'
    AND (
      created_by_referent_id = v_ref_id
      OR (staff_member_id IS NOT NULL AND public.referent_owns_member(v_ref_id, staff_member_id))
    );

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Tavolo non trovato o non autorizzato';
  END IF;

  UPDATE public.staff_event_tables
  SET
    staff_member_id = COALESCE(p_staff_member_id, staff_member_id),
    promoter_name = COALESCE(p_promoter_name, promoter_name),
    table_name = COALESCE(p_table_name, table_name),
    payers_count = COALESCE(p_payers_count, payers_count),
    price = COALESCE(p_price, price),
    surcharge_payers_count = COALESCE(p_surcharge_payers_count, surcharge_payers_count),
    surcharge_price = COALESCE(p_surcharge_price, surcharge_price),
    extra = COALESCE(p_extra, extra),
    extra_no_scarico = COALESCE(p_extra_no_scarico, extra_no_scarico),
    scarico_status = COALESCE(p_scarico_status, scarico_status),
    paid_cash = COALESCE(p_paid_cash, paid_cash),
    busta_override = CASE
      WHEN p_clear_busta_override THEN NULL
      WHEN p_busta_override IS NOT NULL THEN p_busta_override
      ELSE busta_override
    END,
    is_busta_paid = COALESCE(p_is_busta_paid, is_busta_paid),
    collaborators = COALESCE(p_collaborators, collaborators)
  WHERE id = v_row.id
  RETURNING * INTO v_row;

  RETURN to_jsonb(v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.referent_upsert_table(uuid, uuid, uuid, text, text, integer, numeric, integer, numeric, numeric, numeric, text, numeric, numeric, boolean, boolean, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.referent_upsert_table(uuid, uuid, uuid, text, text, integer, numeric, integer, numeric, numeric, numeric, text, numeric, numeric, boolean, boolean, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.referent_delete_table(p_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_id uuid := public.current_referent_id();
BEGIN
  IF v_ref_id IS NULL THEN
    RAISE EXCEPTION 'Accesso riservato ai referenti attivi';
  END IF;

  DELETE FROM public.staff_event_tables
  WHERE id = p_id
    AND owner_promoter_id = 'lollo'
    AND (
      created_by_referent_id = v_ref_id
      OR (staff_member_id IS NOT NULL AND public.referent_owns_member(v_ref_id, staff_member_id))
    );
END;
$$;

REVOKE ALL ON FUNCTION public.referent_delete_table(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.referent_delete_table(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.referent_record_cash_tx(
  p_event_id uuid,
  p_staff_member_id uuid,
  p_promoter_name text,
  p_amount numeric,
  p_payment_method text DEFAULT 'cash',
  p_note text DEFAULT '',
  p_allocations jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_id uuid := public.current_referent_id();
  v_tx public.staff_cash_transactions%ROWTYPE;
  v_alloc jsonb;
  v_type text;
  v_target_id uuid;
  v_delta numeric;
BEGIN
  IF v_ref_id IS NULL THEN
    RAISE EXCEPTION 'Accesso riservato ai referenti attivi';
  END IF;
  IF p_staff_member_id IS NOT NULL AND NOT public.referent_owns_member(v_ref_id, p_staff_member_id) THEN
    RAISE EXCEPTION 'PR non appartenente al tuo team';
  END IF;

  FOR v_alloc IN SELECT * FROM jsonb_array_elements(COALESCE(p_allocations, '[]'::jsonb))
  LOOP
    v_type := v_alloc ->> 'type';
    v_target_id := (v_alloc ->> 'id')::uuid;
    v_delta := COALESCE((v_alloc ->> 'delta')::numeric, 0);
    IF v_type = 'presale' THEN
      UPDATE public.staff_event_presales
      SET paid_cash = GREATEST(0, ROUND(paid_cash + v_delta, 2))
      WHERE id = v_target_id
        AND owner_promoter_id = 'lollo'
        AND (
          created_by_referent_id = v_ref_id
          OR (staff_member_id IS NOT NULL AND public.referent_owns_member(v_ref_id, staff_member_id))
        );
    ELSIF v_type = 'table' THEN
      UPDATE public.staff_event_tables
      SET paid_cash = GREATEST(0, ROUND(paid_cash + v_delta, 2))
      WHERE id = v_target_id
        AND owner_promoter_id = 'lollo'
        AND (
          created_by_referent_id = v_ref_id
          OR (staff_member_id IS NOT NULL AND public.referent_owns_member(v_ref_id, staff_member_id))
        );
    END IF;
  END LOOP;

  INSERT INTO public.staff_cash_transactions (
    owner_promoter_id,
    created_by_referent_id,
    event_id,
    staff_member_id,
    promoter_name,
    amount,
    payment_method,
    note,
    allocations
  ) VALUES (
    'lollo',
    v_ref_id,
    p_event_id,
    p_staff_member_id,
    COALESCE(NULLIF(trim(p_promoter_name), ''), 'PR'),
    ROUND(p_amount, 2),
    COALESCE(p_payment_method, 'cash'),
    COALESCE(p_note, ''),
    COALESCE(p_allocations, '[]'::jsonb)
  )
  RETURNING * INTO v_tx;

  RETURN to_jsonb(v_tx);
END;
$$;

REVOKE ALL ON FUNCTION public.referent_record_cash_tx(uuid, uuid, text, numeric, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.referent_record_cash_tx(uuid, uuid, text, numeric, text, text, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.referent_delete_cash_tx(p_tx_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_id uuid := public.current_referent_id();
  v_tx public.staff_cash_transactions%ROWTYPE;
  v_alloc jsonb;
  v_type text;
  v_target_id uuid;
  v_delta numeric;
BEGIN
  IF v_ref_id IS NULL THEN
    RAISE EXCEPTION 'Accesso riservato ai referenti attivi';
  END IF;

  SELECT * INTO v_tx
  FROM public.staff_cash_transactions
  WHERE id = p_tx_id
    AND owner_promoter_id = 'lollo'
    AND (
      created_by_referent_id = v_ref_id
      OR (staff_member_id IS NOT NULL AND public.referent_owns_member(v_ref_id, staff_member_id))
    );

  IF v_tx.id IS NULL THEN
    RAISE EXCEPTION 'Movimento non trovato o non autorizzato';
  END IF;

  FOR v_alloc IN SELECT * FROM jsonb_array_elements(COALESCE(v_tx.allocations, '[]'::jsonb))
  LOOP
    v_type := v_alloc ->> 'type';
    v_target_id := (v_alloc ->> 'id')::uuid;
    v_delta := COALESCE((v_alloc ->> 'delta')::numeric, 0);
    IF v_type = 'presale' THEN
      UPDATE public.staff_event_presales
      SET paid_cash = GREATEST(0, ROUND(paid_cash - v_delta, 2))
      WHERE id = v_target_id AND owner_promoter_id = 'lollo';
    ELSIF v_type = 'table' THEN
      UPDATE public.staff_event_tables
      SET paid_cash = GREATEST(0, ROUND(paid_cash - v_delta, 2))
      WHERE id = v_target_id AND owner_promoter_id = 'lollo';
    END IF;
  END LOOP;

  DELETE FROM public.staff_cash_transactions WHERE id = v_tx.id;
END;
$$;

REVOKE ALL ON FUNCTION public.referent_delete_cash_tx(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.referent_delete_cash_tx(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.referent_toggle_member_busta_paid(
  p_event_id uuid,
  p_staff_member_id uuid,
  p_promoter_name text,
  p_paid boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref_id uuid := public.current_referent_id();
BEGIN
  IF v_ref_id IS NULL THEN
    RAISE EXCEPTION 'Accesso riservato ai referenti attivi';
  END IF;
  IF p_staff_member_id IS NOT NULL AND NOT public.referent_owns_member(v_ref_id, p_staff_member_id) THEN
    RAISE EXCEPTION 'PR non appartenente al tuo team';
  END IF;

  UPDATE public.staff_event_presales
  SET is_busta_paid = p_paid
  WHERE owner_promoter_id = 'lollo'
    AND event_id = p_event_id
    AND (
      (p_staff_member_id IS NOT NULL AND staff_member_id = p_staff_member_id)
      OR (p_staff_member_id IS NULL AND lower(trim(promoter_name)) = lower(trim(p_promoter_name)) AND created_by_referent_id = v_ref_id)
    );

  UPDATE public.staff_event_tables
  SET is_busta_paid = p_paid
  WHERE owner_promoter_id = 'lollo'
    AND event_id = p_event_id
    AND (
      (p_staff_member_id IS NOT NULL AND staff_member_id = p_staff_member_id)
      OR (p_staff_member_id IS NULL AND lower(trim(promoter_name)) = lower(trim(p_promoter_name)) AND created_by_referent_id = v_ref_id)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.referent_toggle_member_busta_paid(uuid, uuid, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.referent_toggle_member_busta_paid(uuid, uuid, text, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.referent_import_ticketsms_report(
  p_event_id uuid,
  p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ref public.reverse_referents%ROWTYPE;
  v_default_plan_id uuid;
  v_item jsonb;
  v_pr_name text;
  v_qty integer;
  v_rev numeric;
  v_scarico numeric;
  v_member_id uuid;
  v_existing_id uuid;
  v_next_sort integer;
  v_created_members integer := 0;
  v_updated_rows integer := 0;
  v_inserted_rows integer := 0;
BEGIN
  SELECT * INTO v_ref
  FROM public.reverse_referents
  WHERE user_id = auth.uid() AND is_active = true
  LIMIT 1;

  IF v_ref.id IS NULL THEN
    RAISE EXCEPTION 'Accesso riservato ai referenti attivi';
  END IF;

  SELECT id INTO v_default_plan_id
  FROM public.staff_commission_plans
  WHERE owner_promoter_id = 'lollo'
  ORDER BY is_default DESC, created_at ASC
  LIMIT 1;

  SELECT COALESCE(MAX(sort_order), -1) + 1 INTO v_next_sort
  FROM public.staff_event_presales
  WHERE owner_promoter_id = 'lollo' AND event_id = p_event_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_rows, '[]'::jsonb))
  LOOP
    v_pr_name := trim(COALESCE(v_item ->> 'promoterName', v_item ->> 'promoter_name', ''));
    IF v_pr_name = '' THEN
      CONTINUE;
    END IF;
    v_qty := COALESCE((v_item ->> 'quantity')::integer, 0);
    v_rev := COALESCE((v_item ->> 'revenue')::numeric, 0);
    v_scarico := COALESCE((v_item ->> 'scarico')::numeric, 0);

    IF lower(v_pr_name) IN ('io', 'me') AND v_ref.staff_member_id IS NOT NULL THEN
      v_member_id := v_ref.staff_member_id;
    ELSE
      SELECT id INTO v_member_id
      FROM public.staff_members
      WHERE owner_promoter_id = 'lollo'
        AND (referent_id = v_ref.id OR referent_id IS NULL)
        AND (
          lower(trim(full_name)) = lower(v_pr_name)
          OR lower(trim(nickname)) = lower(v_pr_name)
          OR EXISTS (
            SELECT 1 FROM jsonb_array_elements_text(aliases) a
            WHERE lower(trim(a)) = lower(v_pr_name)
          )
        )
      ORDER BY (referent_id = v_ref.id) DESC
      LIMIT 1;

      IF v_member_id IS NULL THEN
        INSERT INTO public.staff_members (
          owner_promoter_id,
          referent_id,
          full_name,
          nickname,
          aliases,
          plan_id,
          is_self,
          is_active
        ) VALUES (
          'lollo',
          v_ref.id,
          v_pr_name,
          split_part(v_pr_name, ' ', 1),
          jsonb_build_array(lower(v_pr_name)),
          v_default_plan_id,
          false,
          true
        )
        RETURNING id INTO v_member_id;
        v_created_members := v_created_members + 1;
      ELSE
        UPDATE public.staff_members
        SET referent_id = COALESCE(referent_id, v_ref.id)
        WHERE id = v_member_id;
      END IF;
    END IF;

    SELECT id INTO v_existing_id
    FROM public.staff_event_presales
    WHERE owner_promoter_id = 'lollo'
      AND event_id = p_event_id
      AND staff_member_id = v_member_id
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      UPDATE public.staff_event_presales
      SET
        quantity = v_qty,
        revenue = v_rev,
        scarico = v_scarico
      WHERE id = v_existing_id;
      v_updated_rows := v_updated_rows + 1;
    ELSE
      INSERT INTO public.staff_event_presales (
        owner_promoter_id,
        created_by_referent_id,
        event_id,
        staff_member_id,
        promoter_name,
        quantity,
        revenue,
        scarico,
        sort_order
      ) VALUES (
        'lollo',
        v_ref.id,
        p_event_id,
        v_member_id,
        v_pr_name,
        v_qty,
        v_rev,
        v_scarico,
        v_next_sort
      );
      v_next_sort := v_next_sort + 1;
      v_inserted_rows := v_inserted_rows + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'created_members', v_created_members,
    'updated_rows', v_updated_rows,
    'inserted_rows', v_inserted_rows
  );
END;
$$;

REVOKE ALL ON FUNCTION public.referent_import_ticketsms_report(uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.referent_import_ticketsms_report(uuid, jsonb) TO authenticated;
