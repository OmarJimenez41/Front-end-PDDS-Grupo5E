'use client'
import {useEffect,useRef,type ReactNode} from 'react'
import {X} from 'lucide-react'
import {useV9} from './ContextoV9'
export function PanelTrabajoV9({titulo,descripcion,children,ancho=460,lado='derecha',onCerrar,className=''}:{titulo:string;descripcion?:string;children:ReactNode;ancho?:number;lado?:'izquierda'|'derecha';onCerrar?:()=>void;className?:string}){
 const ctx=useV9(),ref=useRef<HTMLElement>(null)
 // Publica el ancho real del panel para que el mapa se encoja y no quede tapado (JP 26/11).
 useEffect(()=>{if(lado==='izquierda')return;const panel=ref.current,superficie=panel?.closest<HTMLElement>('.superficie-operacion');if(!panel||!superficie)return
  const medir=()=>superficie.style.setProperty('--ancho-panel-real',`${panel.offsetWidth}px`);medir()
  const obs=new ResizeObserver(medir);obs.observe(panel);return()=>{obs.disconnect();superficie.style.removeProperty('--ancho-panel-real')}},[lado])
 const posicion=lado==='izquierda'?'panel-lateral-izquierdo panel-lateral-con-cabecera':'panel-trabajo-v9 absolute inset-y-3 right-3 z-30 max-w-[calc(100%-1.5rem)] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl'
 return <section ref={ref} aria-label={titulo} className={`${posicion} flex flex-col text-xs ${className}`} style={lado==='derecha'?{width:ancho}:undefined}><div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 bg-slate-50/80 p-4"><div><h2 className="text-base font-bold text-slate-900">{titulo}</h2>{descripcion&&<p className="mt-1 leading-relaxed text-slate-500">{descripcion}</p>}</div><button onClick={()=>{ctx.setPanelActivo(null);onCerrar?.()}} className="rounded-lg p-2 text-slate-500 hover:bg-slate-200" aria-label={`Cerrar ${titulo}`}><X className="size-4"/></button></div><div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div></section>
}
