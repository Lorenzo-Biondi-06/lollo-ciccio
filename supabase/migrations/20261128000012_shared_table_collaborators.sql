-- Shared / Multi-PR Collaborator Tables on staff_event_tables
-- 1. Adds lightweight `collaborators jsonb` column (default '[]' = normal single-PR table, zero overhead)
-- 2. Updates `get_referent_portal_data` so Referents get their exact share of shared tables without double-counting physical tables
-- 3. Backfills the 3 historical multi-PR tables from FOGLIO REVERSE with clean 50/50 splits & cleans up synthetic combined PR rows

ALTER TABLE public.staff_event_tables
  ADD COLUMN IF NOT EXISTS collaborators jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Backfill 1: 19/08 G Mineiro Touchè — "savage x comple tommy" (Fuci + Tommy, 50/50)
UPDATE public.staff_event_tables
SET
  staff_member_id = '41eea451-bd25-436a-9817-d88e704d02f0',
  promoter_name = 'Fuci + Tommy',
  collaborators = jsonb_build_array(
    jsonb_build_object(
      'staff_member_id', '41eea451-bd25-436a-9817-d88e704d02f0',
      'promoter_name', 'Fuci',
      'share_percent', 50,
      'share_credito', null,
      'share_px', null,
      'is_busta_paid', is_busta_paid,
      'busta_override', null
    ),
    jsonb_build_object(
      'staff_member_id', 'f48d6b29-952f-4ce4-94ce-03a3de2c0250',
      'promoter_name', 'Tommy',
      'share_percent', 50,
      'share_credito', null,
      'share_px', null,
      'is_busta_paid', is_busta_paid,
      'busta_override', null
    )
  )
WHERE id = '94c0f5a0-22f9-4bd5-b0e9-e8899a1484ad'
  AND jsonb_array_length(collaborators) = 0;

-- Backfill 2: 25/07 Malfy Absolut Touchè — "pochi ma buoni" (Cristo + Ryan, 50/50)
UPDATE public.staff_event_tables
SET
  staff_member_id = 'c0566233-a2f1-4929-bbfb-a4cd69344c83',
  promoter_name = 'Cristo + Ryan',
  collaborators = jsonb_build_array(
    jsonb_build_object(
      'staff_member_id', 'c0566233-a2f1-4929-bbfb-a4cd69344c83',
      'promoter_name', 'Cristo',
      'share_percent', 50,
      'share_credito', null,
      'share_px', null,
      'is_busta_paid', is_busta_paid,
      'busta_override', null
    ),
    jsonb_build_object(
      'staff_member_id', '1d415a08-b03e-45c4-8e63-7031b1c908e9',
      'promoter_name', 'Ryan',
      'share_percent', 50,
      'share_credito', null,
      'share_px', null,
      'is_busta_paid', is_busta_paid,
      'busta_override', null
    )
  )
WHERE id = '8947782d-23fc-4ce8-be48-cfe2d98ab96c'
  AND jsonb_array_length(collaborators) = 0;

-- Backfill 3: 23/05 We Are The Party Touchè — "freeluciano" (Nicolas + Cristo, 50/50)
UPDATE public.staff_event_tables
SET
  staff_member_id = '4d4ef0b3-5836-459c-837a-177f72fa44ca',
  promoter_name = 'Nicolas + Cristo',
  collaborators = jsonb_build_array(
    jsonb_build_object(
      'staff_member_id', '4d4ef0b3-5836-459c-837a-177f72fa44ca',
      'promoter_name', 'Nicolas',
      'share_percent', 50,
      'share_credito', null,
      'share_px', null,
      'is_busta_paid', is_busta_paid,
      'busta_override', null
    ),
    jsonb_build_object(
      'staff_member_id', 'c0566233-a2f1-4929-bbfb-a4cd69344c83',
      'promoter_name', 'Cristo',
      'share_percent', 50,
      'share_credito', null,
      'share_px', null,
      'is_busta_paid', is_busta_paid,
      'busta_override', null
    )
  )
WHERE id = '0caccd35-d51c-44ac-abc6-762bb4dceafb'
  AND jsonb_array_length(collaborators) = 0;

-- Clean up the 3 synthetic combined staff_members now that tables use real collaborators
DELETE FROM public.staff_members m
WHERE m.id IN (
  'e04efad5-a8fa-4c37-a665-209362fad08b',
  'ddd7c27a-1a0a-45b0-b888-0580a3e740e7',
  '32155cc7-3ee6-4c6c-a779-e151cd511c34'
)
AND NOT EXISTS (SELECT 1 FROM public.staff_event_presales sp WHERE sp.staff_member_id = m.id)
AND NOT EXISTS (SELECT 1 FROM public.staff_event_tables st WHERE st.staff_member_id = m.id);

-- Update Referent Portal RPC so shared table collaborators are credited with their exact share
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

  -- 2) Referent's own Reverse member/plan/rows (including shared tables where they are a collaborator!)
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
    -- Normal single-PR tables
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
    -- Shared collaborator tables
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
