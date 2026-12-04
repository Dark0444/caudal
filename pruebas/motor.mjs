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
/* PULSO_MOTOR deja apuntar a otra copia del motor: así se puede
   correr esta misma batería contra una versión rota a propósito y
   comprobar que de verdad caza los fallos. */
const src = fs.readFileSync(process.env.PULSO_MOTOR || path.join(RAIZ,'www/pulso-motor.js'),'utf8');
new Function(src)();
const P = globalThis.Pulso;

let fallos = 0;
/* Un bloque que revienta no puede llevarse la batería entera: pasa
   justo cuando el código está roto, que es cuando hace falta que
   hable. */
function seccion(nombre, fn){
  try{ fn(); }
  catch(e){ fallos++; console.log(`  ✗ ${nombre}: no pudo terminar → ${String(e.message).split('\n')[0].slice(0,100)}`); }
}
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


/* --- 9. Compras a cuotas, con el aviso real de Promerica --- */
console.log('\n9. COMPRAS A CUOTAS (aviso real de Promerica)\n');
seccion('9. COMPRAS A CUOTAS (aviso real de Promerica)', () => {
    P.cargar();
    const cuotasAntes = P.D.tarjeta.cuotas.length;
    const texto = 'Consumo en Cuotas Consumo con CUOTAS PROMERICA en tarjeta **8240 '
      + 'Monto 3,000.00 QUETZALES en 10 CUOTAS de 300.00 Comercio PUNTO NARANJ '
      + 'el 27/11/2026 08:35:15 Aut 018200';
    const m = P.agregarMov({
      monto: 3000, comercio: 'PUNTO NARANJ el', fecha: '2026-11-27',
      cuentaId: 'tc', tipo: 'gasto', origen: 'aviso', huella: 'aut:018200',
      cuota: P.leerCuota(texto),
    });
    ok(!!m, 'el cobro entra');
    ok(Math.abs(m.monto - 300) < 0.005, 'anota la CUOTA, no los Q3,000 de la compra', P.fmt(m.monto));
    ok(m.cat === 'cuota', 'y la clasifica como cuota', m.cat);
    ok(m.comercio === 'PUNTO NARANJ', 'el comercio queda limpio, sin el "el" de la fecha', m.comercio);
    const plan = P.D.tarjeta.cuotas.find(q => q.id === m.cuotaDe);
    ok(!!plan, 'abre el plan solo');
    ok(plan && plan.total === 10 && Math.abs(plan.totalPlan - 3000) < 0.01 && plan.pagadas === 0,
       'con 10 cuotas, total Q3,000 y ninguna pagada todavía',
       plan ? `${plan.pagadas}/${plan.total} de ${P.fmt(plan.totalPlan)}` : '');
    const t = P.estadoTarjeta();
    const esta = t.cuotas.find(q => q.id === m.cuotaDe);
    ok(esta && Math.abs(esta.restante - 3000) < 0.01, 'faltan los Q3,000 enteros: aún no ha pagado ninguna', esta && P.fmt(esta.restante));

    /* El mes debe subir 300, no 3,000 */
    const nov = P.resumenMes('2026-11');
    const soloCuota = P.movsDe('2026-11').filter(x => x.cuotaDe).reduce((a,x) => a + x.monto, 0);
    ok(Math.abs(soloCuota - 300) < 0.01, 'el mes solo carga la cuota', P.fmt(soloCuota));

    /* El cobro del mes siguiente del mismo plan sube el contador */
    const m2 = P.agregarMov({
      monto: 300, comercio: 'PUNTO NARANJ', fecha: '2026-12-27', cuentaId:'tc',
      tipo:'gasto', origen:'aviso', huella:'aut:018999',
      cuota: P.leerCuota('EXTRAFINANCIAMIENTO # 4 Cuota # 2/10 PUNTO NARANJ'),
    });
    const plan2 = P.D.tarjeta.cuotas.find(q => q.id === (m2 && m2.cuotaDe));
    ok(plan2 && plan2.id === plan.id, 'el cobro del mes siguiente se engancha al MISMO plan');
    ok(plan2 && plan2.pagadas === 1, 'y deja una cubierta: le están cobrando la 2', plan2 && `${plan2.pagadas}/${plan2.total}`);
    ok(P.D.tarjeta.cuotas.length === cuotasAntes + 1, 'sin crear planes duplicados', P.D.tarjeta.cuotas.length);

    /* Convertir a mano una compra que ya entró entera */
    const m3 = P.agregarMov({monto: 4000, comercio:'INTELAF ZONA 4', fecha:'2026-12-01', cuentaId:'tc'});
    const plan3 = P.convertirACuotas(m3.id, 6);
    ok(plan3 && Math.abs(m3.monto - 666.67) < 0.01, 'convertir a mano deja la cuota, no el total', P.fmt(m3.monto));
    ok(plan3 && Math.abs(plan3.totalPlan - 4000) < 0.01, 'y el plan recuerda los Q4,000');
    P.deshacerCuotas(m3.id);
    ok(Math.abs(m3.monto - 4000) < 0.01, 'deshacerlo devuelve el monto entero', P.fmt(m3.monto));

    const malos = P.comprobar();
    ok(malos.length === 0, 'sin incoherencias después de todo esto', malos.slice(0,2).join(' | ') || 'limpio');
});

