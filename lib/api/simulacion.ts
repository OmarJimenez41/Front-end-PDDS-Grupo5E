// Cliente de la simulación de cinco días del back-end (README del back-end, §12).
// El reloj, la llegada de pedidos y la replanificación ocurren en el servidor:
// el front-end solo inicia, consulta y controla la ejecución.

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8080'

export type EstadoSimulacion = 'EJECUTANDO' | 'PAUSADA' | 'FINALIZADA' | 'DETENIDA' | 'ERROR' | 'INTERRUMPIDA'

export interface Cobertura {
  inicio: string
  fin: string
  archivos: string[]
  faltantes: string[]
  pedidos: number
  lineasInvalidas: number
  errores: string[]
  /** Archivos de bloqueos que cubren el periodo y cuántos bloqueos traen (opcionales). */
  archivosBloqueos?: string[]
  bloqueos?: number
}

export type TipoSimulacion = 'CINCO_DIAS' | 'COLAPSO' | 'DIA_A_DIA'

/** Lo realmente recorrido hasta el reloj actual (no lo planificado). Costo = km × costo por km. */
export interface Acumulado {
  distanciaKm: number
  costo: number
  entregas: number
  porTipo: Partial<Record<TipoVehiculo, { distanciaKm: number; costo: number; entregas: number }>>
}

/** Primer pedido que ya no pudo cumplir su plazo (simulación hasta el colapso). */
export interface Colapso {
  instanteH: number
  fecha: string
  pedido: { id: number; codigo: string; posX: number; posY: number; fechaLimiteH: number } | null
}

export interface VistaSimulacion {
  tiempos?:{programada?:CadenciaProgramada|null;saConfiguradaH:number;scConfiguradoH:number;taMs:EstadisticaTiempo;saH:EstadisticaTiempo;scH:EstadisticaTiempo;planificacionMs:EstadisticaTiempo}|null
  cierre?:{motivo:string;detalle:string}|null
  simulacion: {
    escenarioId: number
    /** Fecha cuyo 00:00 es la hora 0 del escenario, 'aaaa-mm-dd'. */
    fechaBase: string
    inicioH: number
    finH: number
    /** Segundos simulados por segundo real. */
    factor: number
    estado: EstadoSimulacion
    relojH: number
    pedidosProgramados: number
    pedidosIncorporados: number
    pedidosDescartados: number
    planificaciones: number
    planificacionesFallidas: number
    primerIncumplimientoH: number | null
    pedidoIncumplimientoId: number | null
    archivos: string[]
    ultimoError: string | null
    tipo?: TipoSimulacion
    /** Instante real de inicio, en UTC ('…Z'). */
    inicioReal?: string
    /** Segundos reales ejecutados, sin contar pausas ni el servidor apagado. */
    segundosEjecutados?: number
  }
  fechaInicio: string
  fechaFin: string
  /** Fecha y hora que se está simulando, al segundo. */
  fechaSimulada: string
  /** Fracción de los cinco días ya simulada, de 0 a 1. */
  progreso: number
  eventosPendientes: number | null
  pedidos: { incorporados: number; entregados: number; entregadosATiempo: number; noEntregados: number; abiertos: number; sinRegistroLlegada?: number }
  acumulado?: Acumulado | null
  /** null mientras no colapse; solo en la simulación hasta el colapso. */
  colapso?: Colapso | null
}
export interface EstadisticaTiempo {muestras:number;ultimo:number;promedio:number;minimo:number;maximo:number}

/** Operación día a día: escenario en tiempo real, siempre activo; el back-end lo crea la primera vez. */
export interface OperacionActual {
  segundosEjecutados?: number
  ahoraServidor?: string
  escenarioId: number
  fechaBase: string
  relojH: number
  fechaHora: string
  estado: string
  estadoMotor: string
  inicioReal: string | null
  ultimoError: string | null
  pedidos: VistaSimulacion['pedidos']
}

/** Proyecta una lectura del motor sin ordenar reanudación ni crear escenarios. */
export function operacionDesdeVista(v: VistaSimulacion): OperacionActual {
  const s = v.simulacion
  return { escenarioId: s.escenarioId, fechaBase: s.fechaBase, relojH: s.relojH, fechaHora: v.fechaSimulada,
    estado: s.estado === 'EJECUTANDO' ? 'EN_EJECUCION' : s.estado === 'PAUSADA' ? 'PAUSADO' : 'FINALIZADO',
    estadoMotor: s.estado, inicioReal: s.inicioReal ?? null, ultimoError: s.ultimoError, pedidos: v.pedidos,
    segundosEjecutados: s.segundosEjecutados, ahoraServidor: (v as VistaSimulacion & {ahoraServidor?:string}).ahoraServidor }
}

