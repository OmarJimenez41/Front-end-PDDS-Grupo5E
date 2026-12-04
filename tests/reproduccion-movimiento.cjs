const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript')
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,f)
const {ReproductorMovimiento}=require('../lib/operacion/reproductorMovimiento.ts')
const {prepararTransicion,cuadroFisico}=require('../lib/operacion/transicionMovimiento.ts')
const path=Array.from({length:20},(_,x)=>({x1:x,y1:0,x2:x+1,y2:0,salidaH:x,llegadaH:x+1}))
const map=(h,id=1)=>({escenarioId:id,versionEstado:Math.round(h*100),relojH:h,aplicable:true,plan:{id:1,instanteH:0,rutas:[{id:1,vehiculoId:1,horaInicioH:0,horaFinH:20,trayectoria:path}]},fisico:{vehiculos:[{id:1,x:h,y:0}],servicios:[]}})
let r=new ReproductorMovimiento();r.recibir(map(0),0);r.recibir(map(1),5000);r.leer(7000);const seen=r.actual.posiciones[1].x;r.recibir(map(2),7000);assert.equal(r.actual.posiciones[1].x,seen,'A new packet does not restart or jump the unfinished interval')
assert.equal(r.longitud,2);r.leer(10000);assert.equal(r.actual.posiciones[1].x,1,'The first interval reaches its exact endpoint');r.leer(12000);assert.ok(r.actual.posiciones[1].x>1&&r.actual.posiciones[1].x<2,'A short packet keeps the learned cadence, rather than stopping before a slow next packet')
const before=r.actual.posiciones[1].x;r.recibir(map(3),13000);assert.ok(r.actual.posiciones[1].x>=before&&r.actual.posiciones[1].x<2)
for(let t=13000;t<=23000;t+=16){const q=r.leer(t);assert.ok(q.posiciones[1].x<=3,'Never predicts beyond confirmed data')}
assert.equal(r.pendiente,false);assert.equal(r.actual.posiciones[1].x,3)
r.recibir(map(3),24000);assert.equal(r.longitud,0,'Repeated clock does not create movement')
r.recibir(map(4),26000);r.recibir(map(4),27000,false);assert.equal(r.actual.posiciones[1].x,4);assert.equal(r.pendiente,false,'Pause/reduced motion clears playback')
r.recibir(map(0,2),28000);assert.equal(r.actual.escenarioId,2);assert.equal(r.actual.posiciones[1].x,0);assert.equal(r.longitud,0,'A scenario switch never mixes routes')
r.recibir(map(1,2),30000);r.sincronizar(30500);assert.equal(r.pendiente,false);assert.equal(r.actual.posiciones[1].x,1,'Background tab resumes from current physical facts')
r.recibir(null,31000);assert.equal(r.actual,null)
// A unit without a valid path must not jump ahead of the clock while others interpolate.
const a=map(0),b=map(1);a.fisico.vehiculos.push({id:2,x:0,y:4});b.fisico.vehiculos.push({id:2,x:7,y:4});const tr=prepararTransicion(a,b,cuadroFisico(a));assert.equal(tr.cuadro(0).posiciones[2].x,0);assert.equal(tr.cuadro(.5).posiciones[2].x,0);assert.equal(tr.cuadro(1).posiciones[2].x,7,'Unconfirmed movement is not fabricated')
// Certified stationary services remain stationary throughout playback.
const wait=[{x1:0,y1:0,x2:1,y2:0,salidaH:0,llegadaH:1},{x1:1,y1:0,x2:1,y2:0,salidaH:1,llegadaH:3},{x1:1,y1:0,x2:2,y2:0,salidaH:3,llegadaH:4}]
const wa=map(1),wb=map(3);wb.fisico.vehiculos[0].x=1;for(const m of [wa,wb])m.plan.rutas=[{id:1,vehiculoId:1,horaInicioH:0,horaFinH:4,trayectoria:wait}];r=new ReproductorMovimiento();r.recibir(wa,0);r.recibir(wb,5000);for(let t=5000;t<=10000;t+=100){const p=r.leer(t).posiciones[1];assert.equal(p.x,1,'Does not animate a delivery or wait');assert.equal(p.enMovimiento,false,'A remembered heading does not turn a service into movement')}
console.log('Playback: packet jitter, no restarts, exact endpoints, bounded confirmed motion, services, scenario switch, pause and visibility OK')

