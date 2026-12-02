-- LocalmenteTuyo: publicidad opcional para negocios (Destacado y Pop-up), según la propuesta comercial de nov 2026.
-- Las campañas las programa el equipo desde el panel (el cobro es por fuera de la app). Reglas para cuidar a quien usa
-- la app:
--   · Destacado: máximo 24 negocios destacados a la vez por municipio; la app muestra 4 en rotación aleatoria.
--   · Pop-up: máximo uno por municipio y día (lo garantiza la base) y la app lo muestra a cada persona como máximo una
--     vez cada 72 horas, con cierre inmediato.
-- Reporte por campaña: vistas, dispositivos y toques, con la analítica anónima de la 0015 (sin cuentas ni ubicación).

create extension if not exists btree_gist with schema extensions;

-- 1. Analítica: eventos de publicidad ---------------------------------------------------------------
alter table public.analytics_events drop constraint analytics_events_name_check;
alter table public.analytics_events add constraint analytics_events_name_check check (name in (
  'app_open', 'session_start', 'search', 'category_view', 'business_view', 'product_view', 'whatsapp_click', 'maps_click',
  'destacado_view', 'destacado_click', 'popup_view', 'popup_click'));

create or replace function public.registrar_evento(
  p_device uuid, p_session uuid, p_app text, p_name text,
  p_business uuid default null, p_product uuid default null, p_category text default null,
  p_search text default null, p_results int default null
) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_search text;
begin
  if p_device is null or p_session is null then
    raise exception 'Falta el identificador del dispositivo o de la sesión' using errcode = '22023';
  end if;
  if p_app not in ('clientes', 'negocios')
     or p_name not in ('app_open', 'session_start', 'search', 'category_view', 'business_view', 'product_view', 'whatsapp_click', 'maps_click',
                       'destacado_view', 'destacado_click', 'popup_view', 'popup_click') then
    raise exception 'Evento no válido' using errcode = '22023';
  end if;
  if (select count(*) from public.analytics_events e where e.device_id = p_device and e.created_at > now() - interval '1 minute') >= 60 then
    return;
  end if;
  v_search := nullif(left(public.normalizar(p_search), 40), '');
  insert into public.analytics_events (device_id, session_id, app, name, business_id, product_id, category, search_term, results)
  values (
    p_device, p_session, p_app, p_name,
    (select b.id from public.businesses b where b.id = p_business and b.status = 'publicado'),
    (select p.id from public.products p where p.id = p_product),
    (select c.id from public.categories c where c.id = p_category),
    case when p_name = 'search' then v_search end,
    case when p_name = 'search' then least(greatest(coalesce(p_results, 0), 0), 1000) end
  );
end $$;
revoke execute on function public.registrar_evento(uuid, uuid, text, text, uuid, uuid, text, text, int) from public;
grant execute on function public.registrar_evento(uuid, uuid, text, text, uuid, uuid, text, text, int) to anon, authenticated;

-- 2. Destacados: rotación y cupo ---------------------------------------------------------------------
-- Misma firma que la 0024; ahora el orden es aleatorio (rotación): cada vez que se abre la app salen otros.
create or replace function public.negocios_destacados(p_limite int default 10, p_municipio text default null) returns setof public.businesses_public
language sql volatile security invoker as $$
  select bp.*
  from public.businesses_public bp
  join (
    select distinct f.business_id
    from public.featured_placements f
    where now() >= f.starts_at and now() < f.ends_at
  ) d on d.business_id = bp.id
  where p_municipio is null or bp.municipio_codigo = p_municipio
  order by random()
  limit least(greatest(coalesce(p_limite, 10), 1), 24);
$$;
grant execute on function public.negocios_destacados(int, text) to anon, authenticated;

create or replace function public.admin_destacar(p_business uuid, p_desde date, p_hasta date, p_orden int default 100, p_nota text default null)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
  v_nombre text;
  v_municipio text;
  v_inicio timestamptz;
  v_fin timestamptz;
  v_dia date;