/* --- 10. Días de oficina sueltos --- */
console.log('\n10. UN MIÉRCOLES QUE SÍ FUE A LA OFICINA\n');
seccion('10. UN MIÉRCOLES QUE SÍ FUE A LA OFICINA', () => {
    ok(P.esDiaOficina('2026-12-02') === false, 'un miércoles normalmente no es de oficina');
    P.agregarMov({monto:45, comercio:'SUBWAY OBELISCO', fecha:'2026-12-02', cuentaId:'pro'});
    const antes = P.D.movs.filter(m => m.fecha === '2026-12-02').map(m => m.ctx);
    P.marcarOficina('2026-12-02', true);
    const despues = P.D.movs.filter(m => m.fecha === '2026-12-02').map(m => m.ctx);
    ok(P.esDiaOficina('2026-12-02') === true, 'al marcarlo, pasa a ser de oficina');
    ok(despues.every(c => c === 'trabajo'), 'y lo ya anotado ese día se reetiqueta',
       `${antes.join(',')} → ${despues.join(',')}`);
    ok(P.esDiaOficina('2026-12-09') === false, 'sin afectar a los demás miércoles');

    /* Un lunes que NO fue */
    ok(P.esDiaOficina('2026-12-07') === true, 'el lunes 7 sí es de oficina por defecto');
    P.marcarOficina('2026-12-07', false);
    ok(P.esDiaOficina('2026-12-07') === false, 'y se puede decir que ese lunes no fue');
    ok(P.esDiaOficina('2026-12-14') === true, 'sin tocar los otros lunes');
});


