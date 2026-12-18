const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const raiz = path.join(__dirname, '..');
const plantilla = fs.readFileSync(path.join(raiz,'tools/app-plantilla.html'),'utf8');
const pwa = fs.readFileSync(path.join(raiz,'docs/juego/index.html'),'utf8');

function funcion(nombre){
  const patron = new RegExp(`function ${nombre}\\([^\\n]*\\)[\\s\\S]*?\\n}`);
  const encontrada = plantilla.match(patron);
  assert.ok(encontrada, `Falta ${nombre} en la plantilla`);
  assert.ok(pwa.includes(encontrada[0]), `${nombre} no llegó a la PWA`);
  return encontrada[0];
}
function contexto(nombres, extra={}){
  const ctx = vm.createContext({RONDAS:8, ...extra});
  vm.runInContext(nombres.map(funcion).join('\n'),ctx);
  return ctx;
}
function cama(nombre, estable, basura=[]){
  return {p:{nombre},estable,basura,vida:3};
}
function jugador(nombre){
  return {nombre,altas:[],muertos:[],camas:[null,null,null],pena:0,sinCierre:false};
}

test('el traspaso solo vale al cierre; camas vacías y ✅ bloqueados no restan ni suman',()=>{
  const j=jugador('A');
  j.altas=[{alta:3}]; j.muertos=[{fallece:-2,gravedad:'II'}];
  j.camas=[cama('Seguro',true),cama('Bloqueado',true,[{}]),null];
  const G={fin:false};
  const c=contexto(['desglosePuntos','puntos'],{G});
  assert.equal(c.puntos(j),1);
  G.fin=true;
  const d=c.desglosePuntos(j);
  assert.equal(d.traspasos,1);
  assert.equal(d.total,2);
});

test('derivación pierde logros, no traspasos ni las otras penalizaciones',()=>{
  const j=jugador('A');
  j.sinCierre=true; j.pena=2; j.camas=[cama('Seguro',true),null,null];
  const c=contexto(['desglosePuntos'],{G:{fin:true}});
  const d=c.desglosePuntos(j);
  assert.equal(d.logro,0);
  assert.equal(d.traspasos,1);
  assert.equal(d.total,-1);
});

test('la última ronda no admite y el fin espera los turnos de ambos',()=>{
  const a=jugador('A'), b=jugador('B');
  const G={ronda:8,turno:0,jug:[a,b],mazoP:[{id:'P'}],fin:false};
  let robos=0, renders=0, guardados=0;
  const c=contexto(['pedirAdmision','terminarTurno'],{
    G,yo:()=>G.jug[G.turno],hacerRobo:()=>robos++,
    guardar:()=>guardados++,render:()=>renders++,anota:()=>{},entrarFase:()=>{}
  });
  c.pedirAdmision();
  assert.equal(robos,1);
  assert.equal(G.mazoP.length,1);
  c.terminarTurno();
  assert.equal(G.fin,false);
  assert.equal(G.turno,1);
  c.terminarTurno();
  assert.equal(G.fin,true);
  assert.equal(G.ronda,9);
  assert.ok(guardados && renders);
});

test('salir guarda o abandona sin inventar un ganador',()=>{
  const G={ronda:4,fin:false};
  const botones=[];
  let guardados=0, borrados=0;
  const el=(tag,clase,txt)=>{
    const o={tag,clase,text:txt||'',appendChild(h){if(h.tag==='button') botones.push(h);}};
    return o;
  };
  const c=contexto(['hojaSalida'],{G,UI:{},el,
    hoja:(_titulo,construir)=>construir({appendChild(){}},()=>{}),
    guardar:()=>guardados++,borrar:()=>borrados++,render:()=>{}
  });
  c.hojaSalida();
  assert.deepEqual(botones.map(b=>b.text),
    ['Guardar y salir','Abandonar sin resultado','Seguir jugando']);
  botones[0].onclick();
  assert.equal(guardados,1);
  assert.equal(G.fin,false);
  assert.equal(c.G,null);
  assert.equal(borrados,0);
});

test('el resultado detalla los traspasos y reconoce un empate',()=>{
  const a=jugador('A'), b=jugador('B');
  a.altas=[{alta:2,gravedad:'I'}];
  b.altas=[{alta:2,gravedad:'I'}];
  a.camas=[cama('Paciente A',true),null,null];
  b.camas=[cama('Paciente B',true),null,null];
  const G={fin:true,ronda:9,jug:[a,b],dia:null,log:[]};
  const el=(tag,clase,txt)=>({tag,clase,text:txt||'',style:{},children:[],
    appendChild(h){this.children.push(h);}});
  const c=contexto(['desglosePuntos','puntos','pantallaFinal'],{
    G,PORTADA:{salida:''},el,esc:s=>s
  });
  const ver=o=>o.text+' '+o.children.map(ver).join(' ');
  const resultado=ver(c.pantallaFinal());
  assert.match(resultado,/Empate/);
  assert.match(resultado,/Traspasos \+1/);
  assert.match(resultado,/Cama 1: Paciente A · ✅ traspaso seguro/);
});
