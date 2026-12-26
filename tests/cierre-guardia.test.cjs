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

test('el relevo deja tratar y limpiar, pero impide sabotajes y ataques a ambos lados',()=>{
  const j={ia:false,accionHecha:false};
  const G={ronda:7,fase:1};
  const ACC={A01:{puede:()=>true},A04:{puede:()=>true},
    A10:{puede:()=>true},A12:{puede:()=>true}};
  const c=contexto(['puedeSabotear','accionDeAtaque','puedeJugarAccion','iaSabotaje'],{
    G,yo:()=>j,ACC,ACC_ATAQUES:{A01:1},accionesBloqueadas:()=>false,
    otros:()=>[{camas:[{p:{},atacada:false,escudo:false,estable:true}]}],
    leSirve:()=>false,faltanTotal:()=>0
  });
  const warning={warn:true};
  const cama={p:{},atacada:false,escudo:false,estable:true};
  const ia={mano:[warning]};
  assert.ok(c.puedeSabotear(warning,cama));
  assert.ok(c.puedeJugarAccion({id:'A01'}));
  assert.ok(c.iaSabotaje(ia));
  G.ronda=8;
  assert.equal(c.puedeSabotear(warning,cama),false);
  assert.equal(c.puedeJugarAccion({id:'A01'}),false);
  assert.equal(c.puedeJugarAccion({id:'A10'}),false);
  assert.equal(c.iaSabotaje(ia),null);
  assert.equal(c.puedeJugarAccion({id:'A04'}),true);
  G.ultimaAccion='A01';
  assert.equal(c.puedeJugarAccion({id:'A12'}),false);
});

test('la IA no compra un ataque inútil en el relevo final',()=>{
  const ataque={id:'A01',coste:1}, apoyo={id:'A04',coste:1};
  const j={compraHecha:false,camas:[],mano:Array.from({length:4},()=>({})),protocolos:[]};
  const G={ronda:8,pizarra:[ataque,apoyo],descG:[],mazoA:[]};
  const c=contexto(['accionDeAtaque','iaComprar'],{
    G,ACC_ATAQUES:{A01:1},ACC:{A01:{puede:()=>true},A04:{puede:()=>true}},
    PRIO_ACC:{A01:10,A04:8},tieneAv:()=>false,anota:()=>{}
  });
  assert.equal(c.iaComprar(j).id,'A04');
  assert.equal(j.protocolos[0].id,'A04');
  assert.equal(j.mano.length,3);
});

test('la primera guardia empieza con dos camas y avatar pasivo fijo',()=>{
  const D={pacientes:[{id:'P1'},{id:'P2'},{id:'P3'},{id:'P4'}],
    recursos:[],acciones:[],personajes:[{id:'C01'},{id:'C19'},{id:'C02'}]};
  const c=contexto(['nuevaPartida'],{
    D,UI:{},baraja:x=>x,copiasDe:x=>x,robar:()=>{},
    nuevaCama:p=>({p}),regaloInicialAvatar:()=>{},anota:()=>{},
    siguienteAvatar:()=>{},ROBO:4,INDICACIONES:3
  });
  c.nuevaPartida('ia',['Tú','IA'],true);
  assert.equal(c.G.jug[0].avatar.id,'C19');
  assert.notEqual(c.G.jug[1].avatar.id,'C19');
  assert.equal(c.G.jug[0].camas.filter(Boolean).length,2);
  assert.equal(c.G.tuto.i,0);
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
  const c=contexto(['desglosePuntos','puntos','compararCierre','pantallaFinal'],{
    G,PORTADA:{salida:''},el,esc:s=>s
  });
  const ver=o=>o.text+' '+o.children.map(ver).join(' ');
  const resultado=ver(c.pantallaFinal());
  assert.match(resultado,/Empate/);
  assert.match(resultado,/Traspasos \+1/);
  assert.match(resultado,/Cama 1: Paciente A · ✅ traspaso seguro · \+1 punto/);
  assert.match(resultado,/✅ Alta: /);
});

test('el parte del día usa el mismo desempate que el marcador',()=>{
  const yo=jugador('Tú'), ia=jugador('IA'); ia.ia=true;
  yo.altas=[{alta:5,gravedad:'III'}]; ia.altas=[{alta:5,gravedad:'I'}];
  const G={fin:true,dia:'2026-12-26',jug:[yo,ia]};
  const c=contexto(['desglosePuntos','puntos','compararCierre','firmarParte','textoParte'],{
    G,localStorage:{getItem:()=>null,setItem:()=>{}}
  });
  assert.match(c.textoParte(c.firmarParte()),/Le gané a IA en el desempate/);
  ia.altas[0].gravedad='III';
  assert.match(c.textoParte(c.firmarParte()),/Empate con IA/);
});

test('salir de un caso no guarda ni borra la guardia guardada',()=>{
  const botones=[]; let tocado=0, salio=0;
  const el=(tag,clase,txt)=>({tag,text:txt||'',
    appendChild(h){if(h.tag==='button') botones.push(h);}});
  const c=contexto(['hojaSalida'],{G:{ronda:3,caso:{id:'alta'}},UI:{},el,
    hoja:(_t,construir)=>construir({appendChild(){}},()=>{}),
    guardar:()=>tocado++,borrar:()=>tocado++,render:()=>{},salirCaso:()=>salio++
  });
  c.hojaSalida();
  assert.deepEqual(botones.map(b=>b.text),['Volver a La Residencia','Seguir en el caso']);
  botones[0].onclick();
  assert.equal(salio,1); assert.equal(tocado,0);
});

test('ningún párrafo recibe su texto como clase CSS',()=>{
  // el(etiqueta, clase, html): con dos argumentos el texto no se ve
  assert.doesNotMatch(plantilla,/el\("p",\s*(?!null|"[a-z-]+",)/);
});
