/* Prueba del motor de Pulso con los datos reales de Josué. */
import fs from 'fs';


/* El motor se escribió para el navegador: se le montan localStorage y window. */
const almacen = {};
globalThis.localStorage = {
  getItem: k => (k in almacen ? almacen[k] : null),
  setItem: (k,v) => { almacen[k] = String(v); },
  removeItem: k => { delete almacen[k]; },
};
globalThis.window = globalThis;
import path from 'path';
const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const src = fs.readFileSync(path.join(RAIZ,'www/pulso-motor.js'),'utf8');
new Function(src)();
const P = globalThis.Pulso;

let fallos = 0;
const ok = (b, msg, extra) => {
  if(!b) fallos++;
  console.log(`  ${b?'✓':'✗'} ${msg}${extra!==undefined?'  → '+extra:''}`);
};

/* --- 1. Categorización contra los comercios reales de sus estados --- */
console.log('\n1. CATEGORIZA LOS COMERCIOS REALES DE SUS ESTADOS DE CUENTA\n');
const esperado = [
  ['ESTACION DE SERVICIO ROOS, GUATEMALA GT','gasolina'],
  ['ESTACION DE SERVICIO ARCH, GUASTATOYA GT','gasolina'],
  ['PERZAGAS EL TEJAR, CHIMALTENANGO GT','gasolina'],
  ['SUPERMERCADOS LA TORRE GU, GUASTATOYA GT','super'],
  ['SUBWAY 104 PLAZA OBELISCO, GUATEMALA GT','comida'],
  ['ICE PENGUIN CHIMALTENANGO, CHIMALTENANGO GT','comida'],
  ['DO.A LUISA XICOTENCATL','comida'],
  ['78 MEGAPACA EL TEJAR CHIM, CHIMALTENANGO GT','ropa'],
  ['ECONOPACA CHIMALTENANGO, CHIMALTENANGO GT','ropa'],
  ['ANTHROPIC* CLAUDE SUB, ANTHROPIC.COM CA US - $20.00','digital'],
  ['WL *STEAM PURCHASE, 425-889-9642 WA US - $9.99','digital'],
  ['STEAMGAMES.COM 4259522985, 912-1844160 WA US - $4.38','digital'],
  ['MI CLARO EXPRESS -3DS-I-, GUATEMALA GT','telefonia'],
  ['SEGURO COMPRA PROTEGIDA MAFRE','seguro'],
  ['LA CURACAO JOCOTENAN*DA','tienda'],
  ['CLICK CHIMALTENANGO','tienda'],
  ['GARITA DE PARQUEOS MIRAFLORES','parqueo'],
  ['ASOCIACION SOLIDARISTA DE, GUATEMALA GT','descuento'],
  ['INTRACUOTAS- # 2 Cuota # 6/6 VC06 CLICK CHIMALTENANGO','cuota'],
];
P.cargar();
let aciertos = 0;
for(const [texto, cat] of esperado){
  const r = P.categorizar(texto, '2026-11-10');
  const bien = r.cat === cat;
  if(bien) aciertos++; else fallos++;
  console.log(`  ${bien?'✓':'✗'} ${P.limpiarComercio(texto).padEnd(26).slice(0,26)} → ${r.cat}${bien?'':'  (esperaba '+cat+')'}`);
}
console.log(`\n  ${aciertos}/${esperado.length} comercios bien clasificados`);

/* --- 2. El contexto: lunes y viernes son de oficina --- */
console.log('\n2. CONTEXTO POR DÍA (lunes y viernes = oficina)\n');
ok(P.contextoDe('2026-11-30')==='trabajo', 'lunes 30 nov → trabajo', P.contextoDe('2026-11-30'));
ok(P.contextoDe('2026-11-27')==='trabajo', 'viernes 27 nov → trabajo', P.contextoDe('2026-11-27'));
ok(P.contextoDe('2026-11-28')==='personal','sábado 28 nov → personal', P.contextoDe('2026-11-28'));
ok(P.contextoDe('2026-11-25')==='personal','miércoles 25 nov → personal', P.contextoDe('2026-11-25'));
/* Su ejemplo textual: Burger King un viernes = comida de trabajo */
const bk = P.categorizar('BURGER KING MIRAFLORES, GUATEMALA GT','2026-11-27');
ok(bk.cat==='comida' && bk.ctx==='trabajo', 'Burger King un viernes → comida + trabajo', bk.cat+' / '+bk.ctx);

/* --- 3. Importar su historial de Caudal --- */
console.log('\n3. IMPORTA EL HISTORIAL DE CAUDAL\n');
const caudal = JSON.parse(JSON.parse(fs.readFileSync(path.join(RAIZ,'pruebas/datos.json'),'utf8'))['nebula.finanzas.v1']);
const antesT = caudal.transacciones.length;
const r = P.importarDeCaudal(caudal);
ok(r.ok, 'la importación corre', JSON.stringify({traidos:r.traidos, saltados:r.saltados, meses:r.meses}));
const gastosYpagos = caudal.transacciones.filter(t=>['gasto','gastoTC','tarjeta','pagoTC'].includes(t.tipo)).length;
ok(r.traidos === gastosYpagos, `trae exactamente los gastos y pagos (${gastosYpagos} de ${antesT})`, r.traidos);
ok(r.saltados === antesT - gastosYpagos, 'descarta ingresos, transferencias y ahorros', r.saltados);
ok(P.D.movs.every(m=>['gasto','pago'].includes(m.tipo)), 'no quedó ningún tipo ajeno');
/* volver a importar no debe duplicar */
const antesDoble = P.D.movs.length;
const r2 = P.importarDeCaudal(caudal);
ok(P.D.movs.length === antesDoble, 'importar dos veces no duplica nada', `${antesDoble} → ${P.D.movs.length}`);

