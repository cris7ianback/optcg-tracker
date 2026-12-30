-- ============================================================================
-- Log Pose TCG — One Piece Card Collection Schema for Supabase (PostgreSQL)
-- Ejecutá este script en Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================================

-- 1. Expansiones / Sets (OP01, OP05, EB01, PRB01, ST01, etc.)
create table if not exists public.sets (
  id text primary key,
  code text not null unique,
  name text not null,
  series text not null check (series in ('Booster', 'Extra Booster', 'Premium Booster', 'Starter Deck', 'Promo')),
  release_date date,
  total_cards integer not null default 0,
  accent_color text not null default '#f59e0b',
  created_at timestamptz not null default now()
);

-- 2. Cartas base del catálogo
create table if not exists public.cards (
  id text primary key,                -- ej. OP05-119
  set_id text not null references public.sets(id) on delete cascade,
  card_number text not null,          -- ej. OP05-119
  name text not null,
  card_type text not null check (card_type in ('Leader', 'Character', 'Event', 'Stage', 'DON!!')),
  colors text[] not null default '{}',
  rarity text not null check (rarity in ('L', 'C', 'UC', 'R', 'SR', 'SEC', 'SP', 'TR', 'P')),
  cost integer,
  power integer,
  counter integer,
  attribute text,
  traits text[] not null default '{}',
  effect text,
  created_at timestamptz not null default now()
);

create index if not exists idx_cards_set_id on public.cards(set_id);
create index if not exists idx_cards_rarity on public.cards(rarity);

-- 3. Variantes de cada carta (Normal, Parallel / Alt Art, SP, Manga, Box Topper, etc.)
create table if not exists public.card_variants (
  id text primary key,                -- ej. OP05-119_manga
  card_id text not null references public.cards(id) on delete cascade,
  variant_type text not null check (variant_type in ('Normal', 'Parallel', 'SP', 'Manga', 'Alt Leader', 'Jolly Roger Foil', 'Promo')),
  label text not null,
  image_url text,
  is_alt_art boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_card_variants_card_id on public.card_variants(card_id);

-- 4. Colección del usuario (sincronizada entre Web y Android)
-- Nota: variant_id se guarda como texto para poder sincronizar de inmediato
-- incluso si el catálogo se carga desde el cliente o una API externa.
create table if not exists public.user_collection (
  user_id uuid not null references auth.users(id) on delete cascade,
  variant_id text not null,
  quantity integer not null default 0 check (quantity >= 0),
  language text not null default 'EN' check (language in ('EN', 'JP')),
  updated_at timestamptz not null default now(),
  primary key (user_id, variant_id, language)
);

create index if not exists idx_user_collection_user on public.user_collection(user_id);

-- Trigger para actualizar updated_at automáticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_user_collection_updated_at on public.user_collection;
create trigger trg_user_collection_updated_at
before update on public.user_collection
for each row execute function public.set_updated_at();

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
alter table public.sets enable row level security;
alter table public.cards enable row level security;
alter table public.card_variants enable row level security;
alter table public.user_collection enable row level security;

-- Catálogo de lectura pública
drop policy if exists "Catalog sets are readable by everyone" on public.sets;
create policy "Catalog sets are readable by everyone"
  on public.sets for select using (true);

drop policy if exists "Catalog cards are readable by everyone" on public.cards;
create policy "Catalog cards are readable by everyone"
  on public.cards for select using (true);

drop policy if exists "Catalog variants are readable by everyone" on public.card_variants;
create policy "Catalog variants are readable by everyone"
  on public.card_variants for select using (true);

-- Colección privada por usuario
drop policy if exists "Users can view own collection" on public.user_collection;
create policy "Users can view own collection"
  on public.user_collection for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own collection" on public.user_collection;
create policy "Users can insert own collection"
  on public.user_collection for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own collection" on public.user_collection;
create policy "Users can update own collection"
  on public.user_collection for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own collection" on public.user_collection;
create policy "Users can delete own collection"
  on public.user_collection for delete
  using (auth.uid() = user_id);
