// Opciones de un producto (tamaño, sabor, presentación), cada una con su precio. Migración 0028.
import { colors, fonts, radius, spacing, typography } from '@zipa/shared';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { type } from './kit';

/** Una opción tal como se escribe en el formulario. */
export interface OptionForm {
  key: string;
  name: string;
  price: string;
  available: boolean;
}
export const MAX_OPCIONES = 8;

const formatear = (precio: string) => (precio ? '$ ' + Number(precio.replace(/\D/g, '') || 0).toLocaleString('es-CO') : '');

export function OpcionesEditor({ value, onChange, word }: { value: OptionForm[]; onChange: (o: OptionForm[]) => void; word: string }) {
  const cambiar = (i: number, cambio: Partial<OptionForm>) => onChange(value.map((o, j) => (j === i ? { ...o, ...cambio } : o)));
  const mover = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= value.length) return;
    const copia = value.slice();
    [copia[i], copia[j]] = [copia[j], copia[i]];
    onChange(copia);
  };
  const agregar = () => onChange([...value, { key: `nueva-${Date.now()}`, name: '', price: '', available: true }]);

  return (
    <View style={styles.wrap}>
      <View style={{ gap: spacing.xxs }}>
        <Text style={styles.label}>Opciones (opcional)</Text>
        <Text style={type.help}>
          {word === 'plato'
            ? 'Tamaños, sabores o presentaciones del mismo plato, cada uno con su precio. Ej: Sencilla, Con queso, Mixta.'
            : 'Tallas, colores o presentaciones del mismo producto, cada una con su precio. Ej: Pequeña, Mediana, Grande.'}
          {' '}Así no tienes que crear un {word} por cada una.
        </Text>
      </View>

      {value.map((o, i) => (
        <View key={o.key} style={[styles.fila, !o.available && { opacity: 0.7 }]}>
          <View style={styles.campos}>
            <TextInput value={o.name} onChangeText={(name) => cambiar(i, { name })} placeholder={i === 0 ? 'Ej: Sencilla' : 'Nombre'} maxLength={40}
              accessibilityLabel={`Nombre de la opción ${i + 1}`} style={[styles.input, { flexGrow: 1.5 }]} placeholderTextColor={colors.textMuted} />
            <TextInput value={formatear(o.price)} onChangeText={(t) => cambiar(i, { price: t.replace(/\D/g, '') })} placeholder="$ 0" keyboardType="number-pad"
              accessibilityLabel={`Precio de la opción ${i + 1}`} style={[styles.input, { flexGrow: 1 }]} placeholderTextColor={colors.textMuted} />
          </View>
          <View style={styles.acciones}>
            <Pressable accessibilityRole="switch" accessibilityState={{ checked: o.available }} accessibilityLabel={`${o.name || 'Opción'} disponible`}
              onPress={() => cambiar(i, { available: !o.available })} style={[styles.dispo, !o.available && styles.dispoOff]}>
              <Text style={[styles.dispoText, !o.available && { color: colors.textMuted }]}>{o.available ? 'Disponible' : 'No disponible'}</Text>
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable accessibilityRole="button" accessibilityLabel="Subir opción" disabled={i === 0} onPress={() => mover(i, -1)} style={[styles.icono, i === 0 && { opacity: 0.3 }]} hitSlop={4}>
              <ArrowUp size={18} color={colors.text} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Bajar opción" disabled={i === value.length - 1} onPress={() => mover(i, 1)} style={[styles.icono, i === value.length - 1 && { opacity: 0.3 }]} hitSlop={4}>
              <ArrowDown size={18} color={colors.text} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={`Quitar ${o.name || 'opción'}`} onPress={() => onChange(value.filter((_, j) => j !== i))} style={styles.icono} hitSlop={4}>
              <X size={18} color={colors.danger} />
            </Pressable>
          </View>
        </View>
      ))}

      {value.length < MAX_OPCIONES ? (
        <Pressable accessibilityRole="button" onPress={agregar} style={({ pressed }) => [styles.agregar, pressed && { opacity: 0.85 }]}>
          <Plus size={18} color={colors.primary} />
          <Text style={styles.agregarText}>{value.length ? 'Agregar otra opción' : 'Agregar opciones'}</Text>
        </Pressable>
      ) : (
        <Text style={type.help}>Llegaste al máximo de {MAX_OPCIONES} opciones.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  label: { ...typography.label, fontFamily: fonts.bold, color: colors.text },
  fila: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.sm, gap: spacing.xs },
  campos: { flexDirection: 'row', gap: spacing.xs },
  input: { flexBasis: 0, minWidth: 0, minHeight: 46, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.inputBorder, backgroundColor: colors.background, paddingHorizontal: spacing.sm, ...typography.body, color: colors.text },
  acciones: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  dispo: { minHeight: 34, paddingHorizontal: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.chipIdle, justifyContent: 'center' },
  dispoOff: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  dispoText: { ...typography.caption, fontFamily: fonts.bold, color: colors.primary },
  icono: { width: 38, height: 38, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  agregar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 48, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary },
  agregarText: { ...typography.label, fontFamily: fonts.bold, color: colors.primary },
});
