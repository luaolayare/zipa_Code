import type { SupabaseClient } from '@supabase/supabase-js';

import { createTracker, type KeyValueStore } from './analytics';
import { emptyLinks, type BusinessLinks, type DeliveryMode } from './contact';
import { INBOX_TABS, inboxQuery, type InboxTab, type RejectReason, type Reservation, type ReservationRequest, type ReservationSettings, type ReservationStatus } from './reservations';
import { DEMO_CATEGORIES, MIN_REVIEWS_FOR_RANKING, normalize } from './categories';
import { DEMO_BUSINESSES, DEMO_PRODUCTS, DEMO_REVIEWS } from './demo';
import type { ConsentInput } from './legal';
import { OffensiveTextError, findOffensiveWords } from './moderation';
import { ZIPAQUIRA, municipio as municipioPorCodigo, type EstadoCiudad } from './territorio';
import type { Business, BusinessType, PromoPopup, Category, CategoryNode, MainCategory, Product, ProductPhoto, Review, ReviewStatus, SearchOptions } from './types';

/** Cédula o NIT sin puntos ni espacios: "1.234.567" → "1234567", "900.123.456-7" → "900123456-7". */
export const normalizeIdNumber = (raw: string) => raw.replace(/[^0-9-]/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');

/** true si parece una cédula o un NIT válido (misma regla que la base de datos). */
export const isValidIdNumber = (raw: string) => /^[0-9]{6,12}(-[0-9])?$/.test(normalizeIdNumber(raw));

/** Compilación de producción sin las variables de Supabase. */
export class MissingBackendError extends Error {
  constructor() {
    super('Faltan EXPO_PUBLIC_SUPABASE_URL y EXPO_PUBLIC_SUPABASE_ANON_KEY en esta compilación.');
    this.name = 'MissingBackendError';
  }
}

export type ReportTargetType = 'review' | 'business' | 'user';
export type ReportReason = 'ofensivo' | 'falso' | 'spam' | 'datos_personales' | 'otro';

export const REPORT_REASONS: { id: ReportReason; label: string }[] = [
  { id: 'ofensivo', label: 'Es ofensivo, acosa o discrimina' },
  { id: 'falso', label: 'Es falso o engañoso' },
  { id: 'spam', label: 'Es publicidad o spam' },
  { id: 'datos_personales', label: 'Muestra datos personales de alguien' },
  { id: 'otro', label: 'Otro motivo' },
];

export interface ReportInput {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details?: string;
}

// Reservas (migración 0019): las funciones del servidor responden con mensajes ya escritos para la
// persona (códigos 22023 y 42501). Esos se muestran tal cual; cualquier otro error, con uno general.
const reservationError = (error: { code?: string; message: string }, fallback: string) =>
  new Error(['22023', '42501', 'P0001'].includes(error.code ?? '') ? error.message : fallback);

const RESERVATION_SELECT = '*, reservation_items(product_id, name, quantity, unit_price_cop)';

const toReservation = (r: any): Reservation => ({
  id: r.id,
  code: r.code,
  businessId: r.business_id,
  customerId: r.customer_id,
  startsAt: r.starts_at,
  partySize: r.party_size,
  contactName: r.contact_name,
  contactWhatsapp: r.contact_whatsapp,
  tablePreference: r.table_preference ?? null,
  notes: r.notes ?? null,
  status: r.status as ReservationStatus,
  respondBy: r.respond_by,
  rejectReason: (r.reject_reason ?? null) as RejectReason | null,
  rejectNote: r.reject_note ?? null,
  cancelledBy: r.cancelled_by ?? null,
  cancelReason: r.cancel_reason ?? null,
  decidedAt: r.decided_at ?? null,
  createdAt: r.created_at,
  items: (r.reservation_items ?? []).map((i: any) => ({ productId: i.product_id ?? null, name: i.name, quantity: i.quantity, unitPriceCop: i.unit_price_cop ?? null })),
});

// Las filas llegan de Supabase sin tipos generados; se convierten aquí al modelo de la app.
const toBusiness = (r: any): Business => ({
  id: r.id,
  ownerId: r.owner_id,
  name: r.name,
  type: r.type,
  category: r.category,
  subcategoryId: r.subcategory_id ?? null,
  mainCategory: r.main_category ?? r.subcategory?.parent_id ?? null,
  subcategoryName: r.subcategory_name ?? r.subcategory?.name ?? null,
  tags: r.tags ?? (Array.isArray(r.business_tags) ? r.business_tags.map((t: { category_id: string }) => t.category_id) : []),
  logoUrl: r.logo_url ?? null,
  address: r.address,
  hours: r.hours,
  whatsapp: r.whatsapp,
  status: r.status,
  rating: r.rating == null ? null : Number(r.rating),
  reviewCount: r.review_count ?? 0,
  specialty: r.specialty ?? null,
  priceLevel: r.price_level ?? null,
  distanceM: null, // pendiente: calcular con la ubicación del cliente
  productCount: r.product_count ?? 0,
  reviewNote: r.review_note ?? null,
  municipioCodigo: r.municipio_codigo ?? ZIPAQUIRA,
  municipio: r.municipio ?? municipioPorCodigo(r.municipio_codigo ?? ZIPAQUIRA)?.nombre ?? '',
  departamento: r.departamento ?? municipioPorCodigo(r.municipio_codigo ?? ZIPAQUIRA)?.departamento ?? '',
  latitud: r.latitud == null ? null : Number(r.latitud),
  longitud: r.longitud == null ? null : Number(r.longitud),
});

const toProduct = (r: any): Product => ({
  id: r.id,
  businessId: r.business_id,
  name: r.name,
  priceCop: r.price_cop,
  description: r.description,
  modelUrl: r.model_url,
  photoUrl: r.photo_url ?? null,
  videoPath: r.video_path ?? null,
  videoStatus: r.video_status ?? null,
  videoNote: r.video_note ?? null,
  status: r.status,
  available: r.available ?? true,
  section: r.section ?? null,
  sortOrder: r.sort_order ?? 0,
  photoLabel: r.photo_label ?? null,
  photos: ((r.product_photos ?? []) as ProductPhoto[]).slice().sort((a, b) => a.position - b.position),
  options: ((r.product_options ?? []) as any[]).slice().sort((a, b) => a.sort_order - b.sort_order)
    .map((o) => ({ id: o.id, name: o.name, priceCop: o.price_cop ?? null, available: o.available ?? true })),
});

/** Columnas de producto con sus fotos adicionales (migración 0017). */
const PRODUCT_SELECT = '*, product_photos(id, url, label, position), product_options(id, name, price_cop, available, sort_order)';

/** Foto adicional tal como la edita el negocio. */
export interface ExtraPhotoInput {
  id?: string; // ya guardada
  url?: string | null; // dirección si ya estaba guardada (o si era la principal)
  file?: LocalFile | null; // foto nueva
  label?: string | null;
}

const toReview = (r: any): Review => ({
  id: r.id,
  businessId: r.business_id,
  userId: r.user_id,
  authorName: r.author_name ?? 'Cliente',
  stars: r.stars,
  text: r.text,
  reply: r.reply,
  createdAt: r.created_at,
  status: r.status ?? 'publicada',
  visited: !!r.visited,
  photoUrl: r.photo_url ?? null,
});

/**
 * Búsqueda sobre datos en memoria con las mismas reglas que public.buscar_negocios() (0013).
 * Solo se usa en desarrollo sin Supabase y en las pruebas.
 */
export function searchDemo(
  businesses: Business[],
  { text = '', main = null, subcategory = null, order = 'relevancia', limit = 30, offset = 0, municipio = null }: SearchOptions,
  products: Product[] = DEMO_PRODUCTS,
  categories: CategoryNode[] = DEMO_CATEGORIES,
): Business[] {
  const q = normalize(text).replace(/[^a-z0-9]+/g, ' ').trim();
  const has = (value: string | null | undefined) => !!value && normalize(value).replace(/[^a-z0-9]+/g, ' ').includes(q);
  const catName = (id: string) => categories.find((c) => c.id === id)?.name;
  const rankable = (b: Business) => (b.reviewCount >= MIN_REVIEWS_FOR_RANKING ? 1 : 0);
  const list = businesses.filter(
    (b) =>
      (!municipio || b.municipioCodigo === municipio) &&
      (!main || b.mainCategory === main) &&
      (!subcategory || b.subcategoryId === subcategory || b.tags.includes(subcategory)) &&
      (!q || has(b.name) || has(b.specialty) || has(b.subcategoryName) ||
        products.some((p) => p.businessId === b.id && has(p.name)) || b.tags.some((t) => has(catName(t)))),
  );
  const byRating = (a: Business, b: Business) => rankable(b) - rankable(a) || (b.rating ?? -1) - (a.rating ?? -1) || b.reviewCount - a.reviewCount || a.name.localeCompare(b.name, 'es');
  const starts = (b: Business) => (q && normalize(b.name).startsWith(q) ? 1 : 0);
  const sorted = [...list].sort((a, b) =>
    order === 'recientes' ? 0 : order === 'calificacion' ? byRating(a, b) : starts(b) - starts(a) || byRating(a, b),
  );
  return sorted.slice(offset, offset + Math.min(Math.max(limit, 1), 50));
}

/** Archivo local elegido o grabado en el celular. */
export interface LocalFile {
  uri: string;
  mimeType?: string | null;
}

export interface ProductInput {
  name: string;
  priceCop: number | null;
  description?: string | null;
  photo?: LocalFile | null; // nueva foto (si no cambia, se omite)
  video?: LocalFile | null; // nuevo video para el 3D (si no cambia, se omite)
  available?: boolean; // por defecto, disponible
  section?: string | null; // sección del menú
  photoLabel?: string | null; // descripción de la foto principal
  photoUrl?: string | null; // principal: una foto ya guardada (al elegir otra como principal)
  extras?: ExtraPhotoInput[]; // hasta 3 fotos más; si se omite, no se tocan
  options?: ProductOptionInput[]; // opciones (tamaño, sabor…), hasta 8; si se omite, no se tocan
}

/** Opción de un producto tal como la edita el negocio (migración 0028). */
export interface ProductOptionInput {
  name: string;
  priceCop: number | null;
  available?: boolean;
}

const extFor = (mime: string, fallback: string) => {
  const sub = mime.split('/')[1] ?? fallback;
  return ({ jpeg: 'jpg', quicktime: 'mov' } as Record<string, string>)[sub] ?? sub;
};

/** Sube un archivo local a Storage y devuelve su ruta. */
async function uploadFile(db: SupabaseClient, bucket: string, path: string, file: LocalFile, fallbackMime: string) {
  const mime = file.mimeType ?? fallbackMime;
  const body = await (await fetch(file.uri)).arrayBuffer();
  const { error } = await db.storage.from(bucket).upload(path, body, { contentType: mime, upsert: false });
  if (error) {
    if (/exceeded|too large|size/i.test(error.message)) throw new Error('El archivo es demasiado pesado. Graba un video más corto o elige una foto más liviana.');
    throw new Error('No pudimos subir el archivo. Revisa tu conexión e intenta de nuevo.');
  }
  return path;
}

/** Ruta de Storage a partir de la URL pública de un archivo del bucket "productos". */
/** Ruta dentro del bucket "negocios" de un logo guardado. */
const logoPathOf = (url: string | null) => {
  const tail = url?.split('/object/public/negocios/')[1];
  return tail ? decodeURIComponent(tail) : null;
};

const publicPathOf = (url: string | null) => {
  const tail = url?.split('/object/public/productos/')[1];
  return tail ? decodeURIComponent(tail) : null;
};

/** Reseña propia con el nombre del negocio. */
export type MyReview = Review & { businessName: string };

export interface BusinessEdit {
  name?: string;
  type?: BusinessType;
  category?: Category;
  subcategoryId?: string;
  address?: string;
  hours?: string | null;
  whatsapp?: string | null;
  municipioCodigo?: string;
  latitud?: number | null; // null = quitar el punto
  longitud?: number | null;
}

export interface NewBusiness {
  name: string;
  type: BusinessType;
  subcategoryId: string;
  address: string;
  hours?: string;
  whatsapp?: string;
  municipioCodigo: string; // código DANE
  latitud?: number | null; // punto del local, solo si el negocio lo confirmó
  longitud?: number | null;
}

/** Interés de un comerciante de una ciudad que todavía no abre (sin documentos ni fotos). */
export interface CommercialInterest {
  municipioCodigo: string;
  businessName: string;
  kind: 'restaurante' | 'emprendimiento';
  contactName: string;
  whatsapp: string;
  acceptsContact: boolean;
}

export interface CityStatus {
  codigo: string;
  estado: EstadoCiudad;
}

/**
 * Acceso a datos. Con un cliente de Supabase usa la base real;
 * con null usa datos de ejemplo en memoria.
 */
export function createApi(db: SupabaseClient | null, options: { storage?: KeyValueStore | null; app?: 'clientes' | 'negocios' } = {}) {
  // Los datos de ejemplo solo existen en desarrollo. Una compilación de producción sin Supabase
  // es un error de configuración: nunca debe mostrar negocios, precios ni reseñas inventados.
  if (!db && !__DEV__) throw new MissingBackendError();

  let demoReviews = [...DEMO_REVIEWS];
  let demoProducts = [...DEMO_PRODUCTS];
  const demoConsents: (ConsentInput & { userId: string; acceptedAt: string })[] = [];
  const demoReports: (ReportInput & { reporterId: string })[] = [];
  const demoBlocks = new Set<string>(); // `${bloqueador}:${bloqueado}`
  const demoLinks = new Map<string, BusinessLinks>();

  // Analítica anónima de uso (migración 0015). En modo demo no envía nada.
  const track = createTracker(db, options.storage ?? null, options.app ?? 'clientes');

  return {
    track,
    isDemo: !db,

    /**
     * Elimina la cuenta y todo lo asociado (perfil, reseñas, negocio, productos, aceptaciones,
     * reportes, bloqueos y archivos). Lo hace la Edge Function eliminar-cuenta con permisos de servidor.
     */
    async deleteAccount(userId: string) {
      if (!db) {
        demoReviews = demoReviews.filter((r) => r.userId !== userId);
        return;
      }
      const { error } = await db.functions.invoke('eliminar-cuenta', { method: 'POST' });
      if (error) throw new Error('No pudimos eliminar tu cuenta. Intenta de nuevo o escríbenos a soporte.');
    },

    /** Reporta una reseña, un negocio o un usuario para que el equipo lo revise. */
    async report(reporterId: string, input: ReportInput) {
      if (!db) {
        demoReports.push({ ...input, reporterId });
        return;
      }
      const { error } = await db.from('reports').insert({
        reporter_id: reporterId,
        target_type: input.targetType,
        target_id: input.targetId,
        reason: input.reason,
        details: input.details?.trim() || null,
      });
      // 23505 = ya lo había reportado: para quien reporta es lo mismo.
      if (error && error.code !== '23505') throw error;
    },

    /** Deja de ver las reseñas de esa persona. */
    async blockUser(blockerId: string, blockedId: string) {
      if (!db) {
        demoBlocks.add(`${blockerId}:${blockedId}`);
        return;
      }
      const { error } = await db.from('blocks').insert({ blocker_id: blockerId, blocked_id: blockedId });
      if (error && error.code !== '23505') throw error;
    },

    async unblockUser(blockerId: string, blockedId: string) {
      if (!db) {
        demoBlocks.delete(`${blockerId}:${blockedId}`);
        return;
      }
      const { error } = await db.from('blocks').delete().eq('blocker_id', blockerId).eq('blocked_id', blockedId);
      if (error) throw error;
    },

    /** true si la persona ya aceptó la versión vigente de todos esos documentos. */
    async hasAccepted(userId: string, consents: ConsentInput[]): Promise<boolean> {
      if (!db) return consents.every((c) => demoConsents.some((d) => d.userId === userId && d.document === c.document && d.version === c.version));
      const { data, error } = await db.from('consents').select('document, version').eq('user_id', userId);
      if (error) throw error;
      return consents.every((c) => (data ?? []).some((d) => d.document === c.document && d.version === c.version));
    },

    /** Guarda la aceptación de documentos legales de alguien que ya tiene sesión. */
    async recordConsents(userId: string, consents: ConsentInput[]) {
      if (!db) {
        const acceptedAt = new Date().toISOString();
        demoConsents.push(...consents.map((c) => ({ ...c, userId, acceptedAt })));
        return;
      }
      const { error } = await db.from('consents').insert(consents.map((c) => ({ user_id: userId, document: c.document, version: c.version, app: c.app })));
      if (error) throw error;
    },

    /** Categorías y subcategorías (también las inactivas, para poder mostrar su nombre). */
    async listCategories(): Promise<CategoryNode[]> {
      if (!db) return DEMO_CATEGORIES;
      const { data, error } = await db.from('categories').select('id, parent_id, name, sort_order, active').order('sort_order');
      if (error) throw error;
      return (data ?? []).map((c) => ({ id: c.id, parentId: c.parent_id, name: c.name, sortOrder: c.sort_order, active: c.active }));
    },

    /**
     * Búsqueda y listados en el servidor (buscar_negocios, migración 0013): por nombre del negocio,
     * producto o plato, y subcategoría; con filtros y en páginas de hasta 50.
     */
    async searchBusinesses(options: SearchOptions = {}): Promise<Business[]> {
      const { text = '', main = null, subcategory = null, order = 'relevancia', limit = 30, offset = 0, municipio = null } = options;
      if (!db) return searchDemo(DEMO_BUSINESSES, { text, main, subcategory, order, limit, offset, municipio });
      const { data, error } = await db.rpc('buscar_negocios', {
        p_texto: text.trim() || null,
        p_categoria: main,
        p_subcategoria: subcategory,
        p_orden: order,
        p_limite: limit,
        p_desde: offset,
        p_municipio: municipio,
      });
      if (error) throw error;
      return ((data as unknown[]) ?? []).map(toBusiness);
    },

    /** Negocios destacados ahora mismo (suscripción), en el orden del equipo (migración 0017). */
    async featuredBusinesses(limit = 10, municipio: string | null = null): Promise<Business[]> {
      if (!db) return [];
      const { data, error } = await db.rpc('negocios_destacados', { p_limite: limit, p_municipio: municipio });
      if (error) throw error;
      return ((data as unknown[]) ?? []).map(toBusiness);
    },

    /** Pop-up publicitario vigente en la ciudad, o null (migración 0027). Nunca lanza: si falla, no hay pop-up. */
    async currentPopup(municipio: string): Promise<PromoPopup | null> {
      if (!db) return null;
      try {
        const { data, error } = await db.rpc('popup_vigente', { p_municipio: municipio });
        if (error || !data) return null;
        const p = data as { id: string; business_id: string; negocio: string; logo_url: string | null; titulo: string; texto: string | null; imagen_url: string | null; boton: string };
        return { id: p.id, businessId: p.business_id, businessName: p.negocio, logoUrl: p.logo_url, title: p.titulo, text: p.texto, imageUrl: p.imagen_url, button: p.boton };
      } catch {
        return null;
      }
    },

    /** Ciudades configuradas por el equipo y su estado (las que no están, son «próximamente»). */
    async listCityStatuses(): Promise<CityStatus[]> {
      if (!db) return [{ codigo: ZIPAQUIRA, estado: 'activa' }];
      const { data, error } = await db.from('cobertura_municipios').select('municipio_codigo, estado');
      if (error) throw error;
      return (data ?? []).map((c) => ({ codigo: c.municipio_codigo as string, estado: c.estado as EstadoCiudad }));
    },

    /** Un comerciante de una ciudad que aún no abre deja sus datos para cuando abra (no crea un negocio). */
    async registerInterest(input: CommercialInterest): Promise<{ repeated: boolean }> {
      if (!db) return { repeated: false };
      const { data, error } = await db.rpc('registrar_interes_comercial', {
        p_municipio: input.municipioCodigo,
        p_nombre_negocio: input.businessName,
        p_tipo: input.kind,
        p_nombre_contacto: input.contactName,
        p_whatsapp: input.whatsapp,
        p_acepta: input.acceptsContact,
      });
      if (error) throw new Error(error.message || 'No pudimos guardar tus datos. Intenta de nuevo.');
      return { repeated: !!(data as { repetido?: boolean } | null)?.repetido };
    },

    /** Hasta cuándo está destacado el negocio propio (null si no lo está). */
    async myFeaturedUntil(businessId: string): Promise<string | null> {
      if (!db) return null;
      const now = new Date().toISOString();
      const { data } = await db.from('featured_placements').select('ends_at').eq('business_id', businessId).lte('starts_at', now).gt('ends_at', now).order('ends_at', { ascending: false }).limit(1);
      return (data?.[0]?.ends_at as string | undefined) ?? null;
    },

    /** Cuántos negocios publicados tiene cada categoría principal (sin descargarlos). */
    async countByMainCategory(municipio: string | null = null): Promise<Record<MainCategory, number>> {
      if (!db) {
        const demoCity = DEMO_BUSINESSES.filter((b) => !municipio || b.municipioCodigo === municipio);
        return {
          emprendimientos: demoCity.filter((b) => b.mainCategory === 'emprendimientos').length,
          restaurantes: demoCity.filter((b) => b.mainCategory === 'restaurantes').length,
        };
      }
      const count = async (main: MainCategory) => {
        let q = db.from('businesses_public').select('id', { count: 'exact', head: true }).eq('main_category', main);
        if (municipio) q = q.eq('municipio_codigo', municipio);
        const { count: n, error } = await q;
        if (error) throw error;
        return n ?? 0;
      };
      const [emprendimientos, restaurantes] = await Promise.all([count('emprendimientos'), count('restaurantes')]);
      return { emprendimientos, restaurantes };
    },

    /** Etiquetas secundarias del negocio propio: reemplaza las que tenía por estas (hasta 3). */
    async setBusinessTags(businessId: string, tags: string[]) {
      if (!db) return;
      const { data, error } = await db.from('business_tags').select('category_id').eq('business_id', businessId);
      if (error) throw error;
      const current = (data ?? []).map((t) => t.category_id as string);
      const remove = current.filter((t) => !tags.includes(t));
      const add = tags.filter((t) => !current.includes(t));
      if (remove.length) {
        const { error: e } = await db.from('business_tags').delete().eq('business_id', businessId).in('category_id', remove);
        if (e) throw e;
      }
      if (add.length) {
        const { error: e } = await db.from('business_tags').insert(add.map((category_id) => ({ business_id: businessId, category_id })));
        if (e) throw new Error(e.message.includes('hasta 3') ? 'Puedes agregar hasta 3 etiquetas.' : e.message.includes('no está disponible') ? 'Una de las etiquetas ya no está disponible.' : 'No pudimos guardar las etiquetas.');
      }
    },

    async getBusiness(id: string): Promise<Business | null> {
      if (!db) return DEMO_BUSINESSES.find((b) => b.id === id) ?? null;
      const { data, error } = await db.from('businesses_public').select('*').eq('id', id).maybeSingle();
      if (error) throw error;
      return data ? toBusiness(data) : null;
    },

    /** «Contacto y entregas» del negocio (migración 0018). null si el negocio no lo ha llenado. */
    async getBusinessLinks(businessId: string): Promise<BusinessLinks | null> {
      if (!db) return demoLinks.get(businessId) ?? null;
      const { data, error } = await db
        .from('business_links')
        .select('instagram, facebook, tiktok, website, delivery_modes, delivery_note')
        .eq('business_id', businessId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        instagram: data.instagram ?? null,
        facebook: data.facebook ?? null,
        tiktok: data.tiktok ?? null,
        website: data.website ?? null,
        deliveryModes: (data.delivery_modes ?? []) as DeliveryMode[],
        deliveryNote: data.delivery_note ?? null,
      };
    },

    /**
     * Guarda «Contacto y entregas» del negocio propio. Recibe los datos ya validados con
     * validateLinks (la base repite las reglas). No devuelve el negocio a revisión.
     */
    async saveBusinessLinks(businessId: string, links: BusinessLinks) {
      if (!db) {
        demoLinks.set(businessId, { ...emptyLinks, ...links });
        return;
      }
      const row = {
        instagram: links.instagram,
        facebook: links.facebook,
        tiktok: links.tiktok,
        website: links.website,
        delivery_modes: links.deliveryModes,
        delivery_note: links.deliveryNote,
      };
      // Primero actualiza; si aún no hay fila, la crea. (Un upsert también reescribiría
      // business_id, que la base no deja cambiar: así una fila no se puede pasar a otro negocio.)
      const upd = await db.from('business_links').update(row).eq('business_id', businessId).select('business_id');
      let error = upd.error;
      if (!error && !upd.data?.length) ({ error } = await db.from('business_links').insert({ business_id: businessId, ...row }));
      if (error) {
        if (error.message.includes('palabras')) throw new Error('Revisa el texto de las condiciones: tiene palabras que no se permiten.');
        if (error.code === '23514') throw new Error('Uno de los enlaces no es válido. Revísalo e intenta de nuevo.');
        throw new Error('No pudimos guardar los datos de contacto. Intenta de nuevo.');
      }
    },

    // ---------------------------------------------------------------- Reservas (Beta 2.2) ----

    /** Configuración de reservas de un restaurante (la lee el formulario del cliente y el panel). */
    async getReservationSettings(businessId: string): Promise<ReservationSettings | null> {
      if (!db) return null; // en modo demo no hay reservas
      const [s, w, b] = await Promise.all([
        db.from('reservation_settings').select('*').eq('business_id', businessId).maybeSingle(),
        db.from('reservation_windows').select('weekday, starts, ends').eq('business_id', businessId).order('weekday').order('starts'),
        db.from('reservation_blocked_dates').select('day').eq('business_id', businessId).order('day'),
      ]);
      if (s.error) throw s.error;
      if (!s.data) return null;
      return {
        businessId,
        enabled: s.data.enabled,
        maxParty: s.data.max_party,
        minNoticeMinutes: s.data.min_notice_minutes,
        maxAdvanceDays: s.data.max_advance_days,
        responseHours: s.data.response_hours,
        slotMinutes: s.data.slot_minutes,
        instructions: s.data.instructions ?? null,
        windows: (w.data ?? []).map((x: any) => ({ weekday: x.weekday, starts: String(x.starts).slice(0, 5), ends: String(x.ends).slice(0, 5) })),
        blockedDates: (b.data ?? []).map((x: any) => x.day),
      };
    },

    /** El restaurante guarda su configuración (todo de una vez, validado en el servidor). */
    async saveReservationSettings(s: ReservationSettings) {
      if (!db) throw new Error('Las reservas necesitan conexión.');
      const { error } = await db.rpc('guardar_config_reservas', {
        p_business: s.businessId,
        p_enabled: s.enabled,
        p_max_party: s.maxParty,
        p_min_notice_minutes: s.minNoticeMinutes,
        p_max_advance_days: s.maxAdvanceDays,
        p_response_hours: s.responseHours,
        p_slot_minutes: s.slotMinutes,
        p_instructions: s.instructions,
        p_windows: s.windows,
        p_blocked: s.blockedDates,
      });
      if (error) throw reservationError(error, 'No pudimos guardar la configuración. Intenta de nuevo.');
    },

    /** Envía una solicitud. Con la misma idempotencyKey, un reintento devuelve la misma solicitud. */
    async requestReservation(req: ReservationRequest): Promise<{ id: string; code: string; status: ReservationStatus; repeated: boolean }> {
      if (!db) throw new Error('Las reservas necesitan conexión.');
      const { data, error } = await db.rpc('solicitar_reserva', {
        p_business: req.businessId,
        p_starts_at: req.startsAt,
        p_party: req.partySize,
        p_name: req.contactName,
        p_whatsapp: req.contactWhatsapp,
        p_table: req.tablePreference ?? null,
        p_notes: req.notes ?? null,
        p_items: req.items.map((i) => ({ product_id: i.productId, quantity: i.quantity })),
        p_idempotency: req.idempotencyKey,
      });
      if (error) throw reservationError(error, 'No pudimos enviar la solicitud. Revisa tu conexión e intenta de nuevo.');
      return { id: data.id, code: data.code, status: data.status, repeated: !!data.repetida };
    },

    /** Solicitudes de la persona (las más recientes primero), con el nombre del restaurante. */
    async myReservations(userId: string): Promise<Reservation[]> {
      if (!db) return [];
      const { data, error } = await db.from('reservations').select(RESERVATION_SELECT).eq('customer_id', userId).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      const list = (data ?? []).map(toReservation);
      const ids = [...new Set(list.map((r) => r.businessId))];
      if (ids.length) {
        const { data: names } = await db.from('businesses_public').select('id, name').in('id', ids);
        const byId: Record<string, string> = Object.fromEntries((names ?? []).map((b: { id: string; name: string }) => [b.id, b.name]));
        list.forEach((r) => { r.businessName = byId[r.businessId] ?? 'Restaurante'; });
      }
      return list;
    },

    /**
     * Una página de la bandeja del restaurante propio, para una pestaña (ver inboxQuery). Cada pestaña
     * trae primero lo que importa (pendientes por plazo, confirmadas por la visita más cercana) y
     * «Ver más» pide la siguiente página: un historial largo ya no tapa las solicitudes nuevas.
     */
    async businessReservationsPage(businessId: string, tab: InboxTab, offset: number, limit: number, now = new Date()): Promise<Reservation[]> {
      if (!db) return [];
      const q = inboxQuery(tab, now);
      let query = db.from('reservations').select(RESERVATION_SELECT).eq('business_id', businessId);
      query = q.orFilter ? query.or(q.orFilter) : query.in('status', q.statuses);
      if (q.startsFrom) query = query.gte('starts_at', q.startsFrom);
      const { data, error } = await query.order(q.orderBy, { ascending: q.ascending }).order('id').range(offset, offset + limit - 1);
      if (error) throw error;
      return (data ?? []).map(toReservation);
    },

    /** Cuántas solicitudes hay en cada pestaña de la bandeja (consultas de solo conteo). */
    async reservationCounts(businessId: string, now = new Date()): Promise<Record<InboxTab, number>> {
      const empty = Object.fromEntries(INBOX_TABS.map((t) => [t.id, 0])) as Record<InboxTab, number>;
      if (!db) return empty;
      const entries = await Promise.all(INBOX_TABS.map(async (t) => {
        const q = inboxQuery(t.id, now);
        let query = db.from('reservations').select('id', { count: 'exact', head: true }).eq('business_id', businessId);
        query = q.orFilter ? query.or(q.orFilter) : query.in('status', q.statuses);
        if (q.startsFrom) query = query.gte('starts_at', q.startsFrom);
        const { count, error } = await query;
        if (error) throw error;
        return [t.id, count ?? 0] as const;
      }));
      return Object.fromEntries(entries) as Record<InboxTab, number>;
    },

    /** Una solicitud con sus platos y su historial (para quien la hizo o para el restaurante). */
    async getReservation(id: string): Promise<Reservation | null> {
      if (!db) return null;
      const { data, error } = await db.from('reservations').select(`${RESERVATION_SELECT}, reservation_events(from_status, to_status, actor_role, reason, created_at)`).eq('id', id).maybeSingle();
      if (error) throw error;
      if (!data) return null;
      const r = toReservation(data);
      r.events = ((data as any).reservation_events ?? [])
        .map((e: any) => ({ fromStatus: e.from_status, toStatus: e.to_status, actorRole: e.actor_role, reason: e.reason ?? null, createdAt: e.created_at }))
        .sort((a: { createdAt: string }, b: { createdAt: string }) => a.createdAt.localeCompare(b.createdAt));
      const { data: b } = await db.from('businesses_public').select('name, whatsapp').eq('id', r.businessId).maybeSingle();
      r.businessName = b?.name ?? 'Restaurante';
      r.businessWhatsapp = b?.whatsapp ?? null;
      return r;
    },

    async confirmReservation(id: string) {
      if (!db) throw new Error('Las reservas necesitan conexión.');
      const { error } = await db.rpc('confirmar_reserva', { p_id: id });
      if (error) throw reservationError(error, 'No pudimos confirmar la reserva. Intenta de nuevo.');
    },

    async rejectReservation(id: string, reason: RejectReason, note?: string) {
      if (!db) throw new Error('Las reservas necesitan conexión.');
      const { error } = await db.rpc('rechazar_reserva', { p_id: id, p_reason: reason, p_note: note?.trim() || null });
      if (error) throw reservationError(error, 'No pudimos guardar el rechazo. Intenta de nuevo.');
    },

    /** La cancela quien la hizo o el restaurante (el servidor decide el rol por la sesión). */
    async cancelReservation(id: string, reason?: string) {
      if (!db) throw new Error('Las reservas necesitan conexión.');
      const { error } = await db.rpc('cancelar_reserva', { p_id: id, p_reason: reason?.trim() || null });
      if (error) throw reservationError(error, 'No pudimos cancelar. Intenta de nuevo.');
    },

    async markAttendance(id: string, attended: boolean) {
      if (!db) throw new Error('Las reservas necesitan conexión.');
      const { error } = await db.rpc('marcar_asistencia', { p_id: id, p_asistio: attended });
      if (error) throw reservationError(error, 'No pudimos guardar la asistencia. Intenta de nuevo.');
    },

    // ------------------------------------------------- Notificaciones push (Beta 2.2) ----

    /** Registra (o actualiza) el token de este dispositivo para la sesión actual. */
    async registerPushToken(token: string, app: 'clientes' | 'negocios', platform: 'android' | 'ios') {
      if (!db) return;
      const { error } = await db.rpc('registrar_token_push', { p_token: token, p_app: app, p_platform: platform });
      if (error) throw new Error('No pudimos activar las notificaciones. Intenta de nuevo.');
    },

    /** Este dispositivo deja de recibir avisos de esta cuenta (al cerrar sesión). */
    async unregisterPushToken(token: string) {
      if (!db) return;
      await db.rpc('desactivar_token_push', { p_token: token });
    },

    async listProducts(businessId: string): Promise<Product[]> {
      if (!db) return demoProducts.filter((p) => p.businessId === businessId);
      const { data, error } = await db.from('products').select(PRODUCT_SELECT).eq('business_id', businessId).order('sort_order').order('created_at');
      if (error) throw error;
      return (data ?? []).map(toProduct);
    },

    /** El negocio marca un producto como disponible o "no disponible hoy" (sin borrarlo). */
    async setProductAvailable(productId: string, available: boolean) {
      if (!db) {
        demoProducts = demoProducts.map((p) => (p.id === productId ? { ...p, available } : p));
        return;
      }
      const { error } = await db.from('products').update({ available }).eq('id', productId);
      if (error) throw error;
    },

    /** Cambia el nombre de una sección del catálogo en todos sus productos («» = sin sección). */
    async renameSection(businessId: string, from: string | null, to: string) {
      const nuevo = to.trim().slice(0, 40) || null;
      if (!db) {
        demoProducts = demoProducts.map((p) => (p.businessId === businessId && (p.section?.trim() || null) === from ? { ...p, section: nuevo } : p));
        return;
      }
      let q = db.from('products').update({ section: nuevo }).eq('business_id', businessId);
      q = from === null ? q.is('section', null) : q.eq('section', from);
      const { error } = await q;
      if (error) throw new Error('No pudimos cambiar el nombre de la sección. Intenta de nuevo.');
    },

    /** Un producto de un negocio publicado (o del propio negocio). */
    async getProduct(id: string): Promise<Product | null> {
      if (!db) return demoProducts.find((p) => p.id === id) ?? null;
      const { data, error } = await db.from('products').select(PRODUCT_SELECT).eq('id', id).maybeSingle();
      if (error) throw error;
      return data ? toProduct(data) : null;
    },

    /** Reseñas que escribió una persona, con el nombre del negocio (pantalla Perfil). */
    async myReviews(userId: string): Promise<MyReview[]> {
      const mine = !db
        ? demoReviews.filter((r) => r.userId === userId)
        : await (async () => {
            const { data, error } = await db.from('reviews_public').select('*').eq('user_id', userId).order('created_at', { ascending: false });
            if (error) throw error;
            return (data ?? []).map(toReview);
          })();
      if (!mine.length) return [];
      const ids = [...new Set(mine.map((r) => r.businessId))];
      let names: Record<string, string> = {};
      if (!db) names = Object.fromEntries(DEMO_BUSINESSES.map((b) => [b.id, b.name]));
      else {
        const { data } = await db.from('businesses_public').select('id, name').in('id', ids);
        names = Object.fromEntries((data ?? []).map((b: { id: string; name: string }) => [b.id, b.name]));
      }
      return mine.map((r) => ({ ...r, businessName: names[r.businessId] ?? 'Negocio' }));
    },

    /** Reseñas del negocio. Con `viewerId`, sin las de personas que esa persona bloqueó. */
    /**
     * Reseñas de un negocio, las más recientes primero. Con `page` trae solo esa página (la ficha
     * del cliente pide de a 20, ver docs/PRUEBAS_DE_CARGA.md); sin `page`, todas (panel del negocio).
     */
    async listReviews(businessId: string, viewerId?: string, page?: { limit: number; offset: number }): Promise<Review[]> {
      if (!db) {
        const all = demoReviews.filter((r) => r.businessId === businessId && !demoBlocks.has(`${viewerId}:${r.userId}`));
        return page ? all.slice(page.offset, page.offset + page.limit) : all;
      }
      // En la base, la vista reviews_public ya oculta las de usuarios bloqueados (migración 0004).
      let q = db.from('reviews_public').select('*').eq('business_id', businessId).order('created_at', { ascending: false }).order('id');
      if (page) q = q.range(page.offset, page.offset + page.limit - 1);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []).map(toReview);
    },

    /**
     * Sube el logo del negocio propio al bucket público "negocios" (carpeta del dueño), lo guarda
     * en businesses.logo_url y borra el anterior. Devuelve la dirección pública del logo.
     */
    async uploadBusinessLogo(ownerId: string, businessId: string, file: LocalFile): Promise<string> {
      if (!db) return file.uri;
      const mime = file.mimeType ?? 'image/jpeg';
      const path = await uploadFile(db, 'negocios', `${ownerId}/${businessId}/logo-${Date.now()}.${extFor(mime, 'jpg')}`, file, 'image/jpeg');
      const url = db.storage.from('negocios').getPublicUrl(path).data.publicUrl;
      const { data: before } = await db.from('businesses').select('logo_url').eq('id', businessId).maybeSingle();
      const { error } = await db.from('businesses').update({ logo_url: url }).eq('id', businessId);
      if (error) {
        await db.storage.from('negocios').remove([path]);
        throw new Error('No pudimos guardar el logo. Intenta de nuevo.');
      }
      const oldPath = logoPathOf(before?.logo_url ?? null);
      if (oldPath) await db.storage.from('negocios').remove([oldPath]);
      return url;
    },

    /** Quita el logo del negocio propio (y borra el archivo). */
    async removeBusinessLogo(businessId: string) {
      if (!db) return;
      const { data: before } = await db.from('businesses').select('logo_url').eq('id', businessId).maybeSingle();
      const { error } = await db.from('businesses').update({ logo_url: null }).eq('id', businessId);
      if (error) throw new Error('No pudimos quitar el logo. Intenta de nuevo.');
      const oldPath = logoPathOf(before?.logo_url ?? null);
      if (oldPath) await db.storage.from('negocios').remove([oldPath]);
    },

    /**
     * Crea o edita la reseña de esta persona para el negocio: hay UNA por persona y negocio
     * (migración 0011). Calificar de nuevo reemplaza estrellas y texto.
     */
    async saveMyReview(businessId: string, userId: string, authorName: string, stars: Review['stars'], text: string, photo?: LocalFile | null): Promise<ReviewStatus> {
      if (findOffensiveWords(text).length) throw new OffensiveTextError();
      if (!db) {
        demoReviews = [
          { id: String(Date.now()), businessId, userId, authorName, stars, text, reply: null, createdAt: new Date().toISOString(), status: 'publicada', photoUrl: photo?.uri ?? null },
          ...demoReviews.filter((r) => !(r.businessId === businessId && r.userId === userId)),
        ];
        return 'publicada';
      }
      // La foto va primero al bucket público "resenas", en la carpeta de quien califica.
      let photoUrl: string | null = null;
      if (photo) {
        const mime = photo.mimeType ?? 'image/jpeg';
        const path = await uploadFile(db, 'resenas', `${userId}/${businessId}/${Date.now()}.${extFor(mime, 'jpg')}`, photo, 'image/jpeg');
        photoUrl = db.storage.from('resenas').getPublicUrl(path).data.publicUrl;
      }
      const { data, error } = await db.rpc('guardar_mi_resena', { p_business: businessId, p_stars: stars, p_text: text, p_photo_url: photoUrl });
      // La base aplica el mismo filtro (trigger) por si alguien publica sin pasar por la app.
      if (error?.message?.includes('texto_ofensivo')) throw new OffensiveTextError();
      if (error) {
        // Las reglas contra el spam (migración 0012) ya vienen explicadas en español.
        const rules = ['No puedes calificar', 'Podrás calificar', 'Llegaste al máximo', 'Las cuentas con un negocio', 'Foto no válida'];
        throw new Error(rules.some((r) => error.message.includes(r)) ? error.message + '.' : 'No pudimos guardar tu reseña. Revisa tu conexión e intenta de nuevo.');
      }
      return (data as ReviewStatus) ?? 'publicada';
    },

    /**
     * Registra que esta persona abrió la ficha con el QR del negocio (token validado en el servidor).
     * Así su reseña sale con el sello "Reseña con QR", que NO prueba visita ni consumo.
     */
    async registerVisit(businessId: string, token: string): Promise<boolean> {
      if (!db) return true;
      const { data, error } = await db.rpc('registrar_visita', { p_business: businessId, p_token: token });
      return !error && data === true;
    },

    /** Código que va en el QR del negocio (solo lo ve su dueño). */
    async myQrToken(businessId: string): Promise<string | null> {
      if (!db) return 'demo';
      const { data } = await db.from('business_qr').select('token').eq('business_id', businessId).maybeSingle();
      return (data?.token as string | undefined) ?? null;
    },

    /** La reseña que esta persona ya dejó en el negocio, si existe. */
    async getMyReview(businessId: string, userId: string): Promise<Review | null> {
      if (!db) return demoReviews.find((r) => r.businessId === businessId && r.userId === userId) ?? null;
      const { data, error } = await db.from('reviews_public').select('*').eq('business_id', businessId).eq('user_id', userId).maybeSingle();
      if (error) throw error;
      return data ? toReview(data) : null;
    },

    /**
     * Enlace temporal (1 hora) para reproducir el video de un producto. Solo funciona si el equipo
     * aprobó el video y el negocio está publicado, o si quien lo pide es su dueño o el equipo.
     */
    async videoUrl(path: string): Promise<string | null> {
      if (!db) return null;
      const { data, error } = await db.storage.from('videos').createSignedUrl(path, 3600);
      return error ? null : data.signedUrl;
    },

    async myBusiness(ownerId: string): Promise<Business | null> {
      if (!db) return null;
      const { data, error } = await db
        .from('businesses')
        .select('*, subcategory:categories!businesses_subcategory_id_fkey(name, parent_id), business_tags(category_id)')
        .eq('owner_id', ownerId)
        .maybeSingle();
      if (error) throw error;
      return data ? toBusiness({ ...data, rating: null, review_count: 0, product_count: 0 }) : null;
    },

    async registerBusiness(ownerId: string, input: NewBusiness): Promise<string> {
      if (!db) return 'demo-' + Date.now();
      const { data, error } = await db
        .from('businesses')
        // La base pone la categoría vieja a partir de la subcategoría (trigger businesses_clasificar).
        .insert({ owner_id: ownerId, name: input.name, type: input.type, subcategory_id: input.subcategoryId, address: input.address, hours: input.hours, whatsapp: input.whatsapp, status: 'borrador', municipio_codigo: input.municipioCodigo, latitud: input.latitud ?? null, longitud: input.longitud ?? null })
        .select('id')
        .single();
      if (error) throw error;
      return data.id as string;
    },

    /**
     * Guarda la verificación: la foto va al bucket privado "verificaciones" en la carpeta del dueño
     * y la cédula/NIT a business_verifications (solo la ve el dueño). La foto se borra al terminar
     * la revisión (Edge Function revisar-negocio).
     */
    async saveVerification(ownerId: string, businessId: string, photo: { uri: string; mimeType?: string | null }, idNumber: string) {
      const cleanId = normalizeIdNumber(idNumber);
      if (!db) return;
      const mime = photo.mimeType ?? 'image/jpeg';
      const ext = mime.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg';
      const path = `${ownerId}/${businessId}/local-${Date.now()}.${ext}`;
      const body = await (await fetch(photo.uri)).arrayBuffer();
      const { error: uploadError } = await db.storage.from('verificaciones').upload(path, body, { contentType: mime, upsert: false });
      if (uploadError) throw new Error('No pudimos subir la foto de tu local. Revisa tu conexión e intenta de nuevo.');
      const { error } = await db.from('business_verifications').upsert({ business_id: businessId, photo_path: path, id_number: cleanId });
      if (error) {
        await db.storage.from('verificaciones').remove([path]); // no dejar fotos sueltas
        throw error;
      }
    },

    /** Productos del negocio propio (incluye los de un negocio aún no publicado). */
    async myProducts(businessId: string): Promise<Product[]> {
      if (!db) return demoProducts.filter((p) => p.businessId === businessId);
      const { data, error } = await db.from('products').select(PRODUCT_SELECT).eq('business_id', businessId).order('sort_order').order('created_at');
      if (error) throw error;
      return (data ?? []).map(toProduct);
    },

    /**
     * Crea o actualiza un producto del negocio propio. La foto va al bucket público "productos"
     * y el video (sin sonido) al privado "videos", ambos en la carpeta del dueño.
     * El modelo 3D lo genera después el servidor a partir del video.
     */
    async saveProduct(ownerId: string, businessId: string, input: ProductInput, productId?: string): Promise<Product> {
      const fields = {
        name: input.name.trim(),
        price_cop: input.priceCop,
        description: input.description?.trim() || null,
        available: input.available ?? true,
        section: input.section?.trim() || null,
        photo_label: input.photoLabel?.trim() || null,
      };
      if (!db) {
        const existing = demoProducts.find((p) => p.id === productId);
        const p: Product = {
          id: productId ?? 'demo-p-' + Date.now(),
          businessId,
          name: fields.name,
          priceCop: fields.price_cop,
          description: fields.description,
          modelUrl: existing?.modelUrl ?? null,
          photoUrl: input.photo?.uri ?? existing?.photoUrl ?? null,
          videoPath: input.video?.uri ?? existing?.videoPath ?? null,
          videoStatus: input.video ? 'pendiente' : existing?.videoStatus ?? null,
          videoNote: input.video ? null : existing?.videoNote ?? null,
          status: 'procesando',
          available: fields.available,
          section: fields.section,
          sortOrder: existing?.sortOrder ?? 0,
          photoLabel: fields.photo_label,
          photos: input.extras
            ? input.extras.slice(0, 3).map((e, i) => ({ id: e.id ?? `demo-f-${Date.now()}-${i}`, url: e.file?.uri ?? e.url ?? '', label: e.label?.trim() || null, position: i + 1 }))
            : existing?.photos ?? [],
          options: input.options
            ? input.options.slice(0, 8).filter((o) => o.name.trim()).map((o, i) => ({ id: `demo-o-${Date.now()}-${i}`, name: o.name.trim(), priceCop: o.priceCop, available: o.available ?? true }))
            : existing?.options ?? [],
        };
        if (!input.photo && input.photoUrl) p.photoUrl = input.photoUrl;
        demoProducts = [...demoProducts.filter((x) => x.id !== p.id), p];
        return p;
      }

      let id = productId;
      let old: Product | null = null;
      if (id) {
        const { data, error } = await db.from('products').select(PRODUCT_SELECT).eq('id', id).single();
        if (error) throw error;
        old = toProduct(data);
        const { error: e2 } = await db.from('products').update(fields).eq('id', id);
        if (e2) throw e2;
      } else {
        const { data, error } = await db.from('products').insert({ business_id: businessId, ...fields }).select('id').single();
        if (error) throw error;
        id = data.id as string;
      }

      const folder = `${ownerId}/${businessId}/${id}`;
      const patch: Record<string, string> = {};
      const toRemove: { bucket: string; path: string }[] = [];
      // Fotos que siguen en uso después de guardar (la principal y las adicionales que quedan):
      // ninguna de ellas se borra aunque cambie de lugar.
      const keptUrls = new Set<string>([input.photoUrl, ...(input.extras ?? []).map((e) => e.url)].filter((u): u is string => !!u));
      if (input.photo) {
        const mime = input.photo.mimeType ?? 'image/jpeg';
        const path = await uploadFile(db, 'productos', `${folder}/foto-${Date.now()}.${extFor(mime, 'jpg')}`, input.photo, 'image/jpeg');
        patch.photo_url = db.storage.from('productos').getPublicUrl(path).data.publicUrl;
      } else if (input.photoUrl && input.photoUrl !== old?.photoUrl) {
        patch.photo_url = input.photoUrl; // otra foto ya guardada pasa a ser la principal
      }
      if (patch.photo_url && old?.photoUrl && !keptUrls.has(old.photoUrl)) {
        const oldPath = publicPathOf(old.photoUrl);
        if (oldPath) toRemove.push({ bucket: 'productos', path: oldPath });
      }
      if (input.video) {
        const mime = input.video.mimeType ?? 'video/mp4';
        patch.video_path = await uploadFile(db, 'videos', `${folder}/video-${Date.now()}.${extFor(mime, 'mp4')}`, input.video, 'video/mp4');
        if (old?.videoPath) toRemove.push({ bucket: 'videos', path: old.videoPath });
      }
      if (Object.keys(patch).length) {
        const { error } = await db.from('products').update(patch).eq('id', id);
        if (error) throw error;
      }

      // Fotos adicionales: primero se quitan las que ya no están (el máximo es 3) y luego se
      // guardan las demás en su orden.
      if (input.extras) {
        const extras = input.extras.slice(0, 3);
        const mainNow = patch.photo_url ?? old?.photoUrl ?? null;
        const keepIds = new Set(extras.map((e) => e.id).filter(Boolean));
        for (const ph of old?.photos ?? []) {
          if (keepIds.has(ph.id)) continue;
          const { error } = await db.from('product_photos').delete().eq('id', ph.id);
          if (error) throw error;
          if (ph.url !== mainNow && !keptUrls.has(ph.url)) {
            const path = publicPathOf(ph.url);
            if (path) toRemove.push({ bucket: 'productos', path });
          }
        }
        for (let i = 0; i < extras.length; i++) {
          const e = extras[i];
          let url = e.url ?? null;
          if (e.file) {
            const mime = e.file.mimeType ?? 'image/jpeg';
            const path = await uploadFile(db, 'productos', `${folder}/extra-${Date.now()}-${i}.${extFor(mime, 'jpg')}`, e.file, 'image/jpeg');
            url = db.storage.from('productos').getPublicUrl(path).data.publicUrl;
          }
          if (!url) continue;
          const row = { url, label: e.label?.trim() || null, position: i + 1 };
          const { error } = e.id
            ? await db.from('product_photos').update(row).eq('id', e.id)
            : await db.from('product_photos').insert({ product_id: id, ...row });
          if (error) throw new Error(error.message.includes('hasta 4 fotos') ? 'Cada producto puede tener hasta 4 fotos.' : 'No pudimos guardar las fotos. Intenta de nuevo.');
        }
      }

      // Opciones (migración 0028): se reemplazan completas, en el orden en que las dejó el negocio.
      if (input.options) {
        const { error: eDel } = await db.from('product_options').delete().eq('product_id', id);
        if (eDel) throw new Error('No pudimos guardar las opciones. Intenta de nuevo.');
        const filas = input.options.slice(0, 8).filter((o) => o.name.trim())
          .map((o, i) => ({ product_id: id, name: o.name.trim().slice(0, 40), price_cop: o.priceCop, available: o.available ?? true, sort_order: i }));
        if (filas.length) {
          const { error: eIns } = await db.from('product_options').insert(filas);
          if (eIns) throw new Error(eIns.message.includes('hasta 8') ? 'Un producto puede tener hasta 8 opciones.' : 'No pudimos guardar las opciones. Intenta de nuevo.');
        }
      }

      // Los archivos reemplazados ya no se usan: se borran (si falla, no afecta al producto).
      for (const f of toRemove) await db.storage.from(f.bucket).remove([f.path]);

      const { data, error } = await db.from('products').select(PRODUCT_SELECT).eq('id', id).single();
      if (error) throw error;
      return toProduct(data);
    },

    /** Borra un producto propio con su foto y su video. */
    async deleteProduct(product: Product) {
      if (!db) {
        demoProducts = demoProducts.filter((p) => p.id !== product.id);
        return;
      }
      const { error } = await db.from('products').delete().eq('id', product.id);
      if (error) throw error;
      const photos = [product.photoUrl, ...product.photos.map((p) => p.url)].map(publicPathOf).filter((p): p is string => !!p);
      if (photos.length) await db.storage.from('productos').remove(photos);
      if (product.videoPath) await db.storage.from('videos').remove([product.videoPath]);
    },

    /**
     * Edita los datos del negocio propio. Si ya estaba publicado y cambia nombre, dirección, tipo
     * o categoría, la base lo devuelve a revisión (migración 0009). Devuelve el negocio actualizado.
     */
    async updateBusiness(businessId: string, edit: BusinessEdit): Promise<Business> {
      if (!db) throw new Error('Sin conexión a la base de datos.');
      const row: Record<string, unknown> = {};
      if (edit.name !== undefined) row.name = edit.name.trim();
      if (edit.type !== undefined) row.type = edit.type;
      if (edit.subcategoryId !== undefined) row.subcategory_id = edit.subcategoryId;
      else if (edit.category !== undefined) row.category = edit.category;
      if (edit.address !== undefined) row.address = edit.address.trim();
      if (edit.hours !== undefined) row.hours = edit.hours?.trim() || null;
      if (edit.whatsapp !== undefined) row.whatsapp = edit.whatsapp?.trim() || null;
      if (edit.municipioCodigo !== undefined) row.municipio_codigo = edit.municipioCodigo;
      if (edit.latitud !== undefined) { row.latitud = edit.latitud; row.longitud = edit.longitud ?? null; }
      const { data, error } = await db.from('businesses').update(row).eq('id', businessId).select('*, subcategory:categories!businesses_subcategory_id_fkey(name, parent_id), business_tags(category_id)').single();
      if (error) throw error;
      return toBusiness({ ...data, rating: null, review_count: 0, product_count: 0 });
    },

    /** El negocio responde (o corrige su respuesta a) una reseña. Vacío = quitar la respuesta. */
    async replyToReview(reviewId: string, reply: string) {
      const text = reply.trim();
      if (text && findOffensiveWords(text).length) throw new OffensiveTextError();
      if (!db) {
        demoReviews = demoReviews.map((r) => (r.id === reviewId ? { ...r, reply: text || null } : r));
        return;
      }
      const { data, error } = await db
        .from('reviews')
        .update({ reply: text || null, replied_at: text ? new Date().toISOString() : null })
        .eq('id', reviewId)
        .select('id');
      if (error) throw error;
      if (!data?.length) throw new Error('No pudimos guardar tu respuesta. Intenta de nuevo.');
    },

    async submitForReview(businessId: string) {
      if (!db) return;
      const { error } = await db.from('businesses').update({ status: 'en_revision' }).eq('id', businessId);
      if (error) throw error;
    },
  };
}

export type Api = ReturnType<typeof createApi>;
