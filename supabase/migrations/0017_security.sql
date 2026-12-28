-- Security: signed-out calls, usernames, upload limits. Changes no screen.

-- ---------------------------------------------------------------- 1. Signed-out calls

-- Postgres lets everyone call a new function unless told otherwise, so revoking from anon alone (0001 to 0014) did
-- nothing. From here on, signed-out callers can run only what is granted to them by name.
-- This part stands alone and can be run before the rest. Not after a later migration: it would close what that one opened.
do $$
declare f regprocedure; r text;
begin
  -- Whatever signed-in users and the server can call only because everyone can, they keep.
  for f, r in
    select p.oid::regprocedure, x from pg_proc p, unnest(array['authenticated', 'service_role']) x
    where p.pronamespace = 'public'::regnamespace and p.proowner = current_user::regrole and has_function_privilege(x, p.oid, 'execute')
  loop
    execute format('grant execute on function %s to %I', f, r);
  end loop;
end $$;
revoke execute on all functions in schema public from public, anon;
grant execute on function preview_invite, reset_password to anon;

-- The same for functions added later: name anon in a grant when a signed-out screen needs one.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke execute on functions from anon;
alter default privileges in schema public grant execute on functions to authenticated, service_role;

-- ---------------------------------------------------------------- 2. Usernames

-- A username is what someone signs in with (its lowercase form is in their login address), so it is fixed at sign-up.
-- Any that no longer matches the login goes back to it. Two steps, so no two rows ever hold the same name on the way: a
-- placeholder first (it never matches the login, so the second update finds the same rows), then the login name.
update profiles p set username = 'user_' || left(md5(p.id::text), 14) from auth.users u
  where u.id = p.id and u.email is distinct from lower(p.username) || '@users.wushi.app';
update profiles p set username = split_part(u.email, '@', 1) from auth.users u
  where u.id = p.id and u.email is distinct from lower(p.username) || '@users.wushi.app' and u.email ~ '^[a-z0-9_]{3,20}@users\.wushi\.app$';

create unique index profiles_username_any_case on profiles (lower(username));
revoke update on profiles from authenticated, anon;
grant update (display_name, bio, avatar_url) on profiles to authenticated;

-- ---------------------------------------------------------------- 3. Upload limits

update storage.buckets set file_size_limit = 10485760, -- 10 MB
  allowed_mime_types = '{image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif}' where id = 'avatars';
update storage.buckets set allowed_mime_types = '{image/*,video/*}' where id = 'lore';

-- Whether a top-level folder still holds less than its limit. The upload that crosses the limit goes through, the next doesn't.
create function has_room(bucket text, folder text, max_bytes bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(sum((metadata ->> 'size')::bigint), 0) < max_bytes
  from storage.objects where bucket_id = bucket and name collate "C" like folder || '/%';
$$;

-- 25 MB of profile and group pictures per person, 500 MB of photos and videos per group (STORAGE_LIMIT in src/lib/media.ts).
drop policy "upload own avatar" on storage.objects;
create policy "upload own avatar" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text and has_room('avatars', auth.uid()::text, 26214400));
drop policy "add own lore files" on storage.objects;
create policy "add own lore files" on storage.objects for insert to authenticated
  with check (bucket_id = 'lore' and is_member(((storage.foldername(name))[1])::uuid) and (storage.foldername(name))[2] = auth.uid()::text
    and has_room('lore', (storage.foldername(name))[1], 524288000));
