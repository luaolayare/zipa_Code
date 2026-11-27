'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { supabaseBrowser } from '@/lib/supabase/client';

type Opcion = { id: string; name: string; municipio: string };
const PLANES = [
  { dias: 1, texto: '1 día · $19.900' },
  { dias: 3, texto: '3 días · $49.900' },
  { dias: 7, texto: '7 días · $99.900' },
];

/** Programar un pop-up (admin_crear_popup, migración 0027). Uno por municipio y día: la base lo garantiza. */
export function CrearPopup({ negocios, hoy }: { negocios: Opcion[]; hoy: string }) {
  const router = useRouter();
  const [negocio, setNegocio] = useState('');
  const [desde, setDesde] = useState(hoy);
  const [dias, setDias] = useState(1);
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [imagen, setImagen] = useState('');
  const [boton, setBoton] = useState('Ver negocio');
  const [nota, setNota] = useState('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const elegido = negocios.find((n) => n.id === negocio);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setCargando(true);
    setError('');
    setOk('');
    const { error: err } = await supabaseBrowser().rpc('admin_crear_popup', {
      p_business: negocio, p_desde: desde, p_dias: dias, p_titulo: titulo,
      p_texto: texto || null, p_imagen: imagen || null, p_boton: boton || null, p_nota: nota || null,
    });
    setCargando(false);
    if (err) return setError(err.message);
    setOk(`Listo: pop-up de ${elegido?.name ?? 'el negocio'} en ${elegido?.municipio ?? 'su municipio'} desde el ${desde} por ${dias} ${dias === 1 ? 'día' : 'días'}.`);
    setNegocio(''); setTitulo(''); setTexto(''); setImagen(''); setNota(''); setBoton('Ver negocio');
    router.refresh();
  };

  const campo = { font: 'inherit', padding: '9px 12px', borderRadius: 12, border: '1.5px solid var(--input)' } as const;
  return (
    <form className="card stack" onSubmit={enviar} style={{ marginBottom: 8 }}>
      <h2>Programar un pop-up</h2>
      <div className="inline-form">
        <label>Negocio publicado
          <select value={negocio} onChange={(e) => setNegocio(e.target.value)} required style={{ ...campo, minWidth: 260 }}>
            <option value="">Elige un negocio…</option>
            {negocios.map((n) => <option key={n.id} value={n.id}>{n.name}{n.municipio ? ` · ${n.municipio}` : ''}</option>)}
          </select>
        </label>
        <label>Desde <input type="date" value={desde} min={hoy} onChange={(e) => setDesde(e.target.value)} required /></label>
        <label>Duración
          <select value={dias} onChange={(e) => setDias(Number(e.target.value))} style={campo}>
            {PLANES.map((p) => <option key={p.dias} value={p.dias}>{p.texto}</option>)}
          </select>
        </label>
      </div>
      <div className="inline-form">
        <label style={{ flex: 1, minWidth: 260 }}>Título (3 a 60) <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={60} required placeholder="Ej: 2x1 en hamburguesas este fin de semana" /></label>
        <label style={{ width: 180 }}>Texto del botón <input value={boton} onChange={(e) => setBoton(e.target.value)} maxLength={24} /></label>
      </div>
      <label>Texto (opcional, hasta 160) <input value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={160} placeholder="Ej: Válido sábado y domingo de 12 m. a 8 p. m." /></label>
      <div className="inline-form">
        <label style={{ flex: 1, minWidth: 260 }}>Imagen (opcional, enlace https) <input value={imagen} onChange={(e) => setImagen(e.target.value)} placeholder="Si no hay, se usa el logo del negocio" /></label>
        <label style={{ flex: 1, minWidth: 220 }}>Nota interna (plan, pago…) <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} placeholder="Ej: Impulso Local, pagó el 26/11" /></label>
      </div>
      <div><button className="btn primary" disabled={cargando}>{cargando ? 'Guardando…' : 'Programar pop-up'}</button></div>
      <p className="small muted">La app lo muestra con la etiqueta «Publicidad», se cierra con un toque y lleva a la ficha del negocio. La nota solo la ve el equipo.</p>
      {!!error && <p className="notice error small" role="alert">{error}</p>}
      {!!ok && <p className="notice ok small" role="status">{ok}</p>}
    </form>
  );
}

/** Quitar un pop-up: si ya empezó, termina ahora; si está programado, se borra. */
export function QuitarPopup({ id, programada }: { id: string; programada: boolean }) {
  const router = useRouter();
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  return (
    <>
      <button
        className="btn danger"
        disabled={cargando}
        onClick={async () => {
          if (!confirm(programada ? '¿Cancelar este pop-up programado?' : '¿Quitar este pop-up desde ahora?')) return;
          setCargando(true);
          const { error: err } = await supabaseBrowser().rpc('admin_quitar_popup', { p_id: id });
          setCargando(false);
          if (err) return setError(err.message);
          router.refresh();
        }}>
        {cargando ? 'Quitando…' : programada ? 'Cancelar' : 'Quitar'}
      </button>
      {!!error && <p className="notice error small" role="alert">{error}</p>}
    </>
  );
}
