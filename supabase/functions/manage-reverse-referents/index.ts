import { createClient } from 'npm:@supabase/supabase-js@2';

const ALLOWED_ORIGINS = new Set([
  'https://lorenzo-biondi-06.github.io',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://127.0.0.1:5173',
]);

function corsHeaders(origin: string | null) {
  const allowed =
    origin && ALLOWED_ORIGINS.has(origin) ? origin : 'https://lorenzo-biondi-06.github.io';
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
}

function jsonResponse(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
  });
}

function slugifyName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 32) || 'referente';
}

function isValidPin(pin: string): boolean {
  return /^\d{6}$/.test(pin);
}

Deno.serve(async (req) => {
  const origin = req.headers.get('origin');
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders(origin) });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405, origin);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  try {
    // Strictly verify caller is Lollo
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse({ error: 'Autenticazione richiesta' }, 401, origin);
    }

    const { data: callerData, error: callerErr } = await admin.auth.getUser(token);
    if (callerErr || !callerData?.user) {
      return jsonResponse({ error: 'Sessione non valida' }, 401, origin);
    }

    const callerEmail = (callerData.user.email || '').toLowerCase();
    const callerPromoterId = String(callerData.user.user_metadata?.promoter_id || '').toLowerCase();
    const isLollo = callerEmail === 'lollo@lollociccio.app' || callerPromoterId === 'lollo';

    let callerManagerRef: { id: string; is_manager: boolean; is_active: boolean } | null = null;
    if (!isLollo) {
      const { data: mgr } = await admin
        .from('reverse_referents')
        .select('id, is_manager, is_active')
        .eq('user_id', callerData.user.id)
        .eq('is_active', true)
        .maybeSingle();
      if (mgr && mgr.is_manager) {
        callerManagerRef = mgr;
      }
    }

    if (!isLollo && !callerManagerRef) {
      return jsonResponse({ error: 'Solo Lollo o un Gestore può gestire i referenti Reverse' }, 403, origin);
    }

    const body = await req.json();
    const action = String(body.action || '');

    // 1. CREATE REFERENT (creates Supabase Auth user + reverse_referents row)
    if (action === 'create') {
      const displayName = String(body.display_name || '').trim();
      const pin = String(body.pin || '').trim();
      let staffMemberId = body.staff_member_id ? String(body.staff_member_id) : null;
      const newPrName = typeof body.new_pr_name === 'string' ? body.new_pr_name.trim() : '';
      const color = String(body.color || '#34C759').trim() || '#34C759';
      const avatarUrl = typeof body.avatar_url === 'string' && body.avatar_url.trim()
        ? body.avatar_url.trim()
        : null;
      const isManager = isLollo ? Boolean(body.is_manager) : false;
      const parentReferentId = callerManagerRef ? callerManagerRef.id : null;
      const assignedVenueIds = Array.isArray(body.assigned_venue_ids)
        ? body.assigned_venue_ids.map(String)
        : [];
      const auditSampleRate = Math.min(1, Math.max(0, Number(body.audit_sample_rate ?? 0.25)));
      const notes = String(body.notes || '');

      if (!displayName) {
        return jsonResponse({ error: 'Inserisci il nome del referente' }, 400, origin);
      }
      if (!isValidPin(pin)) {
        return jsonResponse({ error: 'Il PIN deve essere composto da 6 cifre numeriche' }, 400, origin);
      }

      if (callerManagerRef) {
        if (staffMemberId) {
          const { data: ownMember } = await admin
            .from('staff_members')
            .select('id, referent_id')
            .eq('id', staffMemberId)
            .eq('owner_promoter_id', 'lollo')
            .maybeSingle();
          if (!ownMember || ownMember.referent_id !== callerManagerRef.id) {
            return jsonResponse({ error: 'Puoi abilitare solo PR del tuo team' }, 403, origin);
          }
        } else if (newPrName || displayName) {
          const { data: createdMember, error: mErr } = await admin
            .from('staff_members')
            .insert({
              owner_promoter_id: 'lollo',
              full_name: newPrName || displayName,
              nickname: '',
              referent_id: callerManagerRef.id,
            })
            .select('id')
            .single();
          if (mErr || !createdMember) {
            return jsonResponse({ error: mErr?.message || 'Impossibile creare profilo PR' }, 400, origin);
          }
          staffMemberId = createdMember.id;
        }
      }

      let email = String(body.email || '').trim().toLowerCase();
      if (!email) {
        const base = slugifyName(displayName);
        const suffix = Math.floor(100 + Math.random() * 900);
        // Check if base@reverse.app is free
        const candidate = `${base}@reverse.app`;
        const { data: existing } = await admin
          .from('reverse_referents')
          .select('id')
          .eq('email', candidate)
          .maybeSingle();
        email = existing ? `${base}.${suffix}@reverse.app` : candidate;
      }

      if (email === 'lollo@lollociccio.app' || email === 'ciccio@lollociccio.app') {
        return jsonResponse({ error: 'Email riservata agli amministratori' }, 400, origin);
      }

      const referentId = crypto.randomUUID();
      const promoterKey = `ref:${referentId}`;

      const { data: createdAuth, error: authErr } = await admin.auth.admin.createUser({
        email,
        password: pin,
        email_confirm: true,
        user_metadata: {
          role: 'referente',
          promoter_id: promoterKey,
          referent_id: referentId,
          display_name: displayName,
          full_name: displayName,
        },
      });

      if (authErr || !createdAuth?.user) {
        return jsonResponse(
          { error: authErr?.message || 'Impossibile creare account referente' },
          400,
          origin
        );
      }

      const { data: row, error: insErr } = await admin
        .from('reverse_referents')
        .insert({
          id: referentId,
          user_id: createdAuth.user.id,
          staff_member_id: staffMemberId,
          display_name: displayName,
          email,
          color,
          avatar_url: avatarUrl,
          is_manager: isManager,
          parent_referent_id: parentReferentId,
          assigned_venue_ids: assignedVenueIds,
          audit_sample_rate: auditSampleRate,
          is_active: true,
          notes,
        })
        .select('*')
        .single();

      if (insErr) {
        // Rollback auth user on DB insert failure
        await admin.auth.admin.deleteUser(createdAuth.user.id);
        return jsonResponse({ error: insErr.message }, 400, origin);
      }

      return jsonResponse({ ok: true, referent: row }, 200, origin);
    }

    // 2. UPDATE REFERENT (metadata, venues, staff_member_id, active toggle, optional PIN reset)
    if (action === 'update') {
      const id = String(body.id || '').trim();
      if (!id) {
        return jsonResponse({ error: 'ID referente mancante' }, 400, origin);
      }

      const { data: existing, error: fetchErr } = await admin
        .from('reverse_referents')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (fetchErr || !existing) {
        return jsonResponse({ error: 'Referente non trovato' }, 404, origin);
      }
      if (callerManagerRef && existing.parent_referent_id !== callerManagerRef.id) {
        return jsonResponse({ error: 'Puoi modificare solo i referenti che hai abilitato' }, 403, origin);
      }

      const patch: Record<string, unknown> = {};
      if (typeof body.display_name === 'string' && body.display_name.trim()) {
        patch.display_name = body.display_name.trim();
      }
      if ('staff_member_id' in body && isLollo) {
        patch.staff_member_id = body.staff_member_id ? String(body.staff_member_id) : null;
      }
      if (typeof body.color === 'string' && body.color.trim()) {
        patch.color = body.color.trim();
      }
      if ('avatar_url' in body) {
        patch.avatar_url =
          typeof body.avatar_url === 'string' && body.avatar_url.trim()
            ? body.avatar_url.trim()
            : null;
      }
      if (typeof body.is_manager === 'boolean' && isLollo) {
        patch.is_manager = body.is_manager;
      }
      if (Array.isArray(body.assigned_venue_ids)) {
        patch.assigned_venue_ids = body.assigned_venue_ids.map(String);
      }
      if (typeof body.is_active === 'boolean') {
        patch.is_active = body.is_active;
      }
      if (body.audit_sample_rate !== undefined) {
        patch.audit_sample_rate = Math.min(1, Math.max(0, Number(body.audit_sample_rate)));
      }
      if (typeof body.notes === 'string') {
        patch.notes = body.notes;
      }

      const newPin = body.pin ? String(body.pin).trim() : '';
      if (newPin) {
        if (!isValidPin(newPin)) {
          return jsonResponse({ error: 'Il nuovo PIN deve essere di 6 cifre numeriche' }, 400, origin);
        }
      }

      if (existing.user_id) {
        const authPatch: {
          password?: string;
          user_metadata?: Record<string, unknown>;
        } = {};
        if (newPin) authPatch.password = newPin;
        if (patch.display_name) {
          authPatch.user_metadata = {
            role: 'referente',
            promoter_id: `ref:${existing.id}`,
            referent_id: existing.id,
            display_name: patch.display_name,
            full_name: patch.display_name,
          };
        }
        if (authPatch.password || authPatch.user_metadata) {
          const { error: uAuthErr } = await admin.auth.admin.updateUserById(
            existing.user_id,
            authPatch
          );
          if (uAuthErr) {
            return jsonResponse({ error: uAuthErr.message }, 400, origin);
          }
        }
      }

      const { data: updated, error: updErr } = await admin
        .from('reverse_referents')
        .update(patch)
        .eq('id', id)
        .select('*')
        .single();

      if (updErr) {
        return jsonResponse({ error: updErr.message }, 400, origin);
      }

      return jsonResponse({ ok: true, referent: updated }, 200, origin);
    }

    // 3. DELETE REFERENT (removes referent + its Supabase Auth user, never touches Lollo/Ciccio)
    if (action === 'delete') {
      const id = String(body.id || '').trim();
      if (!id) {
        return jsonResponse({ error: 'ID referente mancante' }, 400, origin);
      }

      const { data: existing } = await admin
        .from('reverse_referents')
        .select('id, user_id, email, parent_referent_id')
        .eq('id', id)
        .maybeSingle();

      if (!existing) {
        return jsonResponse({ error: 'Referente non trovato' }, 404, origin);
      }
      if (callerManagerRef && existing.parent_referent_id !== callerManagerRef.id) {
        return jsonResponse({ error: 'Puoi eliminare solo i referenti che hai abilitato' }, 403, origin);
      }
      if (
        existing.email?.toLowerCase() === 'lollo@lollociccio.app' ||
        existing.email?.toLowerCase() === 'ciccio@lollociccio.app'
      ) {
        return jsonResponse({ error: 'Account amministratore protetto' }, 403, origin);
      }

      const { error: delErr } = await admin.from('reverse_referents').delete().eq('id', id);
      if (delErr) {
        return jsonResponse({ error: delErr.message }, 400, origin);
      }

      if (existing.user_id) {
        await admin.auth.admin.deleteUser(existing.user_id);
      }

      return jsonResponse({ ok: true }, 200, origin);
    }

    return jsonResponse({ error: `Azione non supportata: ${action}` }, 400, origin);
  } catch (err) {
    console.error('manage-reverse-referents error:', err);
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Errore server gestione referenti' },
      500,
      origin
    );
  }
});
