-- Mis gastos: tabla única y reglas de seguridad (Row Level Security).
-- Cada persona SOLO puede ver, crear, cambiar y borrar sus propios registros.
-- Pega todo este archivo en Supabase → SQL Editor → New query → Run.

create table if not exists public.registros (
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id          text not null check (char_length(id) between 1 and 64),
  tipo        text not null constraint registros_tipo_check check (tipo in ('tarjeta', 'gasto', 'perfil', 'pendiente')),
  datos       jsonb not null check (octet_length(datos::text) < 4000),
  actualizado timestamptz not null default now(),
  primary key (user_id, id)
);

-- Si la tabla ya existía de una versión anterior, permite el tipo 'pendiente'.
alter table public.registros drop constraint if exists registros_tipo_check;
alter table public.registros add constraint registros_tipo_check check (tipo in ('tarjeta', 'gasto', 'perfil', 'pendiente'));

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

-- ============ Avisos (notificaciones) ============
-- Teléfonos de cada persona que aceptaron recibir avisos. Cada quien solo ve y cambia los suyos.
create table if not exists public.avisos_disp (
  user_id  uuid not null default auth.uid() references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 10 and 1000 and endpoint like 'https://%'),
  p256dh   text not null check (char_length(p256dh) < 200),
  auth     text not null check (char_length(auth) < 100),
  creado   timestamptz not null default now()
);
alter table public.avisos_disp enable row level security;
alter table public.avisos_disp force row level security;
drop policy if exists "ver mis telefonos" on public.avisos_disp;
drop policy if exists "agregar mis telefonos" on public.avisos_disp;
drop policy if exists "cambiar mis telefonos" on public.avisos_disp;
drop policy if exists "quitar mis telefonos" on public.avisos_disp;
create policy "ver mis telefonos"     on public.avisos_disp for select to authenticated using (user_id = (select auth.uid()));
create policy "agregar mis telefonos" on public.avisos_disp for insert to authenticated with check (user_id = (select auth.uid()));
create policy "cambiar mis telefonos" on public.avisos_disp for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "quitar mis telefonos"  on public.avisos_disp for delete to authenticated using (user_id = (select auth.uid()));
revoke all on public.avisos_disp from anon;
grant select, insert, update, delete on public.avisos_disp to authenticated;

-- Llaves para firmar los avisos y registro de avisos ya enviados.
-- Solo la función "avisos" (con la llave de servicio) puede leerlas: nadie desde la app.
create table if not exists public.avisos_config (id int primary key check (id = 1), pub text not null, priv text not null);
create table if not exists public.avisos_enviados (user_id uuid not null references auth.users(id) on delete cascade, ref text not null, dia date not null, primary key (user_id, ref, dia));
alter table public.avisos_config enable row level security;
alter table public.avisos_enviados enable row level security;
revoke all on public.avisos_config from anon, authenticated;
revoke all on public.avisos_enviados from anon, authenticated;

-- La función "avisos" usa el rol de servicio: necesita estos permisos (este proyecto no los da solos).
grant select, insert, update, delete on public.avisos_config, public.avisos_enviados, public.avisos_disp to service_role;
grant select on public.registros to service_role;

-- Avisos diarios a las 9:00 de la mañana (hora de México = 15:00 UTC).
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('avisos-diarios') where exists (select 1 from cron.job where jobname = 'avisos-diarios');
select cron.schedule('avisos-diarios', '0 15 * * *', $$ select net.http_post(url := 'https://ajyeymjkoyzxnzaptvyz.supabase.co/functions/v1/avisos', headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb) $$);