// A plan change during queued playback must follow the certified turn, never the diagonal.
const aa=map(0),bb=map(1.5),cc=map(2);const bent=[{x1:0,y1:0,x2:1,y2:0,salidaH:0,llegadaH:1},{x1:1,y1:0,x2:1,y2:1,salidaH:1,llegadaH:2}];
aa.plan.rutas=[{id:1,vehiculoId:1,horaInicioH:0,horaFinH:2,trayectoria:bent}];for(const m of [bb,cc]){m.plan={id:2,instanteH:1,rutas:[{id:2,vehiculoId:1,horaInicioH:1,horaFinH:2,trayectoria:[bent[1]]}]};m.fisico.vehiculos[0]={id:1,x:1,y:m.relojH-1}}
const originales=JSON.stringify([aa,bb,cc]);r=new ReproductorMovimiento();r.recibir(aa,0);r.recibir(bb,4000);r.leer(5000);const punto=r.actual.posiciones[1];r.recibir(cc,5000);assert.deepEqual(r.actual.posiciones[1],punto);for(let t=5000;t<=14000;t+=16){const p=r.leer(t).posiciones[1];assert.ok(p.y===0||Math.abs(p.x-1)<1e-9,'Follows the corner after replanning instead of crossing a blocked grid diagonal')};assert.equal(JSON.stringify([aa,bb,cc]),originales)
console.log('Playback: queued replanning keeps certified turns and immutable physical snapshots')

const antesCarga=map(2),despuesCarga=map(4)
antesCarga.fisico.vehiculos[0].carga=20
despuesCarga.fisico.vehiculos[0].carga=4
antesCarga.pedidos=[{id:1,posX:3,posY:0},{id:2,posX:4,posY:0}]
const caminoDescarga=[[2,3,2,2.25],[3,3,2.25,2.5],[3,4,2.5,3.25],[4,4,3.25,4]].map(([x1,x2,salidaH,llegadaH])=>({x1,y1:0,x2,y2:0,salidaH,llegadaH}))
for(const m of [antesCarga,despuesCarga])m.plan.rutas[0].trayectoria=caminoDescarga
despuesCarga.fisico.servicios=[
 {entregaId:'parte-1',vehiculoId:1,pedidoId:1,llegadaH:2.25,finH:2.5,cantidad:7,confirmada:true},
 {entregaId:'parte-2',vehiculoId:1,pedidoId:2,llegadaH:3.25,finH:3.5,cantidad:9,confirmada:true},
]
const descarga=prepararTransicion(antesCarga,despuesCarga,null)
assert.deepEqual([0,.25,.5,.75].map(f=>descarga.cuadro(f).cargas[1]),[20,13,13,4])
const sinTrayectoria=prepararTransicion({...antesCarga,plan:null},{...despuesCarga,plan:null},null)
assert.equal(sinTrayectoria.cuadro(.9).posiciones[1].x,2)
assert.equal(sinTrayectoria.cuadro(.9).cargas,undefined,'La etiqueta no cambia mientras el icono sigue en el punto anterior')
assert.equal(sinTrayectoria.cuadro(1).instantanea.fisico.vehiculos[0].carga,4)
const prematura=structuredClone(despuesCarga)
prematura.fisico.servicios[0].finH=2.125
assert.equal(prepararTransicion(antesCarga,prematura,null).cuadro(.9).cargas,undefined,'Un reloj adelantado no basta para dar por alcanzado el destino')
const recarga=map(4)
recarga.fisico.vehiculos[0].carga=24
recarga.fisico.servicios=despuesCarga.fisico.servicios
assert.equal(prepararTransicion(antesCarga,recarga,null).cuadro(.9).cargas,undefined)
r=new ReproductorMovimiento()
r.recibir(antesCarga,0);r.recibir(despuesCarga,2000);r.recibir(recarga,2500)
assert.equal(r.leer(3999).instantanea,antesCarga)
assert.equal(r.leer(4000).instantanea,recarga,'La revisión más reciente del mismo reloj se aplica al terminar el intervalo')

const suave=new ReproductorMovimiento(1400)
suave.recibir(map(0),0)
suave.recibir(map(1),2000)
assert.ok(suave.leer(2100).posiciones[1].x>0,'La reserva se distribuye mientras la unidad ya va avanzando')
const antesDeRecibir=suave.leer(5000).posiciones[1].x
assert.ok(antesDeRecibir<1,'La reserva absorbe un retraso corto sin quedarse quieto en el extremo')
suave.recibir(map(2),5000)
assert.equal(suave.actual.posiciones[1].x,antesDeRecibir,'El corte siguiente no reinicia el marcador')
assert.ok(suave.leer(5150).posiciones[1].x>antesDeRecibir)
assert.equal(suave.leer(15000).posiciones[1].x,2,'Sin nuevos datos, se detiene en el último punto confirmado')

