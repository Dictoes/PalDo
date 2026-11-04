create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- The secret is provisioned separately into Vault and Edge Function secrets.
-- No browser key or user session can invoke this scheduled dispatcher.
create or replace function public.dispatch_due_push()
returns void language plpgsql security definer set search_path='' as $$
declare credential text; endpoint text;
begin
 if not exists(select 1 from public.push_subscriptions s join public.user_preferences p on p.user_id=s.user_id where p.push_notifications) then return; end if;
 select decrypted_secret into credential from vault.decrypted_secrets where name='paldo_push_cron_secret' limit 1;
 if credential is null then raise exception 'Push scheduler credential is missing'; end if;
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='paldo_push_function_url' limit 1;
 if endpoint is null or endpoint !~ '^https://[a-z0-9-]+\.supabase\.co/functions/v1/push-notifications$' then raise exception 'PalDo push function URL is missing or invalid'; end if;
 perform net.http_post(
  url:=endpoint,
  headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',credential),
  body:='{"action":"dispatch"}'::jsonb,
  timeout_milliseconds:=55000
 );
end;
$$;
revoke all on function public.dispatch_due_push() from public, anon, authenticated;
grant execute on function public.dispatch_due_push() to service_role;
select cron.schedule('paldo-background-reminders','* * * * *','select public.dispatch_due_push();');
