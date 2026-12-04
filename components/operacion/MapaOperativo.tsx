'use client'
import { FiltrosRapidosMapa } from './FiltrosMapa'

import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Maximize2, Minimize2, AlertTriangle, Bike, Motorbike, Car, MapPin, Package, Warehouse, Wrench, X } from 'lucide-react'
import { type EstadoPedido, type MapaDatos, type PedidoRastreo, type TipoVehiculo, type Umbrales, type UnidadOperativa, datosMapa, agruparPosiciones, semaforo } from '@/lib/api/operacion'
import { luzOcupacion, estadoEnEspanol, unidadCumple, almacenCumple } from '../../lib/operacion/mejorasV9'
import { useV9 } from './ContextoV9'
import { UmbralesCtx } from '@/components/operacion/umbrales'
import { useCuadroMovimiento } from '@/lib/operacion/useMovimiento'
import { unidadesEnPunto } from '@/lib/operacion/agrupacionMapa'
import { unidadesParaAveria } from '@/lib/operacion/unidadesParaAveria'
import { prepararRutas, rutasEnHora, tramosFisicosEnHora, unirTramosARutas } from '@/lib/operacion/escenaMapa'
import { LeyendaMapa as Leyenda } from './LeyendaMapa'
import { IndicadoresMini } from './PanelIndicadoresV9'
import { extremosBloqueo } from '@/lib/operacion/extremosBloqueo'
import { ampliarCamara, centrarCamara, limitarCamara, llenarCamara, ubicarCamara } from '@/lib/operacion/camara'

// Orienta el ícono según el tramo sin dejarlo de cabeza: hacia la izquierda se voltea en espejo
// en lugar de girar 180°, así el vehículo siempre queda con las ruedas abajo.
function giroIcono(direccion?: number | null) {
  const a = (((direccion ?? 0) % 360) + 360) % 360
  return a > 90 && a < 270 ? `rotate(${a - 180}deg) scaleX(-1)` : `rotate(${a}deg)`
}
function useLlegadasAlmacen(escenarioId: number | undefined, estacionadas: Map<number, number> | null) {
  const anterior = useRef<{ escenarioId: number | undefined; estacionadas: Map<number, number> | null } | null>(null)
  const temporizadores = useRef(new Map<number, ReturnType<typeof setTimeout>>())
  const [recientes, setRecientes] = useState<Set<number>>(() => new Set())

  useLayoutEffect(() => {
    const previo = anterior.current
    anterior.current = { escenarioId, estacionadas }
    const timers = temporizadores.current
    if (!previo || previo.escenarioId !== escenarioId || !previo.estacionadas || !estacionadas) {
      for (const timer of timers.values()) clearTimeout(timer)
      timers.clear()
      setRecientes(ids => ids.size === 0 ? ids : new Set())
      return
    }

    const llegadas = [...estacionadas].filter(([id, almacen]) => previo.estacionadas?.get(id) !== almacen)
    if (!llegadas.length) return
    setRecientes(ids => new Set([...ids, ...llegadas.map(([id]) => id)]))
    for (const [id] of llegadas) {
      clearTimeout(timers.get(id))
      timers.set(id, setTimeout(() => {
        timers.delete(id)
        setRecientes(ids => {
          const siguientes = new Set(ids)
          siguientes.delete(id)
          return siguientes
        })
      }, 900))
    }
  }, [escenarioId, estacionadas])

  useLayoutEffect(() => () => {
    for (const timer of temporizadores.current.values()) clearTimeout(timer)
    temporizadores.current.clear()
    anterior.current = null
  }, [])
  return recientes
}

type ExecState = 'idle' | 'running' | 'incident' | 'complete' | 'collapse' | 'disconnected'
const TIPOS_AVERIA = [
  { id: 1, detalle: '2 h en el lugar' },
  { id: 2, detalle: 'Hasta el fin del turno siguiente' },
  { id: 3, detalle: 'Fuera al menos 2 días' },
] as const
type TipoAveria = (typeof TIPOS_AVERIA)[number]['id']

const COLOR_RUTA = '#475569'
const COLOR_RECORRIDO = '#64748b'
const CLASE_TIPO: Record<TipoVehiculo, string> = { AUTO: 'bg-blue-600', MOTO: 'bg-violet-600', BICICLETA: 'bg-teal-600' }
const ETIQUETA_TIPO: Record<TipoVehiculo, string> = { AUTO: 'Auto', MOTO: 'Moto', BICICLETA: 'Bicicleta' }
const CLASE_SEMAFORO = { 'vacío': 'bg-slate-500', 'no disponible': 'bg-slate-400', verde: 'bg-emerald-600', ambar: 'bg-amber-500', rojo: 'bg-red-600' } as const
// Relleno sólido de las unidades (JP 03/12): el color del semáforo va de fondo y el ícono en blanco.
const FONDO_LUZ: Record<string, string> = { 'vacío': '#64748b', verde: '#059669', 'ámbar': '#d97706', rojo: '#dc2626' }
const FONDO_AVERIA: Record<number, string> = { 1: '#ea580c', 2: '#991b1b', 3: '#6b21a8' }
const NOMBRE_ALMACEN: Record<string, string> = { 'ALM-CENTRAL': 'Almacén central', 'ALM-NOROESTE': 'Nor-Oeste', 'ALM-ESTE': 'Intermedio Este' }
const tonoStock = (pct: number, u: Umbrales) => pct === 0 ? 'vacío' : pct >= u.verde ? 'verde' : pct < u.rojo ? 'rojo' : 'ambar'
const TEXTO_SEMAFORO = { 'vacío': 'text-slate-700', verde: 'text-emerald-700', ambar: 'text-amber-700', rojo: 'text-red-700' } as const
const ETIQUETA_ESTADO: Record<EstadoPedido, string> = { PENDIENTE: 'Pendiente de asignar', ASIGNADO: 'Asignado a una ruta', EN_RUTA: 'En ruta', ENTREGADO: 'Entregado', NO_ENTREGADO: 'No entregado' }