const iniciaResidual=map(0),finResidual=map(3)
iniciaResidual.fisico.vehiculos[0]={id:1,x:1,y:0,carga:0,capacidad:24,residual:{x:0,y:0,destinoX:1,destinoY:0,finH:1}}
finResidual.fisico.vehiculos[0]={id:1,x:3,y:0,carga:24,capacidad:24}
finResidual.fisico.almacenes=[{id:9,x:1,y:0}]
finResidual.fisico.cambiosCarga=[{id:'carga:1',vehiculoId:1,instanteH:1,x:1,y:0,variacion:24}]
for(const m of [iniciaResidual,finResidual])m.plan.rutas=[{...m.plan.rutas[0],almacenId:9,cargado:24,horaInicioH:1,trayectoria:path.slice(1,3)}]
const conRecarga=prepararTransicion(iniciaResidual,finResidual,null)
assert.ok(conRecarga.animable,'El residual ya iniciado conecta la posición real con la ruta publicada')
assert.equal(conRecarga.cuadro(1/6).posiciones[1].x,.5)
assert.equal(conRecarga.cuadro(1/6).cargas[1],0,'Antes del almacén conserva su carga y color')
assert.equal(conRecarga.cuadro(1/3).posiciones[1].x,1)
assert.equal(conRecarga.cuadro(1/3).cargas[1],24,'La recarga se refleja en el instante confirmado')
assert.equal(conRecarga.cuadro(2/3).posiciones[1].x,2)

// Replanificar durante una espera puede cambiar la salida sin cambiar la hora real de recarga.
const esperaCarga=map(0),saleDespues=map(4)
esperaCarga.fisico.vehiculos[0]={id:1,x:0,y:0,carga:0,capacidad:24}
saleDespues.fisico.vehiculos[0]={id:1,x:2,y:0,carga:24,capacidad:24}
saleDespues.fisico.cambiosCarga=[{id:'carga:2',vehiculoId:1,instanteH:2,x:1,y:0,variacion:24}]
for(const m of [esperaCarga,saleDespues])m.plan.rutas=[{...m.plan.rutas[0],cargado:24,almacenId:9,trayectoria:wait}]
const cambioEnEspera=prepararTransicion(esperaCarga,saleDespues,null)
for(const [h,carga] of [[1,0],[1.99,0],[2,24],[2.99,24]]){
 const cuadro=cambioEnEspera.cuadro(h/4)
 assert.equal(cuadro.posiciones[1].x,1)
 assert.equal(cuadro.cargas[1],carga,'La recarga se ve al cargar, antes de que el vehículo vuelva a moverse')
}

// El corte coincide con la salida del tramo comprometido. El plan nuevo comienza al acabarlo.
const antesDelCorte=map(1),despuesDelCorte=map(2.5)
antesDelCorte.fisico.vehiculos[0]={id:1,x:2,y:0,residual:{x:1,y:0,destinoX:2,destinoY:0,finH:2}}
despuesDelCorte.fisico.vehiculos[0]={id:1,x:2,y:1,residual:{x:2,y:.5,destinoX:2,destinoY:1,finH:3}}
despuesDelCorte.plan={id:2,instanteH:1,rutas:[{id:2,vehiculoId:1,horaInicioH:2,horaFinH:3,
 trayectoria:[{x1:2,y1:0,x2:2,y2:1,salidaH:2,llegadaH:3}]}]}
const enlazado=prepararTransicion(antesDelCorte,despuesDelCorte,null)
assert.ok(enlazado.animable)
assert.equal(enlazado.cuadro(1/3).posiciones[1].x,1.5)
assert.equal(enlazado.cuadro(1/3).posiciones[1].y,0)
assert.equal(enlazado.cuadro(5/6).posiciones[1].x,2)
assert.equal(enlazado.cuadro(5/6).posiciones[1].y,.25)

// Una lectura más antigua también enlaza si ambas versiones confirman los extremos y los tiempos.
const antesTemprano=map(.5)
antesTemprano.fisico.vehiculos[0]={id:1,x:1,y:0,residual:{x:.5,y:0,destinoX:1,destinoY:0,finH:1}}
const corteOmitido=prepararTransicion(antesTemprano,despuesDelCorte,null)
assert.ok(corteOmitido.animable)
assert.equal(corteOmitido.cuadro(.5).posiciones[1].x,1.5)
assert.equal(corteOmitido.cuadro(.875).posiciones[1].y,.25)

// Las ráfagas tras una lectura lenta se reproducen dentro de 3 s sin saltar los cortes.
const tiempoReal=new ReproductorMovimiento(1400,3000)
const recepcion=[0,1000,4500,4700,4900,6500]
let relojPrevio=0, siguienteLectura=0
for(let t=0;t<=9500;t+=10){
 if(t===recepcion[siguienteLectura]){
  const mostrado=tiempoReal.actual?.relojH
  if(siguienteLectura>0)tiempoReal.leer(t)
  const justoAntes=tiempoReal.actual?.relojH
  tiempoReal.recibir(map(siguienteLectura),t)
  if(mostrado!=null)assert.equal(tiempoReal.actual.relojH,justoAntes)
  siguienteLectura++
 }
 const cuadro=tiempoReal.leer(t)
 assert.ok(cuadro.relojH>=relojPrevio && cuadro.relojH<=siguienteLectura-1)
 const vencido=recepcion.findLastIndex(instante=>instante+3000<=t)
 assert.ok(cuadro.relojH>=vencido-1e-8,`Corte ${vencido} pendiente en ${t} ms`)
 relojPrevio=cuadro.relojH
}
