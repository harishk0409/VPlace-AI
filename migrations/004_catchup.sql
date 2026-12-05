-- Safe to run more than once. Adds everything the latest server.js needs.
create table if not exists problem_revision(
  user_id int not null, problem_id int not null,
  primary key(user_id, problem_id));
alter table mcq add column if not exists hint text;
alter table interview add column if not exists answer text;
alter table problems add column if not exists lc_no int;
alter table problems add column if not exists lc75 boolean default false;