export type TipoVehiculo = 'AUTO' | 'MOTO' | 'BICICLETA'

/** Arista certificada del plan: la unidad sale de (x1,y1) en salidaH y llega a (x2,y2) en llegadaH. */
export interface Arista { x1: number; y1: number; x2: number; y2: number; salidaH: number; llegadaH: number }

export interface RutaPlan {
  vehiculoId: number
  tipoVehiculo: TipoVehiculo
  horaInicioH: number
  horaFinH: number
  paradas: { pedidoId: number; codigoPedido: string; etaH: number; cantidad: number | null }[]
  trayectoria: Arista[]
}

export interface PlanVigente { id: number; version: number; instanteH: number; aplicable: boolean | null; rutas: RutaPlan[] }

export interface DepositoFisico { id: number; codigo: string; x: number; y: number; central: boolean; capacidad: number | null; stock: number | null }

export interface UnidadFisica {
  id: number
  codigo: string
  tipo: TipoVehiculo
  x: number
  y: number
  carga: number
  capacidad: number
  disponible: boolean
  residual: { x: number; y: number } | null
}

/** Estado operativo versionado del escenario (GET /api/escenarios/{id}/estado). */
export interface EstadoEscenario {
  relojH: number
  ultimoPlanId: number | null
  requierePlanificacion: boolean
  fisico: { almacenes: DepositoFisico[]; vehiculos: UnidadFisica[] } | null
}

export interface PedidoEscenario {
  id: number
  codigo: string
  posX: number
  posY: number
  cantidad: number
  tipo: 'REGULAR' | 'PRIORIZADO'
  horaIngresoH: number
  fechaLimiteH: number
  estado: string
}

export async function pedir<T>(ruta: string, init?: RequestInit): Promise<T> {
  const cancelacion=new AbortController(),origen=init?.signal
  const cancelar=()=>cancelacion.abort(origen?.reason)
  if(origen?.aborted)cancelar();else origen?.addEventListener('abort',cancelar,{once:true})
  const limite=setTimeout(()=>cancelacion.abort(new Error('La consulta tardó demasiado. Comprueba la conexión; la vista volverá a intentarlo.')),init?.body instanceof FormData?120000:20000)
  try{
    const respuesta = await fetch(`${API_URL}${ruta}`, { cache: 'no-store', ...init,signal:cancelacion.signal })
    if (!respuesta.ok) {const cuerpo=await respuesta.json().catch(()=>null);throw new Error(cuerpo?.mensaje??`Error ${respuesta.status} en ${ruta}`)}
    if(respuesta.status===204)return undefined as T
    return await respuesta.json() as T
  }finally{clearTimeout(limite);origen?.removeEventListener('abort',cancelar)}
}

/** Fecha local sin zona, como la espera el back-end: 2026-01-29T08:00:00. */
function sinZona(fecha: string): string {
  return fecha.length === 16 ? `${fecha}:00` : fecha
}

/** Mensaje legible para la interfaz, distinguiendo un back-end apagado de un rechazo. */
export function mensajeError(error: unknown): string {
  if (error instanceof TypeError) return `No se pudo conectar con el back-end (${API_URL}). ¿Está en ejecución?`
  return error instanceof Error ? error.message : 'Error inesperado al llamar al back-end'
}

export function validarCobertura(fechaHoraInicio: string) {
  return pedir<Cobertura>(`/api/simulaciones/cobertura?inicio=${encodeURIComponent(sinZona(fechaHoraInicio))}`)
}

/** Inicia los cinco días; responde 409 con la causa si faltan archivos de ventas. */
export function iniciarCincoDias(fechaHoraInicio: string, duracionRealMin?: number, multiplicadorVelocidad?: number) {
  const comienzo=performance.now()
  return pedir<VistaSimulacion>('/api/simulaciones/cinco-dias', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fechaHoraInicio: sinZona(fechaHoraInicio), duracionRealMin, multiplicadorVelocidad }),
  }).then(async v=>{const {inicioMedido}=await import('../operacion/latencia');inicioMedido(v.simulacion.escenarioId,comienzo);return v})
}

