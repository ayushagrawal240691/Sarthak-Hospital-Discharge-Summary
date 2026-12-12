-- =====================================================================================
-- Sarthak Discharge Summary: the database.
-- Run this ONCE in Supabase → SQL Editor → New query → paste → Run. (docs/SETUP.md, part 4)
--
-- What it makes:
--   staff_codes   one code per staff member (stored scrambled, never readable)
--   summaries     every discharge summary made with the app (the History)
--   ai_usage      how many AI uses each day (for the daily limit)
--
-- How it's protected (there is no sign-in):
--   * Every table is LOCKED: Row Level Security on, no policies, and no rights for the app's
--     public key. The app cannot read or change any table directly.
--   * The app can only call the functions at the bottom of this file. Each one first checks the
--     staff code. Wrong codes are counted per internet address: after 10 wrong tries in
--     15 minutes, that address is refused for a while (slows down guessing).
--   * Adding or turning off staff codes is only possible here in the SQL Editor.
-- =====================================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- Helpers live in "private", which the app's public key can't reach.
create schema if not exists private;
revoke all on schema private from public;

-- ---------- Tables ----------

create table public.staff_codes (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(label) between 1 and 60),  -- shown in History, e.g. 'Ward 2 nurse'
  code_hash text not null unique,                                   -- the code, scrambled one way
  code_hint text not null,                                          -- last 2 characters, e.g. '42'
  is_admin boolean not null default false,                          -- admins can delete summaries
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.summaries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid not null references public.staff_codes (id),
  updated_by uuid not null references public.staff_codes (id),
  status text not null default 'draft' check (status in ('draft', 'printed')),
  source text not null check (source in ('ai', 'manual', 'sample')),
  printed_at timestamptz,
  -- Copied out of the summary so History can list and search quickly.
  patient_name text not null default '',
  uhid text not null default '',
  admitted_on text not null default '',
  discharged_on text not null default '',
  diagnosis text not null default '',
  summary jsonb not null
);
create index summaries_created_at_idx on public.summaries (created_at desc);

create table public.ai_usage (
  day date primary key,                       -- India time
  photos_read int not null default 0,
  summaries int not null default 0
);

create table private.failed_code_attempts (
  ip text not null,
  at timestamptz not null default now()
);
create index failed_code_attempts_ip_at_idx on private.failed_code_attempts (ip, at);

-- Lock every table.
alter table public.staff_codes enable row level security;
alter table public.summaries enable row level security;
alter table public.ai_usage enable row level security;
revoke all on public.staff_codes, public.summaries, public.ai_usage from public, anon, authenticated;

-- ---------- Private helpers ----------

-- Codes are compared ignoring case and spaces at the ends: ' ab12cd ' = 'AB12CD'.
create function private.normalize_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select upper(btrim(coalesce(p_code, '')))
$$;

create function private.hash_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(private.normalize_code(p_code), 'sha256'), 'hex')
$$;

-- The caller's internet address, as passed on by Supabase ('unknown' if not available).
create function private.client_ip() returns text
language sql stable set search_path = '' as $$
  select coalesce(
    nullif(btrim(split_part(
      (nullif(current_setting('request.headers', true), '')::json) ->> 'x-forwarded-for', ',', 1)), ''),
    'unknown')
$$;