/* --- 11. El contador de cuotas se llena con los pagos a la tarjeta --- */
console.log('\n11. LAS CUOTAS AVANZAN SOLAS CON CADA PAGO\n');
seccion('11. LAS CUOTAS AVANZAN SOLAS CON CADA PAGO', () => {
    P.cargar();
    const q = P.D.tarjeta.cuotas[0];
    ok(q.pagadas === 1, 'arranca en 1 de 6', `${q.pagadas}/${q.total}`);
    P.agregarMov({tipo:'pago', monto:700, comercio:'PAGO, GRACIAS', fecha:'2026-12-03', cuentaId:'tc'});
    ok(q.pagadas === 2, 'un pago a la tarjeta sube la cuota sin tocar nada', `${q.pagadas}/${q.total}`);
    P.agregarMov({tipo:'pago', monto:150, comercio:'ABONO EXTRA', fecha:'2026-12-09', cuentaId:'tc'});
    ok(q.pagadas === 2, 'dos abonos en el mismo corte NO adelantan dos cuotas', `${q.pagadas}/${q.total}`);
    P.agregarMov({tipo:'pago', monto:700, comercio:'PAGO, GRACIAS', fecha:'2027-01-05', cuentaId:'tc'});
    ok(q.pagadas === 3, 'el pago del corte siguiente sí la sube', `${q.pagadas}/${q.total}`);
    /* Un pago a una cuenta de banco no es un pago a la tarjeta */
    P.agregarMov({tipo:'pago', monto:500, comercio:'OTRA COSA', fecha:'2027-02-05', cuentaId:'pro'});
    ok(q.pagadas === 3, 'un pago que no es a la tarjeta no la mueve', `${q.pagadas}/${q.total}`);
    /* Un plan nuevo no se adelanta por un pago anterior a él */
    const m = P.agregarMov({monto:1200, comercio:'INTELAF', fecha:'2027-02-10', cuentaId:'tc'});
    const nuevo = P.convertirACuotas(m.id, 4);
    ok(nuevo.pagadas === 0, 'un plan recién abierto arranca sin ninguna pagada', `${nuevo.pagadas}/${nuevo.total}`);
    P.agregarMov({tipo:'pago', monto:400, comercio:'PAGO, GRACIAS', fecha:'2027-02-14', cuentaId:'tc'});
    ok(nuevo.pagadas === 1, 'y la primera se cubre al pagar el estado donde aparece',
       `${nuevo.pagadas}/${nuevo.total}`);
    P.agregarMov({tipo:'pago', monto:400, comercio:'OTRO ABONO', fecha:'2027-02-20', cuentaId:'tc'});
    ok(nuevo.pagadas === 1, 'y un segundo abono ese mismo mes no la vuelve a subir',
       `${nuevo.pagadas}/${nuevo.total}`);
    /* Y nunca pasa del total */
    for(let i = 0; i < 12; i++)
      P.agregarMov({tipo:'pago', monto:100, comercio:'PAGO, GRACIAS', fecha:`2027-${String(i+3).padStart(2,'0')}-05`, cuentaId:'tc'});
    ok(q.pagadas === q.total, 'y se detiene al terminar el plan', `${q.pagadas}/${q.total}`);
    ok(P.estadoTarjeta().cuotas.find(x => x.nombre === 'La Curacao').restante === 0,
       'sin dejar saldo pendiente', P.fmt(P.estadoTarjeta().cuotas[0].restante));
    const malos = P.comprobar();
    ok(malos.length === 0, 'sin incoherencias', malos.slice(0,2).join(' | ') || 'limpio');
});


