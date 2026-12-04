'use client'
import {useContext,useEffect,useState} from 'react'
import {useV9} from './ContextoV9'
import {PanelTrabajoV9} from './PanelTrabajoV9'
import {UmbralesCtx} from './umbrales'
import {almacenCumple,zonaAlmacen,luzStock,claseLuz} from '../../lib/operacion/mejorasV9'
import {pedir,mensajeError} from '../../lib/api/simulacion'
import {HORAS_ENTREGAS_RECIENTES,type CorteEnvios} from '../../lib/operacion/enviosDetalle'
export function PanelAlmacenesV9({hora,onAlmacen,onUnidad,onPedido}:{hora:(h:number)=>string;onAlmacen:(codigo:string)=>void;onUnidad:(id:number)=>void;onPedido:(codigo:string)=>void}){
 const ctx=useV9(),u=useContext(UmbralesCtx),[orden,setOrden]=useState<'codigo'|'ocupacion'|'salida'|'llegada'>('codigo'),[asc,setAsc]=useState(true),[horas,setHoras]=useState(4),[datos,setDatos]=useState<CorteEnvios|null>(null),[error,setError]=useState('')
 const activo=ctx.panelActivo==='almacenes',id=ctx.mapa?.escenarioId,t=ctx.mapa?.relojH??0
 useEffect(()=>{if(!activo||id==null)return;let vivo=true;const abort=new AbortController();let timer:ReturnType<typeof setTimeout>;const cargar=async()=>{try{const d=await pedir<CorteEnvios>(`/api/escenarios/${id}/envios`,{signal:abort.signal});if(vivo){setDatos(d);setError('')}}catch(e){if(vivo)setError(mensajeError(e))}if(vivo)timer=setTimeout(cargar,4000)};void cargar();return()=>{vivo=false;abort.abort();clearTimeout(timer)}},[activo,id])
 if(!activo)return null
 const abrirEnvios = (codigo:string,vista:'todos'|'entregadas') => {
  ctx.setConsultaEnvios({almacenCodigo:codigo,vista})
  ctx.setPanelActivo('envios')
 }
 const almacenes=(ctx.mapa?.fisico?.almacenes??[]).filter(a=>almacenCumple(a,ctx.filtros,u.stock)).map(a=>{
  const salidas=(datos?.envios??[]).filter(e=>e.origenId===a.id&&e.estado!=='ENTREGADO'&&e.salidaH>t&&e.salidaH<=t+horas)
  const llegadas=(ctx.mapa?.plan?.rutas??[]).filter(r=>r.almacenRetornoId===a.id&&r.horaFinH>t&&r.horaFinH<=t+horas)
  const pct=a.central||!a.capacidad||a.stock==null?null:100*a.stock/a.capacidad
  return {...a,pct,salidas,llegadas,proximaSalida:salidas.length?Math.min(...salidas.map(e=>e.salidaH)):null,proximaLlegada:llegadas.length?Math.min(...llegadas.map(r=>r.horaFinH)):null}
 }).sort((a,b)=>{if(orden==='codigo')return a.codigo.localeCompare(b.codigo)*(asc?1:-1);const x=orden==='ocupacion'?a.pct:orden==='salida'?a.proximaSalida:a.proximaLlegada,y=orden==='ocupacion'?b.pct:orden==='salida'?b.proximaSalida:b.proximaLlegada;return x==null||y==null?x==null&&y==null?a.codigo.localeCompare(b.codigo):x==null?1:-1:(x-y)*(asc?1:-1)||a.codigo.localeCompare(b.codigo)})
 return <PanelTrabajoV9 className="panel-almacenes" titulo="Almacenes" descripcion="Stock, movimientos y selección vinculados al mapa." ancho={480}>
 <div className="filtros-compactos"><label>Patrón<input aria-label="Buscar almacén por patrón" placeholder="ALM-*" value={ctx.filtros.patronAlmacen??''} onChange={e=>ctx.setFiltros({...ctx.filtros,patronAlmacen:e.target.value})}/></label><label>Zona<select aria-label="Zona del almacén" value={ctx.filtros.zonaAlmacen??'todos'} onChange={e=>ctx.setFiltros({...ctx.filtros,zonaAlmacen:e.target.value})}><option value="todos">Todas</option>{['Noroeste','Noreste','Suroeste','Sureste'].map(z=><option key={z}>{z}</option>)}</select></label><label>Ordenar<select aria-label="Ordenar almacenes" value={orden} onChange={e=>setOrden(e.target.value as typeof orden)}><option value="codigo">Código</option><option value="ocupacion">Stock (%)</option><option value="salida">Próxima salida</option><option value="llegada">Próxima llegada</option></select><span className="orden-flechas"><button type="button" aria-label="Orden ascendente" title="Ascendente" aria-pressed={asc} onClick={()=>setAsc(true)}>↑</button><button type="button" aria-label="Orden descendente" title="Descendente" aria-pressed={!asc} onClick={()=>setAsc(false)}>↓</button></span></label></div>
 <div className="mt-3 flex items-center justify-between gap-2"><label>Próximas horas<input type="number" min="0.25" max="48" step="0.25" className="ml-2 w-16 rounded border p-1" value={horas} onChange={e=>{const n=Number(e.target.value);if(n>0&&n<=48)setHoras(n)}}/></label><button className="font-semibold text-blue-700" onClick={()=>ctx.setFiltros({...ctx.filtros,almacen:'todos',patronAlmacen:'',zonaAlmacen:'todos',luzAlmacen:'todos'})}>Limpiar filtros</button></div>
 <p className="mt-2 leading-relaxed text-slate-500">Corte: {hora(datos?.relojH??t)}</p><p role="status" className="mt-1 text-amber-800">{error}</p>
 <details open className="almacenes-listado-desplegable"><summary>Ver almacenes ({almacenes.length})</summary><div className="almacenes-listado">
 {almacenes.map(a=><details key={a.id} className={`almacen-ficha mb-3 rounded-2xl border p-3 ${ctx.almacenSeleccionado===a.codigo?'border-blue-400 bg-blue-50/50':'border-slate-200'}`}><summary><strong>{a.codigo}</strong><span className="almacen-ubicacion">({a.x}, {a.y}) km · {zonaAlmacen(a)}</span><p className={`mt-2 font-semibold ${claseLuz[luzStock(a.pct,u.stock)]}`}>{a.central?'Stock ilimitado':`${a.stock??'—'} / ${a.capacidad??'—'} productos · ${a.pct==null?'No disponible':a.pct.toFixed(1)+' %'} · ${luzStock(a.pct,u.stock)}`}</p></summary><button className="almacen-ver-mapa" aria-pressed={ctx.almacenSeleccionado===a.codigo} onClick={()=>{onAlmacen(a.codigo);ctx.setEnfoque({x:a.x,y:a.y,clave:Date.now()})}}>Ver {a.codigo} en el mapa</button>
 <div className="mt-3 grid grid-cols-2 gap-2"><div className="rounded-xl bg-slate-50 p-2"><b>Salidas previstas</b><p>{new Set(a.salidas.map(e=>e.rutaId)).size} rutas · {a.salidas.reduce((n,e)=>n+e.cantidad,0)} productos</p><p>{a.proximaSalida==null?'Sin salida prevista':hora(a.proximaSalida)}</p></div><div className="rounded-xl bg-slate-50 p-2"><b>Llegadas previstas</b><p>{a.llegadas.length} UT · {a.llegadas.every(r=>r.cargaFinal!=null)?a.llegadas.reduce((n,r)=>n+(r.cargaFinal??0),0)+' productos de retorno':'cantidad no disponible'}</p><p>{a.proximaLlegada==null?'Sin llegada prevista':hora(a.proximaLlegada)}</p></div></div>
 <details className="mt-3"><summary className="cursor-pointer font-semibold">Ver envíos y productos por salir</summary>{a.salidas.length===0&&<p className="mt-2 text-slate-600">No hay envíos previstos en esta ventana.</p>}{a.salidas.map(e=><p key={e.entregaId} className="mt-2 rounded border bg-white p-2"><button className="text-blue-700 underline" onClick={()=>onPedido(e.codigoPedido)}>{e.codigoPedido}</button> · {e.cantidad} productos · <button className="text-blue-700 underline" onClick={()=>{onUnidad(e.vehiculoId);ctx.setPanelActivo('flota')}}>{e.codigoVehiculo}</button><span className="block">Salida {hora(e.salidaH)} · llegada cliente {hora(e.llegadaH)}</span>{e.productos.map((p,i)=><span className="block text-slate-500" key={i}>P{p.pedidoId}-{p.primero} a P{p.pedidoId}-{p.ultimo}</span>)}</p>)}</details>
 <details className="mt-2"><summary className="cursor-pointer font-semibold">Ver UT y productos de retorno</summary>{a.llegadas.length===0&&<p className="mt-2 text-slate-600">No hay retornos previstos en esta ventana.</p>}{a.llegadas.map(r=><p key={r.id} className="mt-2 rounded border p-2"><button className="text-blue-700 underline" onClick={()=>{onUnidad(r.vehiculoId);ctx.setPanelActivo('flota')}}>{ctx.unidades?.unidades.find(u=>u.id===r.vehiculoId)?.codigo??`UT ${r.vehiculoId}`}</button> · ruta {r.id} · llegada {hora(r.horaFinH)} · {r.cargaFinal??'Sin dato de'} productos de retorno</p>)}</details>
 <div className="mt-3 flex flex-wrap items-center gap-2">
  <button type="button" className="rounded-xl bg-blue-700 px-3 py-2 font-semibold text-white" onClick={()=>abrirEnvios(a.codigo,'entregadas')}>
   Entregados en las últimas {HORAS_ENTREGAS_RECIENTES} horas
  </button>
  <button type="button" className="rounded-xl border border-blue-200 px-3 py-2 font-semibold text-blue-700" onClick={()=>abrirEnvios(a.codigo,'todos')}>
   Ver todos los envíos
  </button>
 </div>
 </details>)}</div></details>
 </PanelTrabajoV9>
}
