-- "DONE" on the admin notifications (owner, 2026-12-09): "put a small button after each notification saying DONE so
-- people can mark the task as DONE". The notifications are worked out from the records each time (Admin → Overview's
-- "Items that Need Immediate Action"), so they only go away when the task is finished on its tab. An admin can now mark
-- one done by hand: it is hidden from the bell and the Overview for every admin, and listed under "Marked done" on the
-- Overview with Undo.
--
-- A row matches one notification by its key and its title. The title carries the details (the meeting date, the
-- guest's name and step, a count), so the same kind of task coming up again (next meeting, the guest's next step,
-- more failed emails) shows again.
-- Additive: one new table.

create table if not exists public.action_items_done (
  item_key text not null check (char_length(item_key) between 1 and 200),
  item_title text not null check (char_length(item_title) between 1 and 300),
  done_by uuid references public.profiles (id) on delete set null default auth.uid(),
  done_by_name text not null check (char_length(done_by_name) between 1 and 120),
  done_at timestamptz not null default now(),
  primary key (item_key, item_title)
);
comment on table public.action_items_done is
  'Admin notifications marked DONE by hand (owner, 2026-12-09). Matched by key + title; hidden for every admin until undone.';

create index if not exists action_items_done_at_idx on public.action_items_done (done_at desc);
create index if not exists action_items_done_by_idx on public.action_items_done (done_by);

alter table public.action_items_done enable row level security;

-- Admins only: read all, mark done in their own name, undo any (another admin may need to reopen it).
create policy action_items_done_read on public.action_items_done for select to authenticated
  using (public.is_admin());
create policy action_items_done_insert on public.action_items_done for insert to authenticated
  with check (public.is_admin() and done_by = auth.uid());
create policy action_items_done_delete on public.action_items_done for delete to authenticated
  using (public.is_admin());

revoke all on public.action_items_done from anon;
revoke update, truncate on public.action_items_done from authenticated;
grant select, insert, delete on public.action_items_done to authenticated;
