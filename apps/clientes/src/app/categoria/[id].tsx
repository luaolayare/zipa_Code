// Una categoría principal (Emprendimientos o Restaurantes) con sus subcategorías.
import { MAIN_CATEGORIES, colors, fonts, subcategoriesOf, useAuth, type Business, type CategoryNode, type MainCategory, type SearchOrder, radius, spacing, typography } from '@zipa/shared';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react-native';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BackButton } from '@/components/BackButton';
import { BusinessRow } from '@/components/BusinessRow';
import { FiltrosSheet, ORDENES } from '@/components/FiltrosSheet';
import { useCiudad } from '@/lib/ciudad';

const PAGE = 20;

export default function Categoria() {
  const { id, sub } = useLocalSearchParams<{ id: string; sub?: string }>();
  const main = (MAIN_CATEGORIES.find((m) => m.id === id) ?? MAIN_CATEGORIES[0]);
  const { api } = useAuth();
  const insets = useSafeAreaInsets();

  const [subs, setSubs] = useState<CategoryNode[]>([]);
  const [subcategory, setSubcategory] = useState<string | null>(sub ?? null);
  const [order, setOrder] = useState<SearchOrder>('relevancia');
  // Resultado de la última consulta, marcado con su filtro (key) y su intento: si no coincide con
  // el filtro actual, la pantalla está cargando. Así las respuestas viejas nunca tapan las nuevas.
  const { codigo: municipio, municipio: ciudad } = useCiudad();
  const key = `${municipio}|${main.id}|${subcategory ?? ''}|${order}`;
  const [attempt, setAttempt] = useState(0);
  const [page, setPage] = useState<{ key: string; attempt: number; list: Business[]; more: boolean; error: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [aperturas, setAperturas] = useState(0); // cada vez que se abre el panel, arranca con el filtro actual
  // Fila de categorías: se corre sola para que la elegida quede a la vista (también si se eligió en el panel).
  const filaRef = useRef<{ scrollTo: (o: { x: number; animated: boolean }) => void } | null>(null);
  const posiciones = useRef<Record<string, number>>({});
  useEffect(() => {
    const x = posiciones.current[subcategory ?? 'todo'];
    if (x !== undefined) filaRef.current?.scrollTo({ x: Math.max(0, x - spacing.xs), animated: true });
  }, [subcategory, subs]);
  const filtroActual = useMemo(() => ({ subcategory, order }), [subcategory, order]);
  // Cuántos lugares habría con un filtro, para el botón «Ver N lugares» del panel.
  const contar = useCallback(async (f: { subcategory: string | null; order: SearchOrder }) => {
    const r = await api.searchBusinesses({ main: main.id, subcategory: f.subcategory, order: f.order, limit: PAGE, municipio });
    return { n: r.length, mas: r.length === PAGE };
  }, [api, main.id, municipio]);

  // Analítica: categoría principal o subcategoría consultada.
  useEffect(() => { api.track('category_view', { category: subcategory ?? main.id }); }, [api, main.id, subcategory]);

  useEffect(() => {
    api.listCategories().then((all) => setSubs(subcategoriesOf(all, main.id as MainCategory))).catch(() => setSubs([]));
  }, [api, main.id]);

  // Primera página de cada filtro.
  useEffect(() => {
    let stale = false;
    api.searchBusinesses({ main: main.id, subcategory, order, limit: PAGE, municipio })
      .then((list) => { if (!stale) setPage({ key, attempt, list, more: list.length === PAGE, error: false }); })
      .catch(() => { if (!stale) setPage({ key, attempt, list: [], more: false, error: true }); });
    return () => { stale = true; };
  }, [api, main.id, subcategory, order, key, attempt, municipio]);

  const ready = page?.key === key && page.attempt === attempt;
  const list = ready ? page.list : [];
  const more = ready && page.more;
  const status: 'cargando' | 'listo' | 'error' = !ready ? 'cargando' : page.error ? 'error' : 'listo';

  // Siguiente página: se pide desde el botón "Ver más" (no desde un efecto).
  const loadMore = useCallback(() => {
    if (!page) return;
    const forKey = key;
    setLoadingMore(true);
    setMoreError(false);
    api.searchBusinesses({ main: main.id, subcategory, order, limit: PAGE, offset: page.list.length, municipio })
      .then((next) => {
        setPage((p) => (!p || p.key !== forKey) ? p : { ...p, list: [...p.list, ...next.filter((b) => !p.list.some((x) => x.id === b.id))], more: next.length === PAGE });
      })
      .catch(() => setMoreError(true))
      .finally(() => setLoadingMore(false));
  }, [api, page, key, main.id, subcategory, order, municipio]);

  // Ordenar por calificación solo tiene sentido si hay negocios con reseñas suficientes.
  const subName = subs.find((s) => s.id === subcategory)?.name;
  const ordenNombre = ORDENES.find((o) => o.id === order)?.label ?? '';
  const nFiltros = (subcategory ? 1 : 0) + (order !== 'relevancia' ? 1 : 0);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: spacing.xxl + insets.bottom }]} showsVerticalScrollIndicator={false}>
        <View style={styles.head}>
          <BackButton />
          <View style={{ flex: 1, gap: spacing.xxs }}>
            <Text style={styles.title} accessibilityRole="header">{main.name}</Text>
            <Text style={styles.sub} numberOfLines={2}>En {ciudad.nombre} · {main.description}</Text>
          </View>
        </View>

        <View style={styles.fila}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Filtros${nFiltros ? `, ${nFiltros} activos` : ''}`} onPress={() => { setAperturas((n) => n + 1); setFiltrosAbiertos(true); }}
          style={({ pressed }) => [styles.chip, styles.chipFiltros, pressed && { opacity: 0.85 }]}>
          <SlidersHorizontal size={18} color={colors.text} />
          <Text style={styles.chipText}>Filtros{nFiltros ? ` (${nFiltros})` : ''}</Text>
        </Pressable>
        <ScrollView ref={filaRef as never} horizontal showsHorizontalScrollIndicator={false} style={styles.chipsWrap} contentContainerStyle={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Subcategorías">
          {[{ id: null as string | null, name: 'Todo' }, ...subs].map((c) => {
            const on = c.id === subcategory;
            return (
              <Pressable key={c.id ?? 'todo'} onLayout={(e) => { posiciones.current[c.id ?? 'todo'] = e.nativeEvent.layout.x; }} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => setSubcategory(c.id)} style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.85 }]}>
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{c.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        </View>

        {nFiltros > 0 && (
          <View style={styles.activos}>
            {!!subName && (
              <Pressable accessibilityRole="button" accessibilityLabel={`Quitar filtro ${subName}`} onPress={() => setSubcategory(null)} style={styles.activo}>
                <Text style={styles.activoText}>{subName}</Text><X size={14} color={colors.text} />
              </Pressable>
            )}
            {order !== 'relevancia' && (
              <Pressable accessibilityRole="button" accessibilityLabel={`Quitar orden ${ordenNombre}`} onPress={() => setOrder('relevancia')} style={styles.activo}>
                <Text style={styles.activoText}>{ordenNombre}</Text><X size={14} color={colors.text} />
              </Pressable>
            )}
          </View>
        )}

        <FiltrosSheet key={aperturas} visible={filtrosAbiertos} subs={subs} valor={filtroActual} contar={contar}
          onCerrar={() => setFiltrosAbiertos(false)}
          onAplicar={(f) => { setSubcategory(f.subcategory); setOrder(f.order); setFiltrosAbiertos(false); }} />

        {status === 'cargando' ? (
          <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.xxxl }} accessibilityLabel="Cargando negocios" />
        ) : status === 'error' ? (
          <View style={styles.empty} accessibilityRole="alert">
            <Text style={styles.emptyTitle}>No pudimos cargar la información</Text>
            <Text style={styles.emptyText}>Revisa tu conexión e inténtalo de nuevo.</Text>
            <Pressable accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)} style={styles.button}>
              <Text style={styles.buttonText}>Intentar de nuevo</Text>
            </Pressable>
          </View>
        ) : list.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>{subName ? `Aún no hay negocios en ${subName}` : `Aún no hay ${main.name.toLowerCase()}`}</Text>
            <Text style={styles.emptyText}>Estamos sumando lugares en {ciudad.nombre}. Mira otra subcategoría o vuelve pronto.</Text>
          </View>
        ) : (
          <View style={styles.list} accessibilityLiveRegion="polite">
            <Text style={styles.count}>{list.length}{more ? '+' : ''} {list.length === 1 ? 'lugar' : 'lugares'}{subName ? ` en ${subName}` : ''}</Text>
            {list.map((b) => <BusinessRow key={b.id} business={b} variant="result" />)}
            {moreError && <Text style={styles.error} accessibilityRole="alert">No pudimos cargar más. Intenta de nuevo.</Text>}
            {more && (
              <Pressable accessibilityRole="button" onPress={loadMore} disabled={loadingMore} style={[styles.button, styles.moreButton]}>
                {loadingMore ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.buttonText}>Ver más</Text>}
              </Pressable>
            )}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { padding: spacing.lg, gap: spacing.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { ...typography.title, color: colors.text },
  sub: { ...typography.body, color: colors.textMuted },

  fila: { flexDirection: 'row', alignItems: 'center', marginRight: -spacing.lg },
  chipsWrap: { flex: 1 },
  chips: { paddingLeft: spacing.xs, paddingRight: spacing.lg, gap: spacing.xs },
  chip: { minHeight: 44, paddingHorizontal: spacing.md, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.label, fontFamily: fonts.bold, color: colors.text },
  chipTextOn: { color: '#FFFFFF' },

  chipFiltros: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs, backgroundColor: colors.chipIdle },
  activos: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: -spacing.xs },
  activo: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs, minHeight: 34, paddingHorizontal: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.chipIdle },
  activoText: { ...typography.caption, fontFamily: fonts.bold, color: colors.text },

  list: { gap: spacing.sm },
  count: { ...typography.caption, fontFamily: fonts.semibold, color: colors.textMuted },
  empty: { backgroundColor: colors.surface, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.inputBorder, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.xs, alignItems: 'center' },
  emptyTitle: { ...typography.label, fontFamily: fonts.bold, color: colors.text, textAlign: 'center' },
  emptyText: { ...typography.caption, fontFamily: fonts.regular, color: colors.textMuted, textAlign: 'center' },
  error: { ...typography.label, color: colors.danger, textAlign: 'center' },
  button: { marginTop: spacing.xs, minHeight: 46, paddingHorizontal: spacing.lg, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  moreButton: { alignSelf: 'stretch' },
  buttonText: { ...typography.label, fontFamily: fonts.bold, color: '#FFFFFF' },
});
