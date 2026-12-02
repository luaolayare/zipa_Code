// Horario por días y franjas: se eligen los días que abre y las horas (con − y +), en vez de escribirlo a mano.
// Guarda el mismo texto de siempre en businesses.hours (ver packages/shared/src/horario.ts).
import {
  DIAS_CORTOS, DIAS_LARGOS, MAX_FRANJAS, PASO_MIN, colors, fonts, horaTexto, horarioATexto, horarioError, horarioSugerido, radius, spacing, textoAHorario, typography,
  type Franja, type Horario,
} from '@zipa/shared';
import { Minus, Plus, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { type } from './kit';

const igualesEnAbiertos = (h: Horario) => {
  const abiertos = h.filter((fs) => fs.length);
  return abiertos.every((fs) => JSON.stringify(fs) === JSON.stringify(abiertos[0]));
};

function Hora({ etiqueta, valor, onChange, min, max }: { etiqueta: string; valor: number; onChange: (v: number) => void; min: number; max: number }) {
  return (
    <View style={styles.hora}>
      <Text style={styles.horaEtiqueta}>{etiqueta}</Text>
      <View style={styles.stepper}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${etiqueta}: más temprano`} disabled={valor <= min} onPress={() => onChange(valor - PASO_MIN)} style={[styles.boton, valor <= min && { opacity: 0.3 }]} hitSlop={4}>
          <Minus size={16} color={colors.text} />
        </Pressable>
        <Text style={styles.horaValor} accessibilityLabel={`${etiqueta} ${horaTexto(valor)}`}>{horaTexto(valor)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`${etiqueta}: más tarde`} disabled={valor >= max} onPress={() => onChange(valor + PASO_MIN)} style={[styles.boton, valor >= max && { opacity: 0.3 }]} hitSlop={4}>
          <Plus size={16} color={colors.text} />
        </Pressable>
      </View>
    </View>
  );
}

function Franjas({ value, onChange }: { value: Franja[]; onChange: (f: Franja[]) => void }) {
  const cambiar = (i: number, f: Partial<Franja>) => onChange(value.map((x, j) => (j === i ? { ...x, ...f } : x)));
  return (
    <View style={{ gap: spacing.sm }}>
      {value.map((f, i) => (
        <View key={i} style={styles.franja}>
          <View style={styles.franjaCabeza}>
            <Text style={styles.franjaTitulo}>{value.length > 1 ? (i === 0 ? 'Primera franja' : 'Segunda franja') : 'Horario'}</Text>
            {i > 0 && (
              <Pressable accessibilityRole="button" accessibilityLabel="Quitar la segunda franja" onPress={() => onChange(value.slice(0, 1))} hitSlop={6}>
                <X size={18} color={colors.danger} />
              </Pressable>
            )}
          </View>
          <View style={styles.horas}>
            <Hora etiqueta="Abre" valor={f.desde} min={0} max={23 * 60} onChange={(desde) => cambiar(i, { desde })} />
            <Hora etiqueta="Cierra" valor={f.hasta} min={PASO_MIN} max={23 * 60 + 30} onChange={(hasta) => cambiar(i, { hasta })} />
          </View>
        </View>
      ))}
      {value.length < MAX_FRANJAS && (
        <Pressable accessibilityRole="button" onPress={() => onChange([...value, { desde: Math.min(value[0].hasta + 60, 22 * 60), hasta: Math.min(value[0].hasta + 300, 23 * 60 + 30) }])} style={styles.agregar}>
          <Plus size={16} color={colors.primary} />
          <Text style={styles.agregarText}>Agregar otra franja (si cierras al mediodía)</Text>
        </Pressable>
      )}
    </View>
  );
}

export function HorarioEditor({ value, onChange }: { value: string; onChange: (texto: string) => void }) {
  const leido = textoAHorario(value);
  const textoLibre = !!value.trim() && !leido; // horario escrito a mano antes de este cambio
  const [usarNuevo, setUsarNuevo] = useState(!textoLibre);
  const [h, setH] = useState<Horario>(() => leido ?? horarioSugerido());
  const [porDia, setPorDia] = useState(() => !igualesEnAbiertos(leido ?? horarioSugerido()));
  const ultimo = useRef(value);

  const error = horarioError(h);
  const texto = horarioATexto(h);
  useEffect(() => {
    if (!usarNuevo || error || texto === ultimo.current) return;
    ultimo.current = texto;
    onChange(texto);
  }, [usarNuevo, error, texto, onChange]);

  if (!usarNuevo) {
    return (
      <View style={styles.wrap}>
        <Text style={styles.label}>Horario</Text>
        <View style={styles.actual}>
          <Text style={type.help}>Horario actual</Text>
          <Text style={styles.actualTexto}>{value}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={() => setUsarNuevo(true)} style={styles.agregar}>
          <Text style={styles.agregarText}>Elegir días y horas</Text>
        </Pressable>
      </View>
    );
  }

  const comun = h.find((fs) => fs.length) ?? [{ desde: 8 * 60, hasta: 18 * 60 }];
  const toggleDia = (d: number) => setH((x) => x.map((fs, i) => (i !== d ? fs : fs.length ? [] : porDia ? [{ desde: 8 * 60, hasta: 18 * 60 }] : comun)));
  const ponerComun = (fs: Franja[]) => setH((x) => x.map((dfs) => (dfs.length ? fs : dfs)));

  return (
    <View style={styles.wrap}>
      <View style={{ gap: spacing.xxs }}>
        <Text style={styles.label}>Horario</Text>
        <Text style={type.help}>Toca los días que abres y ajusta las horas con − y +.</Text>
      </View>
      <View style={styles.dias} accessibilityLabel="Días que abre">
        {DIAS_CORTOS.map((d, i) => {
          const on = h[i].length > 0;
          return (
            <Pressable key={d} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={DIAS_LARGOS[i]} onPress={() => toggleDia(i)} style={[styles.dia, on && styles.diaOn]}>
              <Text style={[styles.diaText, on && styles.diaTextOn]}>{d}</Text>
            </Pressable>
          );
        })}
      </View>

      {h.every((fs) => !fs.length) ? (
        <Text style={type.help}>Elige al menos un día, o deja el negocio sin horario.</Text>
      ) : porDia ? (
        h.map((fs, d) => fs.length ? (
          <View key={d} style={{ gap: spacing.xs }}>
            <Text style={styles.diaTitulo}>{DIAS_LARGOS[d]}</Text>
            <Franjas value={fs} onChange={(nf) => setH((x) => x.map((y, i) => (i === d ? nf : y)))} />
          </View>
        ) : null)
      ) : (
        <Franjas value={comun} onChange={ponerComun} />
      )}

      <Pressable accessibilityRole="switch" accessibilityState={{ checked: porDia }} onPress={() => { if (porDia) ponerComun(comun); setPorDia(!porDia); }} style={styles.modo}>
        <View style={[styles.check, porDia && styles.checkOn]}>{porDia && <Text style={styles.checkMark}>✓</Text>}</View>
        <Text style={styles.modoText}>Horario distinto según el día</Text>
      </Pressable>

      {error ? <Text style={type.error} accessibilityRole="alert">{error}</Text> : (
        <View style={styles.vista}>
          <Text style={type.help}>Así lo verán los clientes</Text>
          <Text style={styles.vistaTexto}>{texto || 'Sin horario'}</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  label: { ...typography.label, fontFamily: fonts.bold, color: colors.text },
  dias: { flexDirection: 'row', justifyContent: 'space-between', gap: 4 },
  dia: { flex: 1, minHeight: 44, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  diaOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  diaText: { ...typography.caption, fontFamily: fonts.bold, color: colors.text },
  diaTextOn: { color: '#FFFFFF' },
  diaTitulo: { ...typography.label, fontFamily: fonts.bold, color: colors.text },
  franja: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.sm, gap: spacing.xs },
  franjaCabeza: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  franjaTitulo: { ...typography.caption, fontFamily: fonts.bold, color: colors.textMuted },
  horas: { flexDirection: 'row', gap: spacing.sm },
  hora: { flex: 1, gap: 4 },
  horaEtiqueta: { ...typography.caption, color: colors.textMuted },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderRadius: radius.sm, borderWidth: 1.5, borderColor: colors.inputBorder, backgroundColor: colors.background, minHeight: 44 },
  boton: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center' },
  horaValor: { ...typography.label, fontFamily: fonts.bold, color: colors.text, fontSize: 14 },
  agregar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 44, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, paddingHorizontal: spacing.sm },
  agregarText: { ...typography.caption, fontFamily: fonts.bold, color: colors.primary },
  modo: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 40 },
  check: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: colors.inputBorder, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  checkMark: { color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 13 },
  modoText: { ...typography.body, color: colors.text },
  vista: { backgroundColor: colors.chipIdle, borderRadius: radius.md, padding: spacing.sm, gap: 2 },
  vistaTexto: { ...typography.body, fontFamily: fonts.semibold, color: colors.text },
  actual: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.sm, gap: 2 },
  actualTexto: { ...typography.body, color: colors.text },
});
