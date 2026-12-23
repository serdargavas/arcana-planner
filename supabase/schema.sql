-- Shared builds for the Arcana Planner. Run once in the Supabase SQL editor.
-- Visitors never touch the table: they can only call the four functions below.
-- Whoever first saves a name owns it. Their browser holds a random key; only its hash is stored.

create table public.builds (
  id text primary key,                 -- lower-case name, so names are unique whatever their case
  name text not null,
  data jsonb not null,
  key_hash bytea not null,
  updated_at timestamptz not null default now()
);
alter table public.builds enable row level security;
revoke all on public.builds from anon, authenticated;

create function public.list_builds()
returns table (name text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.name, b.updated_at from public.builds b order by b.id limit 2000;
$$;

create function public.get_build(p_name text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select b.data from public.builds b where b.id = lower(btrim(p_name));
$$;

create function public.save_build(p_name text, p_key text, p_data jsonb)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(p_name);
  v_hash bytea := sha256(convert_to(p_key, 'UTF8'));
begin
  if v_name is null or char_length(v_name) not between 2 and 24 or v_name ~ '[[:cntrl:]<>]' then
    raise exception 'Use a name of 2 to 24 characters.';
  end if;
  if p_key is null or char_length(p_key) < 32 then
    raise exception 'This browser has no key for that name.';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 60000 then
    raise exception 'This build is too large to share.';
  end if;
  if not exists (select 1 from public.builds where id = lower(v_name))
     and (select count(*) from public.builds) >= 2000 then
    raise exception 'The build list is full.';
  end if;
  insert into public.builds as b (id, name, data, key_hash)
  values (lower(v_name), v_name, p_data, v_hash)
  on conflict (id) do update
    set name = excluded.name, data = excluded.data, updated_at = now()
    where b.key_hash = excluded.key_hash;
  if not found then
    raise exception 'That name is taken. Pick another one.';
  end if;
end;
$$;

create function public.remove_build(p_name text, p_key text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.builds b
  where b.id = lower(btrim(p_name)) and b.key_hash = sha256(convert_to(p_key, 'UTF8'));
  if not found then
    raise exception 'Only the browser that shared this build can remove it.';
  end if;
end;
$$;

revoke all on function public.list_builds(), public.get_build(text), public.save_build(text, text, jsonb), public.remove_build(text, text) from public;
grant execute on function public.list_builds(), public.get_build(text), public.save_build(text, text, jsonb), public.remove_build(text, text) to anon, authenticated;