export function MapaOperativo({ state, highlightOrderId, full = false, simulacionEnCurso = false, onWarehouse, onPedido, datos: datosServidor, buscado, almacenMarcado, unidadSeleccionada, onUnidad, onAveria }: { state: ExecState; highlightOrderId?: string | null; almacenMarcado?: string | null; full?: boolean; simulacionEnCurso?: boolean; onWarehouse?: (name: string | null) => void; onPedido?: (codigo: string | null) => void; datos?: MapaDatos | null; buscado?: string | null; unidadSeleccionada?: number | null; onUnidad?: (id: number | null) => void; onAveria?: (id: number, tipo: 1 | 2 | 3, descripcion: string) => Promise<void> }) {
  const u = useContext(UmbralesCtx)
  const ctx = useV9()
  const cuadro=useCuadroMovimiento(ctx.mapa,state==='running'||state==='incident')
  const mapaVisual=cuadro?.instantanea??ctx.mapa
  const relojBackend = ctx.mapa?.relojH
  const idBackend = ctx.mapa?.escenarioId
  const [sinAvance, setSinAvance] = useState<{ id: number; reloj: number } | null>(null)
  useEffect(() => {
    if (!simulacionEnCurso || idBackend == null || relojBackend == null) return
    const timer = setTimeout(() => setSinAvance({ id: idBackend, reloj: relojBackend }), 2500)
    return () => clearTimeout(timer)
  }, [simulacionEnCurso, idBackend, relojBackend])
  const esperandoCorte = simulacionEnCurso && sinAvance != null && ctx.conexion === 'actual' &&
    sinAvance.id === idBackend && sinAvance.reloj === relojBackend && cuadro?.relojH === relojBackend
  const unidadesPorId = useMemo(() => new Map(ctx.unidades?.unidades.map(v => [v.id, v])), [ctx.unidades])
  const baseVisual=useMemo(()=>{
    const m=cuadro?.instantanea
    if(!datosServidor||!m?.fisico)return datosServidor
    // Keep pending orders, incidents and warehouse data at the same confirmed playback cut.
    const base=datosMapa({escenarioId:m.escenarioId,versionEstado:m.versionEstado,relojH:m.relojH,horizonteH:null,ultimoPlanId:m.plan?.id??null,fisico:m.fisico,acumulado:m.acumulado},cuadro?.plan??m.plan,m.pedidos,m.incidencias,m.aplicable)
    const estados = datosServidor.relojH === m.relojH
      ? new Map(datosServidor.vehiculos.map(v => [v.id, v.estado])) : null
    return {...base,vehiculos:estados ? base.vehiculos.map(v=>({...v,estado:estados.get(v.id)})) : base.vehiculos,rastreo:datosServidor.rastreo}
  },[datosServidor,cuadro?.instantanea,cuadro?.plan])
  const rutasPreparadas=useMemo(()=>prepararRutas(cuadro?.plan??mapaVisual?.plan??null),[cuadro?.plan,mapaVisual?.plan])
  const datos=useMemo(()=>{
    if(!baseVisual)return baseVisual
    const hora=cuadro?.relojH??baseVisual.relojH
    const rutas=rutasEnHora(rutasPreparadas,hora,baseVisual.planAplicable!==false,state==='complete'||state==='collapse')
    const vehiculos=baseVisual.vehiculos.map(v=>{
      const posicion=cuadro?.posiciones[v.id]
      const carga=cuadro?.cargas?.[v.id]
      const unidad=carga==null||carga===v.carga?v:{...v,carga,ocupacionPct:v.capacidad>0?100*carga/v.capacidad:undefined}
      return posicion?{...unidad,...posicion,...(posicion.enMovimiento?{estado:'EN_RUTA' as const}:{})}:unidad
    })
    const tramos=cuadro?tramosFisicosEnHora(vehiculos,cuadro,rutas):baseVisual.rutas.filter(r=>r.tramoFisico)
    return {...baseVisual,relojH:hora,vehiculos,rutas:unirTramosARutas(rutas,tramos)}
  },[baseVisual,cuadro,rutasPreparadas,state])
  const estacionamiento = useMemo(() => {
    if (!datos) return null
    const estacionadas = new Map<number, number>()
    const enBase = new Map<number, number>()
    const esperando = new Set<number>()
    const mantenimientoEnAlmacen = new Set<number>()
    const mantenimientosActivos = new Set(datos.incidencias
      .filter(i => i.tipo === 'MANTENIMIENTO' && i.activa && i.instanteH <= datos.relojH &&
        (i.finH == null || datos.relojH < i.finH))
      .map(i => i.vehiculoId))
    const flota = new Map(datos.flota.map(v => [v.id, v]))
    for (const v of datos.vehiculos) {
      if (cuadro?.posiciones[v.id]?.enMovimiento) continue
      const mantenimiento = mantenimientosActivos.has(v.id) || v.estado === 'EN_MANTENIMIENTO'
      const f = flota.get(v.id)
      const libre = v.estado ? v.estado === 'EN_BASE' : !!f && f.disponible && !f.enRuta && !f.averiada && v.carga === 0
      if (!libre && !mantenimiento && v.estado !== 'PROGRAMADA') continue
      // El punto mostrado debe haber alcanzado el almacén.
      const almacen = datos.almacenes.find(a => Math.abs(v.x - a.x) < 1e-6 && Math.abs(v.y - a.y) < 1e-6)
      if (mantenimiento) {
        if (almacen) mantenimientoEnAlmacen.add(v.id)
        continue
      }
      if (almacen) {
        estacionadas.set(v.id, almacen.id)
        if (libre) enBase.set(v.id, almacen.id)
      } else if (libre) esperando.add(v.id)
    }
    return { estacionadas, enBase, esperando, mantenimientoEnAlmacen }
  }, [datos, cuadro?.posiciones])
  const llegadasRecientes = useLlegadasAlmacen(mapaVisual?.escenarioId, estacionamiento?.estacionadas ?? null)
  const seleccionarPedido=useCallback((codigo:string)=>{ctx.setRutasConsulta([]);ctx.setRutaProducto(null);onPedido?.(codigo===buscado?null:codigo)},[ctx.setRutasConsulta,ctx.setRutaProducto,onPedido,buscado])
  const [averiaMenu, setAveriaMenu] = useState<{id:number; codigo:string; x:number; y:number} | null>(null)
  const [registrandoAveria, setRegistrandoAveria] = useState(false)
  const [tipoSeleccionado, setTipoSeleccionado] = useState<TipoAveria | null>(null)
  const disparadorAveria = useRef<HTMLButtonElement | null>(null)
  const cerrarAveria = useCallback((devolverFoco = true) => {
    setAveriaMenu(null)
    if (devolverFoco) disparadorAveria.current?.focus({ preventScroll: true })
  }, [])
  const [descripcionAveria, setDescripcionAveria] = useState('')
  const [filtroAveria, setFiltroAveria] = useState<1 | 2 | 3 | null>(null)
  const elegiblesAveria = useMemo(() => new Set(unidadesParaAveria(datosServidor ?? null, ctx.conexion === 'actual').map(v => v.id)), [datosServidor, ctx.conexion])
  const [mensajeAveria, setMensajeAveria] = useState('')
  useEffect(() => {
    setAveriaMenu(null)
    setMensajeAveria('')
    setFiltroAveria(null)
  }, [mapaVisual?.escenarioId])
  const [grupo, setGrupo] = useState<string | null>(null)
  useEffect(()=>{setGrupo(null)},[ctx.mapa?.escenarioId,unidadSeleccionada,ctx.filtros])
  useEffect(()=>{if(!grupo)return;const cerrar=(e:KeyboardEvent)=>{if(e.key==='Escape')setGrupo(null)};document.addEventListener('keydown',cerrar);return()=>document.removeEventListener('keydown',cerrar)},[grupo])
  const [camara, setCamara] = useState({ escala: 1, x: 0, y: 0 })
  const area = useRef<HTMLDivElement>(null)
  const menuAveriaRef = useRef<HTMLDivElement>(null)
  const admiteAverias = Boolean(onAveria)
  useLayoutEffect(() => {
    const menu = menuAveriaRef.current
    const mapa = area.current
    if (!averiaMenu || !admiteAverias || !menu || !mapa) return
    const ubicar = () => {
      const x = Math.min(averiaMenu.x, mapa.clientWidth - menu.offsetWidth - 6)
      const abajo = averiaMenu.y + menu.offsetHeight <= mapa.clientHeight - 6
      const y = abajo ? averiaMenu.y : Math.min(
        averiaMenu.y - menu.offsetHeight - 12, mapa.clientHeight - menu.offsetHeight - 6,
      )
      menu.style.left = `${Math.max(6, x)}px`
      menu.style.top = `${Math.max(6, y)}px`
    }
    ubicar()
    menu.focus({preventScroll: true})
    const observador = new ResizeObserver(ubicar)
    observador.observe(menu)
    observador.observe(mapa)
    return () => observador.disconnect()
  }, [averiaMenu, admiteAverias])
  useEffect(() => {
    if (!averiaMenu || !admiteAverias || registrandoAveria) return
    const cerrarFuera = (e: PointerEvent) => {
      const objetivo = e.target
      if (!(objetivo instanceof Node) || menuAveriaRef.current?.contains(objetivo) ||
          disparadorAveria.current?.contains(objetivo)) return
      cerrarAveria(false)
    }
    document.addEventListener('pointerdown', cerrarFuera)
    return () => document.removeEventListener('pointerdown', cerrarFuera)
  }, [averiaMenu, admiteAverias, registrandoAveria, cerrarAveria])
  const encuadreLleno=useRef(true)
  const [pantallaCompleta,setPantallaCompleta]=useState(false)
  useEffect(()=>{const actualizar=()=>setPantallaCompleta(!!document.fullscreenElement);document.addEventListener('fullscreenchange',actualizar);return()=>document.removeEventListener('fullscreenchange',actualizar)},[])
  const alternarPantalla=async()=>{if(document.fullscreenElement)await document.exitFullscreen();else await area.current?.closest('.superficie-operacion')?.requestFullscreen()}
  const [dimensiones,setDimensiones]=useState({ancho:700,alto:500})
  const medirPlano = (ancho:number,alto:number) => { const unidad=Math.max(1,Math.min((ancho-24)/70,(alto-24)/50)); return {ancho:unidad*70,alto:unidad*50} }
  useEffect(()=>{
    const p=ctx.enfoque,rect=area.current?.getBoundingClientRect();if(!p||!rect)return
    setCamara(c=>ubicarCamara(c,p,dimensiones.ancho,dimensiones.alto))
  },[ctx.enfoque])
  const ultimoObjetivo = useRef<{ x: number; y: number } | null>(null)
  const arrastre = useRef<{ x: number; y: number; origenX: number; origenY: number } | null>(null)
  const zoom = (factor: number, punto?: { x: number; y: number }) => {
    const rect = area.current?.getBoundingClientRect(); if (!rect) return
    encuadreLleno.current=false
    setCamara(c => ampliarCamara(c, factor, punto ? {x:punto.x-(rect.width-dimensiones.ancho)/2,y:punto.y-(rect.height-dimensiones.alto)/2} : { x: dimensiones.ancho / 2, y: dimensiones.alto / 2 }, dimensiones.ancho,dimensiones.alto))
  }
  // Seleccionar una unidad solo resalta su ruta: el mapa conserva su encuadre y tamaño
  // (pedido de la JP, 26/11: cambiar el mapa distrae al usuario).
  useEffect(() => {
    const a = datos?.almacenes.find(a => (NOMBRE_ALMACEN[a.codigo] ?? a.codigo) === almacenMarcado), rect = area.current?.getBoundingClientRect()
    if (!a || !rect) return
    ultimoObjetivo.current = { x: a.x, y: a.y }
    setCamara(c => ubicarCamara(c, a, dimensiones.ancho,dimensiones.alto))
  }, [almacenMarcado])
  useEffect(() => { if (unidadSeleccionada == null && almacenMarcado == null) ultimoObjetivo.current = null }, [unidadSeleccionada, almacenMarcado])
  useEffect(() => {
    const nodo = area.current
    if (!nodo) return
    let {ancho,alto} = medirPlano(nodo.clientWidth,nodo.clientHeight)
    setDimensiones({ancho,alto})
    if(encuadreLleno.current)setCamara(llenarCamara(ancho,alto,nodo.clientWidth-24,nodo.clientHeight-24))
    const observador = new ResizeObserver(() => {
      const {ancho:nuevoAncho,alto:nuevoAlto} = medirPlano(nodo.clientWidth,nodo.clientHeight)
      if (ancho === nuevoAncho && alto === nuevoAlto) return
      ancho = nuevoAncho; alto = nuevoAlto
      setDimensiones({ancho,alto})
      const objetivo = ultimoObjetivo.current
      setCamara(c => objetivo ? ubicarCamara(c, objetivo, ancho, alto) : encuadreLleno.current?llenarCamara(ancho,alto,nodo.clientWidth-24,nodo.clientHeight-24):limitarCamara(c.x, c.y, c.escala, ancho, alto))
    })
    observador.observe(nodo)
    return () => observador.disconnect()
  }, [!!datos])
  if (!datos) return <div className={`mapa-operativo ${full ? 'absolute inset-0' : 'relative min-h-[480px]'} flex items-center justify-center bg-slate-100 text-sm text-slate-600`}><FiltrosRapidosMapa /><div className="estado-inicial-mapa"><MapPin className="size-7 text-cyan-700"/><strong>{ctx.conexion==='sin-iniciar'?'Simulación sin iniciar':ctx.conexion==='preparando'?'Preparando simulación':ctx.conexion==='cargando'?'Preparando el mapa':'Mapa no disponible'}</strong><span>{ctx.conexion==='sin-iniciar'?'Configura la fecha y pulsa Iniciar simulación. Aquí aparecerá únicamente el nuevo escenario.':ctx.conexion==='preparando'?'Creando el escenario independiente. Espera a que termine la preparación.':ctx.conexion==='cargando'?'Consultando almacenes, flota y rutas del escenario.':'Comprueba la conexión con el servidor para recuperar la vista.'}</span></div></div>
  const incident = state === 'incident'
  const cerrado = state === 'complete' || state === 'collapse'
  const isCollapse = state === 'collapse'
  const W = 700, H = 500
  const p = (x: number, y: number) => `${x / 70 * W},${H - y / 50 * H}`
  const r = (a: [number, number][]) => a.map(([x, y]) => p(x, y)).join(' ')
  // La coordenada ancla el centro del icono, no el centro del bloque que incluye su etiqueta.
  const pos = (x: number, y: number, radio = 12) => ({ left: `${x / 70 * 100}%`, top: `${100 - y / 50 * 100}%`, transform: `translate(-50%, -${radio}px) scale(${1 / camara.escala})`, transformOrigin: `50% ${radio}px` })
  // Mantiene la caja del marcador fija y mueve su composición, evitando recalcular su posición de layout por cuadro.
  const posUnidad = (x: number, y: number): CSSProperties => ({
    left: 0, top: 0, transformOrigin: '50% 14px',
    transform: `translate3d(${x / 70 * dimensiones.ancho}px, ${(1 - y / 50) * dimensiones.alto}px, 0) translate(-50%, -14px) scale(${1 / camara.escala})`,
  })
  const objetivo = buscado ? datos.rastreo.find(q => q.codigo === buscado) ?? null : null
  const averiadas = new Set(datos?.flota.filter(v => v.averiada).map(v => v.id))
  const almacenesFiltrados = datos.almacenes.filter(a=>almacenCumple(a,ctx.filtros,u.stock))
  const almacenes=almacenesFiltrados.map(a=>({nombre:NOMBRE_ALMACEN[a.codigo]??a.codigo,x:a.x,y:a.y,central:a.central,pct:a.pct,
    enBase:[...(estacionamiento?.enBase.values() ?? [])].filter(id => id === a.id).length}))
  const etiquetaUnidad = (v: MapaDatos['vehiculos'][number]) =>
    estacionamiento?.esperando.has(v.id) ? 'En espera fuera de almacén'
      : estacionamiento?.enBase.has(v.id) ? 'En base' : estadoEnEspanol(v.estado)
  const filtros = ctx.filtros
  const filtraRuta = Boolean((filtros.destino && filtros.destino !== 'todos') || filtros.minimo || filtros.maximo ||
    filtros.distancia !== 'todos')
  const unidadesFiltradas = datos.vehiculos.filter(v => {
    if(filtroAveria !== null && !datos.incidencias.some(i => i.tipo === 'AVERIA' && i.vehiculoId === v.id && i.tipoAveria === filtroAveria)) return false
    const unidad=ctx.unidades?.relojH===mapaVisual?.relojH?unidadesPorId.get(v.id):undefined
    if(unidad)return unidadCumple({...unidad,carga:v.carga,ocupacionPct:v.ocupacionPct??0},ctx.filtros,ctx.mapa,ctx.limites)
    const ruta=filtraRuta ? (cuadro?.plan??mapaVisual?.plan)?.rutas.find(r=>r.vehiculoId===v.id&&r.horaFinH>datos.relojH) : undefined
    const siguiente=ruta?.paradas.find(p=>!p.entregado&&p.etaH>=datos.relojH)
    const pedido=siguiente?mapaVisual?.pedidos.find(p=>p.id===siguiente.pedidoId):null
    const retorno=datos.almacenes.find(a=>a.id===ruta?.almacenRetornoId)
    const provisional:UnidadOperativa={...v,ocupacionPct:v.ocupacionPct??0,estado:v.estado??'NO_DISPONIBLE',almacenBase:null,origen:null,
      destino:siguiente?{tipo:'PEDIDO',codigo:siguiente.codigoPedido,x:pedido?.posX??0,y:pedido?.posY??0}:retorno?{tipo:'ALMACEN',codigo:retorno.codigo,x:retorno.x,y:retorno.y}:null,
      salidaH:ruta?.horaInicioH??null,llegadaH:ruta?.horaFinH??null,etaDestinoH:siguiente?.etaH??ruta?.horaFinH??null,
      pedidos:[],averia:null,recorridoKm:0}
    return unidadCumple(provisional,ctx.filtros,mapaVisual,ctx.limites)
  })
  const visibles = new Set(unidadesFiltradas.map(v=>v.id))
  // La selección explícita permite consultar la ruta aunque un filtro oculte su unidad.
  const rutaElegida = objetivo && !objetivo.asociaciones.some(a=>a.rutaId===ctx.rutaProducto) ? null : ctx.rutaProducto
  const rutaMarcada = (id:number,vehiculoId:number) => rutaElegida != null ? rutaElegida===id : objetivo ? objetivo.asociaciones.some(a=>a.rutaId===id) : unidadSeleccionada===vehiculoId
  const rutasConsulta:MapaDatos['rutas']=ctx.rutasConsulta.filter(r=>!datos.rutas.some(v=>v.id===r.id)).map(r=>({id:r.id,vehiculoId:r.vehiculoId,tipo:r.tipoVehiculo,puntos:r.trazado.map(p=>[p.x,p.y] as [number,number]),recorrido:[] as [number,number][]}))
  const rutasDibujadas:MapaDatos['rutas'] = [...datos.rutas.filter(ru=>visibles.has(ru.vehiculoId)||rutaMarcada(ru.id,ru.vehiculoId)),...rutasConsulta].sort((a,b)=>Number(rutaMarcada(a.id,a.vehiculoId)||ctx.rutasConsulta.some(r=>r.id===a.id))-Number(rutaMarcada(b.id,b.vehiculoId)||ctx.rutasConsulta.some(r=>r.id===b.id)))
  const serviciosActivos = new Set((mapaVisual?.fisico?.servicios ?? [])
    .filter(s => s.llegadaH <= datos.relojH && datos.relojH < s.finH).map(s => s.vehiculoId))
  const entregando = (v: MapaDatos['vehiculos'][number]) =>
    !cuadro?.posiciones[v.id]?.enMovimiento && (serviciosActivos.has(v.id) ||
      (datos.relojH === mapaVisual?.relojH && v.estado === 'EN_SERVICIO'))
  const idsEnRuta = new Set(datos.flota.filter(v => v.enRuta).map(v => v.id))
  const enBase = estacionamiento?.enBase.size ?? 0
  const enEspera = estacionamiento?.esperando.size ?? 0
  const enRuta = datos.vehiculos.filter(v => !entregando(v) && (v.estado === 'EN_RUTA' || (v.estado == null && idsEnRuta.has(v.id)))).length
  const enServicio = datos.vehiculos.filter(entregando).length
  const programados = datos.vehiculos.filter(v => v.estado === 'PROGRAMADA').length
  const intento = ctx.mapa?.ultimoIntento
  const parcial = intento?.veredicto?.startsWith('DEMANDA_PENDIENTE ') === true
  const textoIntento = intento?.resultado === 'PUBLICADO' ? (parcial ? 'Plan parcial publicado' : 'Plan publicado')
    : intento?.resultado === 'SIN_PLAN_EN_PRESUPUESTO' ? 'Sin rutas nuevas dentro del tiempo de búsqueda'
    : intento?.resultado === 'NO_FACTIBLE' ? 'Sin plan viable'
    : intento?.resultado ? 'Último intento sin publicar' : null
  const dibujables=unidadesFiltradas.filter(v =>
    !estacionamiento?.mantenimientoEnAlmacen.has(v.id) &&
    (v.id === unidadSeleccionada || llegadasRecientes.has(v.id) || !estacionamiento?.estacionadas.has(v.id)))
  const grupos = new Map(dibujables.map(v=>[String(v.id),[v]]))
  const unidadesDelGrupo=grupo?dibujables.filter(v=>grupo.split('-').includes(String(v.id))):[]
  const tipoAveria=(id:number)=>datos.incidencias.find(i=>i.tipo==='AVERIA'&&i.vehiculoId===id)?.tipoAveria
  const abrirAveria = (id: number, codigo: string, clientX: number, clientY: number, disparador: HTMLButtonElement) => {
    if (!area.current || registrandoAveria || !elegiblesAveria.has(id)) return
    const mapa = area.current.getBoundingClientRect()
    setMensajeAveria('')
    setDescripcionAveria('')
    setTipoSeleccionado(null)
    disparadorAveria.current = disparador
    setAveriaMenu({
      id, codigo,
      x: clientX - mapa.left + 6,
      y: clientY - mapa.top + 6,
    })
  }
  return <div ref={area} className={`mapa-operativo ${full ? 'absolute inset-0' : 'relative min-h-[480px]'} overflow-hidden bg-[#eef2f1]`} onWheel={e => { e.preventDefault(); const rect = e.currentTarget.getBoundingClientRect(); zoom(Math.exp(-Math.max(-100,Math.min(100,e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?300:1)))*.002), { x: e.clientX - rect.left, y: e.clientY - rect.top }) }}
    onPointerDown={e => { if (e.button !== 0 || (e.target as HTMLElement).closest('button, [data-map-marker]')) return; encuadreLleno.current=false; arrastre.current = { x: e.clientX, y: e.clientY, origenX: camara.x, origenY: camara.y }; e.currentTarget.setPointerCapture(e.pointerId) }}
    onPointerMove={e => { const a = arrastre.current; if (!a) return; const rect = e.currentTarget.getBoundingClientRect(); setCamara(c => limitarCamara(a.origenX + e.clientX - a.x, a.origenY + e.clientY - a.y, c.escala, dimensiones.ancho,dimensiones.alto)) }}
    onPointerUp={() => { arrastre.current = null }} onPointerCancel={() => { arrastre.current = null }}>
    <FiltrosRapidosMapa />
    <div className="resumen-flota-mapa" aria-label="Resumen de flota">
      <strong>{enRuta} en ruta · {enServicio} en servicio · {enBase} en base</strong>
      {enEspera > 0 && <span>{enEspera} en espera fuera de almacén</span>}
      <IndicadoresMini />
      {(state==='complete'||state==='collapse')&&datos.rutas.length>0&&<span>Rutas y recorridos del último plan</span>}
      {programados > 0 && <span>{programados} con salida programada</span>}
      {textoIntento && <span title={[intento?.diagnostico, intento?.veredicto].filter(Boolean).join(' · ')}>{textoIntento}</span>}
    </div>
    {averiaMenu && onAveria && <div id="registro-averia-mapa" key={averiaMenu.id} ref={menuAveriaRef}
      tabIndex={-1} data-map-marker className="menu-averia-mapa" role="dialog"
      aria-labelledby="titulo-averia-mapa" aria-busy={registrandoAveria}
      onWheel={e => e.stopPropagation()}
      onKeyDown={e => {
        if (e.key === 'Escape' && !registrandoAveria) {
          e.stopPropagation()
          cerrarAveria()
        }
      }}>
      <header>
        <h2 id="titulo-averia-mapa">Registrar avería <span>{averiaMenu.codigo}</span></h2>
        <button type="button" className="cerrar-menu-averia" aria-label="Cerrar registro de avería"
          disabled={registrandoAveria} onClick={() => cerrarAveria()}><X className="size-4" aria-hidden="true" /></button>
      </header>
      <form onSubmit={async e => {
        e.preventDefault()
        if (tipoSeleccionado === null || registrandoAveria || !elegiblesAveria.has(averiaMenu.id)) return
        setRegistrandoAveria(true)
        setMensajeAveria('')
        try {
          await onAveria(averiaMenu.id, tipoSeleccionado, descripcionAveria.trim())
          setMensajeAveria(`Avería tipo ${tipoSeleccionado} registrada para ${averiaMenu.codigo}.`)
          cerrarAveria()
        } catch (error) {
          setMensajeAveria(error instanceof Error ? error.message : 'No se pudo registrar la avería.')
        } finally {
          setRegistrandoAveria(false)
        }
      }}>
        <fieldset className="opciones-averia-mapa" disabled={registrandoAveria}>
          <legend className="sr-only">Tipo de avería</legend>
          {TIPOS_AVERIA.map(({ id, detalle }) => <label key={id} className="opcion-averia-mapa">
            <input className="sr-only" type="radio" name="tipo-averia-mapa" value={id} checked={tipoSeleccionado === id}
              onChange={() => { setTipoSeleccionado(id); setMensajeAveria('') }} />
            <span className="clave-averia" data-tipo-averia={id}>A{id}</span>
            <span className="sr-only">{detalle}</span>
          </label>)}
        </fieldset>
        {tipoSeleccionado !== null &&
          <p className="duracion-averia-mapa">{TIPOS_AVERIA.find(t => t.id === tipoSeleccionado)?.detalle}</p>}
        <details>
          <summary>Nota opcional</summary>
          <input type="text" aria-label="Descripción (opcional)" value={descripcionAveria} maxLength={200}
            disabled={registrandoAveria} onChange={e => setDescripcionAveria(e.target.value)} />
        </details>
        {!elegiblesAveria.has(averiaMenu.id) && !registrandoAveria &&
          <p role="status">La unidad ya no está disponible para registrar una avería.</p>}
        {mensajeAveria && <p role="alert">{mensajeAveria}</p>}
        <button type="submit" className="confirmar-averia-mapa"
          disabled={tipoSeleccionado === null || registrandoAveria || !elegiblesAveria.has(averiaMenu.id)}>
          {registrandoAveria ? 'Registrando…' : 'Registrar avería'}
        </button>
      </form>
    </div>}
    {mensajeAveria && !averiaMenu && <p role="status" className="aviso-averia-mapa">{mensajeAveria}</p>}
    <div className="plano-operativo absolute origin-top-left" style={{ left:`calc(50% - ${dimensiones.ancho/2}px)`,top:`calc(50% - ${dimensiones.alto/2}px)`,width:dimensiones.ancho,height:dimensiones.alto, transform: `translate(${camara.x}px, ${camara.y}px) scale(${camara.escala})`, transition: arrastre.current ? 'none' : 'transform 90ms linear' }}>
    <svg className="absolute inset-0 size-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <Cuadricula />
      {/* Tramos bloqueados vigentes (incidencias del back-end) */}
      {datos?.incidencias.filter(i => i.tipo === 'BLOQUEO').flatMap(i => i.tramos.map((t, k) => { const [a, b] = [p(t.x1, t.y1).split(','), p(t.x2, t.y2).split(',')]; return <line key={`${i.id}-${k}`} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="#be185d" strokeWidth="2.2" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" strokeLinecap="round"><title>{i.descripcion ?? 'Tramo bloqueado'}</title></line> }))}
      {rutasDibujadas.map(ru => { const marcada = ctx.rutasConsulta.some(r=>r.id===ru.id) || rutaMarcada(ru.id,ru.vehiculoId)
        const pendiente = ru.porRecorrer ?? ru.puntos
        const atenuada = (objetivo || rutaElegida != null || unidadSeleccionada != null) && !marcada
        return <g key={ru.id}>
        <title>{ru.tramoFisico?'Arista física confirmada':`Ruta ${ru.id}${ru.pendientePlan?' · pendiente de replanificación':''}${objetivo?.asociaciones.some(a=>a.rutaId===ru.id)?` · pedido ${objetivo.codigo}`:''}`}</title>
        {pendiente.length>1&&<polyline vectorEffect="non-scaling-stroke" points={r(ru.porRecorrer??ru.puntos)} fill="none" stroke="white" strokeWidth={marcada?3.5:2.5} strokeLinecap="round" opacity={atenuada?0.3:0.85}/>}
        <polyline vectorEffect="non-scaling-stroke" aria-label={ru.tramoFisico?'Tramo físico confirmado':`Ruta ${ru.id}`} points={r(ru.porRecorrer??ru.puntos)} fill="none" stroke={ru.pendientePlan?'#b45309':COLOR_RUTA} strokeWidth={marcada?2:ru.tramoFisico?1.4:1.2} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={ru.pendientePlan?'6 4':'5 4'} opacity={atenuada ? 0.2 : marcada ? 1 : 0.75} />
        {!atenuada && pendiente.length > 1 && <polyline vectorEffect="non-scaling-stroke"
          points={r(pendiente.slice(0, 2))} fill="none" stroke={ru.pendientePlan ? '#b45309' : COLOR_RUTA}
          strokeWidth={marcada ? 2.4 : 1.6} strokeDasharray={ru.pendientePlan ? '6 4' : '5 4'}
          strokeLinecap="round" opacity={1} />}
        {cerrado && ru.recorrido.length > 1 && <polyline vectorEffect="non-scaling-stroke" aria-label={`Recorrido de ruta ${ru.id}`} points={r(ru.recorrido)} fill="none" stroke={COLOR_RECORRIDO} strokeWidth={marcada ? 1.6 : 1} strokeDasharray="4 4" opacity={atenuada?0.15:marcada?0.85:0.5}/>}
      </g> })}
    </svg>
    {datos.incidencias.filter(i=>i.tipo==='BLOQUEO').flatMap(i=>extremosBloqueo(i.tramos).map(({x,y})=><span key={`aviso-bloqueo-${i.id}-${x}-${y}`} role="img" aria-label={`Extremo de bloqueo en (${x}, ${y})`} title={`${i.descripcion??'Tramo bloqueado'} · extremo (${x}, ${y})`} className="aviso-extremo-bloqueo absolute z-[2] flex size-6 items-center justify-center rounded-full border border-red-200 bg-white text-red-600 shadow-sm" style={pos(x,y,12)}><AlertTriangle className="size-4" aria-hidden="true"/></span>))}
    {!full && <div className="absolute left-4 top-4 bg-white/90 px-3 py-2 text-xs font-bold text-slate-700 shadow"><MapPin className="mr-2 inline size-4 text-blue-600" />Origen (0,0) abajo-izquierda · Cuadrícula 1 km · 70 × 50 km</div>}

    {/* Almacenes: stock disponible y unidades estacionadas en su base. */}
    {almacenes.filter(a => ctx.filtros.luzAlmacen==='todos' || (a.central?'no disponible':a.pct==null?'no disponible':tonoStock(a.pct,u.stock).replace('ambar','ámbar'))===ctx.filtros.luzAlmacen).map(a => <button type="button" data-map-marker key={a.nombre} title={`${a.nombre} (${a.x},${a.y}) · ${a.central ? 'stock ilimitado' : a.pct == null ? 'stock no disponible' : `stock ${a.pct}%`}${onWarehouse ? ' · clic para ver detalle' : ''}`} onClick={() => {if(a.nombre===almacenMarcado){if(ctx.panelActivo==='almacenes')ctx.setPanelActivo(null);onWarehouse?.(null);return}ctx.setEnfoque({x:a.x,y:a.y,clave:Date.now()});ctx.setPanelActivo('almacenes');onWarehouse?.(a.nombre)}} className={`marcador-almacen absolute flex flex-col items-center ${onWarehouse ? 'cursor-pointer' : ''}`} style={pos(a.x, a.y, 13)}>
      <div className={`flex size-8 items-center justify-center border-2 border-white shadow-md ${a.nombre === almacenMarcado ? 'ring-4 ring-blue-500 almacen-resaltado' : 'ring-1 ring-slate-300'} ${a.central ? 'bg-blue-700' : a.pct == null ? 'bg-slate-400' : CLASE_SEMAFORO[tonoStock(a.pct,u.stock)]} text-white`}><Warehouse className="size-4" /></div>
      <span className="mt-1 block whitespace-nowrap bg-white/90 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 shadow-sm">{a.nombre} · {a.central ? <span className="text-blue-700">∞</span> : a.pct == null ? 'stock no disponible' : <span className={TEXTO_SEMAFORO[tonoStock(a.pct, u.stock)]}>stock {a.pct}%</span>}</span>
      {a.enBase > 0 && <span className="grupo-ut-en-base"><Car className="size-3" aria-hidden="true"/>{a.enBase} UT en base</span>}
    </button>)}

    {[...grupos.entries()].map(([clave, unidades]) => { const v = unidades[0]; const Icono = v.tipo === 'AUTO' ? Car : v.tipo === 'MOTO' ? Motorbike : Bike; const categoria = luzOcupacion(v.ocupacionPct ?? null, v.capacidad, ctx.limites)
      const averia = unidades.length === 1 && averiadas.has(v.id) ? tipoAveria(v.id) ?? "sin-tipo" : null
      const identificadorGrupo=unidades.map(u=>u.id).sort((a,b)=>a-b).join('-')
      const agrupando=llegadasRecientes.has(v.id) && v.id!==unidadSeleccionada && estacionamiento?.estacionadas.has(v.id)
      const puedeAveriar = Boolean(onAveria && unidades.length === 1 && elegiblesAveria.has(v.id) && !averiadas.has(v.id))
      return <div key={identificadorGrupo} data-borde={v.x>65?'derecha':undefined} data-borde-superior={v.y>47?'true':undefined} data-seleccionado={unidades.some(q=>q.id===unidadSeleccionada)?'true':undefined} data-agrupando={agrupando?'true':undefined} className={`marcador-unidad group pointer-events-none absolute z-[3] [&_button]:pointer-events-auto ${unidades.length>1?'grupo-cercano':''}`}  style={posUnidad(v.x,v.y)}>
        <div className="unidad-ancla">
        <button type="button" onContextMenu={puedeAveriar ? e => {
          e.preventDefault()
          const marcador = e.currentTarget.getBoundingClientRect()
          abrirAveria(v.id, v.codigo, e.clientX || marcador.left, e.clientY || marcador.top, e.currentTarget)
        } : undefined} onClick={() => {if(unidadSeleccionada===v.id){ctx.setPanelActivo(null);onUnidad?.(null);return}const cercanas=unidadesEnPunto(dibujables,v.id,dimensiones.ancho,dimensiones.alto,camara.escala);if(cercanas.length>1){setGrupo(cercanas.map(q=>q.id).join('-'));return}ctx.setRutasConsulta([]);ctx.setRutaProducto(null);ctx.setPanelActivo('flota');onUnidad?.(v.id)}} title={unidades.map(q => `${q.codigo} · carga ${q.carga}/${q.capacidad} · ${etiquetaUnidad(q)} · ${q.ocupacionPct == null ? 'ocupación no disponible' : `${q.ocupacionPct.toLocaleString('es-PE',{maximumFractionDigits:1})}% · ${luzOcupacion(q.ocupacionPct, q.capacidad, ctx.limites)}`}`).join('\n')+(puedeAveriar?' · Clic derecho para registrar avería':'')} aria-label={unidades.length > 1 ? `${unidades.length} unidades cercanas. Abrir detalle de vehículos` : `${v.codigo} · carga ${v.carga}/${v.capacidad} · ${etiquetaUnidad(v)} · ${categoria}${averia != null ? ` · avería tipo ${averia}` : ""}`} data-averia={averia ?? undefined}
          style={{'--fondo-unidad':unidades.length > 1 ? '#334155' : typeof averia === 'number' ? FONDO_AVERIA[averia] : averia ? '#475569' : FONDO_LUZ[categoria] ?? '#94a3b8'} as CSSProperties}
          className={`mx-auto flex min-h-6 min-w-6 items-center justify-center unidad-solida px-1 font-bold text-white ${unidades.some(q => q.id === unidadSeleccionada) ? 'unidad-enfocada' : ''}`}>
          {unidades.length > 1 ? unidades.length : <><Icono strokeWidth={1.35} className="size-4" style={{transform:giroIcono(v.direccion)}} />{averia != null && <span className="tipo-averia-unidad" aria-hidden="true">A{typeof averia === "number" ? averia : "?"}</span>}</>}
        </button>
        {puedeAveriar && unidadSeleccionada === v.id && (
          <button type="button" aria-label={`Registrar avería de ${v.codigo} desde el mapa`} aria-haspopup="dialog"
            aria-expanded={averiaMenu?.id === v.id} aria-controls={averiaMenu?.id === v.id ? 'registro-averia-mapa' : undefined}
            className="accion-averia-unidad"
            onClick={e => {
              const marcador = e.currentTarget.getBoundingClientRect()
              if (averiaMenu?.id === v.id) {
                cerrarAveria()
                return
              }
              abrirAveria(v.id, v.codigo, marcador.right, marcador.top, e.currentTarget)
            }}><Wrench className="size-3" aria-hidden="true" /> Avería</button>
        )}
        {unidades.length === 1 && averia == null && entregando(v) && <span className="insignia-entrega" role="img" aria-label="Entregando productos" title="Entregando productos"><Package className="size-3" aria-hidden="true"/></span>}
        {unidades.length === 1 && v.direccion != null && cuadro?.posiciones[v.id]?.enMovimiento && <span aria-label="Dirección del tramo" className="direccion-unidad"><span style={{ transform: `rotate(${v.direccion}deg)` }}>➜</span></span>}
        </div>
        <span className={`etiqueta-unidad block whitespace-nowrap bg-white/95 px-2 py-1 text-[11px] font-bold shadow-sm ${unidades.length > 1 ? 'text-slate-700' : categoria === 'verde' ? 'text-emerald-700' : categoria === 'ámbar' ? 'text-amber-700' : categoria === 'rojo' ? 'text-red-700' : 'text-slate-600'}`}>{unidades.length > 1 ? 'Unidades' : `${v.codigo} · ${v.ocupacionPct == null ? '—' : `${v.ocupacionPct.toLocaleString('es-PE',{maximumFractionDigits:1})}%`}`}</span>
        {unidades.length===1&&<span className={`detalle-unidad ${unidadSeleccionada===v.id?'seleccionada':''}`}>{etiquetaUnidad(v)} · {v.carga}/{v.capacidad} productos</span>}
      </div>
    })}

    <PedidosEnMapa pedidos={datos.pedidos} buscado={buscado} escala={camara.escala} umbrales={u.pedido} onSeleccion={seleccionarPedido} interactivo={!!onPedido}/>


    {/* Un pedido ya cerrado no se dibuja entre los abiertos; si es el buscado, se marca igual en su destino */}
    {datos && objetivo && !datos.pedidos.some(pe => pe.codigo === objetivo.codigo) && <div title={`${objetivo.codigo} · ${ETIQUETA_ESTADO[objetivo.estado]}`} style={pos(objetivo.x, objetivo.y, 7)} className="absolute z-[5]">
      <div className="relative mx-auto size-3.5"><div className="absolute -inset-1.5 rounded-full bg-blue-500/60" /><div className="relative size-3.5 rounded-full border-2 border-blue-700 bg-slate-400 shadow-md ring-2 ring-blue-500" /></div>
      <span className="mt-1 block whitespace-nowrap bg-blue-700 px-1 text-[10px] font-bold text-white shadow-sm">{objetivo.codigo} · {ETIQUETA_ESTADO[objetivo.estado].toLowerCase()}</span>
    </div>}

    {incident && <div className="absolute left-[45%] top-[32%] bg-red-50 px-3 py-2 text-xs font-bold text-red-700 shadow"><AlertTriangle className="mr-1 inline size-4" />Incidencia detectada · Replanificación en proceso</div>}
    </div>
    {grupo&&unidadesDelGrupo.length>0&&<section role="dialog" aria-label="Unidades cercanas" className="selector-grupo">
      <div className="cabecera-selector"><div><h3>Unidades cercanas <span>{unidadesDelGrupo.length}</span></h3><p>Elige un vehículo para ver su ubicación y ruta.</p></div><button aria-label="Cerrar unidades cercanas" onClick={()=>setGrupo(null)}><X className="size-4"/></button></div>
      <div className="lista-selector">{unidadesDelGrupo.map(q=><button key={q.id} onClick={()=>{ctx.setRutasConsulta([]);ctx.setRutaProducto(null);ctx.setPanelActivo('flota');onUnidad?.(q.id);setGrupo(null)}}><span><b>{q.codigo}</b><small>{ETIQUETA_TIPO[q.tipo]} · {etiquetaUnidad(q)}</small></span><span className="dato-selector"><b>{q.carga}/{q.capacidad}</b><small>({q.x.toFixed(2)}, {q.y.toFixed(2)}) km</small></span></button>)}</div>
      <div className="pie-selector"><button onClick={()=>{const v=unidadesDelGrupo[0];setCamara(c=>centrarCamara({...c,escala:Math.min(8,c.escala*1.7)},v,dimensiones.ancho,dimensiones.alto));setGrupo(null)}}>Ampliar zona</button><span>Coordenadas físicas conservadas</span></div>
    </section>}
    <div className="controles-mapa absolute bottom-5 left-5 z-[8] flex items-center gap-1" aria-label="Controles del mapa"><button onClick={() => zoom(1.25)} aria-label="Ampliar mapa" className="border bg-white px-3 py-2 font-bold shadow">+</button><button onClick={() => zoom(1 / 1.25)} aria-label="Reducir mapa" className="border bg-white px-3 py-2 font-bold shadow">−</button><button onClick={() => {encuadreLleno.current=false;setCamara({ escala: 1, x: 0, y: 0 })}} className="border bg-white px-2 py-2 text-xs font-bold shadow">Ver todo</button><button type="button" onClick={()=>void alternarPantalla()} aria-label={pantallaCompleta?"Salir de pantalla completa":"Mapa en pantalla completa"} title={pantallaCompleta?"Salir de pantalla completa":"Mapa en pantalla completa"}>{pantallaCompleta?<Minimize2 className="size-4"/>:<Maximize2 className="size-4"/>}</button></div>
    <div className="estado-mapa" aria-label="Estado de la vista"><span className={`indicador-conexion ${ctx.conexion!=='actual'?'desconectado':''}`}/><span>{ctx.conexion==='cargando'?'Conectando':ctx.conexion!=='actual'?'Última lectura disponible':state==='idle'?'Vista en espera':esperandoCorte?'Esperando avance del simulador':'Conectado'}</span>{cuadro&&ctx.mapa&&ctx.mapa.relojH-cuadro.relojH>1/3600&&<span className="reproduccion-suavizada" title={`Se reproducen recorridos confirmados. Diferencia con el reloj actual: ${((ctx.mapa.relojH-cuadro.relojH)*60).toFixed(1)} min simulados.`}>Vista suavizada</span>}<span className="escala-mapa">{camara.escala.toFixed(1)}×</span></div>
    <Leyenda collapse={isCollapse} buscado={!!buscado} filtroAveria={filtroAveria} onFiltroAveria={setFiltroAveria} />
    {almacenesFiltrados.length<datos.almacenes.length&&<p className="absolute right-3 top-3 z-[7] flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/95 px-3 py-1.5 text-[11px] font-semibold text-blue-900 shadow">
      <Warehouse className="size-3.5"/>Mostrando {almacenesFiltrados.length} de {datos.almacenes.length} almacenes por un filtro activo
      <button type="button" onClick={()=>ctx.setFiltros({...ctx.filtros,almacen:'todos',patronAlmacen:'',zonaAlmacen:'todos',luzAlmacen:'todos'})} className="font-bold text-blue-700 underline">Mostrar todos</button>
    </p>}

  </div>
}

const Cuadricula=memo(function Cuadricula(){
 const W=700,H=500
 return <g aria-hidden="true"><rect width={W} height={H} fill="#eef2f1"/>
      {Array.from({ length: 71 }, (_, x) => <path key={`x${x}`} d={`M${x / 70 * W} 0V${H}`} stroke={x % 10 === 0 ? '#7f939c' : '#b8c6cc'} strokeWidth={x % 10 === 0 ? 1.2 : .6} />)}
      {Array.from({ length: 51 }, (_, y) => <path key={`y${y}`} d={`M0 ${H - y / 50 * H}H${W}`} stroke={y % 10 === 0 ? '#7f939c' : '#b8c6cc'} strokeWidth={y % 10 === 0 ? 1.2 : .6} />)}
      {[0, 10, 20, 30, 40, 50, 60, 70].map(x => <text key={x} x={x / 70 * W + 4} y={H - 8} fill="#475569" fontSize="12" fontWeight="700" style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 3 }}>{x}</text>)}
      {[0, 10, 20, 30, 40, 50].map(y => <text key={y} x="8" y={H - y / 50 * H - 6} fill="#475569" fontSize="12" fontWeight="700" style={{ paintOrder: 'stroke', stroke: '#ffffff', strokeWidth: 3 }}>{y}</text>)}
 </g>
})

/** Hundreds of stationary order markers do not need React reconciliation on every animation frame. */
const PedidosEnMapa=memo(function PedidosEnMapa({pedidos,buscado,escala,umbrales,onSeleccion,interactivo}:{pedidos:MapaDatos['pedidos'];buscado?:string|null;escala:number;umbrales:Umbrales;onSeleccion:(codigo:string)=>void;interactivo:boolean}){
 return <>    {pedidos.map(pe => { const esBuscado = pe.codigo === buscado; return <button type="button" data-map-marker aria-label={`Pedido ${pe.codigo}, ${ETIQUETA_ESTADO[pe.estado]}`} key={pe.id} data-seleccionado={esBuscado?'true':undefined} onClick={()=>onSeleccion(pe.codigo)} title={`${pe.codigo} · destino (${pe.x},${pe.y}) · ${pe.cantidad} u · ${ETIQUETA_ESTADO[pe.estado]}${pe.margenH != null ? ` · margen ${pe.margenH.toFixed(1)} h` : ''}${interactivo ? ' · clic para ver la ficha' : ''}`} style={{left:`${pe.x/70*100}%`,top:`${100-pe.y/50*100}%`,transform:`translate(-50%, -7px) scale(${1/escala})`,transformOrigin:'50% 7px'}} className={`marcador-pedido ${escala>=3.5&&pedidos.length<=30?'detalle-zoom':''} absolute ${interactivo ? 'cursor-pointer' : ''} ${esBuscado ? 'z-[5]' : ''}`}>
      <div className="relative mx-auto size-3.5">{esBuscado && <div className="absolute -inset-1.5 rounded-full bg-blue-500/60" />}<div className={`relative size-3.5 rounded-full border-2 shadow-md ${esBuscado ? 'border-blue-700 ring-2 ring-blue-500' : 'border-white'} ${CLASE_SEMAFORO[semaforo(pe.margenH, umbrales)]}`} /></div>
      {<span className={`etiqueta-pedido block whitespace-nowrap px-2 py-1 text-[11px] font-semibold shadow-sm ${esBuscado ? 'bg-blue-700 text-white' : 'bg-white/90 text-slate-700'}`}>{pe.codigo}</span>}
    </button> })}</>
})
