-- Shared builds for the Arcana Planner. Run once in the Supabase SQL editor.
-- Visitors never touch the table: they can only call the functions granted at the end.
-- Anyone can read every build. Changing one takes its secret, of which only a bcrypt hash is stored.

create table public.builds (
  id text primary key,                 -- lower-case name, so names are unique whatever their case
  name text not null,
  data jsonb not null,
  secret_hash text not null,
  main boolean not null default false, -- the build that opens first
  updated_at timestamptz not null default now()
);
create unique index builds_one_main on public.builds (main) where main;
alter table public.builds enable row level security;
revoke all on public.builds from anon, authenticated;

-- internal checks, not callable by visitors
create function public.build_name(p_name text)
returns text language plpgsql immutable set search_path = '' as $$
begin
  if p_name is null or char_length(btrim(p_name)) not between 2 and 24 or p_name ~ '[[:cntrl:]<>]' then
    raise exception 'Use a name of 2 to 24 characters.';
  end if;
  return btrim(p_name);
end;
$$;

create function public.build_hash(p_secret text)
returns text language plpgsql volatile set search_path = '' as $$
begin
  if p_secret is null or char_length(p_secret) < 6 or octet_length(p_secret) > 72 then
    raise exception 'Use a secret of 6 to 60 characters.';
  end if;
  return extensions.crypt(p_secret, extensions.gen_salt('bf', 9));
end;
$$;

create function public.build_data(p_data jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' or octet_length(p_data::text) > 60000 then
    raise exception 'This build is too large to share.';
  end if;
  return p_data;
end;
$$;

create function public.build_unlock(p_name text, p_secret text)
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  b public.builds;
begin
  select * into b from public.builds where id = lower(btrim(p_name));
  if not found then
    raise exception 'That build is no longer in the list.';
  end if;
  if p_secret is null or octet_length(p_secret) > 72 or extensions.crypt(p_secret, b.secret_hash) <> b.secret_hash then
    raise exception 'That secret is not right for this build.';
  end if;
  return b.id;
end;
$$;

-- for visitors
create function public.list_builds()
returns table (name text, main boolean, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select b.name, b.main, b.updated_at from public.builds b order by b.main desc, b.id limit 2000;
$$;

create function public.get_build(p_name text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select b.data from public.builds b where b.id = lower(btrim(p_name));
$$;

create function public.create_build(p_name text, p_secret text, p_data jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text := public.build_name(p_name);
begin
  if (select count(*) from public.builds) >= 2000 then
    raise exception 'The build list is full.';
  end if;
  insert into public.builds (id, name, data, secret_hash)
  values (lower(v_name), v_name, public.build_data(p_data), public.build_hash(p_secret))
  on conflict (id) do nothing;
  if not found then
    raise exception 'That name is taken. Pick another one.';
  end if;
end;
$$;

create function public.check_secret(p_name text, p_secret text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.build_unlock(p_name, p_secret);
  return true;
end;
$$;

create function public.save_build(p_name text, p_secret text, p_data jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.builds set data = public.build_data(p_data), updated_at = now()
  where id = public.build_unlock(p_name, p_secret);
end;
$$;

-- a new name, a new secret or both; null keeps the old one
create function public.change_build(p_name text, p_secret text, p_new_name text, p_new_secret text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_id text := public.build_unlock(p_name, p_secret);
  v_name text;
begin
  if p_new_name is not null then
    v_name := public.build_name(p_new_name);
    if lower(v_name) <> v_id and exists (select 1 from public.builds where id = lower(v_name)) then
      raise exception 'That name is taken. Pick another one.';
    end if;
  end if;
  update public.builds b
  set id = coalesce(lower(v_name), b.id), name = coalesce(v_name, b.name),
      secret_hash = case when p_new_secret is null then b.secret_hash else public.build_hash(p_new_secret) end
  where b.id = v_id;
end;
$$;

create function public.remove_build(p_name text, p_secret text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.builds where id = public.build_unlock(p_name, p_secret);
end;
$$;

revoke all on function public.build_name(text), public.build_hash(text), public.build_data(jsonb), public.build_unlock(text, text),
  public.list_builds(), public.get_build(text), public.create_build(text, text, jsonb), public.check_secret(text, text),
  public.save_build(text, text, jsonb), public.change_build(text, text, text, text), public.remove_build(text, text)
  from public, anon, authenticated;
grant execute on function public.list_builds(), public.get_build(text), public.create_build(text, text, jsonb), public.check_secret(text, text),
  public.save_build(text, text, jsonb), public.change_build(text, text, text, text), public.remove_build(text, text)
  to anon, authenticated;