/** Inicia la simulación hasta el colapso con la velocidad elegida. */
export function iniciarColapso(fechaHoraInicio: string, duracionRealMin?: number, multiplicadorVelocidad?: number) {
  const comienzo=performance.now()
  return pedir<VistaSimulacion>('/api/simulaciones/colapso', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fechaHoraInicio: sinZona(fechaHoraInicio), duracionRealMin, multiplicadorVelocidad }),
  }).then(async v=>{const {inicioMedido}=await import('../operacion/latencia');inicioMedido(v.simulacion.escenarioId,comienzo);return v})
}

export const operacionActual = () => pedir<OperacionActual>('/api/operacion/actual')

export function consultarSimulacion(escenarioId: number) {
  return pedir<VistaSimulacion>(`/api/simulaciones/${escenarioId}`)
}

export function pausarSimulacion(escenarioId: number) {
  return pedir<VistaSimulacion>(`/api/simulaciones/${escenarioId}/pausa`, { method: 'POST' })
}

export function reanudarSimulacion(escenarioId: number) {
  return pedir<VistaSimulacion>(`/api/simulaciones/${escenarioId}/reanudacion`, { method: 'POST' })
}

export function detenerSimulacion(escenarioId: number) {
  return pedir<VistaSimulacion>(`/api/simulaciones/${escenarioId}/detencion`, { method: 'POST' })
}

/** Sube un archivo mensual de ventas a la carpeta de datos del back-end. */
export function subirVentas(archivo: File) {
  const datos = new FormData()
  datos.append('archivo', archivo, archivo.name)
  return pedir<{ guardadoComo: string; pedidos: number; lineasInvalidas: number }>('/api/simulaciones/archivos-ventas', { method: 'POST', body: datos })
}

/** Archivo de datos guardado en el back-end; `leidos` son los registros que usará la simulación. */
export interface ArchivoDatos {
  tipo: 'VENTAS' | 'BLOQUEOS' | 'MANTENIMIENTO'
  nombre: string
  periodo: string
  bytes: number
  registrosEnArchivo: number
  leidos: number
  invalidos: number
  completo: boolean
  errores: string[]
}

/** Lo que cargó un .zip: los archivos de datos y las entradas que no lo son (p. ej. desktop.ini). */
export interface PaqueteDatos { archivos: ArchivoDatos[]; omitidos: string[] }

/**
 * Sube un archivo de datos (ventas, bloqueos `bloqueo.AAMM.txt` o mantenimiento) o un .zip con varios,
 * como el `bloqueos.v20260909.zip` del curso. El back-end reconoce el tipo por el nombre.
 */
export async function subirDatos(archivo: File): Promise<PaqueteDatos> {
  const datos = new FormData()
  datos.append('archivo', archivo, archivo.name)
  const r = await pedir<ArchivoDatos | PaqueteDatos>('/api/datos/archivos', { method: 'POST', body: datos })
  return 'archivos' in r ? r : { archivos: [r], omitidos: [] }
}

export function estadoEscenario(escenarioId: number) {
  return pedir<EstadoEscenario>(`/api/escenarios/${escenarioId}/estado`)
}

/** Plan vigente del escenario, o null mientras todavía no hay ninguno publicado. */
export async function planVigente(escenarioId: number): Promise<PlanVigente | null> {
  const respuesta = await fetch(`${API_URL}/api/escenarios/${escenarioId}/plan`, { cache: 'no-store' })
  if (respuesta.status === 404) return null
  if (!respuesta.ok) throw new Error(`Error ${respuesta.status} al leer el plan`)
  return respuesta.json() as Promise<PlanVigente>
}

/** Pedidos que ya entraron a la operación y siguen sin entregar. */
export function pedidosAbiertos(escenarioId: number) {
  return pedir<PedidoEscenario[]>(`/api/escenarios/${escenarioId}/pedidos/pendientes`)
}

/** Observabilidad del motor sin descargar mapa, pedidos ni resultados completos. */
export interface LecturaTiempos {
  escenarioId:number; estado:EstadoSimulacion; relojH:number; consultadoEn:string
  origen:'MOTOR'|'REGISTRO_PERSISTIDO'; configuracionOrigen:'SERVIDOR_ACTUAL'
  tiempos:NonNullable<VistaSimulacion['tiempos']>|null
}
export const consultarTiempos=(id:number,signal?:AbortSignal)=>pedir<LecturaTiempos>(`/api/simulaciones/${id}/tiempos`,{signal})

export interface SerieProgramada {muestras:number;suma:number;minimo:number;maximo:number;ultimo:number}
export interface CadenciaProgramada {version:number;k:number;saConfiguradoMs:number;scConfiguradoH:number;taMs:SerieProgramada;saMs:SerieProgramada;scH:SerieProgramada;extraordinarias:number;atrasos:number}
