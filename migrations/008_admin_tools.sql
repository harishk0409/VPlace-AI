-- Admin tools: announcements. Safe to run more than once.
alter table users add column if not exists role text default 'student';

create table if not exists announcements(
  id         serial primary key,
  subject    text not null,
  body       text not null,
  audience   text not null default 'all',   -- all | risk | dept:<name> | dept:__none
  created_by int,
  created_at timestamptz not null default now(),
  recipients int not null default 0,
  sent       int not null default 0,
  failed     int not null default 0,
  status     text not null default 'saved'  -- saved | sending | sent | failed | not_configured
);
