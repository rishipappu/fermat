-- What Fermat's reports are kept in, and the questions they answer. See README.md in this folder.

-- One row is one day of one copy of Fermat. The id is new every day, so rows of the same person cannot be put together.
create table if not exists usage_days (
  id uuid primary key,
  day date not null,
  received_on date not null default current_date,
  version text not null,
  system text not null,
  role text not null default '',
  subject text not null default '',
  start text not null default '', -- 'new' on the first day after an install, 'update' on the first day after an update to a version with reports
  first_this_week boolean not null,
  first_this_month boolean not null,
  weeks_since_start int not null, -- in steps: 0, 1, 2, 4, 8, 13, 26, 52
  counts jsonb not null
);
-- since 0.8.0: a part of the world, such as 'europe', if the reader gave one
alter table usage_days add column if not exists region text not null default '';
create index if not exists usage_days_day on usage_days (day);
create index if not exists usage_days_received on usage_days (received_on);

create table if not exists feedback (
  id uuid primary key,
  received_at timestamptz not null default now(),
  kind text not null,
  text text not null,
  email text,
  details jsonb
);
-- when a copy was mailed, if the server is set up to do that
alter table feedback add column if not exists mailed_at timestamptz;
create index if not exists feedback_received on feedback (received_at);

-- What GitHub had counted by the end of a day, for each file of each release
create table if not exists downloads (
  day date not null,
  version text not null,
  file text not null,
  total int not null,
  primary key (day, version, file)
);

-- Copies in use, for each week. Everyone is counted once, on their first day of the week
create or replace view active_by_week as
  select date_trunc('week', day)::date as week, count(*) as people
  from usage_days where first_this_week group by 1 order by 1 desc;
create or replace view active_by_month as
  select date_trunc('month', day)::date as month, count(*) as people
  from usage_days where first_this_month group by 1 order by 1 desc;

create or replace view installs_by_week as
  select date_trunc('week', day)::date as week, system,
    count(*) filter (where start = 'new') as new_installs,
    count(*) filter (where start = 'update') as updated_copies
  from usage_days where start <> '' group by 1, 2 order by 1 desc, 2;

-- Which features each group uses, over the last 90 days. days_used is on how many days, and times is how often
create or replace view features_by_group as
  select coalesce(nullif(role, ''), 'not said') as role, coalesce(nullif(subject, ''), 'not said') as subject, f.key as feature,
    count(*) as days_used, sum(f.value::int) as times
  from usage_days, jsonb_each_text(counts) as f
  where day > current_date - 90 group by 1, 2, 3 order by 1, 2, 4 desc;

-- Of the days on which a group used Fermat, the share on which it used each feature
create or replace view features_by_role as
  with days as (select coalesce(nullif(role, ''), 'not said') as role, counts from usage_days where day > current_date - 90),
    totals as (select role, count(*) as days from days group by role)
  select role, f.key as feature, count(*) as days_used, round(100.0 * count(*) / t.days) as percent_of_days, sum(f.value::int) as times
  from days join totals t using (role), jsonb_each_text(counts) as f
  group by role, f.key, t.days order by role, days_used desc;

-- Where people use Fermat, over the last 90 days. Everyone is counted once a month, on their first day of it
create or replace view people_by_region as
  select date_trunc('month', day)::date as month, coalesce(nullif(region, ''), 'not said') as region, count(*) as people
  from usage_days where first_this_month and day > current_date - 90 group by 1, 2 order by 1 desc, 3 desc;

-- Downloads that say nothing about other people: automatic checks and Fermat's makers. GitHub gives totals only, so these are
-- numbers of downloads, not particular ones. A file that is not in here gets the usual ones, see real_downloads
create table if not exists downloads_left_out (
  version text not null,
  file text not null,
  count int not null,
  primary key (version, file)
);

-- What is left after that. Each file of each release so far was downloaded once by a machine right after it came out, and the
-- makers' own Windows copy updates itself to every release
create or replace view real_downloads as
  select day, version, file,
    greatest(0, total - coalesce(l.count, case when file like '%.exe' then 2 else 1 end)) as total
  from downloads left join downloads_left_out l using (version, file);

-- Downloads for each day. Fermat updates itself from the .exe, .zip and .AppImage files, so those also count updates
create or replace view downloads_by_day as
  select day, version, file, total,
    -- on the first day of all, nobody knows how many of the total were new
    case when day > (select min(day) from real_downloads) then total - lag(total, 1, 0) over (partition by version, file order by day) end as new
  from real_downloads order by day desc, version desc, file;
