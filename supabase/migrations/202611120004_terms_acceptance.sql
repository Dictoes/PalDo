create table if not exists public.terms_acceptances (
  user_id uuid not null references auth.users(id) on delete cascade,
  terms_version text not null,
  accepted_at timestamptz not null default now(),
  primary key (user_id, terms_version)
);

alter table public.terms_acceptances enable row level security;

revoke all on public.terms_acceptances from public, anon, authenticated;
grant select on public.terms_acceptances to authenticated;

drop policy if exists terms_acceptances_select_own on public.terms_acceptances;
create policy terms_acceptances_select_own
  on public.terms_acceptances
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.paldo_record_terms_acceptance()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_terms_version text := new.raw_user_meta_data->>'paldo_terms_version';
begin
  if new.raw_user_meta_data->>'paldo_terms_accepted' is distinct from 'true'
     or v_terms_version is distinct from '2026-11-12-v1' then
    raise exception 'Accept the current PalDo Terms of Use before creating an account';
  end if;

  insert into public.terms_acceptances (user_id, terms_version)
  values (new.id, v_terms_version)
  on conflict (user_id, terms_version) do nothing;

  return new;
end;
$$;

revoke all on function public.paldo_record_terms_acceptance() from public, anon, authenticated;

drop trigger if exists paldo_auth_terms_acceptance on auth.users;
create trigger paldo_auth_terms_acceptance
  before insert on auth.users
  for each row execute function public.paldo_record_terms_acceptance();
