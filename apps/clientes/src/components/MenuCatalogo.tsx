import { colors, fonts, groupMenu, productWord, radius, spacing, typography, type Business, type Product } from '@zipa/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ProductCard } from './ProductCard';

const VISIBLES = 4; // productos por sección antes de «Ver los N»
export const ALTO_BARRA = 60; // alto de la barra fija de secciones

type Medible = { measureInWindow: (cb: (x: number, y: number) => void) => void } | null;
export type Seccion = { clave: string; nombre: string; n: number };
/** Posiciones dentro del contenido de la ficha (no de la pantalla), para la barra fija. */
export type MapaMenu = { tabsY: number; finY: number; y: Record<string, number> };

/** Pestañas de secciones: dentro del menú y, al bajar, como barra fija arriba de la ficha. */
export function SeccionesBarra({ secciones, activa, onElegir, fija }: { secciones: Seccion[]; activa?: string | null; onElegir: (clave: string) => void; fija?: boolean }) {
  const filaRef = useRef<{ scrollTo: (o: { x: number; animated: boolean }) => void } | null>(null);
  const xs = useRef<Record<string, number>>({});
  // La pestaña activa siempre queda a la vista.
  useEffect(() => {
    if (fija && activa && xs.current[activa] !== undefined) filaRef.current?.scrollTo({ x: Math.max(0, xs.current[activa] - spacing.lg), animated: true });
  }, [fija, activa]);
  return (
    <ScrollView ref={filaRef as never} horizontal showsHorizontalScrollIndicator={false} style={fija ? undefined : styles.tabsWrap}
      contentContainerStyle={styles.tabs} accessibilityLabel="Secciones del menú">
      {secciones.map((s) => {
        const on = s.clave === activa;
        return (
          <Pressable key={s.clave} onLayout={(e) => { xs.current[s.clave] = e.nativeEvent.layout.x; }} accessibilityRole="button"
            accessibilityState={{ selected: on }} accessibilityLabel={`Ir a ${s.nombre}, ${s.n}`} onPress={() => onElegir(s.clave)}
            style={({ pressed }) => [styles.tab, on && styles.tabOn, pressed && { opacity: 0.85 }]}>
            <Text style={[styles.tabText, on && styles.tabTextOn]}>{s.nombre}</Text>
            <Text style={[styles.tabCount, on && styles.tabTextOn]}>{s.n}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * Menú o catálogo ordenado: pestañas con las secciones y, en cada sección, los primeros 4 productos
 * con un botón para ver el resto. Así la ficha no se vuelve una lista eterna.
 * La ficha le pasa cómo leer su desplazamiento (`getScrollY`) y cómo ir a una altura (`irA`);
 * el menú le devuelve dónde quedó cada sección (`onMapa`) para mostrar la barra fija.
 */
export function MenuCatalogo({ products, business, getScrollY, irA, onMapa }: {
  products: Product[];
  business: Business;
  getScrollY: () => number;
  irA: (yContenido: number) => void;
  onMapa: (mapa: MapaMenu | null, secciones: Seccion[]) => void;
}) {
  const grupos = groupMenu(products);
  const [abiertas, setAbiertas] = useState<Record<string, boolean>>({});
  const refs = useRef<Record<string, Medible>>({});
  const tabsRef = useRef<Medible>(null);
  const finRef = useRef<Medible>(null);
  const mapa = useRef<MapaMenu>({ tabsY: 0, finY: 0, y: {} });
  const palabra = productWord(business);
  const plural = /[aeiou]$/.test(palabra) ? `${palabra}s` : `${palabra}es`;
  const secciones: Seccion[] = grupos.map(({ section, items }) => ({ clave: section ?? 'sin-seccion', nombre: section ?? 'Más del menú', n: items.length }));
  const conPestanas = grupos.length > 1;

  // Mide todo en coordenadas del contenido: posición en pantalla + lo que ya se desplazó la ficha.
  const medir = useCallback(() => {
    if (!conPestanas) return onMapa(null, []);
    const base = getScrollY();
    const m: MapaMenu = { tabsY: 0, finY: 0, y: {} };
    const pendientes = [tabsRef.current, finRef.current, ...secciones.map((s) => refs.current[s.clave])].filter(Boolean).length;
    let listos = 0;
    const listo = () => { if (++listos === pendientes) { mapa.current = m; onMapa(m, secciones); } };
    tabsRef.current?.measureInWindow((_x, y) => { m.tabsY = base + y; listo(); });
    finRef.current?.measureInWindow((_x, y) => { m.finY = base + y; listo(); });
    secciones.forEach((s) => refs.current[s.clave]?.measureInWindow((_x, y) => { m.y[s.clave] = base + y; listo(); }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conPestanas, getScrollY, onMapa, products]);

  const saltar = (clave: string) => {
    const y = mapa.current.y[clave];
    if (y !== undefined) irA(y);
  };

  return (
    <View style={{ gap: spacing.lg }} onLayout={() => setTimeout(medir, 50)}>
      {conPestanas && (
        <View ref={(r) => { tabsRef.current = r as never; }} collapsable={false}>
          <SeccionesBarra secciones={secciones} onElegir={saltar} />
        </View>
      )}

      {grupos.map(({ section, items }, g) => {
        const clave = section ?? 'sin-seccion';
        const abierta = !!abiertas[clave];
        const visibles = abierta ? items : items.slice(0, VISIBLES);
        const ocultos = items.length - VISIBLES;
        return (
          <View key={clave} ref={(r) => { refs.current[clave] = r as never; }} collapsable={false} style={{ gap: spacing.sm }}>
            {(section || conPestanas) && (
              <View style={styles.cabeza}>
                <Text style={styles.seccion} accessibilityRole="header">{section ?? 'Más del menú'}</Text>
                <Text style={styles.cuenta}>{items.length}</Text>
              </View>
            )}
            <View style={styles.grid}>
              {visibles.map((p, i) => <ProductCard key={p.id} product={p} business={business} seed={g * 10 + i} />)}
            </View>
            {ocultos > 0 && (
              <Pressable accessibilityRole="button" onPress={() => {
                setAbiertas((a) => ({ ...a, [clave]: !abierta }));
                if (abierta) saltar(clave); // al cerrar, vuelve al título de la sección
              }} style={({ pressed }) => [styles.verMas, pressed && { opacity: 0.85 }]}>
                <Text style={styles.verMasText}>
                  {abierta ? 'Ver menos' : `Ver los ${items.length} ${items.length === 1 ? palabra : plural}${section ? ` de ${section}` : ''}`}
                </Text>
              </Pressable>
            )}
          </View>
        );
      })}
      <View ref={(r) => { finRef.current = r as never; }} collapsable={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  tabsWrap: { marginHorizontal: -spacing.lg },
  tabs: { paddingHorizontal: spacing.lg, gap: spacing.xs, alignItems: 'center' },
  tab: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 40, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border },
  tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { ...typography.label, fontFamily: fonts.bold, color: colors.text },
  tabCount: { ...typography.caption, fontFamily: fonts.bold, color: colors.textMuted },
  tabTextOn: { color: '#FFFFFF' },
  cabeza: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  seccion: { ...typography.overline, marginTop: spacing.xxs },
  cuenta: { ...typography.caption, color: colors.textMuted },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  verMas: { minHeight: 46, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  verMasText: { ...typography.label, fontFamily: fonts.bold, color: colors.primary },
});