-- Checks a staff code. Returns {staff_id, label, hint, is_admin} or {error}.
-- Returns instead of raising an error, so the wrong try is still counted (an error would undo it).
create function private.authorize(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_ip text := private.client_ip();
  v_staff public.staff_codes;
begin
  if (select count(*) from private.failed_code_attempts f
      where f.ip = v_ip and f.at > now() - interval '15 minutes') >= 10 then
    return jsonb_build_object('error', 'too_many_attempts');
  end if;

  select * into v_staff from public.staff_codes s
  where s.code_hash = private.hash_code(p_code) and s.active;

  if not found then
    insert into private.failed_code_attempts (ip) values (v_ip);
    delete from private.failed_code_attempts f where f.at < now() - interval '1 day';
    return jsonb_build_object('error', 'wrong_code');
  end if;

  return jsonb_build_object('staff_id', v_staff.id, 'label', v_staff.label,
                            'hint', v_staff.code_hint, 'is_admin', v_staff.is_admin);
end $$;

create function private.meta_text(p_meta jsonb, p_key text) returns text
language sql immutable set search_path = '' as $$
  select left(btrim(coalesce(p_meta ->> p_key, '')), 200)
$$;

-- ---------- Functions the app calls ----------

-- "Is this code right?" → {ok, label, hint, is_admin} or {error}
create function public.check_staff_code(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_auth jsonb := private.authorize(p_code);
begin
  if v_auth ? 'error' then return v_auth; end if;
  return (v_auth - 'staff_id') || jsonb_build_object('ok', true);
end $$;

-- Save a summary: a new one (p_id null) or changes to an existing one. → {id, status, updated_at}
create function public.save_summary(
  p_code text, p_id uuid, p_summary jsonb, p_meta jsonb, p_status text, p_source text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_auth jsonb := private.authorize(p_code);
  v_staff uuid;
  v_row public.summaries;
begin
  if v_auth ? 'error' then return v_auth; end if;
  v_staff := (v_auth ->> 'staff_id')::uuid;

  if p_summary is null or jsonb_typeof(p_summary) <> 'object'
     or octet_length(p_summary::text) > 300000
     or coalesce(p_status, '') not in ('draft', 'printed')
     or coalesce(p_source, '') not in ('ai', 'manual', 'sample') then
    return jsonb_build_object('error', 'bad_input');
  end if;

  if p_id is null then
    insert into public.summaries (created_by, updated_by, status, source, printed_at, summary,
                                  patient_name, uhid, admitted_on, discharged_on, diagnosis)
    values (v_staff, v_staff, p_status, p_source,
            case when p_status = 'printed' then now() end, p_summary,
            private.meta_text(p_meta, 'patient_name'), private.meta_text(p_meta, 'uhid'),
            private.meta_text(p_meta, 'admitted_on'), private.meta_text(p_meta, 'discharged_on'),
            private.meta_text(p_meta, 'diagnosis'))
    returning * into v_row;
  else
    update public.summaries s set
      updated_by = v_staff,
      updated_at = now(),
      summary = p_summary,
      -- Once printed, it stays marked printed.
      status = case when s.status = 'printed' or p_status = 'printed' then 'printed' else 'draft' end,
      printed_at = case when p_status = 'printed' then now() else s.printed_at end,
      patient_name = private.meta_text(p_meta, 'patient_name'),
      uhid = private.meta_text(p_meta, 'uhid'),
      admitted_on = private.meta_text(p_meta, 'admitted_on'),
      discharged_on = private.meta_text(p_meta, 'discharged_on'),
      diagnosis = private.meta_text(p_meta, 'diagnosis')
    where s.id = p_id
    returning * into v_row;
    if not found then return jsonb_build_object('error', 'not_found'); end if;
  end if;

  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'updated_at', v_row.updated_at);
end $$;

-- The History list, newest first, optionally searched by patient name or UHID. → {items: [...]}
create function public.list_summaries(
  p_code text, p_search text default '', p_limit int default 30, p_offset int default 0
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_auth jsonb := private.authorize(p_code);
  -- Treat % and _ in the search as normal letters.
  v_search text := replace(replace(replace(left(btrim(coalesce(p_search, '')), 100),
                     '\', '\\'), '%', '\%'), '_', '\_');
  v_items jsonb;
begin
  if v_auth ? 'error' then return v_auth; end if;

  select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb) into v_items
  from (
    select s.id, s.created_at, s.updated_at, s.status, s.source, s.printed_at,
           s.patient_name, s.uhid, s.admitted_on, s.discharged_on, s.diagnosis,
           c.label as created_by_label, c.code_hint as created_by_hint,
           u.label as updated_by_label
    from public.summaries s
    join public.staff_codes c on c.id = s.created_by
    join public.staff_codes u on u.id = s.updated_by
    where v_search = ''
       or s.patient_name ilike '%' || v_search || '%'
       or s.uhid ilike '%' || v_search || '%'
    order by s.created_at desc
    limit least(greatest(coalesce(p_limit, 30), 1), 50)
    offset greatest(coalesce(p_offset, 0), 0)
  ) r;

  return jsonb_build_object('items', v_items);
end $$;

-- One summary in full, to open it again. → {id, status, source, summary, ...}
create function public.get_summary(p_code text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_auth jsonb := private.authorize(p_code);
  v_row public.summaries;
begin
  if v_auth ? 'error' then return v_auth; end if;
  select * into v_row from public.summaries s where s.id = p_id;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('id', v_row.id, 'status', v_row.status, 'source', v_row.source,
                            'created_at', v_row.created_at, 'updated_at', v_row.updated_at,
                            'summary', v_row.summary);
end $$;

-- Delete a summary. Admin codes only. → {ok} or {error}
create function public.delete_summary(p_code text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_auth jsonb := private.authorize(p_code);
begin
  if v_auth ? 'error' then return v_auth; end if;
  if not (v_auth ->> 'is_admin')::boolean then return jsonb_build_object('error', 'not_admin'); end if;
  delete from public.summaries s where s.id = p_id;
  if not found then return jsonb_build_object('error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Count one AI use against today's limit (used by the AI server code, roadmap step 5).
-- p_kind: 'photos' (p_amount = number of photos) or 'summary'. → {result: 'ok' | 'limit'}
create function public.claim_ai_use(p_code text, p_kind text, p_amount int, p_daily_limit int)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_auth jsonb := private.authorize(p_code);
  v_day date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if v_auth ? 'error' then return v_auth; end if;
  if coalesce(p_kind, '') not in ('photos', 'summary')
     or coalesce(p_amount, 0) not between 1 and 20
     or coalesce(p_daily_limit, 0) not between 1 and 10000 then
    return jsonb_build_object('error', 'bad_input');
  end if;

  insert into public.ai_usage (day) values (v_day) on conflict (day) do nothing;

  if p_kind = 'photos' then
    update public.ai_usage u set photos_read = u.photos_read + p_amount
    where u.day = v_day and u.photos_read + p_amount <= p_daily_limit;
  else
    update public.ai_usage u set summaries = u.summaries + p_amount
    where u.day = v_day and u.summaries + p_amount <= p_daily_limit;
  end if;

  return jsonb_build_object('result', case when found then 'ok' else 'limit' end);
end $$;

-- ---------- For you, in the SQL Editor only ----------

-- Add a staff code:  select add_staff_code('Ward 2 nurse', 'AB12CD');
-- Admin code:        select add_staff_code('Dr in charge', 'ZX98QW', true);
create function public.add_staff_code(p_label text, p_code text, p_is_admin boolean default false)
returns text
language plpgsql security definer set search_path = '' as $$
declare v_code text := private.normalize_code(p_code);
begin
  if char_length(btrim(coalesce(p_label, ''))) not between 1 and 60 then
    raise exception 'Give the code a label (who it is for), up to 60 letters.';
  end if;
  if v_code !~ '^[A-Z0-9]{6,20}$' then
    raise exception 'A code must be 6 to 20 letters or numbers (no spaces or symbols).';
  end if;
  if exists (select 1 from public.staff_codes s where s.code_hash = private.hash_code(v_code)) then
    raise exception 'That code is already in use. Please choose a different one.';
  end if;
  insert into public.staff_codes (label, code_hash, code_hint, is_admin)
  values (btrim(p_label), private.hash_code(v_code), right(v_code, 2), coalesce(p_is_admin, false));
  return format('Added "%s" (code ending %s)%s', btrim(p_label), right(v_code, 2),
                case when p_is_admin then ', admin' else '' end);
end $$;

-- Turn a code off (someone left) or back on. Their old summaries stay.
--   select set_staff_code_active('Ward 2 nurse', false);
create function public.set_staff_code_active(p_label text, p_active boolean) returns text
language plpgsql security definer set search_path = '' as $$
declare v_count int;
begin
  update public.staff_codes s set active = p_active where s.label = btrim(p_label);
  get diagnostics v_count = row_count;
  if v_count = 0 then raise exception 'No code with the label "%".', p_label; end if;
  return format('%s code(s) "%s" turned %s', v_count, btrim(p_label), case when p_active then 'on' else 'off' end);
end $$;

-- ---------- Who may call what ----------

revoke execute on all functions in schema private from public, anon, authenticated;
revoke execute on function public.add_staff_code(text, text, boolean) from public, anon, authenticated;
revoke execute on function public.set_staff_code_active(text, boolean) from public, anon, authenticated;

revoke execute on function public.check_staff_code(text) from public;
revoke execute on function public.save_summary(text, uuid, jsonb, jsonb, text, text) from public;
revoke execute on function public.list_summaries(text, text, int, int) from public;
revoke execute on function public.get_summary(text, uuid) from public;
revoke execute on function public.delete_summary(text, uuid) from public;
revoke execute on function public.claim_ai_use(text, text, int, int) from public;

grant execute on function public.check_staff_code(text) to anon, authenticated;
grant execute on function public.save_summary(text, uuid, jsonb, jsonb, text, text) to anon, authenticated;
grant execute on function public.list_summaries(text, text, int, int) to anon, authenticated;
grant execute on function public.get_summary(text, uuid) to anon, authenticated;
grant execute on function public.delete_summary(text, uuid) to anon, authenticated;
grant execute on function public.claim_ai_use(text, text, int, int) to anon, authenticated;
