create table if not exists public.marmofast_user_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.marmofast_user_data enable row level security;

drop policy if exists "Users can read their own MarmoFast data" on public.marmofast_user_data;
create policy "Users can read their own MarmoFast data"
  on public.marmofast_user_data
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert their own MarmoFast data" on public.marmofast_user_data;
create policy "Users can insert their own MarmoFast data"
  on public.marmofast_user_data
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own MarmoFast data" on public.marmofast_user_data;
create policy "Users can update their own MarmoFast data"
  on public.marmofast_user_data
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own MarmoFast data" on public.marmofast_user_data;
create policy "Users can delete their own MarmoFast data"
  on public.marmofast_user_data
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.marmofast_user_data from anon;
revoke all on public.marmofast_user_data from authenticated;
grant select, insert, update, delete on public.marmofast_user_data to authenticated;
