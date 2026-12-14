-- Mis gastos: tabla única y reglas de seguridad (Row Level Security).
-- Cada persona SOLO puede ver, crear, cambiar y borrar sus propios registros.
-- Pega todo este archivo en Supabase → SQL Editor → New query → Run.

create table if not exists public.registros (
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id          text not null check (char_length(id) between 1 and 64),
  tipo        text not null check (tipo in ('tarjeta', 'gasto', 'perfil')),
  datos       jsonb not null check (octet_length(datos::text) < 4000),
  actualizado timestamptz not null default now(),
  primary key (user_id, id)
);

alter table public.registros enable row level security;
alter table public.registros force row level security;

drop policy if exists "ver lo mio" on public.registros;
drop policy if exists "crear lo mio" on public.registros;
drop policy if exists "cambiar lo mio" on public.registros;
drop policy if exists "borrar lo mio" on public.registros;

create policy "ver lo mio"     on public.registros for select to authenticated using (user_id = (select auth.uid()));
create policy "crear lo mio"   on public.registros for insert to authenticated with check (user_id = (select auth.uid()));
create policy "cambiar lo mio" on public.registros for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "borrar lo mio"  on public.registros for delete to authenticated using (user_id = (select auth.uid()));

-- Nadie sin sesión puede tocar la tabla.
revoke all on public.registros from anon;
grant select, insert, update, delete on public.registros to authenticated;

-- Marca la hora de cada cambio.
create or replace function public.registros_tocar() returns trigger language plpgsql set search_path = '' as $$
begin new.actualizado := now(); return new; end $$;
drop trigger if exists registros_tocar on public.registros;
create trigger registros_tocar before update on public.registros for each row execute function public.registros_tocar();

-- Límite para evitar abusos: máximo 20,000 registros por persona.
create or replace function public.registros_limite() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.registros where user_id = new.user_id) >= 20000 then
    raise exception 'Demasiados registros';
  end if;
  return new;
end $$;
drop trigger if exists registros_limite on public.registros;
create trigger registros_limite before insert on public.registros for each row execute function public.registros_limite();