/* --- 12. Cargar los estados de cuenta reales de Promerica --- */
console.log('\n12. LOS ESTADOS DE CUENTA REALES\n');
seccion('12. LOS ESTADOS DE CUENTA REALES', () => {
    /* Los tres PDF que bajó del portal, ya transcritos. Cada uno trae
       sus propios totales impresos, y esa es la prueba: si lo que la
       app carga no suma exactamente lo mismo, algo se perdió. */
    const real = JSON.parse(fs.readFileSync(path.join(RAIZ,'pruebas/estados-reales.json'),'utf8'));
    const aTabla = f => f.map(x => {
      const [a,m,d] = x.fecha.split('-');
      return `${+d}/${+m}/${a}\t\t${x.desc}\t${x.deb.toFixed(2)}\t${x.cre.toFixed(2)}`;
    }).join('\n');

    P.cargar();
    P.D.cuentas = [{id:'pro',nombre:'Cuenta Promerica',tipo:'banco',color:'#6FD6A8',ult:''},
                   {id:'tc', nombre:'Visa 8240',tipo:'tarjeta',color:'#F5C451',ult:'8240'}];
    P.D.movs = []; P.D.tarjeta.cuotas = [];

    const rc = P.importarEstado(aTabla(real.cuenta), 'pro');
    const rt = P.importarEstado(aTabla(real.tarjeta), 'tc');
    ok(rc.traidos === real.cuenta.length, `carga los ${real.cuenta.length} movimientos de la cuenta`, rc.traidos);
    ok(rt.traidos === real.tarjeta.length, `y los ${real.tarjeta.length} de la tarjeta`, rt.traidos);

    const s = t => Math.round(P.D.movs.filter(m => m.tipo === t).reduce((a,m) => a+m.monto, 0) * 100) / 100;
    const debitos  = s('gasto') + s('retiro') + s('envio') + s('traslado');
    const creditos = s('ingreso') + s('pago');
    ok(Math.abs(debitos - 94124.09) < 0.02, 'los débitos suman lo que dicen los PDF (94,124.09)', P.fmt(debitos));
    ok(Math.abs(creditos - 97209.22) < 0.02, 'y los créditos también (97,209.22)', P.fmt(creditos));

    /* Pagar la tarjeta sale dos veces —débito en la cuenta, crédito en
       la tarjeta—: es el mismo dinero y no puede contarse como gasto. */
    ok(Math.abs(s('pago') - 6381.37) < 0.02, 'el pago a la tarjeta se cuenta del lado de la tarjeta', P.fmt(s('pago')));
    ok(Math.abs(s('traslado') - 10899.90) < 0.02, 'y del lado de la cuenta queda como traslado', P.fmt(s('traslado')));
    const nov = P.resumenMes('2026-11');
    const gastoNov = P.movsDe('2026-11').filter(m => P.GASTADO.indexOf(m.tipo) >= 0).reduce((a,m)=>a+m.monto,0);
    ok(Math.abs(nov.total - gastoNov) < 0.02, 'el mes solo cuenta consumo y efectivo, no traslados', P.fmt(nov.total));
    ok(nov.totalIngresos > 0, 'y los ingresos del mes se ven', P.fmt(nov.totalIngresos));

    /* Dos cargos iguales el mismo día son dos, no uno */
    const roblox = P.D.movs.filter(m => m.fecha === '2026-11-19' && Math.abs(m.monto - 3.84) < 0.005);
    ok(roblox.length === 2, 'dos cobros idénticos el mismo día entran los dos', roblox.length);

    /* Volver a cargar el mismo estado no duplica */
    const antes = P.D.movs.length;
    const otra = P.importarEstado(aTabla(real.cuenta), 'pro');
    ok(P.D.movs.length === antes && otra.repetidos === real.cuenta.length,
       'volver a cargar el mismo estado no duplica nada', `${antes} → ${P.D.movs.length}`);

    /* Las cuotas del estado abren su plan */
    const plan = P.D.tarjeta.cuotas.find(q => /CLICK/i.test(q.nombre));
    ok(!!plan && plan.total === 6, 'las cuotas del estado abren su plan, con el comercio limpio',
       plan ? `${plan.nombre}: ${plan.pagadas}/${plan.total}` : 'ninguno');
    ok(P.D.tarjeta.cuotas.length === 1, 'y uno solo, no uno por cada cobro', P.D.tarjeta.cuotas.length);

    ok(P.comprobar().length === 0, 'sin incoherencias con 291 movimientos reales',
       P.comprobar().slice(0,2).join(' | ') || 'limpio');
});


