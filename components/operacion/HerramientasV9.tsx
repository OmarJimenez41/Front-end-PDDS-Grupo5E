'use client'
import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {FiltrosMapa} from './FiltrosMapa'
import {useV9} from './ContextoV9'
import {duracionSimulada} from '../../lib/operacion/mejorasV9'
import type {VistaSimulacion} from '../../lib/api/simulacion'
import {pedir,mensajeError} from '../../lib/api/simulacion'
import {CatalogoV9} from './CatalogoV9'
import {DockPanelesV9} from './DockPanelesV9'
import {CalendarClock, Timer, Clock3, SlidersHorizontal, Settings2, Download, FileDown, FileSpreadsheet, Database, ChevronDown, X, Share2, FolderUp, GripVertical} from 'lucide-react'

export function HerramientasV9({sim,segReal,hora,operador,esDia}:{sim:VistaSimulacion|null;segReal:number;hora:(h:number)=>string;operador:boolean;esDia:boolean}){
 const ctx=useV9(),[abierto,setAbierto]=useState(false),[catalogo,setCatalogo]=useState(false),[actual,setActual]=useState<Date|null>(null),[mensaje,setMensaje]=useState('')
 const [enlace,setEnlace]=useState('')
 const [exportando,setExportando]=useState<string|null>(null)
 const bloqueoExportacion=useRef(false)
 const [posReloj,setPosReloj]=useState({x:0,y:0}),arrastreReloj=useRef<{x:number;y:number;px:number;py:number}|null>(null)
 const compartir=()=>{if(!ctx.mapa)return;const url=new URL(window.location.href);url.search='';url.searchParams.set('escenario',String(ctx.mapa.escenarioId));url.searchParams.set('vista','consulta');setEnlace(url.href)}
 const {herramientasVisibles,setHerramientasVisibles}=ctx
 const [destino,setDestino]=useState<HTMLElement|null>(null)
 const [destinoPreparacion,setDestinoPreparacion]=useState<HTMLElement|null>(null)
 useEffect(()=>{setDestino(document.getElementById('herramientas-laterales'));setDestinoPreparacion(document.getElementById('preparacion-lateral'));setHerramientasVisibles(true)},[operador])
 const descargas=useRef<HTMLDetailsElement>(null),configuracion=useRef<HTMLDetailsElement>(null)
 useEffect(()=>{
  const cerrarFuera=(e:PointerEvent)=>{for(const ref of [descargas,configuracion])if(e.target instanceof Node&&!ref.current?.contains(e.target))ref.current?.removeAttribute('open')}
  const cerrarEscape=(e:KeyboardEvent)=>{if(e.key==='Escape')for(const ref of [descargas,configuracion])if(ref.current?.open){ref.current.removeAttribute('open');ref.current.querySelector('summary')?.focus()}}
  document.addEventListener('pointerdown',cerrarFuera);document.addEventListener('keydown',cerrarEscape)
  return()=>{document.removeEventListener('pointerdown',cerrarFuera);document.removeEventListener('keydown',cerrarEscape)}
 },[])
 useEffect(()=>{setActual(new Date());const id=setInterval(()=>setActual(new Date()),1000);return()=>clearInterval(id)},[])
 const descargarPdf=async(tipo:'cierre'|'corte'|'rutas'|'manifiesto')=>{
  if(bloqueoExportacion.current)return
  const id=ctx.mapa?.escenarioId
  if(tipo!=='manifiesto'&&id==null)return
  bloqueoExportacion.current=true;setExportando(tipo);setMensaje('Preparando PDF…')
  try{
   const pdf=await import('../../lib/operacion/reportePdf')
   if(tipo==='manifiesto'){const datos=await pedir<import('../../lib/operacion/reportePdf').ManifiestoPdf>('/api/datos/manifiesto');pdf.crearManifiestoPdf(datos).save('paqrap-manifiesto-datos.pdf')}
   else {const reporte=await pedir<import('../../lib/operacion/reporteLegible').ReporteOperacion>(`/api/escenarios/${id}/${tipo==='cierre'?'reporte-final':'reporte'}`);pdf.crearReportePdf(reporte,hora,sim,tipo==='rutas').save(`paqrap-${tipo}-${id}-v${reporte.versionEstado}.pdf`)}
   setMensaje('PDF descargado correctamente.');descargas.current?.removeAttribute('open')
  }catch(e){setMensaje(`No se pudo descargar el PDF. ${mensajeError(e)}`)}finally{bloqueoExportacion.current=false;setExportando(null)}
 }

 const segundos=Math.max(0,Math.floor(segReal)),duracionReal=[Math.floor(segundos/3600),Math.floor(segundos/60)%60,segundos%60].map(v=>String(v).padStart(2,'0')).join(':')
 const accion='inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-600 shadow-sm transition hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600'
 // Relojes en 2 grupos con el mínimo texto (JP 27/11): el rótulo del grupo dice qué es y el ícono distingue fecha/hora de transcurrido.
 const gruposTiempo=[
  ...(esDia?[]:[{rotulo:'Simulación',items:[
   {titulo:'Fecha simulada',valor:sim?.fechaSimulada?.replace('T',' ')??(ctx.mapa?hora(ctx.mapa.relojH):'—'),icono:CalendarClock},
   {titulo:'Tiempo simulado transcurrido',valor:ctx.mapa?duracionSimulada(ctx.mapa.relojH-(sim?.simulacion.inicioH??0)):'—',icono:Timer}]}]),
  {rotulo:'Actual',items:[
   {titulo:'Hora de Lima',valor:actual?.toLocaleString('es-PE',{timeZone:'America/Lima',hour12:false})??'…',icono:Clock3},
   {titulo:'Tiempo real transcurrido',valor:duracionReal,icono:Timer}]},
 ]
 const contenido=<section className={`herramientas-v9 relative shrink-0 text-xs $herramientas-verticales`} aria-label="Tiempos y herramientas">
 <div id="contenido-barra-v9" hidden={!herramientasVisibles}>
 {mensaje&&<p role="status" className="mb-2 rounded bg-blue-50 px-3 py-2 text-blue-800">{mensaje}</p>}

 <div className="toolbar-operativa">
  <DockPanelesV9/>

  <div id="acciones-herramientas-v9" className="utilidades-operativas utilidades-simples" role="group" aria-label="Herramientas de la operación">
<button type="button" aria-label="Filtrar mapa" title="Filtrar mapa" className="utilidad-boton" aria-expanded={abierto} aria-controls="filtros-v9" onClick={()=>setAbierto(!abierto)}><SlidersHorizontal className="size-4"/><span>Filtros</span><ChevronDown className="size-3"/></button>
 <details className="tiempos-compactos"><summary title="Tiempos del escenario"><Clock3 className="size-4"/><span>Tiempos</span></summary><div className="relojes-flotantes" aria-label="Tiempos del escenario" style={{translate:`${posReloj.x}px ${posReloj.y}px`}}>
  <button type="button" className="relojes-asa" aria-label="Mover relojes" title="Arrastra para mover" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);arrastreReloj.current={x:e.clientX,y:e.clientY,px:posReloj.x,py:posReloj.y}}} onPointerMove={e=>{const a=arrastreReloj.current;if(a)setPosReloj({x:a.px+e.clientX-a.x,y:a.py+e.clientY-a.y})}} onPointerUp={()=>{arrastreReloj.current=null}}><GripVertical className="size-3.5"/></button>
  <div className="relojes-grupos">{gruposTiempo.map(g=><fieldset key={g.rotulo} className="relojes-grupo"><legend>{g.rotulo}</legend>{g.items.map(({titulo,valor,icono:Icono})=><span key={titulo} title={titulo} className="reloj-item"><Icono className="size-3.5" aria-label={titulo}/><b>{valor}</b></span>)}</fieldset>)}</div>
 </div></details>



  </div>
 </div>



 {enlace&&<label className="enlace-compartido">Enlace de consulta del escenario<input aria-label="Enlace de visualización compartida" readOnly value={enlace} onFocus={e=>e.target.select()}/><small>Desde otro dispositivo, utiliza la dirección accesible de tu servidor.</small></label>}
 {abierto&&<FiltrosMapa onCerrar={()=>setAbierto(false)} editable={operador}/>}</div>{catalogo&&<CatalogoV9 onCerrar={()=>setCatalogo(false)}/>}
 </section>
 const preparacion=<div className="preparacion-menu" role="group" aria-label="Preparación del sistema"><button type="button" title="Cargar ventas, bloqueos y mantenimiento" aria-pressed={ctx.panelActivo==='datos'} onClick={()=>{setAbierto(false);ctx.setPanelActivo(ctx.panelActivo==='datos'?null:'datos')}}><FolderUp className="size-4"/><span>Archivos</span></button><div id="preparacion-parametros" className="preparacion-parametros"/><button type="button" title="Catálogo de recursos" onClick={()=>{ctx.setPanelActivo(null);setCatalogo(true)}}><Database className="size-4"/><span>Catálogo</span></button></div>
 return <>{destino?createPortal(contenido,destino):null}{destinoPreparacion?createPortal(preparacion,destinoPreparacion):null}</>
}
