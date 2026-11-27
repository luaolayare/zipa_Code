-- 0028 · Opciones de un producto (tamaños, sabores, presentaciones), cada una con su precio.
-- Así el negocio no crea un producto por cada variante y la ficha no se llena de arriba abajo.
-- Ej.: «Arepa boyacense» → Sencilla $5.000 · Con queso $7.000 · Mixta $9.000.

create table public.product_options (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  price_cop integer check (price_cop is null or price_cop between 0 and 100000000),
  available boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index product_options_product_idx on public.product_options (product_id, sort_order);

-- Máximo 8 opciones por producto.
create function public.limitar_opciones_producto()
returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select count(*) from public.product_options o where o.product_id = new.product_id) >= 8 then
    raise exception 'Un producto puede tener hasta 8 opciones.' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger product_options_limite before insert on public.product_options
  for each row execute function public.limitar_opciones_producto();

alter table public.product_options enable row level security;

-- Se ven igual que su producto: la política de products ya decide (negocio publicado en ciudad activa, o el dueño).
create policy "opciones visibles" on public.product_options for select
  using (exists (select 1 from public.products p where p.id = product_id));

-- Solo el dueño del negocio las crea, cambia o borra.
create policy "administrar mis opciones" on public.product_options for all to authenticated
  using (exists (select 1 from public.products p join public.businesses b on b.id = p.business_id
                 where p.id = product_id and b.owner_id = auth.uid()))
  with check (exists (select 1 from public.products p join public.businesses b on b.id = p.business_id
                      where p.id = product_id and b.owner_id = auth.uid()));

create policy "admin ve opciones" on public.product_options for select to authenticated
  using (public.is_admin());

grant select on public.product_options to anon, authenticated;
grant insert, update, delete on public.product_options to authenticated;