begin
  if not public.is_admin('admin') then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select name, municipio_codigo into v_nombre, v_municipio from public.businesses where id = p_business and status = 'publicado';
  if v_nombre is null then
    raise exception 'Solo se pueden destacar negocios publicados' using errcode = '22023';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'Revisa las fechas: el final debe ser igual o posterior al inicio' using errcode = '22023';
  end if;
  v_inicio := p_desde::timestamp at time zone 'America/Bogota';
  v_fin := (p_hasta + 1)::timestamp at time zone 'America/Bogota';
  -- Cupo: ningún día del periodo puede pasar de 24 negocios destacados en el municipio.
  for v_dia in select generate_series(p_desde, p_hasta, interval '1 day')::date loop
    if (select count(distinct f.business_id) from public.featured_placements f
        join public.businesses b on b.id = f.business_id
        where b.municipio_codigo = v_municipio and f.business_id <> p_business
          and f.starts_at < (v_dia + 1)::timestamp at time zone 'America/Bogota'
          and f.ends_at > v_dia::timestamp at time zone 'America/Bogota') >= 24 then
      raise exception 'No hay cupo: el % ya hay 24 negocios destacados en este municipio', to_char(v_dia, 'DD/MM/YYYY') using errcode = '22023';
    end if;
  end loop;
  insert into public.featured_placements (business_id, starts_at, ends_at, position, note, created_by)
  values (p_business, v_inicio, v_fin, coalesce(p_orden, 100), nullif(btrim(coalesce(p_nota, '')), ''), auth.uid())
  returning id into v_id;
  insert into public.admin_actions (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'destacar_negocio', 'business', p_business,
          jsonb_build_object('nombre', v_nombre, 'desde', p_desde, 'hasta', p_hasta, 'orden', p_orden));
  return v_id;
end $$;
revoke execute on function public.admin_destacar(uuid, date, date, int, text) from public, anon;
grant execute on function public.admin_destacar(uuid, date, date, int, text) to authenticated;

-- 3. Pop-ups -----------------------------------------------------------------------------------------
create table public.popups (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses (id) on delete cascade,
  municipio_codigo text not null references public.municipios (codigo),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  titulo text not null check (char_length(btrim(titulo)) between 3 and 60),
  texto text check (texto is null or char_length(btrim(texto)) between 1 and 160),
  imagen_url text check (imagen_url is null or imagen_url ~ '^https://'),
  boton text not null default 'Ver negocio' check (char_length(btrim(boton)) between 2 and 24),
  note text check (note is null or char_length(note) <= 200), -- interna: plan, pago...
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- Un pop-up por municipio a la vez (por día): dos campañas del mismo municipio no se pueden cruzar.
  constraint popups_uno_por_municipio exclude using gist (municipio_codigo with =, tstzrange(starts_at, ends_at) with &&)
);
create index popups_vigencia_idx on public.popups (municipio_codigo, starts_at, ends_at);
alter table public.popups enable row level security;
revoke all on public.popups from anon, authenticated;

-- El pop-up vigente de una ciudad (si la ciudad está activa y el negocio sigue publicado). Sin la nota interna.
create function public.popup_vigente(p_municipio text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'business_id', p.business_id, 'negocio', b.name, 'logo_url', b.logo_url,
                            'titulo', p.titulo, 'texto', p.texto, 'imagen_url', p.imagen_url, 'boton', p.boton, 'hasta', p.ends_at)
  from public.popups p
  join public.businesses b on b.id = p.business_id and b.status = 'publicado'
  where p.municipio_codigo = p_municipio and now() >= p.starts_at and now() < p.ends_at
    and public.municipio_activo(p.municipio_codigo)
  limit 1;
$$;
revoke execute on function public.popup_vigente(text) from public;
grant execute on function public.popup_vigente(text) to anon, authenticated;

create function public.admin_crear_popup(p_business uuid, p_desde date, p_dias int, p_titulo text, p_texto text default null,
                                         p_imagen text default null, p_boton text default null, p_nota text default null)
returns uuid
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_id uuid;
  v_nombre text;
  v_municipio text;
begin
  if not public.is_admin('admin') then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select name, municipio_codigo into v_nombre, v_municipio from public.businesses where id = p_business and status = 'publicado';
  if v_nombre is null then
    raise exception 'Solo se pueden promocionar negocios publicados' using errcode = '22023';
  end if;
  if p_desde is null or p_dias is null or p_dias not between 1 and 30 then
    raise exception 'Elige la fecha de inicio y entre 1 y 30 días' using errcode = '22023';
  end if;
  begin
    insert into public.popups (business_id, municipio_codigo, starts_at, ends_at, titulo, texto, imagen_url, boton, note, created_by)
    values (p_business, v_municipio,
            p_desde::timestamp at time zone 'America/Bogota',
            (p_desde + p_dias)::timestamp at time zone 'America/Bogota',
            btrim(p_titulo), nullif(btrim(coalesce(p_texto, '')), ''), nullif(btrim(coalesce(p_imagen, '')), ''),
            coalesce(nullif(btrim(coalesce(p_boton, '')), ''), 'Ver negocio'), nullif(btrim(coalesce(p_nota, '')), ''), auth.uid())
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'Ya hay un pop-up en este municipio en esas fechas. Solo puede haber uno por día' using errcode = '22023';
  when check_violation then
    raise exception 'Revisa el título (3 a 60 caracteres), el texto (hasta 160), la imagen (https) y el botón (hasta 24)' using errcode = '22023';
  end;
  insert into public.admin_actions (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'crear_popup', 'business', p_business,
          jsonb_build_object('nombre', v_nombre, 'municipio', v_municipio, 'desde', p_desde, 'dias', p_dias, 'popup', v_id));
  return v_id;
