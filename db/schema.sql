-- Focus League schema
create table if not exists devices (
  id          uuid primary key,
  label       text not null,
  created_at  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  ip_hash     text
);

create table if not exists sessions (
  id               uuid primary key default gen_random_uuid(),
  device_id        uuid not null references devices(id) on delete cascade,
  category         text not null,
  started_at       timestamptz not null default now(),
  ended_at         timestamptz,
  seconds          integer,
  counted_seconds  integer not null default 0,
  status           text not null default 'running',
  capped           boolean not null default false,
  ip_hash          text,
  last_beat_at     timestamptz not null default now(),
  hidden_at        timestamptz,
  auto_stopped     boolean not null default false
);

-- added later: a running session is kept alive by a heartbeat from the browser
alter table sessions add column if not exists last_beat_at timestamptz not null default now();
alter table sessions add column if not exists auto_stopped boolean not null default false;
alter table sessions add column if not exists hidden_at timestamptz;

create index if not exists sessions_device_started_idx on sessions (device_id, started_at desc);
create index if not exists sessions_ended_idx on sessions (ended_at);
create index if not exists sessions_status_idx on sessions (status);
create index if not exists devices_ip_idx on devices (ip_hash, created_at);
