-- =========================================================
-- SINCRONIZAÇÃO DA DAILY BALANCE (Supabase)
-- Colar no Supabase: SQL Editor → New query → Run.
-- Cria uma tabela onde cada registo da app fica guardado.
-- Só quem entra com a sua conta vê os seus próprios registos
-- (Row Level Security). Não guarda nada de outras pessoas.
-- =========================================================

create table if not exists public.records (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  col        text not null,              -- coleção da app (ex.: agenda, todos, finance)
  id         text not null,              -- id do registo na app
  data       jsonb,                      -- o registo tal como está na app
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, col, id)
);

create index if not exists records_user_updated on public.records (user_id, updated_at);

-- a hora de alteração é sempre a do servidor (para os aparelhos saberem o que é novo)
create or replace function public.records_touch() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end $$;

drop trigger if exists records_touch on public.records;
create trigger records_touch before insert or update on public.records
  for each row execute function public.records_touch();

-- cada pessoa só lê e escreve os seus registos
alter table public.records enable row level security;

drop policy if exists "os meus registos" on public.records;
create policy "os meus registos" on public.records
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

grant select, insert, update, delete on public.records to authenticated;
