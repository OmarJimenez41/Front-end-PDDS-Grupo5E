import type { Arista, InstantaneaOperacion } from '../api/operacion'

type Punto = { x: number; y: number }
const TOLERANCIA_H = 1e-8

/** Evalúa solo una trayectoria continua y ordenada; los huecos representan esperas. */
export function puntoCertificado(aristas: Arista[], hora: number): Punto | null {
  if (!aristas.length) return null
  for (let i = 0; i < aristas.length; i++) {
    const a = aristas[i], anterior = aristas[i - 1]
    const distancia=Math.abs(a.x2-a.x1)+Math.abs(a.y2-a.y1)
    if (a.llegadaH <= a.salidaH || (distancia !== 1 && distancia !== 0) ||
        (anterior && (a.salidaH + TOLERANCIA_H < anterior.llegadaH || anterior.x2 !== a.x1 || anterior.y2 !== a.y1))) return null
  }
  if (hora < aristas[0].salidaH - TOLERANCIA_H || hora > aristas[aristas.length - 1].llegadaH + TOLERANCIA_H) return null
  hora=Math.max(aristas[0].salidaH,Math.min(aristas[aristas.length-1].llegadaH,hora))
  for (let i = 0; i < aristas.length; i++) {
    const a = aristas[i]
    if (hora < a.salidaH) return { x: a.x1, y: a.y1 }
    if (hora <= a.llegadaH) {
      const f = (hora - a.salidaH) / (a.llegadaH - a.salidaH)
      return { x: a.x1 + (a.x2 - a.x1) * f, y: a.y1 + (a.y2 - a.y1) * f }
    }
  }
  return null
}

/** Solo anima cuando ambos extremos coinciden con hechos físicos confirmados. */
export function tramoConfirmado(aristas: Arista[], desdeH: number, hastaH: number, desde: Punto, hasta: Punto) {
  const a = puntoCertificado(aristas, desdeH), b = puntoCertificado(aristas, hastaH)
  const cerca = (x: Punto, y: Punto) => Math.hypot(x.x - y.x, x.y - y.y) < 0.01
  return hastaH > desdeH && a !== null && b !== null && cerca(a, desde) && cerca(b, hasta)
}

export function movimientoPermitido(anterior: InstantaneaOperacion | null, actual: InstantaneaOperacion | null, activo: boolean, reducido: boolean): boolean {
  return !!(anterior && actual && activo && !reducido &&
    anterior.escenarioId === actual.escenarioId &&
    anterior.fisico && actual.fisico && actual.relojH > anterior.relojH)
}

