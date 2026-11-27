import { colors, radius, spacing, type Business } from '@zipa/shared';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { openBusiness } from './BusinessRow';
import { CarouselCard } from './CarouselCard';

const CARD = 210; // ancho de CarouselCard
const PASO = CARD + spacing.sm;
const INTERVALO = 4000; // avanza solo cada 4 s
const PAUSA_TRAS_TOQUE = 8000; // si la persona lo mueve, espera antes de seguir solo

/** Slider de «Destacados»: se detiene en cada tarjeta, avanza solo, se pausa al tocarlo y muestra puntos. */
export function FeaturedSlider({ businesses, onPressBusiness }: { businesses: Business[]; onPressBusiness?: (b: Business) => void }) {
  const ref = useRef<{ scrollTo: (o: { x: number; animated: boolean }) => void } | null>(null);
  const [actual, setActual] = useState(0);
  const indice = useRef(0);
  const pausadoHasta = useRef(0);
  // Mientras la fila avanza sola, Android usa el primer toque para frenarla y la tarjeta no recibe el toque.
  // Por eso, si el toque llega durante ese movimiento, se abre a mano la tarjeta que quedó bajo el dedo.
  const animandoHasta = useRef(0);
  const offsetX = useRef(0);
  const toque = useRef<{ t: number; x: number; y: number; animando: boolean } | null>(null);
  const [reducirMovimiento, setReducirMovimiento] = useState(false);

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReducirMovimiento).catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReducirMovimiento);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (businesses.length < 2 || reducirMovimiento) return;
    const t = setInterval(() => {
      if (Date.now() < pausadoHasta.current) return;
      const siguiente = (indice.current + 1) % businesses.length;
      animandoHasta.current = Date.now() + 700;
      ref.current?.scrollTo({ x: siguiente * PASO, animated: true });
    }, INTERVALO);
    return () => clearInterval(t);
  }, [businesses.length, reducirMovimiento]);

  const alDesplazar = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    offsetX.current = contentOffset.x;
    // Al final la fila no puede correrse una tarjeta entera: si llegó al tope, cuenta como la última.
    const alFinal = contentOffset.x >= contentSize.width - layoutMeasurement.width - 4;
    const i = alFinal ? businesses.length - 1 : Math.max(0, Math.min(businesses.length - 1, Math.round(contentOffset.x / PASO)));
    if (i !== indice.current) {
      indice.current = i;
      setActual(i);
    }
  };
  const pausar = () => { pausadoHasta.current = Date.now() + PAUSA_TRAS_TOQUE; };

  return (
    <View>
      <ScrollView
        ref={ref as never}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={PASO}
        decelerationRate="fast"
        disableIntervalMomentum
        onScroll={alDesplazar}
        scrollEventThrottle={32}
        onScrollBeginDrag={pausar}
        onTouchStart={(e) => { pausar(); toque.current = { t: Date.now(), x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, animando: Date.now() < animandoHasta.current }; }}
        onTouchEnd={(e) => {
          const t = toque.current;
          toque.current = null;
          if (!t?.animando || Date.now() - t.t > 350) return;
          if (Math.abs(e.nativeEvent.pageX - t.x) > 12 || Math.abs(e.nativeEvent.pageY - t.y) > 12) return;
          const i = Math.floor((offsetX.current + e.nativeEvent.pageX - spacing.lg) / PASO);
          const b = businesses[i];
          if (b && (offsetX.current + e.nativeEvent.pageX - spacing.lg) - i * PASO <= CARD) { onPressBusiness?.(b); openBusiness(b.id); }
        }}
        style={styles.carousel}
        contentContainerStyle={styles.content}>
        {businesses.map((b) => <CarouselCard key={b.id} business={b} badge="Destacado" onPress={() => onPressBusiness?.(b)} />)}
      </ScrollView>
      {businesses.length > 1 && (
        <View style={styles.puntos} accessibilityLabel={`Destacado ${actual + 1} de ${businesses.length}`}>
          {businesses.map((b, i) => <View key={b.id} style={[styles.punto, i === actual && styles.puntoActivo]} />)}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  carousel: { marginHorizontal: -spacing.lg },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxs, gap: spacing.sm },
  puntos: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: spacing.sm },
  punto: { width: 6, height: 6, borderRadius: radius.pill, backgroundColor: colors.border },
  puntoActivo: { width: 18, backgroundColor: colors.primary },
});
