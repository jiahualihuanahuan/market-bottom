create table if not exists market_point (
  indicator_id text not null,
  obs_date date not null,
  value double precision not null,
  primary key (indicator_id, obs_date)
);

create table if not exists market_pull (
  id bigserial primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  ok boolean not null default false,
  note text
);

create table if not exists inquiry (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  message text not null
);
