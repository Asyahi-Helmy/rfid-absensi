-- ============================================================
-- Sistem Absensi RFID - Skema Supabase PostgreSQL
-- Jalankan seluruh isi file ini di Supabase > SQL Editor
-- ============================================================
create extension if not exists pgcrypto;

-- ---------- Tabel ----------
create table if not exists members (
  id              uuid primary key default gen_random_uuid(),
  identity_number varchar(30)  not null unique,
  full_name       varchar(100) not null,
  class_name      varchar(50),
  email           varchar(100),
  phone           varchar(20),
  is_active       boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint members_identity_not_blank check (length(trim(identity_number)) > 0),
  constraint members_name_not_blank     check (length(trim(full_name)) > 0)
);

create table if not exists rfid_cards (
  id             uuid primary key default gen_random_uuid(),
  member_id      uuid not null references members(id) on delete restrict,
  card_uid       varchar(32) not null unique,           -- 1 kartu hanya untuk 1 anggota
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  deactivated_at timestamptz,
  constraint card_uid_format check (card_uid ~ '^[0-9A-F]{4,32}$')
);
-- 1 anggota hanya boleh punya 1 kartu AKTIF (kartu nonaktif boleh banyak)
create unique index if not exists one_active_card_per_member
  on rfid_cards(member_id) where is_active;

create table if not exists attendance (
  id              uuid primary key default gen_random_uuid(),
  member_id       uuid not null references members(id) on delete restrict,
  card_id         uuid references rfid_cards(id) on delete restrict,
  attendance_date date not null default ((now() at time zone 'Asia/Jakarta')::date),
  check_in_at     timestamptz not null default now(),
  check_out_at    timestamptz,
  created_at      timestamptz not null default now(),
  constraint one_attendance_per_day unique (member_id, attendance_date),
  constraint checkout_after_checkin check (check_out_at is null or check_out_at > check_in_at)
);
create index if not exists attendance_date_idx on attendance(attendance_date desc);

-- Log semua tap (berhasil maupun ditolak) -> dasar cooldown & audit
create table if not exists tap_logs (
  id         bigint generated always as identity primary key,
  card_uid   varchar(32) not null,
  member_id  uuid references members(id) on delete restrict,
  result     text not null check (result in (
               'check_in','check_out','rejected_unregistered','rejected_inactive_card',
               'rejected_inactive_member','rejected_complete','rejected_cooldown')),
  message    text,
  device_id  varchar(50),
  created_at timestamptz not null default now()
);
create index if not exists tap_logs_uid_time_idx on tap_logs(card_uid, created_at desc);
create index if not exists tap_logs_time_idx on tap_logs(created_at desc);

-- ---------- updated_at otomatis ----------
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

drop trigger if exists trg_members_updated on members;
create trigger trg_members_updated before update on members
  for each row execute function set_updated_at();

create or replace function set_card_updated() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  if old.is_active and not new.is_active then new.deactivated_at = now(); end if;
  if new.is_active then new.deactivated_at = null; end if;
  return new;
end $$;
drop trigger if exists trg_cards_updated on rfid_cards;
create trigger trg_cards_updated before update on rfid_cards
  for each row execute function set_card_updated();

-- ---------- Logika tap (atomik, validasi di level database) ----------
create or replace function log_tap(p_uid text, p_member uuid, p_result text, p_msg text, p_device text)
returns void language sql as $$
  insert into tap_logs(card_uid, member_id, result, message, device_id)
  values (p_uid, p_member, p_result, p_msg, p_device);
$$;

create or replace function process_tap(
  p_uid text, p_device_id text default null, p_cooldown_seconds int default 30
) returns jsonb language plpgsql as $$
declare
  v_uid    text := upper(trim(coalesce(p_uid, '')));
  v_card   rfid_cards;
  v_member members;
  v_att    attendance;
  v_today  date := (now() at time zone 'Asia/Jakarta')::date;
  v_last   timestamptz;
begin
  if v_uid !~ '^[0-9A-F]{4,32}$' then
    return jsonb_build_object('success', false, 'code', 'INVALID_UID', 'message', 'Format UID tidak valid');
  end if;

  -- serialisasi tap pada kartu yang sama (anti race condition / tap ganda bersamaan)
  perform pg_advisory_xact_lock(hashtext(v_uid));

  select * into v_card from rfid_cards where card_uid = v_uid;
  if not found then
    perform log_tap(v_uid, null, 'rejected_unregistered', 'Kartu tidak terdaftar', p_device_id);
    return jsonb_build_object('success', false, 'code', 'UNREGISTERED', 'message', 'Kartu tidak terdaftar');
  end if;

  select * into v_member from members where id = v_card.member_id;

  if not v_card.is_active then
    perform log_tap(v_uid, v_member.id, 'rejected_inactive_card', 'Kartu nonaktif', p_device_id);
    return jsonb_build_object('success', false, 'code', 'CARD_INACTIVE', 'message', 'Kartu sudah dinonaktifkan', 'name', v_member.full_name);
  end if;
  if not v_member.is_active then
    perform log_tap(v_uid, v_member.id, 'rejected_inactive_member', 'Anggota nonaktif', p_device_id);
    return jsonb_build_object('success', false, 'code', 'MEMBER_INACTIVE', 'message', 'Anggota sudah dinonaktifkan', 'name', v_member.full_name);
  end if;

  -- cooldown: tap sukses terakhir pada kartu ini
  select max(created_at) into v_last from tap_logs
   where card_uid = v_uid and result in ('check_in', 'check_out');
  if v_last is not null and v_last > now() - make_interval(secs => p_cooldown_seconds) then
    perform log_tap(v_uid, v_member.id, 'rejected_cooldown', 'Cooldown aktif', p_device_id);
    return jsonb_build_object('success', false, 'code', 'COOLDOWN', 'message', 'Tap terlalu cepat, coba lagi sebentar', 'name', v_member.full_name);
  end if;

  select * into v_att from attendance
   where member_id = v_member.id and attendance_date = v_today for update;

  if not found then
    insert into attendance(member_id, card_id, attendance_date, check_in_at)
    values (v_member.id, v_card.id, v_today, now()) returning * into v_att;
    perform log_tap(v_uid, v_member.id, 'check_in', 'Absen masuk', p_device_id);
    return jsonb_build_object('success', true, 'code', 'CHECK_IN', 'message', 'Absen masuk berhasil',
      'name', v_member.full_name, 'time', v_att.check_in_at);
  elsif v_att.check_out_at is null then
    update attendance set check_out_at = now() where id = v_att.id returning * into v_att;
    perform log_tap(v_uid, v_member.id, 'check_out', 'Absen pulang', p_device_id);
    return jsonb_build_object('success', true, 'code', 'CHECK_OUT', 'message', 'Absen pulang berhasil',
      'name', v_member.full_name, 'time', v_att.check_out_at);
  else
    perform log_tap(v_uid, v_member.id, 'rejected_complete', 'Absensi hari ini sudah lengkap', p_device_id);
    return jsonb_build_object('success', false, 'code', 'ALREADY_COMPLETE', 'message', 'Absen masuk & pulang hari ini sudah tercatat', 'name', v_member.full_name);
  end if;
end $$;

-- ---------- Keamanan ----------
-- Semua akses lewat backend (service role). Blokir akses langsung dari anon/authenticated.
alter table members    enable row level security;
alter table rfid_cards enable row level security;
alter table attendance enable row level security;
alter table tap_logs   enable row level security;
revoke all on function process_tap(text, text, int) from public, anon, authenticated;
revoke all on function log_tap(text, uuid, text, text, text) from public, anon, authenticated;
