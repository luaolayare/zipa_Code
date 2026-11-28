import { Button, TextField, colors, digitoVerificacionNit, documentoError, documentoGuardado, fonts, radius, spacing, typography, type TipoDocumento } from '@zipa/shared';
import { router } from 'expo-router';
import { Camera, Check, ImageIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { Notice, type } from '@/components/kit';
import { pickPhoto, takePhoto, type MediaResult } from '@/components/media';
import { Page } from '@/components/Page';
import { useRegistro } from '@/components/RegistroContext';
import { StepHeader } from '@/components/StepHeader';

// Paso 3: verificación. La foto y la cédula/NIT solo las ve el equipo de revisión;
// la foto se guarda en un espacio privado y se borra al terminar la revisión.
export default function Verificacion() {
  const { draft, update } = useRegistro();
  const [error, setError] = useState('');
  // Cédula o NIT: se elige primero y cada uno acepta solo su formato. Se guarda como «1234567890» o «900123456-7».
  const [tipo, setTipo] = useState<TipoDocumento>(draft.idNumber.includes('-') ? 'nit' : 'cedula');
  const numero = draft.idNumber.split('-')[0] ?? '';
  const dv = draft.idNumber.split('-')[1] ?? '';
  const ponerDocumento = (t: TipoDocumento, n: string, d: string) => {
    update({ idNumber: t === 'cedula' ? n : `${n}-${d}`, verificationSaved: false });
    setError('');
  };
  const nitCompleto = tipo === 'nit' && numero.length === 9;
  const dvMal = nitCompleto && dv !== '' && Number(dv) !== digitoVerificacionNit(numero);

  const apply = (r: MediaResult) => {
    if (!r) return;
    if ('error' in r) return setError(r.error);
    update({ photoUri: r.file.uri, photoMimeType: r.file.mimeType ?? 'image/jpeg', verificationSaved: false });
    setError('');
  };

  const next = () => {
    if (!draft.photoUri) return setError('Sube una foto de tu local o puesto.');
    const e = documentoError(tipo, numero, dv);
    if (e) return setError(e);
    update({ idNumber: documentoGuardado(tipo, numero, dv) });
    setError('');
    router.push('/registro/productos');
  };

  const done = !!draft.photoUri;

  return (
    <Page>
      <StepHeader step={3} title="Verificación" />
      <Text style={type.body}>Para que los turistas confíen, solo publicamos negocios reales. Revisamos cada negocio antes de publicarlo.</Text>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={done ? 'Foto del local cargada. Tocar para tomar otra' : 'Tomar foto de tu local o puesto'}
        onPress={async () => apply(await takePhoto('verificacion'))}
        style={({ pressed }) => [styles.drop, done && styles.dropDone, pressed && { opacity: 0.85 }]}>
        <View style={[styles.dropIcon, done && { backgroundColor: colors.success }]}>
          {done ? <Check size={30} color="#FFFFFF" strokeWidth={3} /> : <Camera size={28} color={colors.text} />}
        </View>
        <View style={{ flex: 1, gap: spacing.xxs }}>
          <Text style={type.subtitle}>Foto de tu local o puesto</Text>
          <Text style={type.caption}>{done ? 'Foto cargada. Toca para tomar otra.' : 'Toca para tomarla con la cámara.'}</Text>
        </View>
      </Pressable>
      {done && <Image resizeMethod="resize" source={{ uri: draft.photoUri! }} style={styles.preview} accessibilityLabel="Foto de tu local que enviarás a revisión" />}
      <Pressable accessibilityRole="button" onPress={async () => apply(await pickPhoto('verificacion'))} style={styles.alt} hitSlop={6}>
        <ImageIcon size={20} color={colors.primary} />
        <Text style={styles.altText}>Elegir una foto que ya tengo</Text>
      </Pressable>
      <Text style={type.help}>Solo la ve el equipo de revisión y se borra cuando terminamos de revisar.</Text>

      <View style={{ gap: spacing.sm }}>
        <Text style={styles.label}>Documento del responsable</Text>
        <View style={styles.tipos} accessibilityRole="radiogroup" accessibilityLabel="Tipo de documento">
          {([['cedula', 'Cédula'], ['nit', 'NIT']] as const).map(([t, nombre]) => {
            const on = tipo === t;
            return (
              <Pressable key={t} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { if (!on) { setTipo(t); ponerDocumento(t, '', ''); } }}
                style={[styles.tipo, on && styles.tipoOn]}>
                <Text style={[styles.tipoText, on && { color: '#FFFFFF' }]}>{nombre}</Text>
              </Pressable>
            );
          })}
        </View>
        {tipo === 'cedula' ? (
          <TextField
            label="Número de cédula"
            value={numero}
            onChangeText={(t) => ponerDocumento('cedula', t.replace(/\D/g, '').slice(0, 10), '')}
            keyboardType="number-pad"
            maxLength={10}
            placeholder="Ej: 1012345678"
            hint="Solo números, sin puntos (6 a 10 dígitos)."
          />
        ) : (
          <View style={styles.nit}>
            <View style={{ flex: 1 }}>
              <TextField
                label="NIT"
                value={numero}
                onChangeText={(t) => ponerDocumento('nit', t.replace(/\D/g, '').slice(0, 9), dv)}
                keyboardType="number-pad"
                maxLength={9}
                placeholder="Ej: 900123456"
              />
            </View>
            <Text style={styles.guion}>-</Text>
            <View style={{ width: 84 }}>
              <TextField
                label="DV"
                value={dv}
                onChangeText={(t) => ponerDocumento('nit', numero, t.replace(/\D/g, '').slice(0, 1))}
                keyboardType="number-pad"
                maxLength={1}
                placeholder="0"
              />
            </View>
          </View>
        )}
        {tipo === 'nit' && (
          <Text style={[type.help, dvMal && { color: colors.danger }]}>
            {dvMal ? 'El dígito de verificación no coincide con el NIT. Revisa los números en tu RUT.' : '9 números y, aparte, el dígito de verificación (DV): el número después del guion en tu RUT.'}
          </Text>
        )}
        <Text style={type.help}>Solo lo ve el equipo de revisión. Nunca se muestra a los clientes.</Text>
      </View>
      <Notice>No necesitas Cámara de Comercio para empezar. Los emprendimientos informales también pueden registrarse.</Notice>
      {!!error && <Text style={type.error} accessibilityRole="alert">{error}</Text>}
      <Button title="Seguir" onPress={next} />
    </Page>
  );
}

const styles = StyleSheet.create({
  drop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, borderRadius: radius.xl, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.inputBorder, backgroundColor: colors.surface },
  dropDone: { borderColor: colors.success },
  dropIcon: { width: 60, height: 60, borderRadius: radius.lg, backgroundColor: colors.chipIdle, alignItems: 'center', justifyContent: 'center' },
  preview: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg, backgroundColor: colors.stage3d },
  alt: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start', minHeight: 40 },
  label: { ...typography.label, fontFamily: fonts.bold, color: colors.text },
  tipos: { flexDirection: 'row', gap: spacing.xs },
  tipo: { flex: 1, minHeight: 46, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  tipoOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tipoText: { ...typography.label, fontFamily: fonts.bold, color: colors.text },
  nit: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs },
  guion: { ...typography.title, color: colors.textMuted, paddingBottom: 12 },
  altText: { ...typography.label, fontFamily: fonts.bold, color: colors.primary, textDecorationLine: 'underline' },
});
