-- Owner access: a level above Admin, for oversight of what other admins assign.
-- Run once in the Supabase SQL Editor.
--   * Owners keep their normal Admin (or HR) role and additionally see the "Assignment Activity" page.
--   * Only an Owner can grant or remove Owner access. Everyone else is blocked, including admins.
--   * Also closes a gap: until now any signed-in user could edit their own row, including their role.
--     After this, only an admin or HR can change a role, and only an Owner can change Owner access.
--     (Changes made in the Supabase SQL editor or by the service role are not affected.)

alter table public.users add column if not exists is_owner boolean not null default false;

create or replace function public.protect_user_privileges()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;   -- SQL editor / service role

  if new.role is distinct from old.role
     and not exists (select 1 from public.users where id = auth.uid() and role in ('admin','hr')) then
    raise exception 'Only an admin or HR can change a role';
  end if;

  if new.is_owner is distinct from old.is_owner
     and not exists (select 1 from public.users where id = auth.uid() and is_owner) then
    raise exception 'Only an owner can change owner access';
  end if;
  return new;
end $$;

drop trigger if exists protect_user_privileges on public.users;
create trigger protect_user_privileges
  before update on public.users
  for each row execute function public.protect_user_privileges();

-- Make Tanya the owner
update public.users set is_owner = true where lower(email) = 'tanya.awasthi@honorvet.com'
returning name, email, role, is_owner;
