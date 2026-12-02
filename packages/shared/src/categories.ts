import { restaurantOf, visualOf, type Classified } from './presentation';
import type { Business, BusinessType, Category, CategoryNode, MainCategory, Product } from './types';

export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'comer', label: 'Comer' },
  { id: 'artesanias', label: 'Artesanías' },
  { id: 'cafe_dulces', label: 'Café y dulces' },
];

export const categoryLabel = (c: Category) => CATEGORIES.find((x) => x.id === c)?.label ?? c;

export const businessTypeLabel = (t: BusinessType) =>
  t === 'emprendimiento' ? 'Emprendimiento local' : 'Clásico de la zona';

export const formatCop = (value: number | null) =>
  value == null ? 'Sin precio' : '$' + value.toLocaleString('es-CO');

/** Precio que se muestra en la tarjeta: con opciones, «desde» la más barata disponible (migración 0028). */
export const productPriceLabel = (p: { priceCop: number | null; options?: { priceCop: number | null; available: boolean }[] }) => {
  const precios = (p.options ?? []).filter((o) => o.available && o.priceCop != null).map((o) => o.priceCop as number);
  if (!precios.length) return formatCop(p.priceCop);
  const min = Math.min(...precios);
  return precios.some((x) => x !== min) ? `desde ${formatCop(min)}` : formatCop(min);
};

/** «3 opciones», o vacío si el producto no tiene. */
export const optionsCountLabel = (p: { options?: unknown[] }) => {
  const n = p.options?.length ?? 0;
  return n === 0 ? '' : n === 1 ? '1 opción' : `${n} opciones`;
};

/** Quita tildes y mayúsculas para que la búsqueda por nombre sea tolerante. */
export const normalize = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** "4,8" con coma decimal, o "Nuevo" si aún no tiene reseñas. */
export const formatRating = (rating: number | null) =>
  rating == null ? 'Nuevo' : rating.toFixed(1).replace('.', ',');