end $$;
revoke execute on function public.admin_crear_popup(uuid, date, int, text, text, text, text, text) from public, anon;
grant execute on function public.admin_crear_popup(uuid, date, int, text, text, text, text, text) to authenticated;

-- Quitar: si ya empezó, termina ahora (queda el historial y el reporte); si aún no empieza, se borra.
create function public.admin_quitar_popup(p_id uuid) returns void
language plpgsql volatile security definer set search_path = '' as $$
declare
  p public.popups;
begin
  if not public.is_admin('admin') then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select * into p from public.popups where id = p_id;
  if not found then
    raise exception 'Ese pop-up no existe' using errcode = '22023';
  end if;
  if p.starts_at > now() then
    delete from public.popups where id = p_id;
  elsif p.ends_at > now() then
    update public.popups set ends_at = now() where id = p_id;
  end if;
  insert into public.admin_actions (admin_id, action, target_type, target_id, details)
  values (auth.uid(), 'quitar_popup', 'business', p.business_id, jsonb_build_object('popup', p_id));
end $$;
revoke execute on function public.admin_quitar_popup(uuid) from public, anon;
grant execute on function public.admin_quitar_popup(uuid) to authenticated;

-- 4. Reporte por campaña (panel): vistas, dispositivos distintos y toques dentro de las fechas de cada campaña.
create function public.admin_reporte_publicidad(p_dias int default 120) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(c order by c.inicio desc) from (
    select 'destacado' as tipo, f.id, f.business_id, b.name as negocio, m.nombre as municipio, f.starts_at as inicio, f.ends_at as fin,
           null::text as titulo, f.note as nota,
           case when now() < f.starts_at then 'programada' when now() < f.ends_at then 'activa' else 'terminada' end as estado,
           (select count(*) from public.analytics_events e where e.name = 'destacado_view' and e.business_id = f.business_id and e.created_at >= f.starts_at and e.created_at < f.ends_at) as vistas,
           (select count(distinct e.device_id) from public.analytics_events e where e.name = 'destacado_view' and e.business_id = f.business_id and e.created_at >= f.starts_at and e.created_at < f.ends_at) as personas,
           (select count(*) from public.analytics_events e where e.name = 'destacado_click' and e.business_id = f.business_id and e.created_at >= f.starts_at and e.created_at < f.ends_at) as toques
    from public.featured_placements f
    join public.businesses b on b.id = f.business_id
    left join public.municipios m on m.codigo = b.municipio_codigo
    where f.ends_at > now() - make_interval(days => greatest(coalesce(p_dias, 120), 1))
    union all
    select 'popup', p.id, p.business_id, b.name, m.nombre, p.starts_at, p.ends_at, p.titulo, p.note,
           case when now() < p.starts_at then 'programada' when now() < p.ends_at then 'activa' else 'terminada' end,
           (select count(*) from public.analytics_events e where e.name = 'popup_view' and e.business_id = p.business_id and e.created_at >= p.starts_at and e.created_at < p.ends_at),
           (select count(distinct e.device_id) from public.analytics_events e where e.name = 'popup_view' and e.business_id = p.business_id and e.created_at >= p.starts_at and e.created_at < p.ends_at),
           (select count(*) from public.analytics_events e where e.name = 'popup_click' and e.business_id = p.business_id and e.created_at >= p.starts_at and e.created_at < p.ends_at)
    from public.popups p
    join public.businesses b on b.id = p.business_id
    left join public.municipios m on m.codigo = p.municipio_codigo
    where p.ends_at > now() - make_interval(days => greatest(coalesce(p_dias, 120), 1))
  ) c), '[]'::jsonb);
end $$;
revoke execute on function public.admin_reporte_publicidad(int) from public, anon;
grant execute on function public.admin_reporte_publicidad(int) to authenticated;
