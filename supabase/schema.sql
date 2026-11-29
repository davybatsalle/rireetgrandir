-- Run this file once in the Supabase SQL Editor.
-- Invite members from Authentication > Users; public sign-up should remain disabled.

create table if not exists public.user_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin'))
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  city text not null default '',
  neighborhood text not null default '',
  bio text not null default '',
  latitude double precision,
  longitude double precision,
  photo_url text not null default '',
  social_url text not null default '',
  public_phone text not null default '',
  public_email text not null default '',
  tags text[] not null default '{}',
  availability text not null default '',
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_latitude_range check (latitude is null or latitude between -90 and 90),
  constraint profiles_longitude_range check (longitude is null or longitude between -180 and 180)
);

create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  category text not null check (category in ('Conseils parents', 'Éveil & activités', 'Vie de l''association')),
  excerpt text not null default '',
  cover_url text not null default '',
  content text not null default '',
  status text not null default 'draft' check (status in ('draft', 'pending', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant usage on schema public to anon, authenticated;

alter table public.articles
  add column if not exists cover_url text not null default '';

create or replace function public.has_role(required_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = auth.uid()
      and role = required_role
  );
$$;

revoke all on function public.has_role(text) from public, anon;
grant execute on function public.has_role(text) to anon, authenticated;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.review_article_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'published'
    and (old.title, old.category, old.excerpt, old.cover_url, old.content)
      is distinct from (new.title, new.category, new.excerpt, new.cover_url, new.content) then
    new.status = 'pending';
  end if;
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists articles_review_edit on public.articles;
create trigger articles_review_edit
  before update on public.articles
  for each row execute function public.review_article_edit();

alter table public.user_roles enable row level security;
alter table public.profiles enable row level security;
alter table public.articles enable row level security;

drop policy if exists "Members can read their own role" on public.user_roles;
create policy "Members can read their own role"
  on public.user_roles for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Public can read published profiles" on public.profiles;
create policy "Public can read published profiles"
  on public.profiles for select to anon, authenticated
  using (is_published or id = auth.uid() or public.has_role('admin'));

drop policy if exists "Members can update their own profile" on public.profiles;
create policy "Members can update their own profile"
  on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_role('admin'))
  with check (id = auth.uid() or public.has_role('admin'));

drop policy if exists "Public can read published articles" on public.articles;
create policy "Public can read published articles"
  on public.articles for select to anon, authenticated
  using (status = 'published' or author_id = auth.uid() or public.has_role('admin'));

drop policy if exists "Members can create their own articles" on public.articles;
create policy "Members can create their own articles"
  on public.articles for insert to authenticated
  with check (author_id = auth.uid());

drop policy if exists "Members can update their own articles" on public.articles;
create policy "Members can update their own articles"
  on public.articles for update to authenticated
  using (author_id = auth.uid() or public.has_role('admin'))
  with check (author_id = auth.uid() or public.has_role('admin'));

drop policy if exists "Members can delete their own unpublished articles" on public.articles;
create policy "Members can delete their own unpublished articles"
  on public.articles for delete to authenticated
  using ((author_id = auth.uid() and status in ('draft', 'pending')) or public.has_role('admin'));

revoke all on public.user_roles, public.profiles, public.articles from anon, authenticated;
grant select on public.user_roles to authenticated;
grant select on public.profiles to anon, authenticated;
grant update (
  display_name, city, neighborhood, bio, latitude, longitude, photo_url,
  social_url, public_phone, public_email, tags, availability
) on public.profiles to authenticated;
grant select on public.articles to anon, authenticated;
grant insert (author_id, title, category, excerpt, content) on public.articles to authenticated;
grant update (title, category, excerpt, cover_url, content) on public.articles to authenticated;
grant delete on public.articles to authenticated;

create or replace function public.submit_article(target_article_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.articles
  set status = 'pending', updated_at = now()
  where id = target_article_id
    and author_id = auth.uid()
    and status = 'draft';

  if not found then
    raise exception 'Article introuvable ou non modifiable.';
  end if;
end;
$$;

create or replace function public.set_profile_publication(target_profile_id uuid, make_public boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin') then
    raise exception 'Action réservée à l’administrateur.';
  end if;

  update public.profiles
  set is_published = make_public, updated_at = now()
  where id = target_profile_id;

  if not found then
    raise exception 'Profil introuvable.';
  end if;
end;
$$;

create or replace function public.review_article(target_article_id uuid, target_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin') then
    raise exception 'Action réservée à l’administrateur.';
  end if;
  if target_status not in ('draft', 'published') then
    raise exception 'Statut de publication invalide.';
  end if;

  update public.articles
  set status = target_status, updated_at = now()
  where id = target_article_id;

  if not found then
    raise exception 'Article introuvable.';
  end if;
end;
$$;

revoke all on function public.submit_article(uuid) from public, anon;
revoke all on function public.set_profile_publication(uuid, boolean) from public, anon;
revoke all on function public.review_article(uuid, text) from public, anon;
grant execute on function public.submit_article(uuid) to authenticated;
grant execute on function public.set_profile_publication(uuid, boolean) to authenticated;
grant execute on function public.review_article(uuid, text) to authenticated;

-- After inviting your own account, grant it administrator access from the SQL Editor:
-- insert into public.user_roles (user_id, role)
-- select id, 'admin' from auth.users where email = 'you@example.com'
-- on conflict (user_id) do update set role = excluded.role;
