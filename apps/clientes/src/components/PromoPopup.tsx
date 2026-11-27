import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors, fonts, radius, sizes, spacing, typography, useAuth, type PromoPopup as Popup } from '@zipa/shared';
import { X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { openBusiness } from './BusinessRow';

/** Como máximo un pop-up por persona cada 72 horas (propuesta comercial, nov 2026). */
const CADA_MS = 72 * 60 * 60 * 1000;
const CLAVE = 'zipa:popup-ultimo';

/**
 * Pop-up publicitario de la ciudad (migración 0027). Lo programa el equipo: uno por municipio y día.
 * Se identifica como «Publicidad», se cierra con un toque y nunca bloquea la app si algo falla.
 */
export function PromoPopup({ municipio, activa }: { municipio: string; activa: boolean }) {
  const { api } = useAuth();
  const [popup, setPopup] = useState<Popup | null>(null);

  useEffect(() => {
    if (!activa) return;
    let vigente = true;
    (async () => {
      const ultimo = Number(await AsyncStorage.getItem(CLAVE).catch(() => null)) || 0;
      if (Date.now() - ultimo < CADA_MS) return;
      const p = await api.currentPopup(municipio);
      if (!vigente || !p) return;
      // Pequeña espera para no tapar la carga del inicio.
      setTimeout(() => {
        if (!vigente) return;
        setPopup(p);
        AsyncStorage.setItem(CLAVE, String(Date.now())).catch(() => {});
        api.track('popup_view', { businessId: p.businessId });
      }, 900);
    })();
    return () => { vigente = false; };
  }, [api, municipio, activa]);

  if (!popup) return null;
  const cerrar = () => setPopup(null);
  const abrir = () => {
    api.track('popup_click', { businessId: popup.businessId });
    setPopup(null);
    openBusiness(popup.businessId);
  };

  return (
    <Modal transparent animationType="fade" visible onRequestClose={cerrar} statusBarTranslucent>
      <Pressable style={styles.fondo} onPress={cerrar} accessibilityLabel="Cerrar publicidad">
        <Pressable style={styles.tarjeta} onPress={() => {}} accessibilityViewIsModal>
          <View style={styles.cabecera}>
            {popup.imageUrl ? (
              <Image source={{ uri: popup.imageUrl }} style={styles.imagen} resizeMode="cover" accessibilityLabel={`Imagen de ${popup.businessName}`} />
            ) : (
              <View style={styles.sinImagen}>
                {popup.logoUrl
                  ? <Image source={{ uri: popup.logoUrl }} style={styles.logo} accessibilityLabel={`Logo de ${popup.businessName}`} />
                  : <Text style={styles.inicial}>{popup.businessName.slice(0, 1)}</Text>}
              </View>
            )}
            <Text style={styles.etiqueta}>Publicidad</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Cerrar" onPress={cerrar} hitSlop={10} style={({ pressed }) => [styles.cerrar, pressed && styles.presionado]}>
              <X size={18} color={colors.text} strokeWidth={2.6} />
            </Pressable>
          </View>
          <View style={styles.cuerpo}>
            <Text style={styles.negocio}>{popup.businessName}</Text>
            <Text style={styles.titulo} accessibilityRole="header">{popup.title}</Text>
            {!!popup.text && <Text style={styles.texto}>{popup.text}</Text>}
            <Pressable accessibilityRole="button" onPress={abrir} style={({ pressed }) => [styles.boton, pressed && styles.presionado]}>
              <Text style={styles.botonTexto}>{popup.button}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={cerrar} hitSlop={6} style={styles.ahoraNo}>
              <Text style={styles.ahoraNoTexto}>Ahora no</Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fondo: { flex: 1, backgroundColor: 'rgba(10, 30, 31, 0.62)', alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  tarjeta: { width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radius.xl, overflow: 'hidden' },
  cabecera: { height: 170, backgroundColor: colors.primary },
  imagen: { width: '100%', height: '100%' },
  sinImagen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  logo: { width: 104, height: 104, borderRadius: 52, borderWidth: 4, borderColor: 'rgba(255,255,255,0.9)', backgroundColor: '#FFFFFF' },
  inicial: { fontFamily: fonts.display, fontSize: 56, color: colors.accent },
  etiqueta: { position: 'absolute', left: spacing.sm, top: spacing.sm, ...typography.caption, fontFamily: fonts.bold, color: colors.text, backgroundColor: colors.accent, paddingHorizontal: spacing.xs, paddingVertical: 2, borderRadius: radius.pill, overflow: 'hidden' },
  cerrar: { position: 'absolute', right: spacing.sm, top: spacing.sm, width: sizes.touchMin, height: sizes.touchMin, borderRadius: radius.pill, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center' },
  cuerpo: { padding: spacing.lg, gap: spacing.xs },
  negocio: { ...typography.caption, fontFamily: fonts.bold, color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.6 },
  titulo: { ...typography.title, color: colors.text },
  texto: { ...typography.body, color: colors.textBody },
  boton: { marginTop: spacing.sm, minHeight: sizes.button, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg },
  botonTexto: { ...typography.subtitle, color: '#FFFFFF' },
  ahoraNo: { alignSelf: 'center', paddingVertical: spacing.xs, minHeight: sizes.touchMin, justifyContent: 'center' },
  ahoraNoTexto: { ...typography.label, color: colors.textMuted },
  presionado: { opacity: 0.85 },
});
