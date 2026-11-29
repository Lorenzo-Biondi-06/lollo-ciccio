-- Personal Tasks for Lollo ("Le mie task") + Priority Ordering & Third-Party Waits
-- Ensures personal tasks are strictly isolated from Referenti (never returned by get_referent_portal_data).

-- 1. Extend public.reverse_tasks schema
ALTER TABLE public.reverse_tasks
  ADD COLUMN IF NOT EXISTS is_personal boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS area text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS target_venue text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS marketing_goal text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS waiting_on text NOT NULL DEFAULT '';

-- Safely replace status CHECK constraint to include 'in_attesa'
DO $$
DECLARE
  v_conname text;
BEGIN
  SELECT con.conname INTO v_conname
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
  WHERE nsp.nspname = 'public'
    AND rel.relname = 'reverse_tasks'
    AND con.contype = 'c'
    AND pg_get_constraintdef(con.oid) LIKE '%status%'
    AND pg_get_constraintdef(con.oid) LIKE '%da_fare%'
  LIMIT 1;

  IF v_conname IS NOT NULL THEN
    EXECUTE format('ALTER TABLE public.reverse_tasks DROP CONSTRAINT %I', v_conname);
  END IF;
END $$;

ALTER TABLE public.reverse_tasks
  ADD CONSTRAINT reverse_tasks_status_check
  CHECK (status IN ('da_fare', 'in_corso', 'in_attesa', 'completato', 'respinto'));

CREATE INDEX IF NOT EXISTS idx_reverse_tasks_personal_order
  ON public.reverse_tasks (is_personal, sort_order, created_at DESC);

