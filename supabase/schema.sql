-- MSEC 10M Air Rifle Club — Supabase Schema, RLS & RPCs
-- Run this once in Supabase SQL Editor:
-- https://supabase.com/dashboard/project/btcvzvvkrgyyrdsmolst/sql/new

-- 1. Enable pgcrypto for admin password hashing
create extension if not exists pgcrypto with schema extensions;

-- 2. Registrations table (all registration details EXCEPT photo/aadhar/optional file binaries)
create table if not exists public.registrations (
  id bigint generated always as identity primary key,
  uid text not null unique,
  registration_order integer not null default 1,
  name text not null,
  gender text not null default '',
  dob text not null default '',
  dob_iso date,
  age_years integer,
  category text not null default 'Pending',
  category_slug text not null default '',
  category_full text not null default '',
  email text not null default '',
  phone text not null default '',
  whatsapp text not null default '',
  same_phone boolean not null default true,
  father_name text not null default '',
  mother_name text not null default '',
  marital_status text not null default 'Unmarried',
  spouse_name text not null default '',
  nationality text not null default 'Indian',
  place_of_birth text not null default '',
  nrai_id text not null default '',
  aadhaar_number text not null default '',
  address text not null default '',
  city text not null default '',
  district text not null default '',
  competition_district text not null default '',
  state text not null default 'Tamil Nadu',
  pincode text not null default '',
  club text not null default '',
  assoc_name text not null default '',
  coach_name text not null default '',
  selected_events jsonb not null default '[]'::jsonb,
  opted_category_count integer not null default 0,
  disciplines text not null default '',
  discipline_desc text not null default '',
  amount numeric(10, 2) not null default 0,
  fee_tier text not null default 'normal',
  per_event_fee numeric(10, 2) not null default 500,
  is_issf_qualified boolean not null default false,
  lunch_required boolean not null default false,
  lunch_count integer not null default 0,
  payu_txnid text not null default '',
  payu_mihpayid text not null default '',
  payu_status text not null default '',
  payu_verified_amount numeric(10, 2),
  utr text not null default '',
  razorpay_payment_id text not null default '',
  receipt_no text not null default '',
  order_ref text not null default '',
  payment_mode text not null default 'Bank Transfer (UPI / IMPS / NEFT)',
  payment_timestamp text not null default '',
  payment_status text not null default 'pending_verification',
  payment_proof_path text not null default '',
  payment_proof_name text not null default '',
  payment_proof_size text not null default '',
  payment_proof_mime text not null default '',
  payment_proof_uploaded_at text not null default '',
  payment_verified_at text not null default '',
  payment_verified_by text not null default '',
  payment_rejection_reason text not null default '',
  registration_completed boolean not null default false,
  status text not null default 'pending',
  bay text not null default 'Pending',
  relay_window text not null default 'Tentative',
  photo_name text not null default '',
  photo_size text not null default '',
  photo_status text not null default 'pending',
  aadhar_name text not null default '',
  aadhar_size text not null default '',
  aadhar_status text not null default 'pending',
  optional_cert_name text not null default '',
  optional_cert_size text not null default '',
  optional_cert_status text not null default 'not_uploaded_optional',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe column migrations for existing databases (must run BEFORE creating indexes on new columns)
alter table public.registrations add column if not exists registration_order integer not null default 1;
alter table public.registrations add column if not exists dob_iso date;
alter table public.registrations add column if not exists age_years integer;
alter table public.registrations add column if not exists aadhaar_number text not null default '';
alter table public.registrations add column if not exists utr text not null default '';
alter table public.registrations add column if not exists payment_status text not null default 'pending_verification';
alter table public.registrations add column if not exists payment_proof_path text not null default '';
alter table public.registrations add column if not exists payment_proof_name text not null default '';
alter table public.registrations add column if not exists payment_proof_size text not null default '';
alter table public.registrations add column if not exists payment_proof_mime text not null default '';
alter table public.registrations add column if not exists payment_proof_uploaded_at text not null default '';
alter table public.registrations add column if not exists payment_verified_at text not null default '';
alter table public.registrations add column if not exists payment_verified_by text not null default '';
alter table public.registrations add column if not exists payment_rejection_reason text not null default '';
alter table public.registrations add column if not exists fee_tier text not null default 'normal';
alter table public.registrations add column if not exists per_event_fee numeric(10, 2) not null default 500;
alter table public.registrations add column if not exists is_issf_qualified boolean not null default false;
alter table public.registrations add column if not exists lunch_required boolean not null default false;
alter table public.registrations add column if not exists lunch_count integer not null default 0;
alter table public.registrations add column if not exists competition_district text not null default '';
alter table public.registrations add column if not exists payu_txnid text not null default '';
alter table public.registrations add column if not exists payu_mihpayid text not null default '';
alter table public.registrations add column if not exists payu_status text not null default '';
alter table public.registrations add column if not exists payu_verified_amount numeric(10, 2);

create index if not exists idx_registrations_aadhaar on public.registrations (aadhaar_number);
create index if not exists idx_registrations_order on public.registrations (registration_order, id);
create index if not exists idx_registrations_status on public.registrations (status);
create index if not exists idx_registrations_payment_status on public.registrations (payment_status);
create index if not exists idx_registrations_comp_district on public.registrations (competition_district);
create index if not exists idx_registrations_uid_upper on public.registrations ((upper(uid)));
create index if not exists idx_registrations_utr_upper on public.registrations ((upper(trim(utr)))) where trim(utr) <> '';

-- Private Storage Bucket for Payment Proof Screenshots (JPG/JPEG/PNG only, Max 1 MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'payment-proofs',
  'payment-proofs',
  false,
  1048576,
  array['image/jpeg', 'image/png']
)
on conflict (id) do update
set public = false,
    file_size_limit = 1048576,
    allowed_mime_types = array['image/jpeg', 'image/png'];

drop policy if exists "payment_proofs_anon_insert" on storage.objects;
create policy "payment_proofs_anon_insert"
  on storage.objects for insert
  to anon, authenticated
  with check (
    bucket_id = 'payment-proofs'
    and name ~* '^[A-Z0-9_-]+/[0-9]+-[a-z0-9_-]+\.(jpg|jpeg|png)$'
  );

drop policy if exists "payment_proofs_private_read" on storage.objects;
create policy "payment_proofs_private_read"
  on storage.objects for select
  to anon, authenticated
  using (
    bucket_id = 'payment-proofs'
    and name ~* '^[A-Z0-9_-]+/[0-9]+-[a-z0-9_-]+\.(jpg|jpeg|png)$'
  );

-- 3. Admin Users table (stores bcrypt-hashed admin credentials)
create table if not exists public.admin_users (
  id bigint generated always as identity primary key,
  admin_id text not null unique,
  password_hash text not null,
  full_name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_users_lower_id on public.admin_users ((lower(admin_id))) where is_active = true;

-- Seed Admin account only if absent (never overwrite existing admin password)
insert into public.admin_users (admin_id, password_hash, full_name, is_active)
values (
  'admin001',
  extensions.crypt('SET_ADMIN_PASSWORD', extensions.gen_salt('bf')),
  'Dr. S. Rajkumaran (Match Secretary)',
  true
)
on conflict (admin_id) do nothing;

-- 4. Results Publication & Leaderboard tables
create table if not exists public.results_settings (
  id integer primary key default 1 check (id = 1),
  released boolean not null default false,
  released_at text not null default '',
  registration_mode text not null default 'auto',
  updated_at timestamptz not null default now()
);

alter table public.results_settings add column if not exists registration_mode text not null default 'auto';

insert into public.results_settings (id, released, released_at, registration_mode)
values (1, false, '', 'auto')
on conflict (id) do nothing;

create table if not exists public.result_entries (
  id text primary key,
  category_code text not null,
  category_label text not null,
  weapon_label text not null default '',
  uid text not null,
  name text not null,
  club text not null default '',
  position integer not null default 1,
  points numeric(10, 2) not null default 0,
  score text not null default '',
  updated_at text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_result_entries_category on public.result_entries (category_code, position);

create table if not exists public.admin_deleted_snapshots (
  id bigint generated always as identity primary key,
  snapshot_kind text not null default 'delete_all',
  registrations_json jsonb not null default '[]'::jsonb,
  results_json jsonb not null default '[]'::jsonb,
  results_released boolean not null default false,
  results_released_at text not null default '',
  deleted_by text not null default '',
  created_at timestamptz not null default now()
);

alter table public.admin_deleted_snapshots enable row level security;

-- 5. Enable Row Level Security (RLS) on all tables
alter table public.registrations enable row level security;
alter table public.admin_users enable row level security;
alter table public.results_settings enable row level security;
alter table public.result_entries enable row level security;

-- Public can only read results_settings and released result_entries
drop policy if exists "public_read_results_settings" on public.results_settings;
create policy "public_read_results_settings"
  on public.results_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "public_read_released_results" on public.result_entries;
create policy "public_read_released_results"
  on public.result_entries for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.results_settings rs
      where rs.id = 1 and rs.released = true
    )
  );

-- 6. Validation Helpers & RPC Functions (Registration Save, Aadhaar Status Lookup, Admin Auth & CRUD)
create or replace function public.validate_sight_selection(p_events jsonb, p_disciplines text)
returns void
language plpgsql
immutable
as $$
declare
  v_item jsonb;
  v_code text;
  v_group text;
  v_text text;
  v_has_open boolean := false;
  v_has_peep boolean := false;
  v_token text;
begin
  if jsonb_typeof(coalesce(p_events, '[]'::jsonb)) = 'array' then
    for v_item in select * from jsonb_array_elements(coalesce(p_events, '[]'::jsonb))
    loop
      v_code := upper(trim(coalesce(v_item->>'code', '')));
      v_group := upper(trim(coalesce(v_item->>'group', '')));
      v_text := lower(coalesce(v_item->>'weaponLabel', '') || ' ' || coalesce(v_item->>'title', '') || ' ' || coalesce(v_item->>'shortTitle', ''));
      if v_group = 'A' or v_text like '%open sight%' or v_code ~ '^(OSAR|NOR)[0-9]*\y' or v_code ~ '^NR0*(29|3[0-9]|4[0-2])\y' then
        v_has_open := true;
      elsif v_group in ('B', 'SB') or v_text like '%peep sight%' or v_code ~ '^(PSAR|NPR)[0-9]*\y' or v_code ~ '^NR0*([1-9]|1[0-4])\y' or v_code ~ '^S0*([1-9]|1[0-4])\y' then
        v_has_peep := true;
      end if;
    end loop;
  end if;

  if coalesce(trim(p_disciplines), '') <> '' then
    foreach v_token in array regexp_split_to_array(upper(p_disciplines), '[•,]')
    loop
      v_token := trim(v_token);
      if v_token ~ '^(OSAR|NOR)\s*[0-9]*\y' or v_token ~ '^NR0*(29|3[0-9]|4[0-2])\y' then
        v_has_open := true;
      elsif v_token ~ '^(PSAR|NPR)\s*[0-9]*\y' or v_token ~ '^NR0*([1-9]|1[0-4])\y' or v_token ~ '^S0*([1-9]|1[0-4])\y' then
        v_has_peep := true;
      end if;
    end loop;
  end if;

  if v_has_open and v_has_peep then
    raise exception 'Shooters entering Peep Sight matches cannot enter Open Sight matches and vice versa.';
  end if;
end;
$$;

create or replace function public.upsert_registration(p_payload jsonb)
returns public.registrations
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_uid text := upper(trim(coalesce(p_payload->>'uid', '')));
  v_district text := trim(coalesce(p_payload->>'district', ''));
  v_comp_district text := trim(coalesce(p_payload->>'competition_district', ''));
  v_utr text := trim(coalesce(p_payload->>'utr', ''));
  v_events jsonb := coalesce(p_payload->'selected_events', '[]'::jsonb);
  v_disciplines text := coalesce(p_payload->>'disciplines', '');
  v_is_issf boolean := coalesce((p_payload->>'is_issf_qualified')::boolean, false);
  v_lunch boolean := coalesce((p_payload->>'lunch_required')::boolean, false);
  v_lunch_count integer := case
    when coalesce((p_payload->>'lunch_required')::boolean, false) then coalesce(nullif(trim(p_payload->>'lunch_count'), '')::integer, 1)
    else 0
  end;
  v_normal_cutoff timestamptz := '2027-01-20 17:00:00+05:30'::timestamptz;
  v_late_cutoff timestamptz := '2027-01-23 21:30:00+05:30'::timestamptz;
  v_event_count integer := 0;
  v_per_event_fee numeric(10, 2) := 500;
  v_fee_tier text := 'normal';
  v_trusted_amount numeric(10, 2) := 0;
  v_existing public.registrations;
  v_has_existing boolean := false;
  v_next_order integer;
  v_row public.registrations;
  v_reg_mode text := 'auto';
begin
  if v_uid = '' then
    raise exception 'UID is required';
  end if;

  select coalesce(rs.registration_mode, 'auto') into v_reg_mode
  from public.results_settings rs
  where rs.id = 1
  limit 1;
  v_reg_mode := lower(trim(coalesce(v_reg_mode, 'auto')));

  if v_reg_mode = 'locked' then
    raise exception 'Online registration is currently locked by Admin.';
  end if;

  if v_is_issf and jsonb_typeof(coalesce(v_events, '[]'::jsonb)) = 'array' then
    if exists (
      select 1 from jsonb_array_elements(coalesce(v_events, '[]'::jsonb)) as ev
      where upper(trim(coalesce(ev->>'code', ''))) ~ '^(NR|PSAR|AP|OSAR)[0-9]*\y'
         or lower(coalesce(ev->>'title', '') || ' ' || coalesce(ev->>'weaponLabel', '')) like '%(nr)%'
    ) then
      raise exception 'Athletes taking part in ISSF category cannot participate in NR category in that event and vice versa.';
    end if;
  elsif (not v_is_issf) and jsonb_typeof(coalesce(v_events, '[]'::jsonb)) = 'array' then
    if exists (
      select 1 from jsonb_array_elements(coalesce(v_events, '[]'::jsonb)) as ev
      where upper(trim(coalesce(ev->>'code', ''))) ~ '^S0*(?:[1-9]|1[0-9]|2[0-8])$'
         or lower(coalesce(ev->>'title', '') || ' ' || coalesce(ev->>'weaponLabel', '')) like '%(issf)%'
    ) then
      raise exception 'Athletes taking part in ISSF category cannot participate in NR category in that event and vice versa.';
    end if;
  end if;

  if jsonb_typeof(coalesce(v_events, '[]'::jsonb)) = 'array' then
    if (
      exists (
        select 1 from jsonb_array_elements(coalesce(v_events, '[]'::jsonb)) as ev
        where upper(trim(coalesce(ev->>'code', ''))) ~ '^(NR0*([1-9]|1[0-4])|PSAR[0-9]+|NPR[0-9]+)$'
      )
      and exists (
        select 1 from jsonb_array_elements(coalesce(v_events, '[]'::jsonb)) as ev
        where upper(trim(coalesce(ev->>'code', ''))) ~ '^S0*([1-9]|1[0-4])$'
      )
    ) or (
      exists (
        select 1 from jsonb_array_elements(coalesce(v_events, '[]'::jsonb)) as ev
        where upper(trim(coalesce(ev->>'code', ''))) ~ '^(NR0*(1[5-9]|2[0-8])|AP[0-9]+|NP[0-9]+)$'
      )
      and exists (
        select 1 from jsonb_array_elements(coalesce(v_events, '[]'::jsonb)) as ev
        where upper(trim(coalesce(ev->>'code', ''))) ~ '^S0*(1[5-9]|2[0-8])$'
      )
    ) then
      raise exception 'Athletes taking part in ISSF category cannot participate in NR category in that event and vice versa.';
    end if;
  end if;

  if v_lunch and v_lunch_count < 1 then
    raise exception 'Number of lunches required must be a positive whole number when Lunch Preference is Yes.';
  end if;
  if not v_lunch then
    v_lunch_count := 0;
  end if;

  select * into v_existing from public.registrations where upper(uid) = v_uid limit 1;
  v_has_existing := found;

  if v_reg_mode <> 'open' and now() > v_late_cutoff and not (v_has_existing and v_existing.payment_status = 'verified') then
    raise exception 'Online and late registration closed on 23 January 2027 at 9:30 PM IST.';
  end if;

  if v_comp_district <> '' then
    if v_comp_district not in ('Virudhunagar', 'Tirunelveli', 'Thoothukudi', 'Tenkasi', 'Kanniyakumari') then
      if not (v_has_existing and coalesce(v_existing.competition_district, v_existing.district, '') = v_comp_district) then
        raise exception 'Invalid competition district: only Virudhunagar, Tirunelveli, Thoothukudi, Tenkasi, and Kanniyakumari are permitted.';
      end if;
    end if;
  elsif v_district <> '' and v_district not in ('Virudhunagar', 'Tirunelveli', 'Thoothukudi', 'Tenkasi', 'Kanniyakumari') then
    if not (v_has_existing and coalesce(v_existing.district, '') = v_district) then
      raise exception 'Invalid district: only Virudhunagar, Tirunelveli, Thoothukudi, Tenkasi, and Kanniyakumari are permitted.';
    end if;
  end if;

  perform public.validate_sight_selection(v_events, v_disciplines);

  v_event_count := case when jsonb_typeof(v_events) = 'array' then jsonb_array_length(v_events) else coalesce((p_payload->>'opted_category_count')::integer, 0) end;
  if now() > v_normal_cutoff then
    v_fee_tier := 'late';
    v_per_event_fee := 1500;
  else
    v_fee_tier := 'normal';
    v_per_event_fee := 500;
  end if;
  v_trusted_amount := v_event_count * v_per_event_fee;

  -- Multiple transactions or shared bulk transfers from the same bank account are allowed; Admin verifies every uploaded payment proof.

  select coalesce(max(registration_order), 0) + 1 into v_next_order from public.registrations;

  insert into public.registrations (
    uid, registration_order, name, gender, dob, dob_iso, age_years,
    category, category_slug, category_full, email, phone, whatsapp, same_phone,
    father_name, mother_name, marital_status, spouse_name, nationality, place_of_birth,
    nrai_id, aadhaar_number, address, city, district, competition_district, state, pincode,
    club, assoc_name, coach_name, selected_events, opted_category_count,
    disciplines, discipline_desc, amount, fee_tier, per_event_fee,
    is_issf_qualified, lunch_required, lunch_count, utr, razorpay_payment_id,
    receipt_no, order_ref, payment_mode, payment_timestamp,
    payment_status, payment_proof_path, payment_proof_name, payment_proof_size,
    payment_proof_mime, payment_proof_uploaded_at, payment_verified_at,
    payment_verified_by, payment_rejection_reason,
    registration_completed, status, bay, relay_window,
    photo_name, photo_size, photo_status,
    aadhar_name, aadhar_size, aadhar_status,
    optional_cert_name, optional_cert_size, optional_cert_status
  )
  values (
    v_uid,
    coalesce((p_payload->>'registration_order')::integer, v_next_order),
    upper(trim(coalesce(p_payload->>'name', 'SHOOTER'))),
    coalesce(p_payload->>'gender', ''),
    coalesce(p_payload->>'dob', ''),
    nullif(p_payload->>'dob_iso', '')::date,
    nullif(p_payload->>'age_years', '')::integer,
    coalesce(p_payload->>'category', 'Pending'),
    coalesce(p_payload->>'category_slug', ''),
    coalesce(p_payload->>'category_full', ''),
    coalesce(p_payload->>'email', ''),
    coalesce(p_payload->>'phone', ''),
    coalesce(p_payload->>'whatsapp', ''),
    coalesce((p_payload->>'same_phone')::boolean, true),
    upper(coalesce(p_payload->>'father_name', '')),
    upper(coalesce(p_payload->>'mother_name', '')),
    coalesce(p_payload->>'marital_status', 'Unmarried'),
    upper(coalesce(p_payload->>'spouse_name', '')),
    coalesce(p_payload->>'nationality', 'Indian'),
    upper(coalesce(p_payload->>'place_of_birth', '')),
    coalesce(p_payload->>'nrai_id', ''),
    regexp_replace(coalesce(p_payload->>'aadhaar_number', ''), '\D', '', 'g'),
    coalesce(p_payload->>'address', ''),
    coalesce(p_payload->>'city', ''),
    coalesce(p_payload->>'district', ''),
    coalesce(nullif(v_comp_district, ''), coalesce(p_payload->>'district', '')),
    coalesce(p_payload->>'state', 'Tamil Nadu'),
    coalesce(p_payload->>'pincode', ''),
    coalesce(p_payload->>'club', ''),
    coalesce(p_payload->>'assoc_name', ''),
    coalesce(p_payload->>'coach_name', ''),
    v_events,
    v_event_count,
    v_disciplines,
    coalesce(p_payload->>'discipline_desc', ''),
    v_trusted_amount,
    v_fee_tier,
    v_per_event_fee,
    v_is_issf,
    v_lunch,
    v_lunch_count,
    v_utr,
    '',
    coalesce(p_payload->>'receipt_no', ''),
    coalesce(p_payload->>'order_ref', ''),
    coalesce(p_payload->>'payment_mode', 'Bank Transfer (UPI / IMPS / NEFT)'),
    coalesce(p_payload->>'payment_timestamp', ''),
    'pending_verification',
    coalesce(p_payload->>'payment_proof_path', ''),
    coalesce(p_payload->>'payment_proof_name', ''),
    coalesce(p_payload->>'payment_proof_size', ''),
    coalesce(p_payload->>'payment_proof_mime', ''),
    coalesce(p_payload->>'payment_proof_uploaded_at', ''),
    '',
    '',
    '',
    coalesce((p_payload->>'registration_completed')::boolean, false),
    coalesce(p_payload->>'status', 'pending'),
    coalesce(p_payload->>'bay', 'Pending'),
    coalesce(p_payload->>'relay_window', 'Tentative'),
    coalesce(p_payload->>'photo_name', ''),
    coalesce(p_payload->>'photo_size', ''),
    coalesce(p_payload->>'photo_status', 'pending'),
    coalesce(p_payload->>'aadhar_name', ''),
    coalesce(p_payload->>'aadhar_size', ''),
    coalesce(p_payload->>'aadhar_status', 'pending'),
    coalesce(p_payload->>'optional_cert_name', ''),
    coalesce(p_payload->>'optional_cert_size', ''),
    coalesce(p_payload->>'optional_cert_status', 'not_uploaded_optional')
  )
  on conflict (uid) do update set
    registration_order = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path
        then greatest(coalesce((select max(r2.registration_order) from public.registrations r2), 0) + 1, public.registrations.registration_order)
      else public.registrations.registration_order
    end,
    name = excluded.name,
    gender = excluded.gender,
    dob = excluded.dob,
    dob_iso = excluded.dob_iso,
    age_years = excluded.age_years,
    category = excluded.category,
    category_slug = excluded.category_slug,
    category_full = excluded.category_full,
    email = excluded.email,
    phone = excluded.phone,
    whatsapp = excluded.whatsapp,
    same_phone = excluded.same_phone,
    father_name = excluded.father_name,
    mother_name = excluded.mother_name,
    marital_status = excluded.marital_status,
    spouse_name = excluded.spouse_name,
    nationality = excluded.nationality,
    place_of_birth = excluded.place_of_birth,
    nrai_id = excluded.nrai_id,
    aadhaar_number = excluded.aadhaar_number,
    address = excluded.address,
    city = excluded.city,
    district = excluded.district,
    competition_district = excluded.competition_district,
    state = excluded.state,
    pincode = excluded.pincode,
    club = excluded.club,
    assoc_name = excluded.assoc_name,
    coach_name = excluded.coach_name,
    selected_events = excluded.selected_events,
    opted_category_count = excluded.opted_category_count,
    disciplines = excluded.disciplines,
    discipline_desc = excluded.discipline_desc,
    amount = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then excluded.amount
      when public.registrations.payment_status = 'verified' then public.registrations.amount
      else excluded.amount
    end,
    fee_tier = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then excluded.fee_tier
      when public.registrations.payment_status = 'verified' then public.registrations.fee_tier
      else excluded.fee_tier
    end,
    per_event_fee = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then excluded.per_event_fee
      when public.registrations.payment_status = 'verified' then public.registrations.per_event_fee
      else excluded.per_event_fee
    end,
    is_issf_qualified = excluded.is_issf_qualified,
    lunch_required = excluded.lunch_required,
    lunch_count = excluded.lunch_count,
    utr = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then coalesce(nullif(excluded.utr, ''), public.registrations.utr)
      when public.registrations.payment_status = 'verified' then public.registrations.utr
      else coalesce(nullif(excluded.utr, ''), public.registrations.utr)
    end,
    receipt_no = excluded.receipt_no,
    order_ref = excluded.order_ref,
    payment_mode = excluded.payment_mode,
    payment_timestamp = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then coalesce(nullif(excluded.payment_timestamp, ''), public.registrations.payment_timestamp)
      when public.registrations.payment_status = 'verified' then public.registrations.payment_timestamp
      else coalesce(nullif(excluded.payment_timestamp, ''), public.registrations.payment_timestamp)
    end,
    payment_status = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then 'pending_verification'
      when public.registrations.payment_status = 'verified' then 'verified'
      when nullif(excluded.payment_proof_path, '') is not null then 'pending_verification'
      else public.registrations.payment_status
    end,
    payment_proof_path = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then excluded.payment_proof_path
      when public.registrations.payment_status = 'verified' then public.registrations.payment_proof_path
      else coalesce(nullif(excluded.payment_proof_path, ''), public.registrations.payment_proof_path)
    end,
    payment_proof_name = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then coalesce(nullif(excluded.payment_proof_name, ''), public.registrations.payment_proof_name)
      when public.registrations.payment_status = 'verified' then public.registrations.payment_proof_name
      else coalesce(nullif(excluded.payment_proof_name, ''), public.registrations.payment_proof_name)
    end,
    payment_proof_size = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then coalesce(nullif(excluded.payment_proof_size, ''), public.registrations.payment_proof_size)
      when public.registrations.payment_status = 'verified' then public.registrations.payment_proof_size
      else coalesce(nullif(excluded.payment_proof_size, ''), public.registrations.payment_proof_size)
    end,
    payment_proof_mime = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then coalesce(nullif(excluded.payment_proof_mime, ''), public.registrations.payment_proof_mime)
      when public.registrations.payment_status = 'verified' then public.registrations.payment_proof_mime
      else coalesce(nullif(excluded.payment_proof_mime, ''), public.registrations.payment_proof_mime)
    end,
    payment_proof_uploaded_at = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then coalesce(nullif(excluded.payment_proof_uploaded_at, ''), public.registrations.payment_proof_uploaded_at)
      when public.registrations.payment_status = 'verified' then public.registrations.payment_proof_uploaded_at
      else coalesce(nullif(excluded.payment_proof_uploaded_at, ''), public.registrations.payment_proof_uploaded_at)
    end,
    payment_verified_at = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then ''
      else public.registrations.payment_verified_at
    end,
    payment_verified_by = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then ''
      else public.registrations.payment_verified_by
    end,
    payment_rejection_reason = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then ''
      when public.registrations.payment_status = 'verified' then ''
      when nullif(excluded.payment_proof_path, '') is not null then ''
      else public.registrations.payment_rejection_reason
    end,
    status = case
      when nullif(excluded.payment_proof_path, '') is not null and excluded.payment_proof_path is distinct from public.registrations.payment_proof_path then 'pending'
      else public.registrations.status
    end,
    relay_window = coalesce(nullif(excluded.relay_window, ''), public.registrations.relay_window),
    registration_completed = excluded.registration_completed,
    photo_name = coalesce(nullif(excluded.photo_name, ''), public.registrations.photo_name),
    photo_size = coalesce(nullif(excluded.photo_size, ''), public.registrations.photo_size),
    aadhar_name = coalesce(nullif(excluded.aadhar_name, ''), public.registrations.aadhar_name),
    aadhar_size = coalesce(nullif(excluded.aadhar_size, ''), public.registrations.aadhar_size),
    optional_cert_name = coalesce(nullif(excluded.optional_cert_name, ''), public.registrations.optional_cert_name),
    optional_cert_size = coalesce(nullif(excluded.optional_cert_size, ''), public.registrations.optional_cert_size),
    updated_at = now()
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.get_participant_status_by_aadhaar(p_aadhaar text)
returns setof public.registrations
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_clean text := left(regexp_replace(coalesce(p_aadhaar, ''), '\D', '', 'g'), 12);
begin
  if length(v_clean) <> 12 then
    return;
  end if;
  return query
    select * from public.registrations
    where aadhaar_number = v_clean
    order by registration_order asc, id asc;
end;
$$;

drop function if exists public.get_payment_status_by_uid(text);
create or replace function public.get_payment_status_by_uid(p_uid text)
returns table(
  uid text,
  payment_status text,
  payment_mode text,
  fee_tier text,
  per_event_fee numeric,
  amount numeric,
  payu_txnid text,
  payu_mihpayid text,
  payu_status text,
  utr text,
  payment_timestamp text,
  payment_verified_at text,
  payment_verified_by text,
  payment_rejection_reason text,
  status text,
  registration_completed boolean,
  lunch_required boolean,
  lunch_count integer,
  is_issf_qualified boolean,
  disciplines text,
  opted_category_count integer,
  receipt_no text,
  order_ref text
)
language sql
security definer
set search_path = public, extensions
as $$
  select
    r.uid,
    r.payment_status,
    r.payment_mode,
    r.fee_tier,
    r.per_event_fee,
    r.amount,
    r.payu_txnid,
    r.payu_mihpayid,
    r.payu_status,
    r.utr,
    r.payment_timestamp,
    r.payment_verified_at,
    r.payment_verified_by,
    r.payment_rejection_reason,
    r.status,
    r.registration_completed,
    r.lunch_required,
    r.lunch_count,
    r.is_issf_qualified,
    r.disciplines,
    r.opted_category_count,
    r.receipt_no,
    r.order_ref
  from public.registrations r
  where upper(r.uid) = upper(trim(coalesce(p_uid, '')))
  limit 1;
$$;

create or replace function public.get_taken_uids()
returns table(uid text)
language sql
security definer
set search_path = public, extensions
as $$
  select uid from public.registrations;
$$;

create or replace function public.verify_admin_credentials(p_admin_id text, p_password text)
returns table(admin_id text, full_name text)
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  return query
    select a.admin_id, a.full_name
    from public.admin_users a
    where lower(a.admin_id) = lower(trim(coalesce(p_admin_id, '')))
      and a.is_active = true
      and a.password_hash = extensions.crypt(coalesce(p_password, ''), a.password_hash)
    limit 1;
end;
$$;

create or replace function public.admin_list_registrations(p_admin_id text, p_password text)
returns setof public.registrations
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;
  return query
    select * from public.registrations
    order by registration_order asc, id asc;
end;
$$;

create or replace function public.admin_update_registration(p_admin_id text, p_password text, p_uid text, p_patch jsonb)
returns public.registrations
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.registrations;
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;

  if (p_patch ? 'disciplines') or (p_patch ? 'selected_events') then
    perform public.validate_sight_selection(
      coalesce(p_patch->'selected_events', '[]'::jsonb),
      coalesce(p_patch->>'disciplines', '')
    );
  end if;

  update public.registrations set
    name = coalesce(nullif(upper(trim(p_patch->>'name')), ''), name),
    gender = coalesce(nullif(p_patch->>'gender', ''), gender),
    phone = coalesce(nullif(p_patch->>'phone', ''), phone),
    whatsapp = case when p_patch ? 'whatsapp' then coalesce(p_patch->>'whatsapp', '') else whatsapp end,
    same_phone = case when p_patch ? 'same_phone' then coalesce((p_patch->>'same_phone')::boolean, true) else same_phone end,
    email = case when p_patch ? 'email' then coalesce(p_patch->>'email', '') else email end,
    dob = coalesce(nullif(p_patch->>'dob', ''), dob),
    dob_iso = coalesce(nullif(p_patch->>'dob_iso', '')::date, dob_iso),
    age_years = coalesce(nullif(p_patch->>'age_years', '')::integer, age_years),
    aadhaar_number = case when p_patch ? 'aadhaar_number' then coalesce(nullif(regexp_replace(coalesce(p_patch->>'aadhaar_number', ''), '\D', '', 'g'), ''), aadhaar_number) else aadhaar_number end,
    is_issf_qualified = case when p_patch ? 'is_issf_qualified' then coalesce((p_patch->>'is_issf_qualified')::boolean, false) else is_issf_qualified end,
    mother_name = case when p_patch ? 'mother_name' then upper(coalesce(p_patch->>'mother_name', '')) else mother_name end,
    father_name = case when p_patch ? 'father_name' then upper(coalesce(p_patch->>'father_name', '')) else father_name end,
    marital_status = case when p_patch ? 'marital_status' then coalesce(p_patch->>'marital_status', '') else marital_status end,
    spouse_name = case when p_patch ? 'spouse_name' then upper(coalesce(p_patch->>'spouse_name', '')) else spouse_name end,
    nationality = case when p_patch ? 'nationality' then coalesce(nullif(upper(trim(p_patch->>'nationality')), ''), nationality) else nationality end,
    place_of_birth = case when p_patch ? 'place_of_birth' then upper(coalesce(p_patch->>'place_of_birth', '')) else place_of_birth end,
    nrai_id = case when p_patch ? 'nrai_id' then coalesce(p_patch->>'nrai_id', '') else nrai_id end,
    category = coalesce(nullif(p_patch->>'category', ''), category),
    category_slug = coalesce(nullif(p_patch->>'category_slug', ''), category_slug),
    category_full = coalesce(nullif(p_patch->>'category_full', ''), category_full),
    club = coalesce(nullif(p_patch->>'club', ''), club),
    assoc_name = case when p_patch ? 'assoc_name' then coalesce(p_patch->>'assoc_name', '') else assoc_name end,
    coach_name = case when p_patch ? 'coach_name' then coalesce(p_patch->>'coach_name', '') else coach_name end,
    state = case when p_patch ? 'state' then coalesce(nullif(p_patch->>'state', ''), state) else state end,
    district = coalesce(p_patch->>'district', district),
    city = case when p_patch ? 'city' then coalesce(p_patch->>'city', '') else city end,
    pincode = case when p_patch ? 'pincode' then coalesce(p_patch->>'pincode', '') else pincode end,
    competition_district = coalesce(nullif(p_patch->>'competition_district', ''), competition_district),
    selected_events = coalesce(p_patch->'selected_events', selected_events),
    opted_category_count = coalesce((p_patch->>'opted_category_count')::integer, opted_category_count),
    disciplines = coalesce(p_patch->>'disciplines', disciplines),
    amount = coalesce((p_patch->>'amount')::numeric, amount),
    fee_tier = coalesce(p_patch->>'fee_tier', fee_tier),
    per_event_fee = coalesce((p_patch->>'per_event_fee')::numeric, per_event_fee),
    lunch_required = coalesce((p_patch->>'lunch_required')::boolean, lunch_required),
    lunch_count = case
      when coalesce((p_patch->>'lunch_required')::boolean, lunch_required) = false then 0
      when (p_patch ? 'lunch_count') then greatest(coalesce(nullif(trim(p_patch->>'lunch_count'), '')::integer, 1), 1)
      else greatest(lunch_count, 1)
    end,
    utr = coalesce(p_patch->>'utr', utr),
    status = coalesce(p_patch->>'status', status),
    payment_status = coalesce(p_patch->>'payment_status', payment_status),
    payment_verified_at = coalesce(p_patch->>'payment_verified_at', payment_verified_at),
    payment_verified_by = coalesce(p_patch->>'payment_verified_by', payment_verified_by),
    payment_rejection_reason = coalesce(p_patch->>'payment_rejection_reason', payment_rejection_reason),
    bay = coalesce(p_patch->>'bay', bay),
    relay_window = coalesce(p_patch->>'relay_window', relay_window),
    address = coalesce(p_patch->>'address', address),
    photo_name = case when p_patch ? 'photo_name' then coalesce(nullif(p_patch->>'photo_name', ''), photo_name) else photo_name end,
    photo_size = case when p_patch ? 'photo_size' then coalesce(nullif(p_patch->>'photo_size', ''), photo_size) else photo_size end,
    photo_status = coalesce(p_patch->>'photo_status', photo_status),
    aadhar_name = case when p_patch ? 'aadhar_name' then coalesce(nullif(p_patch->>'aadhar_name', ''), aadhar_name) else aadhar_name end,
    aadhar_size = case when p_patch ? 'aadhar_size' then coalesce(nullif(p_patch->>'aadhar_size', ''), aadhar_size) else aadhar_size end,
    aadhar_status = coalesce(p_patch->>'aadhar_status', aadhar_status),
    optional_cert_name = case when p_patch ? 'optional_cert_name' then coalesce(p_patch->>'optional_cert_name', '') else optional_cert_name end,
    optional_cert_size = case when p_patch ? 'optional_cert_size' then coalesce(p_patch->>'optional_cert_size', '') else optional_cert_size end,
    optional_cert_status = coalesce(p_patch->>'optional_cert_status', optional_cert_status),
    updated_at = now()
  where upper(uid) = upper(trim(p_uid))
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.admin_update_credentials(
  p_current_admin_id text,
  p_old_password text,
  p_new_admin_id text,
  p_new_password text
)
returns table(admin_id text, full_name text)
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_cur_id text := trim(coalesce(p_current_admin_id, ''));
  v_new_id text := trim(coalesce(p_new_admin_id, ''));
  v_new_pass text := coalesce(p_new_password, '');
  v_matched public.admin_users;
begin
  select * into v_matched
  from public.admin_users a
  where lower(a.admin_id) = lower(v_cur_id)
    and a.is_active = true
    and a.password_hash = extensions.crypt(coalesce(p_old_password, ''), a.password_hash)
  limit 1;

  if not found then
    raise exception 'Current password is incorrect.';
  end if;

  if v_new_id = '' then
    v_new_id := v_matched.admin_id;
  end if;

  if length(v_new_id) < 3 then
    raise exception 'New Admin Username must be at least 3 characters.';
  end if;

  if v_new_pass <> '' and length(v_new_pass) < 6 then
    raise exception 'New password must be at least 6 characters.';
  end if;

  if lower(v_new_id) <> lower(v_matched.admin_id) and exists (
    select 1 from public.admin_users other
    where lower(other.admin_id) = lower(v_new_id)
      and other.id <> v_matched.id
  ) then
    raise exception 'Admin Username "%" is already in use.', v_new_id;
  end if;

  update public.admin_users
  set
    admin_id = v_new_id,
    password_hash = case
      when v_new_pass <> '' then extensions.crypt(v_new_pass, extensions.gen_salt('bf'))
      else password_hash
    end
  where id = v_matched.id
  returning public.admin_users.admin_id, public.admin_users.full_name into v_matched.admin_id, v_matched.full_name;

  return query select v_matched.admin_id, v_matched.full_name;
end;
$$;

create or replace function public.admin_delete_registration(p_admin_id text, p_password text, p_uid text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_regs jsonb := '[]'::jsonb;
  v_ress jsonb := '[]'::jsonb;
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;

  select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb) into v_regs
  from public.registrations r
  where upper(r.uid) = upper(trim(p_uid));

  select coalesce(jsonb_agg(to_jsonb(re)), '[]'::jsonb) into v_ress
  from public.result_entries re
  where upper(trim(re.uid)) = upper(trim(p_uid));

  if jsonb_array_length(v_regs) > 0 or jsonb_array_length(v_ress) > 0 then
    begin
      insert into public.admin_deleted_snapshots (
        snapshot_kind, registrations_json, results_json, deleted_by
      ) values (
        'single', v_regs, v_ress, coalesce(p_admin_id, '')
      );
    exception when others then null;
    end;
  end if;

  delete from public.result_entries where upper(trim(uid)) = upper(trim(p_uid));
  delete from public.registrations where upper(uid) = upper(trim(p_uid));
  return true;
end;
$$;

create or replace function public.admin_delete_all_registrations(p_admin_id text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_deleted_reg integer := 0;
  v_deleted_res integer := 0;
  v_regs jsonb := '[]'::jsonb;
  v_ress jsonb := '[]'::jsonb;
  v_rel boolean := false;
  v_rel_at text := '';
  v_snap_id bigint := null;
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;

  select coalesce(jsonb_agg(to_jsonb(r) order by r.registration_order asc, r.id asc), '[]'::jsonb)
  into v_regs
  from public.registrations r;

  select coalesce(jsonb_agg(to_jsonb(re) order by re.category_code, re.position), '[]'::jsonb)
  into v_ress
  from public.result_entries re;

  select coalesce(rs.released, false), coalesce(rs.released_at, '')
  into v_rel, v_rel_at
  from public.results_settings rs
  where rs.id = 1;

  if jsonb_array_length(v_regs) > 0 or jsonb_array_length(v_ress) > 0 then
    begin
      insert into public.admin_deleted_snapshots (
        snapshot_kind, registrations_json, results_json, results_released, results_released_at, deleted_by
      ) values (
        'delete_all', v_regs, v_ress, coalesce(v_rel, false), coalesce(v_rel_at, ''), coalesce(p_admin_id, '')
      )
      returning id into v_snap_id;
    exception when others then null;
    end;
  end if;

  delete from public.result_entries where true;
  get diagnostics v_deleted_res = row_count;
  delete from public.registrations where true;
  get diagnostics v_deleted_reg = row_count;
  return jsonb_build_object(
    'ok', true,
    'deleted_registrations', v_deleted_reg,
    'deleted_results', v_deleted_res,
    'snapshot_id', v_snap_id
  );
end;
$$;

create or replace function public.admin_delete_registrations_by_gender(p_admin_id text, p_password text, p_gender text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_gender_raw text := lower(trim(coalesce(p_gender, '')));
  v_gender text := case when v_gender_raw in ('male', 'men', 'm') then 'Male' when v_gender_raw in ('female', 'women', 'f') then 'Female' else '' end;
  v_deleted_reg integer := 0;
  v_deleted_res integer := 0;
  v_regs jsonb := '[]'::jsonb;
  v_ress jsonb := '[]'::jsonb;
  v_uids jsonb := '[]'::jsonb;
  v_snap_id bigint := null;
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;
  if v_gender = '' then
    raise exception 'Gender must be Male or Female.';
  end if;

  select
    coalesce(jsonb_agg(to_jsonb(r) order by r.registration_order asc, r.id asc), '[]'::jsonb),
    coalesce(jsonb_agg(upper(trim(r.uid))), '[]'::jsonb)
  into v_regs, v_uids
  from public.registrations r
  where lower(trim(coalesce(r.gender, ''))) = lower(v_gender);

  select coalesce(jsonb_agg(to_jsonb(re) order by re.category_code, re.position), '[]'::jsonb)
  into v_ress
  from public.result_entries re
  where upper(trim(re.uid)) in (
    select upper(trim(r.uid)) from public.registrations r
    where lower(trim(coalesce(r.gender, ''))) = lower(v_gender)
  );

  if jsonb_array_length(v_regs) > 0 or jsonb_array_length(v_ress) > 0 then
    begin
      insert into public.admin_deleted_snapshots (
        snapshot_kind, registrations_json, results_json, deleted_by
      ) values (
        'gender_delete_' || lower(v_gender), v_regs, v_ress, coalesce(p_admin_id, '')
      )
      returning id into v_snap_id;
    exception when others then null;
    end;
  end if;

  delete from public.result_entries re
  where upper(trim(re.uid)) in (
    select upper(trim(r.uid)) from public.registrations r
    where lower(trim(coalesce(r.gender, ''))) = lower(v_gender)
  );
  get diagnostics v_deleted_res = row_count;

  delete from public.registrations r
  where lower(trim(coalesce(r.gender, ''))) = lower(v_gender);
  get diagnostics v_deleted_reg = row_count;

  return jsonb_build_object(
    'ok', true,
    'gender', v_gender,
    'deleted_registrations', v_deleted_reg,
    'deleted_results', v_deleted_res,
    'deleted_uids', v_uids,
    'snapshot_id', v_snap_id
  );
end;
$$;

create or replace function public.admin_get_latest_deleted_snapshot(p_admin_id text, p_password text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_snap public.admin_deleted_snapshots;
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;

  select * into v_snap
  from public.admin_deleted_snapshots
  order by id desc
  limit 1;

  if not found then
    return jsonb_build_object('ok', true, 'has_snapshot', false, 'registrations_count', 0, 'results_count', 0);
  end if;

  return jsonb_build_object(
    'ok', true,
    'has_snapshot', true,
    'snapshot_id', v_snap.id,
    'snapshot_kind', v_snap.snapshot_kind,
    'registrations_count', jsonb_array_length(coalesce(v_snap.registrations_json, '[]'::jsonb)),
    'results_count', jsonb_array_length(coalesce(v_snap.results_json, '[]'::jsonb)),
    'deleted_by', v_snap.deleted_by,
    'created_at', v_snap.created_at
  );
end;
$$;

create or replace function public.admin_restore_deleted_snapshot(p_admin_id text, p_password text, p_snapshot_id bigint default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_snap public.admin_deleted_snapshots;
  v_restored_reg integer := 0;
  v_restored_res integer := 0;
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;

  if p_snapshot_id is not null then
    select * into v_snap from public.admin_deleted_snapshots where id = p_snapshot_id limit 1;
  else
    select * into v_snap from public.admin_deleted_snapshots order by id desc limit 1;
  end if;

  if not found then
    raise exception 'No deleted backup snapshot found to restore.';
  end if;

  if jsonb_array_length(coalesce(v_snap.registrations_json, '[]'::jsonb)) > 0 then
    insert into public.registrations (
      uid, registration_order, name, gender, dob, dob_iso, age_years,
      category, category_slug, category_full, email, phone, whatsapp, same_phone,
      father_name, mother_name, marital_status, spouse_name, nationality, place_of_birth,
      nrai_id, aadhaar_number, address, city, district, competition_district, state, pincode,
      club, assoc_name, coach_name, selected_events, opted_category_count, disciplines, discipline_desc,
      amount, fee_tier, per_event_fee, is_issf_qualified, lunch_required, lunch_count,
      payu_txnid, payu_mihpayid, payu_status, payu_verified_amount, utr, razorpay_payment_id,
      receipt_no, order_ref, payment_mode, payment_timestamp, payment_status,
      payment_proof_path, payment_proof_name, payment_proof_size, payment_proof_mime,
      payment_proof_uploaded_at, payment_verified_at, payment_verified_by, payment_rejection_reason,
      registration_completed, status, bay, relay_window,
      photo_name, photo_size, photo_status, aadhar_name, aadhar_size, aadhar_status,
      optional_cert_name, optional_cert_size, optional_cert_status, created_at, updated_at
    )
    select
      uid, registration_order, name, gender, dob, dob_iso, age_years,
      category, category_slug, category_full, email, phone, whatsapp, same_phone,
      father_name, mother_name, marital_status, spouse_name, nationality, place_of_birth,
      nrai_id, aadhaar_number, address, city, district, competition_district, state, pincode,
      club, assoc_name, coach_name, selected_events, opted_category_count, disciplines, discipline_desc,
      amount, fee_tier, per_event_fee, is_issf_qualified, lunch_required, lunch_count,
      payu_txnid, payu_mihpayid, payu_status, payu_verified_amount, utr, razorpay_payment_id,
      receipt_no, order_ref, payment_mode, payment_timestamp, payment_status,
      payment_proof_path, payment_proof_name, payment_proof_size, payment_proof_mime,
      payment_proof_uploaded_at, payment_verified_at, payment_verified_by, payment_rejection_reason,
      registration_completed, status, bay, relay_window,
      photo_name, photo_size, photo_status, aadhar_name, aadhar_size, aadhar_status,
      optional_cert_name, optional_cert_size, optional_cert_status, created_at, updated_at
    from jsonb_populate_recordset(null::public.registrations, v_snap.registrations_json)
    on conflict (uid) do nothing;
    get diagnostics v_restored_reg = row_count;
  end if;

  if jsonb_array_length(coalesce(v_snap.results_json, '[]'::jsonb)) > 0 then
    insert into public.result_entries (
      id, category_code, category_label, weapon_label, uid, name, club, position, points, score, updated_at, created_at
    )
    select
      id, category_code, category_label, weapon_label, uid, name, club, position, points, score, updated_at, created_at
    from jsonb_populate_recordset(null::public.result_entries, v_snap.results_json)
    on conflict (id) do nothing;
    get diagnostics v_restored_res = row_count;
  end if;

  if v_snap.snapshot_kind = 'delete_all' then
    update public.results_settings
    set released = coalesce(v_snap.results_released, false),
        released_at = coalesce(v_snap.results_released_at, ''),
        updated_at = now()
    where id = 1;
  end if;

  delete from public.admin_deleted_snapshots where id = v_snap.id;

  return jsonb_build_object(
    'ok', true,
    'snapshot_id', v_snap.id,
    'restored_registrations', v_restored_reg,
    'restored_results', v_restored_res
  );
end;
$$;

create or replace function public.admin_restore_uid_from_snapshot(p_admin_id text, p_password text, p_uid text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_target_uid text := upper(trim(coalesce(p_uid, '')));
  v_snap public.admin_deleted_snapshots;
  v_rec jsonb := null;
  v_restored integer := 0;
  v_next_order integer := 1;
  v_now_ist text := '';
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;
  if v_target_uid = '' then
    raise exception 'UID is required';
  end if;

  for v_snap in
    select * from public.admin_deleted_snapshots order by id desc limit 50
  loop
    select elem into v_rec
    from jsonb_array_elements(coalesce(v_snap.registrations_json, '[]'::jsonb)) elem
    where upper(trim(coalesce(elem->>'uid', ''))) = v_target_uid
    limit 1;
    exit when v_rec is not null;
  end loop;

  if v_rec is null then
    return jsonb_build_object('ok', true, 'found', false, 'restored_registrations', 0);
  end if;

  select coalesce(max(r2.registration_order), 0) + 1 into v_next_order from public.registrations r2;
  v_now_ist := to_char(now() at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH12:MI am') || ' IST';

  insert into public.registrations (
    uid, registration_order, name, gender, dob, dob_iso, age_years,
    category, category_slug, category_full, email, phone, whatsapp, same_phone,
    father_name, mother_name, marital_status, spouse_name, nationality, place_of_birth,
    nrai_id, aadhaar_number, address, city, district, competition_district, state, pincode,
    club, assoc_name, coach_name, selected_events, opted_category_count, disciplines, discipline_desc,
    amount, fee_tier, per_event_fee, is_issf_qualified, lunch_required, lunch_count,
    payu_txnid, payu_mihpayid, payu_status, payu_verified_amount, utr, razorpay_payment_id,
    receipt_no, order_ref, payment_mode, payment_timestamp, payment_status,
    payment_proof_path, payment_proof_name, payment_proof_size, payment_proof_mime,
    payment_proof_uploaded_at, payment_verified_at, payment_verified_by, payment_rejection_reason,
    registration_completed, status, bay, relay_window,
    photo_name, photo_size, photo_status, aadhar_name, aadhar_size, aadhar_status,
    optional_cert_name, optional_cert_size, optional_cert_status, created_at, updated_at
  )
  select
    uid, v_next_order, name, gender, dob, dob_iso, age_years,
    category, category_slug, category_full, email, phone, whatsapp, same_phone,
    father_name, mother_name, marital_status, spouse_name, nationality, place_of_birth,
    nrai_id, aadhaar_number, address, city, district, competition_district, state, pincode,
    club, assoc_name, coach_name, selected_events, opted_category_count, disciplines, discipline_desc,
    amount, fee_tier, per_event_fee, is_issf_qualified, lunch_required, lunch_count,
    payu_txnid, payu_mihpayid, payu_status, payu_verified_amount, utr, razorpay_payment_id,
    receipt_no, order_ref, payment_mode, coalesce(nullif(payment_timestamp, ''), v_now_ist), payment_status,
    payment_proof_path, payment_proof_name, payment_proof_size, payment_proof_mime,
    v_now_ist, payment_verified_at, payment_verified_by, payment_rejection_reason,
    registration_completed, status, bay, relay_window,
    photo_name, photo_size, photo_status, aadhar_name, aadhar_size, aadhar_status,
    optional_cert_name, optional_cert_size, optional_cert_status, now(), now()
  from jsonb_populate_recordset(null::public.registrations, jsonb_build_array(v_rec))
  on conflict (uid) do nothing;
  get diagnostics v_restored = row_count;

  return jsonb_build_object('ok', true, 'found', true, 'uid', v_target_uid, 'restored_registrations', v_restored, 'snapshot_id', v_snap.id);
end;
$$;

create or replace function public.admin_list_results(p_admin_id text, p_password text)
returns table(released boolean, released_at text, entries jsonb)
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;
  return query
    select
      rs.released,
      rs.released_at,
      coalesce((select jsonb_agg(to_jsonb(re) order by re.category_code, re.position) from public.result_entries re), '[]'::jsonb)
    from public.results_settings rs
    where rs.id = 1;
end;
$$;

create or replace function public.admin_save_result(p_admin_id text, p_password text, p_entry jsonb)
returns public.result_entries
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.result_entries;
  v_id text := coalesce(nullif(p_entry->>'id', ''), 'res-' || extract(epoch from now())::bigint::text);
  v_cat text := upper(trim(coalesce(p_entry->>'category_code', '')));
  v_uid text := upper(trim(coalesce(p_entry->>'uid', '')));
  v_pos integer := coalesce((p_entry->>'position')::integer, 0);
  v_pts numeric(10, 2);
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;

  if v_pos not in (1, 2, 3) then
    raise exception 'Only 1st Prize, 2nd Prize, or 3rd Prize are permitted.';
  end if;

  v_pts := case v_pos
    when 1 then 10
    when 2 then 7
    else 4
  end;

  if exists (
    select 1 from public.result_entries re
    where upper(trim(re.category_code)) = v_cat
      and upper(trim(re.uid)) = v_uid
      and re.id <> v_id
  ) then
    raise exception 'Duplicate prize assignment: this participant already has a prize in this event.';
  end if;

  insert into public.result_entries (
    id, category_code, category_label, weapon_label, uid, name, club, position, points, score, updated_at
  )
  values (
    v_id,
    coalesce(p_entry->>'category_code', ''),
    coalesce(p_entry->>'category_label', ''),
    coalesce(p_entry->>'weapon_label', ''),
    v_uid,
    upper(trim(coalesce(p_entry->>'name', ''))),
    coalesce(p_entry->>'club', ''),
    v_pos,
    v_pts,
    coalesce(p_entry->>'score', ''),
    coalesce(p_entry->>'updated_at', '')
  )
  on conflict (id) do update set
    category_code = excluded.category_code,
    category_label = excluded.category_label,
    weapon_label = excluded.weapon_label,
    uid = excluded.uid,
    name = excluded.name,
    club = excluded.club,
    position = excluded.position,
    points = excluded.points,
    score = excluded.score,
    updated_at = excluded.updated_at
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.admin_delete_result(p_admin_id text, p_password text, p_entry_id text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;
  delete from public.result_entries where id = p_entry_id;
  return true;
end;
$$;

create or replace function public.admin_set_results_released(p_admin_id text, p_password text, p_released boolean, p_released_at text)
returns public.results_settings
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_row public.results_settings;
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;
  update public.results_settings
  set released = p_released,
      released_at = coalesce(p_released_at, ''),
      updated_at = now()
  where id = 1
  returning * into v_row;
  return v_row;
end;
$$;

create or replace function public.admin_set_registration_mode(p_admin_id text, p_password text, p_mode text)
returns public.results_settings
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_mode text := lower(trim(coalesce(p_mode, 'auto')));
  v_row public.results_settings;
begin
  if not exists (select 1 from public.verify_admin_credentials(p_admin_id, p_password)) then
    raise exception 'Unauthorized: Invalid Admin ID or Password';
  end if;
  if v_mode not in ('auto', 'open', 'locked') then
    raise exception 'Invalid registration mode. Must be auto, open, or locked.';
  end if;
  insert into public.results_settings (id, released, released_at, registration_mode, updated_at)
  values (1, false, '', v_mode, now())
  on conflict (id) do update set
    registration_mode = excluded.registration_mode,
    updated_at = now()
  returning * into v_row;
  return v_row;
end;
$$;

grant execute on function public.upsert_registration(jsonb) to anon, authenticated;
grant execute on function public.get_participant_status_by_aadhaar(text) to anon, authenticated;
grant execute on function public.get_payment_status_by_uid(text) to anon, authenticated;
grant execute on function public.get_taken_uids() to anon, authenticated;
grant execute on function public.verify_admin_credentials(text, text) to anon, authenticated;
grant execute on function public.admin_list_registrations(text, text) to anon, authenticated;
grant execute on function public.admin_update_registration(text, text, text, jsonb) to anon, authenticated;
grant execute on function public.admin_delete_registration(text, text, text) to anon, authenticated;
grant execute on function public.admin_delete_all_registrations(text, text) to anon, authenticated;
grant execute on function public.admin_delete_registrations_by_gender(text, text, text) to anon, authenticated;
grant execute on function public.admin_update_credentials(text, text, text, text) to anon, authenticated;
grant execute on function public.admin_get_latest_deleted_snapshot(text, text) to anon, authenticated;
grant execute on function public.admin_restore_deleted_snapshot(text, text, bigint) to anon, authenticated;
grant execute on function public.admin_restore_uid_from_snapshot(text, text, text) to anon, authenticated;
grant execute on function public.admin_list_results(text, text) to anon, authenticated;
grant execute on function public.admin_save_result(text, text, jsonb) to anon, authenticated;
grant execute on function public.admin_delete_result(text, text, text) to anon, authenticated;
grant execute on function public.admin_set_results_released(text, text, boolean, text) to anon, authenticated;
grant execute on function public.admin_set_registration_mode(text, text, text) to anon, authenticated;