/** "200 m" o "1,2 km". */
export const formatDistance = (meters: number | null) =>
  meters == null ? null : meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1).replace('.', ',')} km`;

export const formatPriceLevel = (level: Business['priceLevel']) => (level ? '$'.repeat(level) : null);

/** Lo que vende el negocio en sus palabras, o su subcategoría si no lo escribió. */
export const businessSpecialty = (b: Business) => b.specialty ?? b.subcategoryName ?? categoryLabel(b.category);

// --- Categorías de la Beta 2 (migración 0013) ---------------------------------------------------

/** Las dos categorías principales, con su texto para la pantalla de inicio. */
export const MAIN_CATEGORIES: { id: MainCategory; name: string; description: string }[] = [
  { id: 'emprendimientos', name: 'Emprendimientos', description: 'Artesanías, repostería, helados y regalos hechos aquí' },
  { id: 'restaurantes', name: 'Restaurantes', description: 'Comida típica, parrillas, pizzerías y cafeterías' },
];

/**
 * Subcategorías iniciales. La lista real vive en Supabase (el equipo la administra); esta copia
 * solo se usa en desarrollo sin Supabase y en las pruebas.
 */
export const DEMO_CATEGORIES: CategoryNode[] = [
  { id: 'emprendimientos', parentId: null, name: 'Emprendimientos', sortOrder: 1, active: true },
  { id: 'restaurantes', parentId: null, name: 'Restaurantes', sortOrder: 2, active: true },
  { id: 'artesanias', parentId: 'emprendimientos', name: 'Artesanías', sortOrder: 10, active: true },
  { id: 'reposteria', parentId: 'emprendimientos', name: 'Repostería', sortOrder: 20, active: true },
  { id: 'heladerias', parentId: 'emprendimientos', name: 'Heladerías', sortOrder: 30, active: true },
  { id: 'productos_locales', parentId: 'emprendimientos', name: 'Productos locales', sortOrder: 40, active: true },
  { id: 'regalos_detalles', parentId: 'emprendimientos', name: 'Regalos y detalles', sortOrder: 50, active: true },
  { id: 'otros_emprendimientos', parentId: 'emprendimientos', name: 'Otros emprendimientos', sortOrder: 90, active: true },
  { id: 'comida_tipica', parentId: 'restaurantes', name: 'Comida típica', sortOrder: 10, active: true },
  { id: 'comida_rapida', parentId: 'restaurantes', name: 'Comida rápida', sortOrder: 20, active: true },
  { id: 'parrillas', parentId: 'restaurantes', name: 'Parrillas', sortOrder: 30, active: true },
  { id: 'pizzerias', parentId: 'restaurantes', name: 'Pizzerías', sortOrder: 40, active: true },
  { id: 'cafeterias', parentId: 'restaurantes', name: 'Cafeterías', sortOrder: 50, active: true },
  { id: 'otros_restaurantes', parentId: 'restaurantes', name: 'Otros restaurantes', sortOrder: 90, active: true },
];

/** Subcategorías activas de una categoría principal, en el orden que definió el equipo. */
export const subcategoriesOf = (all: CategoryNode[], main: MainCategory) =>
  all.filter((c) => c.parentId === main && c.active).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'es'));

/** Misma regla que public.categoria_heredada() (migración 0013). */
export const legacyCategoryFor = (subcategoryId: string, main: MainCategory | null): Category =>
  ['cafeterias', 'reposteria', 'heladerias'].includes(subcategoryId) ? 'cafe_dulces' : main === 'restaurantes' ? 'comer' : 'artesanias';

/** "Restaurantes" o "Emprendimientos". */
export const mainCategoryName = (main: MainCategory | null) => MAIN_CATEGORIES.find((m) => m.id === main)?.name ?? null;

/** Un restaurante tiene platos y menú; un emprendimiento, productos y catálogo (ver presentation.ts). */
export const isRestaurant = (b: Pick<Business, 'mainCategory' | 'category'>) => restaurantOf(b);

/**
 * Color de fondo y del círculo interior de la portada de un negocio: uno por categoría
 * principal (Beta 2.1). Antes dependía de la categoría vieja y había colores sueltos por negocio.
 */
export const businessCover = (b: Classified) => {
  const { cover, inner } = visualOf(b);
  return { cover, inner };
};

/**
 * Reseñas mínimas para aparecer en "Lo más destacado". Con 1 o 2 reseñas, llamar
 * a un negocio "el mejor" sería engañoso.
 */
export const MIN_REVIEWS_FOR_RANKING = 5;

// --- Menú digital (migración 0014) ---------------------------------------------------------------

/** Secciones sugeridas para el menú de un restaurante (el negocio puede escribir otra). */
export const MENU_SECTIONS = ['Entradas', 'Platos fuertes', 'Sopas', 'Para compartir', 'Bebidas', 'Postres'];

/** Precio máximo razonable para un producto (evita errores de digitación como $ 70000000). */
export const MAX_PRICE_COP = 5_000_000;

/**
 * Agrupa los productos por sección, en el orden del menú: primero las secciones sugeridas en su
 * orden, luego las propias del negocio y al final los que no tienen sección ("Más del menú").
 * Dentro de cada sección: disponibles primero, luego por orden y nombre.
 */
export function groupMenu(products: Product[]): { section: string | null; items: Product[] }[] {
  const key = (p: Product) => p.section?.trim() || null;
  const sections = [...new Set(products.map(key))];
  const rank = (s: string | null) => (s === null ? 1000 : MENU_SECTIONS.indexOf(s) >= 0 ? MENU_SECTIONS.indexOf(s) : 100);
  sections.sort((a, b) => rank(a) - rank(b) || (a ?? '').localeCompare(b ?? '', 'es'));
  return sections.map((section) => ({
    section,
    items: products
      .filter((p) => key(p) === section)
      .sort((a, b) => Number(b.available) - Number(a.available) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'es')),
  }));
}