/* --- 4. Las métricas cuadran con los movimientos --- */
console.log('\n4. LAS MÉTRICAS CUADRAN\n');
for(const m of P.mesesConDatos()){
  const s = P.resumenMes(m);
  const crudo = P.movsDe(m).filter(x=>x.tipo==='gasto').reduce((a,x)=>a+x.monto,0);
  const cat = Object.values(s.porCat).reduce((a,b)=>a+b,0);
  const dia = s.porDia.reduce((a,b)=>a+b,0);
  const cta = Object.values(s.porCuenta).reduce((a,b)=>a+b,0);
  const ctx = s.trabajo + s.personal;
  const t = [crudo,cat,dia,cta,ctx].every(v=>Math.abs(v-s.total)<0.02);
  ok(t, `${m}: total ${P.fmt(s.total)} = categorías = días = cuentas = trabajo+personal`,
     t?`${s.cuantos} gastos`:`cat ${cat.toFixed(2)} dia ${dia.toFixed(2)} cta ${cta.toFixed(2)} ctx ${ctx.toFixed(2)}`);
}

/* --- 5. La comparación entre meses --- */
console.log('\n5. COMPARACIÓN ENTRE MESES\n');
const c = P.comparar('2026-11');
ok(typeof c.previo === 'number', 'noviembre contra octubre',
   `nov ${P.fmt(c.hoy.total)} vs oct ${P.fmt(c.antes.total)} · compara contra ${P.fmt(c.previo)}${c.parcial?' (mismos días)':''}`);
const cOct = P.comparar('2026-10');
ok(cOct.parcial === false, 'un mes cerrado se compara entero, no a medias');

/* --- 6. La tarjeta --- */
console.log('\n6. TARJETA\n');
const t = P.estadoTarjeta();
ok(Math.abs(t.limite - 4000) < 0.01, 'límite Q4,000', P.fmt(t.limite));
ok(t.estimado >= 0, 'lo usado nunca es negativo', P.fmt(t.estimado));
ok(Math.abs(t.estimado + t.disponible - t.limite) < 0.02,
   'usado + disponible = límite', `${P.fmt(t.estimado)} + ${P.fmt(t.disponible)} = ${P.fmt(t.limite)}`);
ok(Math.abs(t.alDia + t.flotante - t.utilizado) < 0.02,
   'saldo al día + flotante = crédito utilizado',
   `${P.fmt(t.alDia)} + ${P.fmt(t.flotante)} = ${P.fmt(t.utilizado)}`);
ok(t.alCorriente === true, 'con pago contado y mínimo en cero, está al día');
ok(t.proxCorte === '2026-12-10', 'el próximo corte es el 10 de diciembre', t.proxCorte);
/* Lo capturado después de la foto del banco se suma a lo usado */
P.agregarMov({fecha:'2026-12-01', monto:250, comercio:'SUBWAY OBELISCO', cuentaId:'tc'});
const t2 = P.estadoTarjeta();
ok(Math.abs(t2.estimado - (t.utilizado + 250)) < 0.02,
   'un cobro posterior sube lo usado', `${P.fmt(t.utilizado)} → ${P.fmt(t2.estimado)}`);
ok(Math.abs(t2.disponible - (t.disponible - 250)) < 0.02,
   'y baja el disponible', P.fmt(t2.disponible));
ok(t.cuotas.length === 1 && t.cuotas[0].faltan === 5,
   'VisaCuotas La Curacao: faltan 5 de 6', `restante ${P.fmt(t.cuotas[0].restante)}`);
ok(Math.abs(t.cuotas[0].restante - 3333.33) < 0.005, 'quedan exactamente Q3,333.33 en cuotas', P.fmt(t.cuotas[0].restante));

/* --- 7. Aprender de una corrección --- */
console.log('\n7. APRENDE CUANDO ÉL CORRIGE\n');
P.agregarMov({fecha:'2026-11-20', monto:50, comercio:'TIENDA DON CHEPE', cuentaId:'pro'});
P.agregarMov({fecha:'2026-11-21', monto:30, comercio:'TIENDA DON CHEPE ZONA 12', cuentaId:'pro'});
const antesCat = P.D.movs.filter(m=>P.claveComercio(m.comercio).startsWith('TIENDA DON')).map(m=>m.cat);
const tocados = P.aprenderRegla('TIENDA DON CHEPE','comida');
const despues = P.D.movs.filter(m=>P.claveComercio(m.comercio).startsWith('TIENDA DON')).map(m=>m.cat);
ok(despues.every(c=>c==='comida'), 'corregir uno corrige los anteriores del mismo comercio',
   `${antesCat.join(',')} → ${despues.join(',')} (${tocados} tocados)`);
const futuro = P.categorizar('TIENDA DON CHEPE OTRA SUCURSAL','2026-12-01');
ok(futuro.cat==='comida', 'y se aplica a los que vengan después', futuro.cat);

/* --- 8. Comprobación interna --- */
console.log('\n8. COMPROBACIÓN INTERNA\n');
const malos = P.comprobar();
ok(malos.length===0, 'sin incoherencias', malos.length?malos.slice(0,3).join(' | '):'limpio');

console.log(`\n${'='.repeat(50)}\n${fallos} fallo(s)\n`);
process.exit(fallos?1:0);
