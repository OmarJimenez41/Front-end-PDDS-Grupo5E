'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { ChevronDown, Map, Package } from 'lucide-react'
import { consultarPedidos, registrarPedido, type Pedido } from '@/lib/api/operacion'
import { consultarSimulacion, mensajeError, operacionActual, operacionDesdeVista, type OperacionActual } from '@/lib/api/simulacion'
import { ETIQUETA_ESTADO, fechaDesdeBase } from '@/lib/operacion/formatos'

function Registrar({ escenarioId, disponible, hora, aviso }: {
  escenarioId: number | null
  disponible: boolean
  hora: (h: number) => string
  aviso: string | null
}) {
  const vacio = { customer: '', x: '', y: '', units: '', delivery: 'Regular' as 'Regular' | 'Priorizada', hours: '36' }
  const [form, setForm] = useState(vacio)
  const [message, setMessage] = useState<{ ok: boolean; texto: string } | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [verPedidos, setVerPedidos] = useState(false)
  const real = escenarioId != null && disponible
  const [propios, setPropios] = useState<Pedido[] | null>(null)
  const [errorPropios, setErrorPropios] = useState('')
  const [recarga, setRecarga] = useState(0)
  useEffect(() => {
    setPropios(null); setErrorPropios('')
    if (escenarioId == null) return
    let activo = true
    const abort = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    const cargar = async () => {
      try { const ps = await consultarPedidos(escenarioId, abort.signal); if (activo) { setPropios(ps); setErrorPropios('') } }
      catch (e) { if (activo) setErrorPropios(mensajeError(e)) }
      if (activo) timer = setTimeout(cargar, 10000)
    }
    void cargar()
    return () => { activo = false; abort.abort(); clearTimeout(timer) }
  }, [escenarioId, recarga])
  const update = (key: string, value: string) => setForm(f => ({ ...f, [key]: value, ...(key === 'delivery' ? { hours: value === 'Regular' ? '36' : f.hours === '36' ? '4' : f.hours } : {}) }))
  const error = (texto: string) => setMessage({ ok: false, texto })
  const submit = async () => {
    if (!form.customer.trim() || !form.x || !form.y || !form.units) return error('Completa cliente, coordenadas y unidades.')
    const x = Number(form.x), y = Number(form.y), u = Number(form.units)
    if (!Number.isInteger(x) || x < 0 || x > 70) return error('X debe ser un número entero entre 0 y 70 km.')
    if (!Number.isInteger(y) || y < 0 || y > 50) return error('Y debe ser un número entero entre 0 y 50 km.')
    if (!Number.isInteger(u) || u <= 0) return error('Las unidades deben ser un número entero mayor que 0.')
    if (form.delivery === 'Priorizada' && !['4', '8', '12', '18'].includes(form.hours)) return error('Un pedido priorizado tiene plazo de 4, 8, 12 o 18 h.')
    if (enviando) return
    if (!real) return error('No hay una operación disponible. Reintenta la conexión antes de registrar.')
    setEnviando(true); setMessage(null)
    try {
      const p = await registrarPedido(escenarioId!, { cliente: form.customer, x, y, cantidad: u, tipo: form.delivery === 'Regular' ? 'REGULAR' : 'PRIORIZADO', plazoHoras: Number(form.hours) })
      setForm(vacio); setMessage({ ok: true, texto: `Pedido ${p.codigo} registrado · ingreso ${hora(p.horaIngresoH)} · fecha límite ${hora(p.fechaLimiteH)}. Entra en el siguiente plan.` })
      setRecarga(n => n + 1)
    } catch (e) { error(mensajeError(e)) } finally { setEnviando(false) }
  }
  const label = 'flex flex-col gap-2 text-xs font-semibold text-slate-600'
  const input = 'border border-slate-200 px-3 py-2.5 text-sm font-normal'
  // Cola real del escenario, con los pedidos más recientes primero.
  const cola = propios ? [...propios].sort((a, b) => b.horaIngresoH - a.horaIngresoH || b.id - a.id) : null
  return <section className="space-y-4" aria-label="Registro de pedidos">
    <section className="registro-tarjeta relative">
      <h2 className="text-lg font-bold">Nuevo pedido</h2>
      <p className="mt-1 text-xs text-slate-500">La fecha y hora de ingreso se asignan automáticamente al confirmar.</p>
      {!real && <p className="mt-3 border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">{aviso}</p>}
      <form onSubmit={event => { event.preventDefault(); void submit() }}>
        <div className="registro-formulario">
          <label className={`${label} registro-cliente`}>Cliente<input value={form.customer} onChange={e => update('customer', e.target.value)} className={input} placeholder="Nombre completo" /></label>
          <label className={label}>Coordenada X<input type="number" value={form.x} onChange={e => update('x', e.target.value)} className={input} placeholder="0–70 km" /></label>
          <label className={label}>Coordenada Y<input type="number" value={form.y} onChange={e => update('y', e.target.value)} className={input} placeholder="0–50 km" /></label>
          <label className={label}>Unidades de P<input type="number" value={form.units} onChange={e => update('units', e.target.value)} className={input} /></label>
          <label className={label}>Tipo de entrega<select value={form.delivery} onChange={e => update('delivery', e.target.value)} className="border border-slate-200 px-3 py-2.5 text-sm"><option>Regular</option><option>Priorizada</option></select></label>
          {form.delivery === 'Priorizada'
            ? <label className={label}>Plazo<select value={form.hours} onChange={e => update('hours', e.target.value)} className="border border-slate-200 px-3 py-2.5 text-sm"><option value="4">4 horas</option><option value="8">8 horas</option><option value="12">12 horas</option><option value="18">18 horas</option></select></label>
            : <div className="flex flex-col justify-end gap-2 text-xs font-semibold text-slate-600"><span>Plazo automático</span><div className="border border-slate-100 bg-slate-50 px-3 py-2.5 text-sm">36 horas</div></div>}
        </div>
        <div className="registro-acciones flex flex-wrap items-center gap-3">
          <button type="submit" disabled={enviando || !real} className={`px-5 py-2.5 text-sm font-bold text-white ${enviando || !real ? 'cursor-not-allowed bg-slate-400' : 'bg-blue-700'}`}>{enviando ? 'Registrando…' : 'Registrar pedido'}</button>
          <button type="button" aria-expanded={verPedidos} aria-controls="cola-pedidos-registro" onClick={()=>setVerPedidos(v=>!v)} className="inline-flex items-center gap-2 bg-blue-700 px-5 py-2.5 text-sm font-bold text-white"><Package className="size-4" aria-hidden="true"/>Pedidos registrados{cola ? ` (${cola.length})` : ''}<ChevronDown className={`size-4 transition-transform ${verPedidos ? 'rotate-180' : ''}`} aria-hidden="true"/></button>
          {message && <span role={message.ok ? 'status' : 'alert'} className={`text-xs font-semibold ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>{message.texto}</span>}
        </div>
      </form>
    </section>
    <section id="cola-pedidos-registro" hidden={!verPedidos} className="registro-tarjeta registro-cola">
      <div className="flex items-center justify-between"><div><p className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Pedidos registrados</p><h2 className="mt-1 text-lg font-bold">Cola de pedidos {cola ? `(${cola.length})` : ''}</h2></div><Package className="size-5 text-slate-400" /></div>
      <div className="registro-cola-contenido">
        {errorPropios && <p role="status" className="mb-2 text-xs text-amber-800">{propios ? 'Últimos pedidos conocidos; actualización fallida.' : 'Historial no disponible.'} {errorPropios}</p>}
        {cola == null
          ? <p className="registro-cola-vacia">{real ? 'Cargando pedidos…' : 'Pedidos no disponibles.'}</p>
          : cola.length === 0
            ? <p className="registro-cola-vacia">Todavía no hay pedidos. Los nuevos registros aparecerán aquí.</p>
            : <ol className="registro-pedidos" aria-label="Pedidos registrados">{cola.map(o => <li key={o.id} className="registro-pedido">
                <div className="registro-pedido-cabecera"><strong>{o.codigo}</strong><span className={`registro-estado registro-estado-${o.estado.toLowerCase()}`}>{ETIQUETA_ESTADO[o.estado] ?? o.estado}</span></div>
                <p className="registro-pedido-resumen">Destino ({o.posX}, {o.posY}) km <span>·</span> {o.cantidad} unidades <span>·</span> {o.tipo === 'PRIORIZADO' ? 'Priorizada' : 'Regular'} · {Math.round(o.fechaLimiteH - o.horaIngresoH)} h</p>
                <dl className="registro-pedido-fechas"><div><dt>Ingreso</dt><dd>{hora(o.horaIngresoH)}</dd></div><div><dt>Fecha límite</dt><dd>{hora(o.fechaLimiteH)}</dd></div></dl>
              </li>)}</ol>}
      </div>
    </section>
  </section>
}

export default function RegistroPedidos({ seleccionado }: { seleccionado: number | null }) {
  const [operacion, setOperacion] = useState<OperacionActual | null>(null)
  const [errorConexion, setErrorConexion] = useState<string | null>(null)

  useEffect(() => {
    let activo = true
    let timer: ReturnType<typeof setTimeout>
    async function actualizar() {
      try {
        const actual = seleccionado == null
          ? await operacionActual()
          : operacionDesdeVista(await consultarSimulacion(seleccionado))
        if (activo) {
          setOperacion(actual)
          setErrorConexion(null)
        }
      } catch (error) {
        if (activo) setErrorConexion(mensajeError(error))
      }
      if (activo) timer = setTimeout(actualizar, 5000)
    }
    void actualizar()
    return () => { activo = false; clearTimeout(timer) }
  }, [seleccionado])

  const actual = seleccionado == null || operacion?.escenarioId === seleccionado ? operacion : null
  const disponible = actual?.estadoMotor === 'EJECUTANDO' && !errorConexion
  const aviso = errorConexion ?? (actual ? 'El escenario debe estar en ejecución para registrar pedidos.' : 'Conectando con la operación…')

  return (
    <main className="min-h-dvh bg-[#f3f5f6] text-slate-900 [color-scheme:light]">
      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">{seleccionado == null ? 'Registro de operación día a día' : 'Registro de pedidos del escenario'}</h1>
          <Link href={seleccionado == null ? '/' : '/?escenario=' + seleccionado} className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <Map strokeWidth={1.7} className="size-4" aria-hidden="true" /> Ver mapa
          </Link>
        </header>
        <Registrar key={actual?.escenarioId ?? 'sin-operacion'} escenarioId={actual?.escenarioId ?? null} disponible={disponible} hora={h => actual ? fechaDesdeBase(actual.fechaBase, h) : '—'} aviso={aviso} />
      </div>
    </main>
  )
}
