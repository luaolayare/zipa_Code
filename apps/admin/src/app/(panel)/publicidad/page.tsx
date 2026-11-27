import Link from 'next/link';

import { requireAdmin } from '@/lib/auth';
import { dia } from '@/lib/format';

import { CrearPopup, QuitarPopup } from './Acciones';

type Campana = {
  tipo: 'destacado' | 'popup';
  id: string;
  business_id: string;
  negocio: string;
  municipio: string | null;
  inicio: string;
  fin: string;
  titulo: string | null;
  nota: string | null;
  estado: 'programada' | 'activa' | 'terminada';
  vistas: number;
  personas: number;
  toques: number;
};

const PILL = { activa: 'publicado', programada: 'en_revision', terminada: 'borrador' } as const;
const ESTADO = { activa: 'Activa', programada: 'Programada', terminada: 'Terminada' } as const;
const diaBogota = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const ultimoDia = (iso: string) => diaBogota(new Date(new Date(iso).getTime() - 1000).toISOString());
const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} %` : '—');

/** Publicidad opcional (migración 0027): pop-ups, cupos y reporte de cada campaña. */
export default async function PublicidadPage() {
  const { supabase, role } = await requireAdmin();
  const [{ data, error }, { data: negocios }] = await Promise.all([
    supabase.rpc('admin_reporte_publicidad'),
    supabase.from('businesses').select('id, name, municipio:municipios(nombre)').eq('status', 'publicado').order('name').limit(500),
  ]);
  const campanas = (data as Campana[] | null) ?? [];
  const hoy = diaBogota(new Date().toISOString());
  const opciones = (negocios ?? []).map((n) => {
    const m = n.municipio as { nombre: string } | { nombre: string }[] | null;
    return { id: n.id as string, name: n.name as string, municipio: (Array.isArray(m) ? m[0]?.nombre : m?.nombre) ?? '' };
  });
  // Cupo de destacados activos por municipio (máximo 24).
  const cupo = new Map<string, number>();
  campanas.filter((c) => c.tipo === 'destacado' && c.estado === 'activa').forEach((c) => cupo.set(c.municipio ?? '—', (cupo.get(c.municipio ?? '—') ?? 0) + 1));

  return (
    <>
      <div className="page-head">
        <div>
          <p className="overline">Negocios</p>
          <h1>Publicidad</h1>
          <p>
            Pop-ups y reporte de las campañas (Destacado y Pop-up). El cobro se maneja por fuera de la app. Reglas: hasta 24 destacados
            a la vez por municipio (la app muestra 4 en rotación) y un pop-up por municipio y día, que cada persona ve como máximo una vez
            cada 72 horas. Los destacados se programan en <Link href="/destacados">Destacados</Link>.
          </p>
        </div>
      </div>
      {error && <p className="notice error">No pudimos cargar las campañas.</p>}

      {cupo.size > 0 && (
        <div className="card" style={{ marginBottom: 16 }}>
          <p className="small" style={{ margin: 0 }}>
            <b>Cupo de destacados hoy:</b>{' '}
            {[...cupo.entries()].map(([m, n]) => `${m} ${n}/24`).join(' · ')}
          </p>
        </div>
      )}

      {role === 'admin' ? (
        <CrearPopup negocios={opciones} hoy={hoy} />
      ) : (
        <p className="notice warn" style={{ marginBottom: 16 }}>Solo el rol administrador puede programar pop-ups. Tú puedes consultar el reporte.</p>
      )}

      <h2 style={{ margin: '24px 0 12px' }}>Reporte de campañas</h2>
      {campanas.length === 0 ? (
        <div className="card"><p className="muted">Todavía no hay campañas.</p></div>
      ) : (
        <table>
          <thead>
            <tr><th>Campaña</th><th>Negocio</th><th>Fechas</th><th>Estado</th><th>Vistas</th><th>Personas</th><th>Toques</th><th>% toques</th>{role === 'admin' && <th><span className="sr-only">Acciones</span></th>}</tr>
          </thead>
          <tbody>
            {campanas.map((c) => (
              <tr key={`${c.tipo}-${c.id}`}>
                <td>
                  <b>{c.tipo === 'popup' ? 'Pop-up' : 'Destacado'}</b>
                  {c.titulo && <div className="small muted">«{c.titulo}»</div>}
                  {c.nota && <div className="small muted">{c.nota}</div>}
                </td>
                <td><Link href={`/negocios/${c.business_id}`}>{c.negocio}</Link><div className="small muted">{c.municipio}</div></td>
                <td className="small">{dia(diaBogota(c.inicio))} – {dia(ultimoDia(c.fin))}</td>
                <td><span className={`pill ${PILL[c.estado]}`}>{ESTADO[c.estado]}</span></td>
                <td>{c.vistas}</td>
                <td>{c.personas}</td>
                <td>{c.toques}</td>
                <td>{pct(c.toques, c.vistas)}</td>
                {role === 'admin' && <td>{c.tipo === 'popup' && c.estado !== 'terminada' && <QuitarPopup id={c.id} programada={c.estado === 'programada'} />}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="small muted" style={{ marginTop: 12 }}>
        Vistas: veces que se mostró. Personas: celulares distintos que la vieron (analítica anónima). Toques: veces que abrieron el negocio desde la campaña.
      </p>
    </>
  );
}