/* --- 13. Cargar un estado encima de datos que ya estaban --- */
console.log('\n13. CARGAR ENCIMA DE LO QUE YA HABÍA\n');
seccion('13. CARGAR ENCIMA', () => {
  /* El caso de Josué: ya tenía su historial de Caudal dentro y
     encima carga el estado de cuenta del banco. Son los mismos
     hechos con otra huella. */
  const real = JSON.parse(fs.readFileSync(path.join(RAIZ,'pruebas/estados-reales.json'),'utf8'));
  const aTabla = f => f.map(x => {
    const [a,m,d] = x.fecha.split('-');
    return `${+d}/${+m}/${a}\t\t${x.desc}\t${x.deb.toFixed(2)}\t${x.cre.toFixed(2)}`;
  }).join('\n');

  P.cargar();
  P.D.cuentas = [{id:'pro',nombre:'Cuenta Promerica',tipo:'banco',color:'#6FD6A8',ult:''},
                 {id:'tc', nombre:'Visa 8240',tipo:'tarjeta',color:'#F5C451',ult:'8240'}];
  P.D.movs = []; P.D.tarjeta.cuotas = [];
  /* lo que ya tenía: unos cuantos del historial viejo, en el mismo periodo */
  const viejos = [
    {fecha:'2026-11-08', monto:1498, comercio:'CURACAO PLAZA JOCOTENANGO', origen:'caudal'},
    {fecha:'2026-11-27', monto:3999, comercio:'PUNTO NARANJA NL',          origen:'caudal'},
    {fecha:'2026-11-13', monto:20,   comercio:'GARITA DE PARQUEOS',        origen:'aviso'},
  ];
  viejos.forEach(v => P.agregarMov({...v, cuentaId:'pro', tipo:'gasto', huella:'viejo:'+v.fecha+v.monto}));
  ok(P.D.movs.length === 3, 'arranca con 3 movimientos de antes', P.D.movs.length);

  const fechas = real.cuenta.map(x => x.fecha).sort();
  const hay = P.queHayEn('pro', fechas[0], fechas[fechas.length-1]);
  ok(hay.ajenos === 3, 'la app ve que en ese periodo ya hay 3 de otro origen', hay.ajenos);
  ok(hay.porOrigen.caudal === 2 && hay.porOrigen.aviso === 1,
     'y sabe de dónde vino cada uno', JSON.stringify(hay.porOrigen));

  /* Sumando: quedan duplicados, que es justo lo que hay que evitar */
  const sumar = P.importarEstado(aTabla(real.cuenta), 'pro', false);
  const curacaoDoble = P.D.movs.filter(m => /CURACAO/i.test(m.comercio) && m.fecha === '2026-11-08');
  ok(curacaoDoble.length === 2, 'sumando sin más, el mismo gasto queda dos veces', curacaoDoble.length);

  /* Reemplazando: el estado manda en su periodo */
  P.D.movs = []; P.D.tarjeta.cuotas = [];
  viejos.forEach(v => P.agregarMov({...v, cuentaId:'pro', tipo:'gasto', huella:'viejo:'+v.fecha+v.monto}));
  const rep = P.importarEstado(aTabla(real.cuenta), 'pro', true);
  ok(rep.borrados === 3, 'reemplazando, quita los 3 de antes', rep.borrados);
  ok(rep.traidos === real.cuenta.length, 'y mete los del estado', rep.traidos);
  ok(P.D.movs.length === real.cuenta.length, 'sin dejar ni uno duplicado', P.D.movs.length);
  const uno = P.D.movs.filter(m => /CURACAO/i.test(m.comercio) && m.fecha === '2026-11-08');
  ok(uno.length === 1, 'el gasto de La Curacao queda una sola vez', uno.length);

  /* No puede tocar otras cuentas ni fechas de fuera del estado */
  P.agregarMov({fecha:'2026-05-01', monto:99, comercio:'ANTES DEL ESTADO', cuentaId:'pro', huella:'x1'});
  P.agregarMov({fecha:'2026-11-10', monto:77, comercio:'EN LA TARJETA', cuentaId:'tc', huella:'x2'});
  const r2 = P.importarEstado(aTabla(real.cuenta), 'pro', true);
  ok(P.D.movs.some(m => m.huella === 'x1'), 'lo anterior al periodo del estado se respeta');
  ok(P.D.movs.some(m => m.huella === 'x2'), 'y lo de otra cuenta también');

  ok(P.comprobar().length === 0, 'sin incoherencias', P.comprobar().slice(0,2).join(' | ') || 'limpio');
});

console.log(`\n${'='.repeat(50)}\n${fallos} fallo(s) en total\n`);
process.exit(fallos ? 1 : 0);
