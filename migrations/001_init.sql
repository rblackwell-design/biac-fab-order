create table if not exists app_kv (
  k text primary key,
  v text not null
);

create table if not exists photos (
  id text primary key,
  mime text not null,
  bytes bytea not null,
  created_at bigint not null
);

create table if not exists orders (
  id text primary key,
  code text not null unique,
  job text not null,
  job_num text not null default '',
  input_by text not null default '',
  ordered_by text not null default '',
  need text not null default '',
  pri text not null default 'Normal',
  notes text not null default '',
  items jsonb not null,
  status text not null default 'new',
  pg_start integer,
  pg_end integer,
  chk jsonb not null default '{}'::jsonb,
  cut_by text not null default '',
  assm_by text not null default '',
  checked_by text not null default '',
  created_at bigint not null,
  updated_at bigint not null,
  created_by text not null default ''
);

create index if not exists orders_created_at_idx on orders (created_at desc);
create index if not exists orders_status_idx on orders (status);

create table if not exists login_guard (
  id text primary key,
  fails integer not null,
  window_start bigint not null
);
