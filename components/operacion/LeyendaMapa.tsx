 'use client'
import {useContext,useRef,useState,type ReactNode} from 'react'
import {Warehouse,Car,Motorbike,Bike,Package,Route,Wrench,Layers,X,ChevronUp} from 'lucide-react'
import {useV9} from './ContextoV9'
import {UmbralesCtx} from './umbrales'

function Bloque({titulo,icono,children}:{titulo:string;icono:ReactNode;children:ReactNode}){
 return <section className="leyenda-bloque"><h3>{icono}{titulo}</h3>{children}</section>
}
function Nivel({color,nombre,rango}:{color:string;nombre:string;rango:string}){
 return <div className="leyenda-nivel"><i style={{background:color}} aria-hidden="true"/><span>{nombre}</span><b>{rango}</b></div>
}
export function LeyendaMapa({collapse,buscado,filtroAveria,onFiltroAveria}:{collapse:boolean;buscado:boolean;filtroAveria:1|2|3|null;onFiltroAveria:(tipo:1|2|3|null)=>void}){
 const u=useContext(UmbralesCtx),ctx=useV9(),[abierta,setAbierta]=useState(false),abrir=useRef<HTMLButtonElement>(null)
 const cerrar=()=>{setAbierta(false);requestAnimationFrame(()=>abrir.current?.focus())}
 if(!abierta)return <button ref={abrir} type="button" className="leyenda-mapa leyenda-abrir" aria-label="Ver leyenda" aria-expanded={false} aria-controls="leyenda-operativa" onClick={()=>setAbierta(true)}><Layers className="size-4"/><span>Leyenda{filtroAveria != null && ` · A${filtroAveria}`}</span><ChevronUp className="size-3.5"/></button>
 return <section id="leyenda-operativa" aria-label="Leyenda del mapa" className="leyenda-mapa leyenda-panel" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();cerrar()}}}>
  <header className="leyenda-cabecera"><div><h2>Leyenda</h2></div><button type="button" autoFocus onClick={cerrar} aria-label="Ocultar leyenda" title="Cerrar leyenda"><X className="size-4"/></button></header>
  <div className="leyenda-contenido">
   <div className="leyenda-rejilla">
    <Bloque titulo="Almacenes" icono={<Warehouse className="size-4"/>}>
     <div className="leyenda-ejemplo"><span className="simbolo-almacen central"><Warehouse className="size-4"/></span><b>Central (∞)</b></div>
     <div className="leyenda-ejemplo"><span className="simbolo-almacen intermedio"><Warehouse className="size-4"/></span><b>Intermedio</b></div>
     <div className="leyenda-niveles"><Nivel color="#64748b" nombre="Vacío" rango="0 %"/><Nivel color="#059669" nombre="Alto" rango={`≥ ${u.stock.verde} %`}/><Nivel color="#d97706" nombre="Medio" rango={`${u.stock.rojo} a < ${u.stock.verde} %`}/><Nivel color="#dc2626" nombre="Bajo" rango={`> 0 a < ${u.stock.rojo} %`}/></div>
    </Bloque>
    <Bloque titulo="Ocupación" icono={<Car className="size-4"/>}>
     <div className="leyenda-tipos"><span><Car/>Auto</span><span><Motorbike/>Moto</span><span><Bike/>Bicicleta</span></div>
     <div className="leyenda-niveles"><Nivel color="#64748b" nombre="Vacío" rango="0 %"/><Nivel color="#059669" nombre="Baja" rango={`> 0 a < ${ctx.limites.verde} %`}/><Nivel color="#d97706" nombre="Media" rango={`${ctx.limites.verde} a < ${ctx.limites.rojo} %`}/><Nivel color="#dc2626" nombre="Alta" rango={`≥ ${ctx.limites.rojo} %`}/></div>
    </Bloque>
    <Bloque titulo="Rutas" icono={<Route className="size-4"/>}>
     <div className="leyenda-lineas"><div><i className="recorrido"/><span>Recorrido</span></div><div><i className="pendiente"/><span>En replanificación</span></div></div>
    </Bloque>
    <Bloque titulo="Pedidos (margen)" icono={<Package className="size-4"/>}>
     <div className="leyenda-niveles"><Nivel color="#059669" nombre="Holgado" rango={`≥ ${u.pedido.verde} h`}/><Nivel color="#d97706" nombre="Justo" rango={`${u.pedido.rojo} a < ${u.pedido.verde} h`}/><Nivel color="#dc2626" nombre="Crítico" rango={`< ${u.pedido.rojo} h`}/></div>
     {buscado&&<div className="leyenda-ejemplo"><span className="simbolo-seleccion"/><span>Seleccionado</span></div>}
    </Bloque>
   </div>
   <section className="leyenda-incidencias"><h3><Wrench className="size-4"/>Incidencias</h3><div className="leyenda-eventos"><span><i className="simbolo-bloqueo"/>Tramo bloqueado</span><div className="filtros-averia-leyenda" role="group" aria-label="Filtrar averías del mapa">{([1,2,3] as const).map(tipo=>
    <button key={tipo} type="button" aria-pressed={filtroAveria===tipo} onClick={()=>onFiltroAveria(filtroAveria===tipo?null:tipo)} title={filtroAveria===tipo?'Quitar filtro de avería':`Mostrar solo averías tipo ${tipo}`}>
     <b className="clave-averia" data-tipo-averia={tipo} aria-hidden="true">A{tipo}</b>Avería tipo {tipo}
    </button>)}</div><span><b className="insignia-entrega leyenda-insignia"><Package className="size-3" aria-hidden="true"/></b>Entregando</span>{collapse&&<span><i className="punto-colapso"/>Pedido del colapso</span>}</div></section>
  </div>
 </section>
}
