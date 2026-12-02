// Horario por días y franjas. Se guarda como texto legible en businesses.hours (sin migración):
//   «Lun a vie: 7:00 a. m. a 12:00 p. m. y 2:00 p. m. a 7:00 p. m. · Sáb: 8:00 a. m. a 1:00 p. m.»
// horarioATexto arma ese texto y textoAHorario lo vuelve a leer para editarlo (null si lo escribieron a mano).

export interface Franja { desde: number; hasta: number } // minutos desde la medianoche
export type Horario = Franja[][]; // 7 días (0 = lunes … 6 = domingo); [] = cerrado

export const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
export const DIAS_LARGOS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
export const MAX_FRANJAS = 2;
export const PASO_MIN = 30;

export const horarioVacio = (): Horario => Array.from({ length: 7 }, () => []);
/** Lunes a sábado de 8:00 a. m. a 6:00 p. m.: punto de partida al registrar un negocio. */
export const horarioSugerido = (): Horario => Array.from({ length: 7 }, (_, i) => (i < 6 ? [{ desde: 8 * 60, hasta: 18 * 60 }] : []));

export function horaTexto(min: number): string {
  const h24 = Math.floor(min / 60) % 24;
  const m = min % 60;
  const sufijo = h24 < 12 ? 'a. m.' : 'p. m.';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${sufijo}`;
}

const franjaTexto = (f: Franja) => `${horaTexto(f.desde)} a ${horaTexto(f.hasta)}`;
const franjasTexto = (fs: Franja[]) => fs.map(franjaTexto).join(' y ');
const clave = (fs: Franja[]) => fs.map((f) => `${f.desde}-${f.hasta}`).join(',');

function diasTexto(dias: number[]): string {
  if (dias.length === 7) return 'Todos los días';
  // Días seguidos: «Lun a vie»; sueltos: «Lun, mié y vie».
  const seguidos = dias.every((d, i) => i === 0 || d === dias[i - 1] + 1);
  if (seguidos && dias.length >= 3) return `${DIAS_CORTOS[dias[0]]} a ${DIAS_CORTOS[dias[dias.length - 1]].toLowerCase()}`;
  const n = dias.map((d, i) => (i === 0 ? DIAS_CORTOS[d] : DIAS_CORTOS[d].toLowerCase()));
  return n.length === 1 ? n[0] : `${n.slice(0, -1).join(', ')} y ${n[n.length - 1]}`;
}

/** Texto del horario; '' si todo está cerrado. Agrupa los días que tienen las mismas franjas. */
export function horarioATexto(h: Horario): string {
  const grupos = new Map<string, number[]>();
  h.forEach((fs, d) => { if (fs.length) grupos.set(clave(fs), [...(grupos.get(clave(fs)) ?? []), d]); });
  return [...grupos.values()]
    .sort((a, b) => a[0] - b[0])
    .map((dias) => `${diasTexto(dias)}: ${franjasTexto(h[dias[0]])}`)
    .join(' · ');
}

/** Problemas del horario (franja que cierra antes de abrir, o franjas que se cruzan). */
export function horarioError(h: Horario): string | null {
  for (let d = 0; d < 7; d++) {
    const fs = h[d];
    for (const f of fs) if (f.hasta <= f.desde) return `${DIAS_LARGOS[d]}: la hora de cierre debe ser después de la de apertura.`;
    if (fs.length === 2 && fs[1].desde < fs[0].hasta) return `${DIAS_LARGOS[d]}: la segunda franja debe empezar después de que termine la primera.`;
  }
  return null;
}

// ---- Lectura del texto (solo el formato que arma horarioATexto) ----
const horaDe = (t: string): number | null => {
  const m = /^(\d{1,2}):(\d{2}) (a|p)\. m\.$/.exec(t.trim());
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3] === 'p') h += 12;
  return h * 60 + Number(m[2]);
};
const diaDe = (t: string) => DIAS_CORTOS.findIndex((d) => d.toLowerCase() === t.trim().toLowerCase());

export function textoAHorario(texto: string | null | undefined): Horario | null {
  if (!texto?.trim()) return null;
  const h = horarioVacio();
  for (const parte of texto.split(' · ')) {
    const i = parte.indexOf(': ');
    if (i < 0) return null;
    const diasT = parte.slice(0, i);
    let dias: number[];
    if (diasT === 'Todos los días') dias = [0, 1, 2, 3, 4, 5, 6];
    else if (/ a /.test(diasT) && !/,| y /.test(diasT)) {
      const [a, b] = diasT.split(' a ').map(diaDe);
      if (a < 0 || b < 0 || b < a) return null;
      dias = Array.from({ length: b - a + 1 }, (_, k) => a + k);
    } else {
      dias = diasT.split(/, | y /).map(diaDe);
      if (dias.some((d) => d < 0)) return null;
    }
    const franjas: Franja[] = [];
    for (const f of parte.slice(i + 2).split(' y ')) {
      const [a, b] = f.split(' a ');
      const desde = horaDe(a ?? ''), hasta = horaDe(b ?? '');
      if (desde === null || hasta === null) return null;
      franjas.push({ desde, hasta });
    }
    dias.forEach((d) => (h[d] = franjas));
  }
  return h;
}

// ---- Cédula y NIT ----
export type TipoDocumento = 'cedula' | 'nit';

/** Dígito de verificación del NIT (algoritmo de la DIAN). */
export function digitoVerificacionNit(nit: string): number {
  const pesos = [3, 7, 13, 17, 19, 23, 29, 37, 41, 43, 47, 53, 59, 67, 71];
  const ds = nit.replace(/\D/g, '').split('').reverse();
  const suma = ds.reduce((s, d, i) => s + Number(d) * pesos[i], 0);
  const r = suma % 11;
  return r > 1 ? 11 - r : r;
}

/** Error de la cédula o NIT, o null si está bien. Cédula: 6 a 10 dígitos. NIT: 9 dígitos y su dígito de verificación. */
export function documentoError(tipo: TipoDocumento, numero: string, dv: string): string | null {
  const n = numero.replace(/\D/g, '');
  if (tipo === 'cedula') return n.length >= 6 && n.length <= 10 ? null : 'La cédula debe tener entre 6 y 10 números.';
  if (n.length !== 9) return 'El NIT debe tener 9 números (sin el dígito de verificación).';
  if (!/^\d$/.test(dv)) return 'Escribe el dígito de verificación (el número después del guion).';
  if (Number(dv) !== digitoVerificacionNit(n)) return 'El dígito de verificación no coincide con el NIT. Revisa los números en tu RUT.';
  return null;
}

/** Formato que se guarda: «1234567890» o «900123456-7» (el mismo que acepta la base). */
export const documentoGuardado = (tipo: TipoDocumento, numero: string, dv: string) =>
  tipo === 'cedula' ? numero.replace(/\D/g, '') : `${numero.replace(/\D/g, '')}-${dv}`;
