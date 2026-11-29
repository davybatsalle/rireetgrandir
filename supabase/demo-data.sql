-- Run after schema.sql. Safe to rerun: demo rows are upserted and article titles are not duplicated.
-- Demo profiles are deliberately kept separate from Auth-linked member profiles.

create table if not exists public.demo_profiles (
  id text primary key,
  display_name text not null,
  city text not null,
  neighborhood text not null default '',
  bio text not null default '',
  latitude double precision,
  longitude double precision,
  photo_url text not null default '',
  social_url text not null default '',
  tags text[] not null default '{}',
  availability text not null default '',
  constraint demo_profiles_latitude_range check (latitude is null or latitude between -90 and 90),
  constraint demo_profiles_longitude_range check (longitude is null or longitude between -180 and 180)
);

alter table public.demo_profiles enable row level security;
drop policy if exists "Public can read demo profiles" on public.demo_profiles;
create policy "Public can read demo profiles"
  on public.demo_profiles for select to anon, authenticated
  using (true);

revoke all on public.demo_profiles from public, anon, authenticated;
grant select on public.demo_profiles to anon, authenticated;

insert into public.demo_profiles (
  id, display_name, city, neighborhood, bio, latitude, longitude,
  photo_url, social_url, tags, availability
) values
  (
    'claire', 'Claire Martin', 'Roquebrune-sur-Argens', 'Village',
    'J''accueille les tout-petits dans un cadre doux et familial, avec une place importante donnée au jeu libre, aux histoires et aux sorties au grand air.',
    43.4432, 6.6377,
    'https://images.unsplash.com/photo-1551836022-d5d88e9218df?auto=format&fit=crop&w=800&q=80',
    'https://www.instagram.com/',
    array['Éveil sensoriel', 'Sorties nature'], '1 place disponible'
  ),
  (
    'sophie', 'Sophie Bernard', 'Puget-sur-Argens', 'Centre',
    'Chaque enfant avance à son rythme. Je propose un accueil individualisé, des jeux adaptés à l''âge et de petits ateliers cuisine et musique.',
    43.4551, 6.6859,
    'https://images.unsplash.com/photo-1503454537195-1dcabb73ffb9?auto=format&fit=crop&w=800&q=80',
    'https://www.instagram.com/',
    array['Motricité libre', 'Cuisine maison'], 'Me contacter'
  ),
  (
    'amelie', 'Amélie Petit', 'Le Muy', 'Centre',
    'J''aime accompagner les enfants dans leurs découvertes : observer, manipuler, écouter des histoires et profiter des espaces verts du quartier.',
    43.4732, 6.5654,
    'https://images.unsplash.com/photo-1476703993599-0035a21b17a9?auto=format&fit=crop&w=800&q=80',
    'https://www.instagram.com/',
    array['Jardin', 'Lectures'], 'Me contacter'
  )
on conflict (id) do update set
  display_name = excluded.display_name,
  city = excluded.city,
  neighborhood = excluded.neighborhood,
  bio = excluded.bio,
  latitude = excluded.latitude,
  longitude = excluded.longitude,
  photo_url = excluded.photo_url,
  social_url = excluded.social_url,
  tags = excluded.tags,
  availability = excluded.availability;

with admin_user as (
  select user_id
  from public.user_roles
  where role = 'admin'
  order by user_id
  limit 1
),
sample_articles(title, category, excerpt, cover_url) as (
  values
    (
      'Les premiers jours chez l''assistante maternelle',
      'Conseils parents',
      'La période d''adaptation, c''est un chemin à parcourir ensemble. Quelques repères pour la vivre en confiance.',
      'https://images.unsplash.com/photo-1502086223501-7ea6ecd79368?auto=format&fit=crop&w=900&q=80'
    ),
    (
      'Jouer avec les saisons, tout simplement',
      'Éveil & activités',
      'Feuilles, couleurs, trésors du jardin… la nature offre aux tout-petits une foule de découvertes à portée de main.',
      'https://images.unsplash.com/photo-1476231682828-37e571bc172f?auto=format&fit=crop&w=900&q=80'
    ),
    (
      'Le doudou : un petit repère qui rassure',
      'Conseils parents',
      'À quoi sert l''objet transitionnel et comment accompagner sa place dans les routines de la journée ?',
      'https://images.unsplash.com/photo-1519689680058-324335c77eba?auto=format&fit=crop&w=900&q=80'
    ),
    (
      'Pourquoi les assistantes maternelles se retrouvent',
      'Vie de l''association',
      'Partager des idées, créer des moments collectifs et faire vivre un réseau professionnel bienveillant.',
      'https://images.unsplash.com/photo-1529390079861-591de354faf5?auto=format&fit=crop&w=900&q=80'
    )
)
insert into public.articles (author_id, title, category, excerpt, cover_url, content, status)
select admin_user.user_id, sample_articles.title, sample_articles.category,
  sample_articles.excerpt, sample_articles.cover_url, sample_articles.excerpt, 'draft'
from admin_user
cross join sample_articles
where not exists (
  select 1
  from public.articles existing
  where existing.author_id = admin_user.user_id
    and existing.title = sample_articles.title
);

select
  (select count(*) from public.demo_profiles) as demo_profiles,
  (select count(*) from public.articles
    where status = 'draft'
      and title in (
        'Les premiers jours chez l''assistante maternelle',
        'Jouer avec les saisons, tout simplement',
        'Le doudou : un petit repère qui rassure',
        'Pourquoi les assistantes maternelles se retrouvent'
      )
  ) as sample_article_drafts,
  exists(select 1 from public.user_roles where role = 'admin') as admin_account_found;
