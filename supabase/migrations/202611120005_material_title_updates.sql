revoke update on public.materials from authenticated;
grant update (title) on public.materials to authenticated;

drop policy if exists materials_update_own on public.materials;
create policy materials_update_own
  on public.materials
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
