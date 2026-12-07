create table if not exists public.consult_booking_events (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.consult_bookings(id) on delete cascade,
  kind text not null,
  title text not null,
  detail text,
  from_value text,
  to_value text,
  actor text,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.consult_booking_events add column if not exists detail text;
alter table public.consult_booking_events add column if not exists from_value text;
alter table public.consult_booking_events add column if not exists to_value text;
alter table public.consult_booking_events add column if not exists actor text;
alter table public.consult_booking_events add column if not exists occurred_at timestamptz not null default now();

create index if not exists consult_booking_events_booking_idx on public.consult_booking_events (booking_id, occurred_at desc);

alter table public.consult_booking_events enable row level security;

alter table public.consult_bookings add column if not exists appointment_status text;
alter table public.consult_bookings add column if not exists implemented_at timestamptz;
alter table public.consult_bookings add column if not exists contract_status text;
alter table public.consult_bookings add column if not exists contract_type text;
alter table public.consult_bookings add column if not exists contract_amount bigint;
alter table public.consult_bookings add column if not exists contracted_at date;
alter table public.consult_bookings add column if not exists contract_note text;
alter table public.consult_bookings add column if not exists event_tags text[] not null default '{}'::text[];
alter table public.consult_bookings add column if not exists last_contacted_at timestamptz;
alter table public.consult_bookings add column if not exists contact_note text;

alter table public.consult_bookings drop constraint if exists consult_bookings_event_tags_check;
alter table public.consult_bookings add constraint consult_bookings_event_tags_check check (event_tags <@ array['説明会','セミナー','交流会']::text[]);

create index if not exists consult_bookings_event_tags_idx on public.consult_bookings using gin (event_tags);
create index if not exists consult_bookings_contract_status_idx on public.consult_bookings (contract_status);
create index if not exists consult_bookings_contracted_at_idx on public.consult_bookings (contracted_at);
create index if not exists consult_bookings_last_contacted_at_idx on public.consult_bookings (last_contacted_at);

alter table public.email_logs alter column registration_id drop not null;
alter table public.email_logs add column if not exists consult_booking_id uuid;
alter table public.email_logs add column if not exists to_email text;
alter table public.email_logs add column if not exists subject text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.email_logs'::regclass and conname = 'email_logs_consult_booking_id_fkey'
  ) then
    alter table public.email_logs
      add constraint email_logs_consult_booking_id_fkey
      foreign key (consult_booking_id) references public.consult_bookings(id) on delete cascade;
  end if;
end $$;

do $$
declare c text;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.email_logs'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) like '%template_type%'
  loop
    execute format('alter table public.email_logs drop constraint %I', c);
  end loop;
end $$;

alter table public.email_logs add constraint email_logs_template_type_check check (
  template_type in (
    'confirmation','reminder','pre_material','survey',
    'consult_schedule','consult_seminar','consult_thanks','consult_materials',
    'consult_reminder_day_before','consult_reminder_same_day','consult_followup_unbooked'
  )
);

create index if not exists email_logs_consult_booking_idx on public.email_logs (consult_booking_id, template_type, sent_at desc);

insert into public.consult_booking_events (booking_id, kind, title, detail, occurred_at, actor)
select b.id, 'application', '申込を受け付けた', nullif(b.source, ''), b.created_at, 'system'
from public.consult_bookings b
where not exists (select 1 from public.consult_booking_events e where e.booking_id = b.id and e.kind = 'application');

insert into public.consult_booking_events (booking_id, kind, title, occurred_at, actor)
select b.id, 'booking_click', '「予約しました」を押した（サイト）', b.booked_at, 'system'
from public.consult_bookings b
where b.booked_at is not null
  and not exists (select 1 from public.consult_booking_events e where e.booking_id = b.id and e.kind = 'booking_click');

do $$
begin
  if to_regclass('public.appointment_bookings') is not null then
    insert into public.consult_booking_events (booking_id, kind, title, detail, occurred_at, actor)
    select b.id,
           'appointment',
           case when a.status = 'cancelled' then 'カレンダーの予約がキャンセルになった' else 'カレンダーに予約が入った' end,
           coalesce(a.match_method, ''),
           a.start_at,
           'system'
    from public.appointment_bookings a
    join public.consult_bookings b on b.id = a.matched_consult_id
    where a.start_at is not null
      and not exists (select 1 from public.consult_booking_events e where e.booking_id = b.id and e.kind = 'appointment');
  end if;
end $$;

insert into public.consult_booking_events (booking_id, kind, title, occurred_at, actor)
select b.id, 'implemented', '相談を実施した', b.implemented_at, 'system'
from public.consult_bookings b
where b.implemented_at is not null
  and not exists (select 1 from public.consult_booking_events e where e.booking_id = b.id and e.kind = 'implemented');

insert into public.consult_booking_events (booking_id, kind, title, detail, occurred_at, actor)
select b.id,
       'contract',
       '成約を記録した',
       concat_ws(' / ', nullif(b.contract_type, ''), case when b.contract_amount is null then null else b.contract_amount::text || '円' end),
       (b.contracted_at + time '12:00') at time zone 'Asia/Tokyo',
       'system'
from public.consult_bookings b
where b.contract_status = '成約'
  and b.contracted_at is not null
  and not exists (select 1 from public.consult_booking_events e where e.booking_id = b.id and e.kind = 'contract');

insert into public.consult_booking_events (booking_id, kind, title, occurred_at, actor)
select b.id, 'email', 'メールを送った（最終連絡）', b.last_contacted_at, 'system'
from public.consult_bookings b
where b.last_contacted_at is not null
  and not exists (select 1 from public.consult_booking_events e where e.booking_id = b.id and e.kind = 'email');
