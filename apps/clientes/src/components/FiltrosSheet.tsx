import { colors, fonts, radius, spacing, typography, type CategoryNode, type SearchOrder } from '@zipa/shared';
import { X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const ORDENES: { id: SearchOrder; label: string }[] = [
  { id: 'relevancia', label: 'Más relevantes' },
  { id: 'calificacion', label: 'Mejor calificados' },
  { id: 'recientes', label: 'Más nuevos' },
];

type Filtro = { subcategory: string | null; order: SearchOrder };

/**
 * Panel de filtros desde abajo: todas las subcategorías a la vista (en varias líneas) y el orden.
 * Se elige en borrador y se aplica con «Ver N lugares»; `contar` dice cuántos habría antes de aplicar.
 */
export function FiltrosSheet({ visible, subs, valor, onCerrar, onAplicar, contar }: {
  visible: boolean;
  subs: CategoryNode[];
  valor: Filtro;
  onCerrar: () => void;
  onAplicar: (f: Filtro) => void;
  contar: (f: Filtro) => Promise<{ n: number; mas: boolean }>;
}) {
  const insets = useSafeAreaInsets();
  // El borrador arranca en el filtro actual: quien lo usa le cambia la `key` al abrirlo, así vuelve a empezar.
  const [borrador, setBorrador] = useState<Filtro>(valor);
  // Conteo marcado con el borrador que lo pidió: si no coincide con el actual, está cargando.
  const clave = `${borrador.subcategory ?? ''}|${borrador.order}`;
  const [resultado, setResultado] = useState<{ clave: string; c: { n: number; mas: boolean } | null } | null>(null);
  const conteo = resultado?.clave === clave ? resultado.c : null;

  useEffect(() => {
    if (!visible) return;
    let viejo = false;
    contar(borrador).then((c) => { if (!viejo) setResultado({ clave, c }); }).catch(() => { if (!viejo) setResultado({ clave, c: null }); });
    return () => { viejo = true; };
  }, [visible, borrador, contar, clave]);

  const textoBoton = conteo === null ? 'Ver resultados'
    : conteo.n === 0 ? 'Sin resultados'
      : `Ver ${conteo.n}${conteo.mas ? '+' : ''} ${conteo.n === 1 ? 'lugar' : 'lugares'}`;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCerrar} statusBarTranslucent>
      <Pressable style={styles.fondo} onPress={onCerrar} accessibilityLabel="Cerrar filtros" />
      <View style={[styles.hoja, { paddingBottom: spacing.lg + insets.bottom }]}>
        <View style={styles.agarre} />
        <View style={styles.cabeza}>
          <Text style={styles.titulo} accessibilityRole="header">Filtros</Text>
          <Pressable onPress={onCerrar} accessibilityRole="button" accessibilityLabel="Cerrar" hitSlop={8} style={styles.cerrar}>
            <X size={20} color={colors.text} />
          </Pressable>
        </View>

        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: spacing.lg }} showsVerticalScrollIndicator={false}>
          <View style={{ gap: spacing.sm }}>
            <Text style={styles.grupo}>Categoría</Text>
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Categoría">
              {[{ id: null as string | null, name: 'Todo' }, ...subs].map((c) => {
                const on = c.id === borrador.subcategory;
                return (
                  <Pressable key={c.id ?? 'todo'} accessibilityRole="radio" accessibilityState={{ checked: on }}
                    onPress={() => setBorrador((b) => ({ ...b, subcategory: c.id }))}
                    style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && { opacity: 0.85 }]}>
                    <Text style={[styles.chipText, on && styles.chipTextOn]}>{c.name}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ gap: spacing.xs }}>
            <Text style={styles.grupo}>Ordenar por</Text>
            <View accessibilityRole="radiogroup" accessibilityLabel="Ordenar por">
              {ORDENES.map((o) => {
                const on = o.id === borrador.order;
                return (
                  <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: on }}
                    onPress={() => setBorrador((b) => ({ ...b, order: o.id }))} style={styles.opcion}>
                    <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioPunto} />}</View>
                    <Text style={styles.opcionText}>{o.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </ScrollView>

        <View style={styles.acciones}>
          <Pressable accessibilityRole="button" onPress={() => setBorrador({ subcategory: null, order: 'relevancia' })} style={[styles.boton, styles.botonSec]}>
            <Text style={[styles.botonText, { color: colors.text }]}>Limpiar</Text>
          </Pressable>
          <Pressable accessibilityRole="button" disabled={conteo?.n === 0} onPress={() => onAplicar(borrador)}
            style={[styles.boton, styles.botonPri, conteo?.n === 0 && { opacity: 0.5 }]}>
            {conteo === null ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.botonText}>{textoBoton}</Text>}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: 'rgba(10,30,29,0.45)' },
  hoja: { backgroundColor: colors.background, borderTopLeftRadius: radius.lg * 1.5, borderTopRightRadius: radius.lg * 1.5, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: spacing.md, maxHeight: '85%' },
  agarre: { alignSelf: 'center', width: 40, height: 4, borderRadius: radius.pill, backgroundColor: colors.border },
  cabeza: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titulo: { ...typography.title, color: colors.text },
  cerrar: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  grupo: { ...typography.label, fontFamily: fonts.bold, color: colors.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  chip: { minHeight: 44, paddingHorizontal: spacing.md, justifyContent: 'center', borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.label, fontFamily: fonts.bold, color: colors.text },
  chipTextOn: { color: '#FFFFFF' },
  opcion: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.inputBorder, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary },
  radioPunto: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.primary },
  opcionText: { ...typography.body, color: colors.text },
  acciones: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  boton: { minHeight: 50, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  botonSec: { flex: 1, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border },
  botonPri: { flex: 2, backgroundColor: colors.primary },
  botonText: { ...typography.label, fontFamily: fonts.bold, color: '#FFFFFF' },
});
