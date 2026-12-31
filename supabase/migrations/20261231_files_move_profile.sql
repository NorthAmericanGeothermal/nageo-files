-- "Move to other profile": moves files and folders to another customer in one all-or-nothing step.
-- Runs with the caller's own permissions, so the normal Files access rules apply.
create or replace function public.nageo_files_move(p_from text, p_to text, p_files uuid[], p_folders uuid[], p_dest uuid default null)
returns void language plpgsql security invoker set search_path = '' as $$
declare v_tree uuid[];
begin
  if coalesce(p_to, '') = '' or p_to = p_from then raise exception 'Pick a different profile.'; end if;
  if p_dest is not null and not exists (select 1 from public.nageo_files_folders where id = p_dest and customer_id = p_to and not is_system) then
    raise exception 'That folder is no longer there.';
  end if;
  if (select count(*) from public.nageo_files_files where id = any(p_files) and customer_id = p_from) <> cardinality(p_files)
     or (select count(*) from public.nageo_files_folders where id = any(p_folders) and customer_id = p_from) <> cardinality(p_folders) then
    raise exception 'Something you picked was already moved or deleted. Refresh and try again.';
  end if;
  -- The automatic Emails folder, and everything inside it, stays where it is.
  if exists (
    with recursive up as (
      select f.id, f.parent_id, f.is_system from public.nageo_files_folders f
      where f.id = any(p_folders) or f.id in (select folder_id from public.nageo_files_files where id = any(p_files))
         or f.id = p_dest
      union
      select f.id, f.parent_id, f.is_system from public.nageo_files_folders f join up on f.id = up.parent_id
    ) select 1 from up where is_system
  ) then raise exception 'Items in the Emails folder cannot be moved.'; end if;

  with recursive down as (
    select id from public.nageo_files_folders where id = any(p_folders)
    union
    select f.id from public.nageo_files_folders f join down on f.parent_id = down.id
  ) select coalesce(array_agg(id), '{}') into v_tree from down;

  update public.nageo_files_folders
     set customer_id = p_to, parent_id = case when id = any(p_folders) then p_dest else parent_id end, updated_at = now()
   where id = any(v_tree);
  update public.nageo_files_files
     set customer_id = p_to, folder_id = case when folder_id = any(v_tree) then folder_id else p_dest end, updated_at = now()
   where customer_id = p_from and (id = any(p_files) or folder_id = any(v_tree));
end $$;
revoke all on function public.nageo_files_move(text, text, uuid[], uuid[], uuid) from public, anon;
grant execute on function public.nageo_files_move(text, text, uuid[], uuid[], uuid) to authenticated;