-- 2. Update get_referent_portal_data() so personal tasks (is_personal = true) are NEVER exposed to referents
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
  v_managed_referents jsonb;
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
      'presale_commission', 1,
      'notes', '',
      'is_closed', false,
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

  IF v_ref.staff_member_id IS NOT NULL THEN
    SELECT jsonb_build_object(
      'id', m.id,
      'full_name', m.full_name,
      'nickname', m.nickname,
      'aliases', m.aliases,
      'plan_id', m.plan_id,
      'custom_presale_tiers', m.custom_presale_tiers,
      'custom_table_tiers', m.custom_table_tiers,
      'is_self', m.is_self,
      'is_archived', m.is_archived,
      'referent_id', m.referent_id
    )
    INTO v_my_member
    FROM public.staff_members m
    WHERE m.id = v_ref.staff_member_id;

    SELECT jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'presale_tiers', p.presale_tiers,
      'table_tiers', p.table_tiers
    )
    INTO v_my_plan
    FROM public.staff_members m
    JOIN public.staff_commission_plans p ON p.id = m.plan_id
    WHERE m.id = v_ref.staff_member_id;

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', sp.id,
        'event_id', sp.event_id,
        'staff_member_id', sp.staff_member_id,
        'promoter_name', sp.promoter_name,
        'quantity', sp.quantity,
        'paid_cash', sp.paid_cash,
        'busta_paid', sp.busta_paid,
        'notes', sp.notes,
        'commission_override', sp.commission_override
      )
    ), '[]'::jsonb)
    INTO v_my_presales
    FROM public.staff_event_presales sp
    WHERE sp.owner_promoter_id = 'lollo'
      AND sp.staff_member_id = v_ref.staff_member_id;

    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', st.id,
        'event_id', st.event_id,
        'event_table_id', st.event_table_id,
        'staff_member_id', st.staff_member_id,
        'promoter_name', st.promoter_name,
        'table_name', st.table_name,
        'payers_count', st.payers_count,
        'price', st.price,
        'surcharge_payers_count', st.surcharge_payers_count,
        'surcharge_price', st.surcharge_price,
        'extra', st.extra,
        'extra_no_scarico', st.extra_no_scarico,
        'scarico_status', st.scarico_status,
        'paid_cash', st.paid_cash,
        'busta_paid', st.busta_paid,
        'notes', st.notes,
        'commission_override', st.commission_override,
        'collaborators', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', c.id,
              'staff_table_id', c.staff_table_id,
              'staff_member_id', c.staff_member_id,
              'promoter_name', c.promoter_name,
              'share_ratio', c.share_ratio,
              'busta_paid', c.busta_paid
            ) ORDER BY c.created_at ASC
          )
          FROM public.staff_event_table_collaborators c
          WHERE c.staff_table_id = st.id
        ), '[]'::jsonb)
      )
    ), '[]'::jsonb)
    INTO v_my_tables
    FROM public.staff_event_tables st
    WHERE st.owner_promoter_id = 'lollo'
      AND (
        st.staff_member_id = v_ref.staff_member_id
        OR EXISTS (
          SELECT 1
          FROM public.staff_event_table_collaborators c
          WHERE c.staff_table_id = st.id
            AND c.staff_member_id = v_ref.staff_member_id
        )
      );
  ELSE
    v_my_member := NULL;
    v_my_plan := NULL;
    v_my_presales := '[]'::jsonb;
    v_my_tables := '[]'::jsonb;
  END IF;

  -- 3) Team PRs belonging to this referent (or all Reverse PRs if Gestore)
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'name', p.name,
      'presale_tiers', p.presale_tiers,
      'table_tiers', p.table_tiers
    )
  ), '[]'::jsonb)
  INTO v_staff_plans
  FROM public.staff_commission_plans p
  WHERE p.owner_promoter_id = 'lollo';

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', m.id,
      'full_name', m.full_name,
      'nickname', m.nickname,
      'aliases', m.aliases,
      'plan_id', m.plan_id,
      'custom_presale_tiers', m.custom_presale_tiers,
      'custom_table_tiers', m.custom_table_tiers,
      'is_self', m.is_self,
      'is_archived', m.is_archived,
      'referent_id', m.referent_id
    ) ORDER BY lower(COALESCE(NULLIF(trim(m.nickname), ''), m.full_name))
  ), '[]'::jsonb)
  INTO v_team_members
  FROM public.staff_members m
  WHERE m.owner_promoter_id = 'lollo'
    AND (
      (v_ref.is_manager AND m.is_self = false)
      OR m.referent_id = v_ref.id
    );

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', sp.id,
      'event_id', sp.event_id,
      'staff_member_id', sp.staff_member_id,
      'promoter_name', sp.promoter_name,
      'quantity', sp.quantity,
      'paid_cash', sp.paid_cash,
      'busta_paid', sp.busta_paid,
      'notes', sp.notes,
      'commission_override', sp.commission_override
    )
  ), '[]'::jsonb)
  INTO v_team_presales
  FROM public.staff_event_presales sp
  JOIN public.staff_members m ON m.id = sp.staff_member_id
  WHERE sp.owner_promoter_id = 'lollo'
    AND (
      (v_ref.is_manager AND m.is_self = false)
      OR m.referent_id = v_ref.id
    );

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', st.id,
      'event_id', st.event_id,
      'event_table_id', st.event_table_id,
      'staff_member_id', st.staff_member_id,
      'promoter_name', st.promoter_name,
      'table_name', st.table_name,
      'payers_count', st.payers_count,
      'price', st.price,
      'surcharge_payers_count', st.surcharge_payers_count,
      'surcharge_price', st.surcharge_price,
      'extra', st.extra,
      'extra_no_scarico', st.extra_no_scarico,
      'scarico_status', st.scarico_status,
      'paid_cash', st.paid_cash,
      'busta_paid', st.busta_paid,
      'notes', st.notes,
      'commission_override', st.commission_override,
      'collaborators', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', c.id,
            'staff_table_id', c.staff_table_id,
            'staff_member_id', c.staff_member_id,
            'promoter_name', c.promoter_name,
            'share_ratio', c.share_ratio,
            'busta_paid', c.busta_paid
          ) ORDER BY c.created_at ASC
        )
        FROM public.staff_event_table_collaborators c
        WHERE c.staff_table_id = st.id
      ), '[]'::jsonb)
    )
  ), '[]'::jsonb)
  INTO v_team_tables
  FROM public.staff_event_tables st
  JOIN public.staff_members m ON m.id = st.staff_member_id
  WHERE st.owner_promoter_id = 'lollo'
    AND (
      (v_ref.is_manager AND m.is_self = false)
      OR m.referent_id = v_ref.id
    );

  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', ct.id,
      'owner_promoter_id', ct.owner_promoter_id,
      'event_id', ct.event_id,
      'staff_member_id', ct.staff_member_id,
      'promoter_name', ct.promoter_name,
      'amount', ct.amount,
      'notes', ct.notes,
      'allocations', ct.allocations,
      'created_at', ct.created_at
    ) ORDER BY ct.created_at DESC
  ), '[]'::jsonb)
  INTO v_team_cash_transactions
  FROM public.staff_cash_transactions ct
  JOIN public.staff_members m ON m.id = ct.staff_member_id
  WHERE ct.owner_promoter_id = 'lollo'
    AND (
      (v_ref.is_manager AND m.is_self = false)
      OR m.referent_id = v_ref.id
    );

  -- 4) Shared Leaderboard across active Referents (with avatars & manager badges)
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', r.id,
      'display_name', r.display_name,
      'color', r.color,
      'avatar_url', r.avatar_url,
      'is_manager', r.is_manager,
      'parent_referent_id', r.parent_referent_id,
      'assigned_venue_ids', r.assigned_venue_ids,
      'has_member', (r.staff_member_id IS NOT NULL),
      'is_me', (r.id = v_ref.id)
    ) ORDER BY lower(r.display_name)
  ), '[]'::jsonb)
  INTO v_referents
  FROM public.reverse_referents r
  WHERE r.is_active = true;

  -- Managed referents list (for Gestori)
  IF v_ref.is_manager THEN
    SELECT COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', r.id,
        'display_name', r.display_name,
        'email', r.email,
        'color', r.color,
        'avatar_url', r.avatar_url,
        'is_manager', r.is_manager,
        'parent_referent_id', r.parent_referent_id,
        'staff_member_id', r.staff_member_id,
        'assigned_venue_ids', r.assigned_venue_ids,
        'is_active', r.is_active,
        'created_at', r.created_at
      ) ORDER BY lower(r.display_name)
    ), '[]'::jsonb)
    INTO v_managed_referents
    FROM public.reverse_referents r
    WHERE r.parent_referent_id = v_ref.id;
  ELSE
    v_managed_referents := '[]'::jsonb;
  END IF;

  WITH ref_presales AS (
    SELECT
      r.id AS referent_id,
      sp.event_id,
      COALESCE(SUM(sp.quantity), 0)::integer AS presales_qty
    FROM public.reverse_referents r
    JOIN public.staff_event_presales sp
      ON sp.owner_promoter_id = 'lollo'
     AND sp.staff_member_id = r.staff_member_id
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
      ON st.owner_promoter_id = 'lollo'
     AND st.staff_member_id = r.staff_member_id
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
      ON p.referent_id = t.referent_id
     AND p.event_id = t.event_id
  )
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'referent_id', c.referent_id,
      'event_id', c.event_id,
      'venue_id', e.venue_id,
      'event_date', e.event_date,
      'presales_qty', c.presales_qty,
      'tables_count', c.tables_count,
      'table_px', c.table_px
    )
  ), '[]'::jsonb)
  INTO v_leaderboard_stats
  FROM combined c
  JOIN public.events e ON e.id = c.event_id;

  -- 5) Tasks & Liste PR assigned to this referent or all referents (NEVER personal Lollo tasks)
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
  WHERE tk.is_personal = false
    AND (
      tk.assigned_referent_id IS NULL
      OR tk.assigned_referent_id = v_ref.id
    );

  RETURN jsonb_build_object(
    'profile', jsonb_build_object(
      'id', v_ref.id,
      'display_name', v_ref.display_name,
      'email', v_ref.email,
      'color', v_ref.color,
      'avatar_url', v_ref.avatar_url,
      'is_manager', v_ref.is_manager,
      'parent_referent_id', v_ref.parent_referent_id,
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
    'managed_referents', v_managed_referents,
    'leaderboard_stats', v_leaderboard_stats,
    'tasks', v_tasks
  );
END;
$$;

-- 3. Seed Lollo's 18 Personal Marketing & Operations Tasks
-- Ordered by strategic importance + parallelization around third-party waits (attese terze)
INSERT INTO public.reverse_tasks (
  is_personal,
  sort_order,
  area,
  target_venue,
  marketing_goal,
  waiting_on,
  title,
  description,
  category,
  priority,
  status,
  assigned_referent_id,
  created_by
)
VALUES
  (
    true, 1,
    '1. Strategia & Posizionamento',
    'Pagina IG + PR',
    'Chiarezza del posizionamento.',
    'Allineamento rapido con Cristo',
    'Definire il Brand Mantra e la promessa di Reverse',
    'Es. "Organizzazione impeccabile, show esclusivi, zero imprevisti". Va fatto per primo perché guida tutto il resto (brief, merch, sticker, comunicazione). Responsabile previsto: Tu + Cristo.',
    'compito', 'alta', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 2,
    '2. Allestimenti & Show (Prodotto Aumentato)',
    'Tavoli (TPF, Million, Central)',
    'Differenziazione aumentata e creazione del POD (Point of Difference).',
    'Spedizione / consegna fornitore',
    'Acquistare e testare la macchinina giocattolo per l''uscita delle bottiglie ai tavoli',
    'Ordina subito per sbloccare i tempi di spedizione: mentre aspetti la consegna puoi lavorare in parallelo su brief, Forlì e incentivi. Responsabile previsto: Tu.',
    'compito', 'alta', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 3,
    '3. Merch & Ambient Marketing',
    '80 PR (3 città)',
    'Ambient Marketing e aumento della penetrazione (Double Jeopardy).',
    'Tempi di stampa tipografia / fornitore',
    'Stampare gli sticker Reverse (resistenti, ben visibili) per la guerriglia urbana e nei locali',
    'Avvia subito la stampa per non restare bloccato in attesa della tipografia. Mentre stampano, prosegui sulle task operative senza attese. Responsabile previsto: Tu.',
    'compito', 'alta', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 4,
    '3. Merch & Ambient Marketing',
    'Tu, Cristo, 6 Referenti',
    'Creazione di status symbol interno e Brand Personality estesa.',
    'Grafica + produzione / consegna merch',
    'Progettare e ordinare il merch esclusivo (design ad alto impatto estetico) riservato ai vertici',
    'Ha i tempi di produzione più lunghi: avvia design e ordine ora così scorre in parallelo al resto. Responsabile previsto: Tu.',
    'compito', 'alta', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 5,
    '1. Strategia & Posizionamento',
    'Tutto lo staff (80 PR)',
    'Coerenza IMC e difesa della Brand Image.',
    '',
    'Scrivere il Brief creativo e operativo interno',
    'Regole su tone of voice, divieto di svendita/messaggi disperati, standard di qualità. Task a zero attese esterne: perfetta da completare mentre arrivano macchinina, sticker e merch. Responsabile previsto: Tu + Cristo.',
    'compito', 'alta', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 6,
    '4. Espansione Piazza Forlì',
    'Forlì (Central)',
    'Innescare il Buzz Marketing (passaparola) tramite trendsetter locali.',
    '',
    'Mappare le principali scuole superiori di Forlì e individuare 2-3 "consumatori Alfa"',
    'Studenti molto popolari / rappresentanti d''istituto per innescare il passaparola su Forlì (Central). Eseguibile subito in parallelo. Responsabile previsto: Tu + Cristo.',
    'compito', 'alta', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 7,
    '4. Espansione Piazza Forlì',
    'Forlì (Central)',
    'Strutturare la rete di vendita locale evitando il caos (Caso Intersport).',
    '',
    'Nominare il referente di piazza per Forlì e creare il gruppo WhatsApp Reverse x Central',
    'Prerequisito diretto per sbloccare il reclutamento PR a Forlì. Responsabile previsto: Tu + Cristo.',
    'compito', 'alta', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 8,
    '5. Gestione Forza Vendita (80 PR)',
    '6 Referenti',
    'Motivazione della forza vendita orientata al risultato.',
    'Allineamento con Cristo',
    'Strutturare il sistema di incentivi economici ("arrotondamento buste") sui target 100/100/200',
    'Definire gli scaglioni/arrotondamenti legati al raggiungimento dei target minimi (100/100/200) per i 6 Referenti. Responsabile previsto: Tu + Cristo.',
    'compito', 'alta', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 9,
    '5. Gestione Forza Vendita (80 PR)',
    'Clienti 15-17 anni',
    'Promozione delle vendite senza regalare drink o abbassare i prezzi.',
    'Conferma operativa con Cristo & locale',
    'Stabilire la regola del salta-fila / priorità ingresso per chi prenota entro il giovedì',
    'Incentivo non monetario ad alto valore percepito per spingere le prevendite anticipate. Responsabile previsto: Cristo + Referenti (delegabile).',
    'compito', 'alta', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 10,
    '4. Espansione Piazza Forlì',
    'Forlì (Central)',
    'Raggiungere la massa critica per le prime 100 presenze.',
    'Dipende da nomina Referente Forlì (#7)',
    'Reclutare i primi 15-20 PR a Forlì puntando sull''esclusività e l''organizzazione dello staff',
    'Appena nominato il referente Forlì (#7), avviare o delegare a lui il reclutamento. Responsabile previsto: Referente Forlì (delegabile).',
    'compito', 'normale', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 11,
    '2. Allestimenti & Show (Prodotto Aumentato)',
    'Referenti serata',
    'Standardizzazione dell''esperienza e stimolo agli UGC (video dei clienti).',
    'Arrivo e test macchinina (#2)',
    'Definire il "rituale" standard di uscita bottiglie',
    'Stabilire chi porta i cartelloni luminosi, chi guida la macchinina e chi filma. Da chiudere appena arriva la macchinina (#2). Responsabile previsto: Tu + Cristo.',
    'compito', 'normale', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 12,
    '3. Merch & Ambient Marketing',
    'Forlì, Imola, Ravenna',
    'Aumentare la disponibilità mentale e fisica del brand.',
    'Consegna sticker dalla tipografia (#3)',
    'Distribuire gli sticker ai referenti con obiettivo guerriglia urbana e locali',
    'Obiettivo preciso: attaccare nei bagni dei locali, fuori dalle scuole superiori e sui vestiti durante le serate. Appena arrivano gli sticker (#3), delegabile ai 6 Referenti.',
    'compito', 'normale', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 13,
    '5. Gestione Forza Vendita (80 PR)',
    '80 PR',
    'Fornire strumenti di vendita uniformi a tutta la rete.',
    'Materiale grafico / clip show',
    'Creare un kit media settimanale (locandine pulite + clip show) per il gruppo Reverse Generale',
    'Da girare sul gruppo Reverse Generale ogni martedì/mercoledì. Responsabile previsto: Tu / Grafico.',
    'compito', 'normale', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 14,
    '6. Digital & Social Adv',
    'TPF Ravenna (e poi altri)',
    'Creazione di contenuti di infotainment e status.',
    'Svolgimento serata + rituale show (#11)',
    'Girare almeno 3 clip verticali ad alta qualità durante gli show ai tavoli',
    'Focus su cartelloni, macchinina, atmosfera esclusiva. Servono per sbloccare le Instagram Ads (#16). Responsabile previsto: Videomaker / PR (delegabile).',
    'compito', 'normale', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 15,
    '6. Digital & Social Adv',
    'Pagina Ufficiale Reverse',
    'Amplificare gli UGC e rafforzare la riprova sociale.',
    'Tag clienti durante la serata',
    'Ripostare sistematicamente nelle storie ufficiali tutti i video in cui i clienti taggano Reverse',
    'Durante e subito dopo la serata. Responsabile previsto: Gestore IG (delegabile).',
    'compito', 'normale', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 16,
    '6. Digital & Social Adv',
    '3 piazze target',
    'Colpire lo ZMOT (ricerca pre-serata) rispettando i vincoli sugli under 18.',
    'Clip Reel degli show pronte (#14)',
    'Impostare 3 campagne Instagram Ads (10-20€/serata) su Reel degli show',
    'Target: solo età 15-17 + raggio 15 km su Forlì, Imola, Ravenna. Sbloccata appena hai i Reel (#14). Responsabile previsto: Tu.',
    'compito', 'normale', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 17,
    '7. Controllo & Metriche (Post-Serata)',
    'Tutto lo staff',
    'Valutazione delle performance della rete di vendita.',
    'Chiusura / svolgimento serata',
    'Tracciare nel gestionale le presenze reali divise per Referente > PR > Locale',
    'Verifica target 100-100-200 post-serata nel gestionale. Responsabile previsto: Tu + Cristo.',
    'compito', 'bassa', 'da_fare', NULL, 'antigravity'
  ),
  (
    true, 18,
    '7. Controllo & Metriche (Post-Serata)',
    'Clienti Tavoli + IG',
    'Misurare Retention, Engagement e ROI delle spese sostenute.',
    'Storico di 2+ serate consecutive',
    'Monitorare tasso di riacquisto tavoli (2+ serate consecutive) e KPI social',
    'Controllo Reach locale, interazioni IG e gruppi tavoli ricorrenti. Responsabile previsto: Tu.',
    'compito', 'bassa', 'da_fare', NULL, 'antigravity'
  );
