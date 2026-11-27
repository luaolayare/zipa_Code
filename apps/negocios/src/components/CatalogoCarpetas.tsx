// Catálogo del panel por carpetas: una por sección, que se abre y se cierra, con «Agregar a esta sección»
// y la opción de cambiarle el nombre. Así el negocio no ve una lista eterna de productos.
import { colors, fonts, groupMenu, radius, spacing, typography, type Classified, type Product } from '@zipa/shared';
import { Check, ChevronDown, ChevronRight, Pencil, Plus, X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ProductRow } from './PanelPieces';

const SIN_SECCION = 'Sin sección';

export function CatalogoCarpetas({ products, business, word, onOpen, onToggle, onAdd, onRename }: {
  products: Product[];
  business: Classified;
  word: string;
  onOpen: (p: Product) => void;
  onToggle: (p: Product) => void;
  onAdd: (section: string | null) => void;
  onRename: (from: string | null, to: string) => Promise<void>;
}) {
  const grupos = groupMenu(products);
  // Con pocos productos todo empieza abierto; con muchos, solo la primera carpeta.
  const [abiertas, setAbiertas] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(grupos.map((g, i) => [g.section ?? '', products.length <= 8 || i === 0])));
  const [editando, setEditando] = useState<{ clave: string; texto: string } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const guardarNombre = async (from: string | null) => {
    if (!editando) return;
    const texto = editando.texto.trim();
    if (texto.length > 40) return setError('El nombre de la sección es muy largo (máximo 40).');
    if ((texto || null) === from) return setEditando(null);
    setGuardando(true);
    setError('');
    try {
      await onRename(from, texto);
      setEditando(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos cambiar el nombre.');
    } finally {
      setGuardando(false);
    }
  };

  return (
    <View style={{ gap: spacing.sm }}>
      {grupos.map(({ section, items }) => {
        const clave = section ?? '';
        const abierta = abiertas[clave] ?? true;
        const nombre = section ?? SIN_SECCION;
        const enEdicion = editando?.clave === clave;
        const conOpciones = items.filter((p) => p.options.length > 0).length;
        return (
          <View key={clave} style={styles.carpeta}>
            {enEdicion ? (
              <View style={styles.cabeza}>
                <TextInput autoFocus value={editando.texto} onChangeText={(t) => setEditando({ clave, texto: t })} maxLength={40}
                  placeholder="Nombre de la sección" placeholderTextColor={colors.textMuted} accessibilityLabel={`Nuevo nombre para ${nombre}`}
                  style={styles.input} onSubmitEditing={() => guardarNombre(section)} returnKeyType="done" />
                {guardando ? <ActivityIndicator color={colors.primary} /> : (
                  <>
                    <Pressable accessibilityRole="button" accessibilityLabel="Guardar nombre" onPress={() => guardarNombre(section)} style={styles.icono} hitSlop={4}>
                      <Check size={20} color={colors.success} />
                    </Pressable>
                    <Pressable accessibilityRole="button" accessibilityLabel="Cancelar" onPress={() => { setEditando(null); setError(''); }} style={styles.icono} hitSlop={4}>
                      <X size={20} color={colors.textMuted} />
                    </Pressable>
                  </>
                )}
              </View>
            ) : (
              <View style={styles.cabeza}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: abierta }} accessibilityLabel={`${nombre}, ${items.length} ${items.length === 1 ? word : `${word}s`}`}
                  onPress={() => setAbiertas((a) => ({ ...a, [clave]: !abierta }))} style={styles.titulo}>
                  {abierta ? <ChevronDown size={20} color={colors.text} /> : <ChevronRight size={20} color={colors.text} />}
                  <Text style={[styles.nombre, !section && { color: colors.textMuted }]} numberOfLines={1}>{nombre}</Text>
                  <Text style={styles.cuenta}>{items.length}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={section ? `Cambiar el nombre de ${nombre}` : 'Ponerles una sección'}
                  onPress={() => { setEditando({ clave, texto: section ?? '' }); setError(''); }} style={styles.icono} hitSlop={4}>
                  <Pencil size={18} color={colors.textMuted} />
                </Pressable>
              </View>
            )}
            {!abierta && !enEdicion && (
              <Text style={styles.resumen} numberOfLines={1}>
                {items.slice(0, 3).map((p) => p.name).join(' · ')}{items.length > 3 ? ' · …' : ''}{conOpciones ? `  ·  ${conOpciones} con opciones` : ''}
              </Text>
            )}
            {enEdicion && !!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
            {enEdicion && !section && <Text style={styles.resumen}>Los {items.length} {word}s sin sección quedarán en la que escribas.</Text>}
            {abierta && (
              <View>
                {items.map((p, i) => (
                  <ProductRow key={p.id} grouped inFolder first={i === 0} product={p} business={business} onPress={() => onOpen(p)} onToggleAvailable={() => onToggle(p)} />
                ))}
                <Pressable accessibilityRole="button" onPress={() => onAdd(section)} style={({ pressed }) => [styles.agregar, pressed && { opacity: 0.8 }]}>
                  <Plus size={18} color={colors.primary} />
                  <Text style={styles.agregarText}>{section ? `Agregar a ${section}` : `Agregar ${word}`}</Text>
                </Pressable>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  carpeta: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  cabeza: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm, minHeight: 56 },
  titulo: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 56 },
  nombre: { ...typography.subtitle, color: colors.text, flexShrink: 1 },
  cuenta: { ...typography.caption, fontFamily: fonts.bold, color: colors.textMuted, backgroundColor: colors.chipIdle, paddingHorizontal: spacing.xs, paddingVertical: 2, borderRadius: radius.pill, overflow: 'hidden' },
  icono: { width: 40, height: 40, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  resumen: { ...typography.caption, color: colors.textMuted, paddingHorizontal: spacing.md, paddingBottom: spacing.sm, marginTop: -spacing.xs },
  input: { flex: 1, minHeight: 44, borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.primary, paddingHorizontal: spacing.sm, ...typography.body, color: colors.text },
  error: { ...typography.caption, color: colors.danger, paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  agregar: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 50, paddingHorizontal: spacing.md, borderTopWidth: 1, borderTopColor: colors.border },
  agregarText: { ...typography.label, fontFamily: fonts.bold, color: colors.primary },
});