/** Camino físico comprobado entre lecturas, con esperas y cambios de viaje. */
export function trayectoriaConfirmada(anterior:InstantaneaOperacion,actual:InstantaneaOperacion,id:number):Arista[]|null{
 const a=anterior.fisico?.vehiculos.find(v=>v.id===id),b=actual.fisico?.vehiculos.find(v=>v.id===id)
 if(!a||!b)return null
 const pa=a.residual?{x:a.residual.x,y:a.residual.y}:{x:a.x,y:a.y},pb=b.residual?{x:b.residual.x,y:b.residual.y}:{x:b.x,y:b.y}
 const residual=a.residual
 const dx=residual?residual.destinoX-pa.x:0,dy=residual?residual.destinoY-pa.y:0
 const restante=Math.abs(dx)+Math.abs(dy)
 const pendiente:Arista|null=residual&&residual.finH>anterior.relojH&&(dx===0||dy===0)&&restante>0&&restante<=1
  ? {x1:residual.destinoX-Math.sign(dx),y1:residual.destinoY-Math.sign(dy),x2:residual.destinoX,y2:residual.destinoY,
    salidaH:residual.finH-(residual.finH-anterior.relojH)/restante,llegadaH:residual.finH}
  : null
 const comprobar=(camino:Arista[])=>{
  if(!camino.length)return null
  const aristas=[...camino]
  const primero=aristas[0]
  // Un plan recién publicado puede empezar en el destino del tramo físico
  // comprometido, porque ese tramo pertenece al plan anterior.
  if(pendiente&&primero.salidaH+TOLERANCIA_H>=pendiente.llegadaH&&primero.x1===pendiente.x2&&primero.y1===pendiente.y2)
   aristas.unshift(pendiente)
  const inicio=aristas[0],fin=aristas[aristas.length-1]
  if(anterior.relojH<inicio.salidaH&&Math.hypot(pa.x-inicio.x1,pa.y-inicio.y1)<.01)aristas.unshift({x1:inicio.x1,y1:inicio.y1,x2:inicio.x1,y2:inicio.y1,salidaH:anterior.relojH,llegadaH:inicio.salidaH})
  if(actual.relojH>fin.llegadaH&&Math.hypot(pb.x-fin.x2,pb.y-fin.y2)<.01)aristas.push({x1:fin.x2,y1:fin.y2,x2:fin.x2,y2:fin.y2,salidaH:fin.llegadaH,llegadaH:actual.relojH})
  return tramoConfirmado(aristas,anterior.relojH,actual.relojH,pa,pb)?aristas:null
 }
 if(actual.plan?.id!=null&&actual.plan.id===anterior.plan?.id){
  const rutas=[...anterior.plan!.rutas,...actual.plan.rutas]
   .filter(r=>r.vehiculoId===id&&r.horaFinH>=anterior.relojH&&r.horaInicioH<=actual.relojH)
  const camino=unirTrayectorias(...rutas.map(r=>r.trayectoria))
  const validado=comprobar(camino);if(validado)return validado
 }
 const corte=actual.plan?.instanteH
 if(actual.plan&&anterior.plan&&actual.plan.id!==anterior.plan.id&&corte!=null&&Number.isFinite(corte)&&corte>=anterior.relojH&&corte<=actual.relojH){
  const anteriores=anterior.plan.rutas.filter(r=>r.vehiculoId===id).flatMap(r=>r.trayectoria)
  const posteriores=unirTrayectorias(...actual.plan.rutas.filter(r=>r.vehiculoId===id).map(r=>r.trayectoria))
  const viejas=anteriores.filter(a=>a.salidaH<corte&&a.llegadaH>=anterior.relojH)
  // Una arista en movimiento que cruza la replanificación termina antes
  // de tomar el itinerario nuevo. Las esperas sí pueden cortarse en ese nodo.
  let prefijo=viejas.map(a=>a.llegadaH>corte&&a.x1===a.x2&&a.y1===a.y2?{...a,llegadaH:corte}:a)
  // Si la arista física empieza justo en el corte, no aparece en viejas ni en el plan nuevo.
  // La lectura física es la que fija dónde y cuándo termina ese tramo.
  if(pendiente&&pendiente.llegadaH>corte+TOLERANCIA_H){
   prefijo=prefijo.filter(a=>a.llegadaH<=pendiente.salidaH+TOLERANCIA_H)
   prefijo.push(pendiente)
  }
  else {
   // Si el sondeo omitió el corte exacto, ambos planes identifican la arista comprometida.
   const siguiente=posteriores.find(a=>a.llegadaH>corte+TOLERANCIA_H)
   const comprometida=siguiente&&anteriores.find(a=>
    Math.abs(a.salidaH-corte)<=TOLERANCIA_H&&Math.abs(a.llegadaH-siguiente.salidaH)<=TOLERANCIA_H&&
    a.x2===siguiente.x1&&a.y2===siguiente.y1&&(a.x1!==a.x2||a.y1!==a.y2))
   if(comprometida)prefijo.push(comprometida)
  }
  const finComprometido=prefijo.reduce((fin,a)=>Math.max(fin,a.llegadaH),corte)
  const inicioNuevo=Math.max(finComprometido,pendiente?.llegadaH??corte)
  const nuevas=posteriores.filter(a=>a.llegadaH>inicioNuevo+TOLERANCIA_H&&a.salidaH<=actual.relojH+TOLERANCIA_H)
   .map(a=>a.salidaH<inicioNuevo&&a.x1===a.x2&&a.y1===a.y2?{...a,salidaH:inicioNuevo}:a)
  const validado=comprobar(unirTrayectorias(prefijo,nuevas));if(validado)return validado
 }
 return pendiente?comprobar([pendiente]):null
}

/** Bucle cancelable; los cuadros tardíos no publican después de detenerlo. */
export function animarIntervalo(pintar: (fraccion: number) => void, solicitar: (f: FrameRequestCallback) => number, cancelar: (id: number) => void,duracionMs=1000) {
  let activo = true, cuadro = 0, inicio: number | null = null
  const paso = (ahora: number) => {
    if (!activo) return
    if (inicio === null) inicio = ahora
    const fraccion = Math.min(1, (ahora - inicio) / Math.max(1,duracionMs))
    pintar(fraccion)
    if (activo && fraccion < 1) cuadro = solicitar(paso)
  }
  cuadro = solicitar(paso)
  return () => { activo = false; cancelar(cuadro) }
}

/** Deduplica sin ocultar bifurcaciones: un solapamiento incompatible se rechaza al validar. */
export function unirTrayectorias(...caminos:Arista[][]):Arista[]{
 return [...new Map(caminos.flat().map(a=>[[a.x1,a.y1,a.x2,a.y2,a.salidaH,a.llegadaH].join(':'),a])).values()]
  .sort((a,b)=>a.salidaH-b.salidaH||a.llegadaH-b.llegadaH)
}
export function crearEvaluador(aristas:Arista[]){
 if(!aristas.length||!puntoCertificado(aristas,aristas[0].salidaH))return null
 return (hora:number):{x:number;y:number;direccion:number|null}|null=>{
  if(hora<aristas[0].salidaH-TOLERANCIA_H||hora>aristas[aristas.length-1].llegadaH+TOLERANCIA_H)return null
  hora=Math.max(aristas[0].salidaH,Math.min(aristas[aristas.length-1].llegadaH,hora))
  let lo=0,hi=aristas.length-1
  while(lo<hi){const medio=(lo+hi)>>1;if(aristas[medio].llegadaH<hora)lo=medio+1;else hi=medio}
  const a=aristas[lo],f=Math.max(0,Math.min(1,(hora-a.salidaH)/(a.llegadaH-a.salidaH)))
  const direccion=hora<a.salidaH||hora>=a.llegadaH||(a.x1===a.x2&&a.y1===a.y2)?null:Math.atan2(-(a.y2-a.y1),a.x2-a.x1)*180/Math.PI
  return {x:a.x1+(a.x2-a.x1)*f,y:a.y1+(a.y2-a.y1)*f,direccion:direccion===0?0:direccion}
 }
}
