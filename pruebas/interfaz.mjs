/* Pulso — prueba exhaustiva de la interfaz, con los datos reales de Josué.
   Cada caso comprueba algo que se puede romper de verdad; nada decorativo. */
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import fs from 'fs';


import path from 'path';
const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const APP = 'file://' + path.resolve(process.argv[2] || path.join(RAIZ, 'www/index.html'));
const caudal = JSON.parse(fs.readFileSync(path.join(RAIZ,'pruebas/datos.json'),'utf8'))['nebula.finanzas.v1'];

const nav = await chromium.launch({executablePath: '/opt/pw-browsers/chromium'});
let fallos = 0, hechas = 0;
const ok = (b, msg, extra) => {
  hechas++; if(!b) fallos++;
  console.log(`  ${b ? '✓' : '✗'} ${msg}${extra !== undefined ? '  → ' + extra : ''}`);
};


/* Una prueba que se muere cuando la app está rota no sirve: justo
   ahí es cuando tiene que hablar. Todo clic va envuelto, y si no
   se puede hacer se anota como fallo y la batería sigue. */
async function clic(p, sel, ms){
  try{
    await p.click(sel, {timeout: 4000});
  }catch(e){
    try{ await p.click(sel, {timeout: 2500, force: true}); }
    catch(e2){ p.errores.push('no se pudo tocar ' + sel + ': ' + String(e2.message).split('\n')[0].slice(0,80)); return false; }
  }
  if(ms) await p.waitForTimeout(ms);
  return true;
}

async function pagina(opts){
  const ctx = await nav.newContext(Object.assign(
    {viewport:{width:412,height:915}, deviceScaleFactor:1, isMobile:true, hasTouch:true}, opts||{}));
  const p = await ctx.newPage();
  p.errores = [];
  p.on('pageerror', e => p.errores.push('pageerror: ' + e.message.slice(0,150)));
  p.on('console', m => { if(m.type()==='error' && !/fuentes\.css|favicon|icono\.svg|ERR_FILE|manifest/i.test(m.text()))
    p.errores.push('console: ' + m.text().slice(0,150)); });
  await p.addInitScript(d => localStorage.setItem('nebula.finanzas.v1', d), caudal);
  await p.goto(APP);
  await p.waitForTimeout(1500);
  p.cerrarCtx = () => ctx.close();
  return p;
}

/* ---------- 1. Arranque e importación ---------- */
console.log('\n1. ARRANQUE\n');
{
  const p = await pagina();
  const e = await p.evaluate(() => ({
    motor: !!window.Pulso,
    movs: window.Pulso ? window.Pulso.D.movs.length : 0,
    soloGastosYPagos: window.Pulso ? window.Pulso.D.movs.every(m => m.tipo==='gasto'||m.tipo==='pago') : false,
    sinSaldos: window.Pulso ? !('saldoInicial' in (window.Pulso.D.cuentas[0]||{})) : false,
    vista: (document.querySelector('.vista.on')||{}).id,
  }));
  ok(e.motor, 'el motor carga');
  ok(e.movs === 90, 'importa los 90 gastos y pagos de Caudal al primer arranque', e.movs);
  ok(e.soloGastosYPagos, 'no entró ningún ingreso, transferencia ni ahorro');
  ok(e.sinSaldos, 'las cuentas no tienen saldo: no hay nada que cuadrar');
  ok(e.vista === 'v-mes', 'abre en el mes', e.vista);
  ok(p.errores.length === 0, 'sin errores de JavaScript', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
}

/* ---------- 2. Las cuatro vistas pintan ---------- */
console.log('\n2. LAS CUATRO VISTAS\n');
{
  const p = await pagina();
  for(const [v, sel, min] of [
      ['mes','#catsLista .cat-fila',1], ['movs','#movsLista .mov',1],
      ['tarjeta','#tcDatos .dato',4], ['stats','#statMeses .cat-fila',1]]){
    await clic(p, `.barra [data-v="${v}"]`, 450);
    const n = await p.$$eval(sel, els => els.length).catch(() => 0);
    const texto = await p.$eval(`#v-${v}`, el => (el.innerText||'').trim().length);
    ok(n >= min && texto > 60, `${v}: pinta contenido`, `${n} filas · ${texto} caracteres`);
  }
  ok(p.errores.length === 0, 'sin errores al recorrer las vistas', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
}

/* ---------- 3. Todas las hojas abren ---------- */
console.log('\n3. LAS HOJAS\n');
{
  const p = await pagina();
  const hojas = [
    ['hPend', '#btnPend'], ['hAjustes', '#btnAjustes'], ['hMov', '#btnMas'],
  ];
  for(const [h, boton] of hojas){
    await p.evaluate(() => document.getElementById('velo').click());
    await p.waitForTimeout(400);
    await clic(p, boton, 480);
    const r = await p.evaluate(h => {
      const el = document.getElementById(h);
      const b = el.getBoundingClientRect();
      return {abierta: el.classList.contains('on'), alto: Math.round(b.height),
              dentro: b.top < window.innerHeight - 40, texto: (el.innerText||'').trim().length};
    }, h);
    ok(r.abierta && r.alto > 80 && r.dentro && r.texto > 20,
       `${h} abre y se ve`, `${r.alto}px · ${r.texto} caracteres`);
  }
  /* Las de la tarjeta viven en su vista */
  await p.evaluate(() => document.getElementById('velo').click());
  await clic(p, '.barra [data-v="tarjeta"]', 400);
  for(const [h, boton] of [['hCorte','#btnCorte'], ['hCuotas','#btnCuotas']]){
    await p.evaluate(() => document.getElementById('velo').click());
    await p.waitForTimeout(400);
    await clic(p, boton, 480);
    const r = await p.evaluate(h => {
      const el = document.getElementById(h), b = el.getBoundingClientRect();
      return {abierta: el.classList.contains('on'), alto: Math.round(b.height), dentro: b.top < window.innerHeight - 40};
    }, h);
    ok(r.abierta && r.alto > 80 && r.dentro, `${h} abre y se ve`, `${r.alto}px`);
  }
  ok(p.errores.length === 0, 'sin errores al abrir hojas', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
}

/* ---------- 4. Registrar un gasto a mano ---------- */
console.log('\n4. REGISTRAR UN GASTO A MANO\n');
{
  const p = await pagina();
  const antes = await p.evaluate(() => window.Pulso.D.movs.length);
  await clic(p, '#btnMas', 450);
  await p.fill('#mMonto', '123.45');
  await p.fill('#mComercio', 'ESTACION DE SERVICIO ROOS');
  await clic(p, '#mGuardar', 600);
  const e = await p.evaluate(() => {
    const D = window.Pulso.D, m = D.movs[D.movs.length - 1];
    return {total: D.movs.length, monto: m.monto, cat: m.cat, ctx: m.ctx,
            comercio: m.comercio, hojaCerrada: !document.getElementById('hMov').classList.contains('on')};
  });
  ok(e.total === antes + 1, 'se guardó', `${antes} → ${e.total}`);
  ok(Math.abs(e.monto - 123.45) < 0.005, 'con el monto correcto', e.monto);
  ok(e.cat === 'gasolina', 'y Pulso le puso la categoría sola', e.cat);
  ok(e.hojaCerrada, 'la hoja se cierra al guardar');

  /* Sin monto no debe guardar ni cerrar */
  const n1 = await p.evaluate(() => window.Pulso.D.movs.length);
  await clic(p, '#btnMas', 400);
  await p.fill('#mComercio', 'SIN MONTO');
  await clic(p, '#mGuardar', 400);
  const e2 = await p.evaluate(() => ({
    total: window.Pulso.D.movs.length,
    sigueAbierta: document.getElementById('hMov').classList.contains('on'),
    aviso: document.getElementById('aviso').textContent}));
  ok(e2.total === n1 && e2.sigueAbierta, 'sin monto no guarda y deja corregir', e2.aviso);
  ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
}

/* ---------- 5. Corregir una categoría enseña una regla ---------- */
console.log('\n5. CORREGIR UNA CATEGORÍA\n');
{
  const p = await pagina();
  await clic(p, '.barra [data-v="movs"]', 450);
  await p.fill('#buscar', 'curacao'); await p.waitForTimeout(400);
  const hay = await p.$$eval('#movsLista .mov', e => e.length);
  if(hay){
    await clic(p, '#movsLista .mov', 480);
    const comercio = await p.inputValue('#mComercio');
    await clic(p, '#mCats [data-ca="hogar"]', 200);
    await clic(p, '#mGuardar', 600);
    const e = await p.evaluate(c => {
      const P = window.Pulso, clave = P.claveComercio(c);
      return {regla: P.D.reglas.some(r => r.clave === clave),
              todos: P.D.movs.filter(m => P.claveComercio(m.comercio) === clave).map(m => m.cat),
              futuro: P.categorizar(c + ' SUCURSAL 2', '2026-12-05').cat};
    }, comercio);
    ok(e.regla, 'guarda la regla del comercio');
    ok(e.todos.every(c => c === 'hogar'), 'y reclasifica los anteriores del mismo comercio', e.todos.join(','));
    ok(e.futuro === 'hogar', 'y los que vengan después', e.futuro);
  }else ok(false, 'no encontré el movimiento de La Curacao para la prueba');
  ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
}

/* ---------- 6. Un cobro capturado por el banco ---------- */
console.log('\n6. UN COBRO CAPTURADO POR EL BANCO\n');
{
  const p = await pagina();
  /* Se simula la cola tal como la deja el lector de Android. */
  await p.evaluate(() => {
    window.Pulso.D.pend.push({
      id:'p1700000001', tipo:'gasto', monto:72.50, moneda:'GTQ', tarjeta:'8240',
      comercio:'SUPERMERCADOS LA TORRE GU, GUASTATOYA GT', fecha:'2026-11-27', hora:'14:05',
      autorizacion:'991234', huella:'aut:991234', confianza:'alta', origen:'com.promerica',
    });
    window.Pulso.guardarYa();
  });
  await p.reload(); await p.waitForTimeout(1400);
  const badge = await p.evaluate(() => document.getElementById('pendPunto').textContent);
  ok(badge === '1', 'el pendiente aparece en la campana', badge);
  await clic(p, '#btnPend', 500);
  const previa = await p.evaluate(() => document.getElementById('pendLista').innerText.replace(/\n+/g,' · ').slice(0,110));
  ok(/LA TORRE/i.test(previa) && /72\.50/.test(previa), 'lo muestra con comercio y monto antes de aceptar', previa);
  ok(/Súper/i.test(previa), 'ya clasificado solo');
  await clic(p, '#pendLista [data-pc="0"]', 600);
  const e = await p.evaluate(() => {
    const D = window.Pulso.D, m = D.movs.find(x => x.huella === 'aut:991234');
    return {entro: !!m, cat: m && m.cat, cuenta: m && m.cuentaId, ctx: m && m.ctx,
            quedanPend: D.pend.length, badge: document.getElementById('pendPunto').classList.contains('oculto')};
  });
  ok(e.entro, 'al confirmar entra al registro');
  ok(e.cat === 'super', 'con su categoría', e.cat);
  ok(e.cuenta === 'tc', 'y en la tarjeta, por los últimos cuatro dígitos', e.cuenta);
  ok(e.ctx === 'trabajo', 'el 27 de noviembre era viernes: va como de oficina', e.ctx);
  ok(e.quedanPend === 0 && e.badge, 'y la campana se apaga');

  /* No debe entrar dos veces */
  await p.evaluate(() => {
    window.Pulso.D.pend.push({id:'p2', monto:72.50, comercio:'SUPERMERCADOS LA TORRE GU',
      fecha:'2026-11-27', huella:'aut:991234', confianza:'alta'});
    window.Pulso.guardarYa();
  });
  await p.evaluate(() => document.getElementById('velo').click());
  await p.waitForTimeout(400);
  await clic(p, '#btnPend', 450);
  await clic(p, '#pendLista [data-pc="0"]', 500);
  const dobles = await p.evaluate(() => window.Pulso.D.movs.filter(m => m.huella === 'aut:991234').length);
  ok(dobles === 1, 'el mismo cobro no entra dos veces aunque vuelva a la cola', dobles);
  ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
}

/* ---------- 7. Las cifras de la pantalla coinciden con los datos ---------- */
console.log('\n7. LO QUE SE VE ES LO QUE HAY\n');
{
  const p = await pagina();
  const e = await p.evaluate(() => {
    const P = window.Pulso;
    const leer = t => parseFloat(String(t).replace(/[^0-9.,]/g,'').replace(/,/g,'')) || 0;
    const r = P.resumenMes(P.mesHoy());
    const enPantalla = leer(document.getElementById('mesTotal').textContent);
    const cats = [...document.querySelectorAll('#catsLista .cat-monto')].map(x => leer(x.childNodes[0].textContent));
    return {motor: r.total, pantalla: enPantalla, sumaCatsVisibles: cats.reduce((a,b)=>a+b,0),
            totalCats: Object.values(r.porCat).reduce((a,b)=>a+b,0)};
  });
  ok(Math.abs(e.motor - e.pantalla) < 0.02, 'el total grande es el que calcula el motor',
     `${e.pantalla.toFixed(2)} vs ${e.motor.toFixed(2)}`);
  ok(Math.abs(e.totalCats - e.motor) < 0.02, 'las categorías suman el total');
  await p.cerrarCtx();
}

/* ---------- 8. La línea de pulso ---------- */
console.log('\n8. LA LÍNEA DE PULSO\n');
{
  const p = await pagina();
  const e = await p.evaluate(() => {
    const P = window.Pulso, r = P.resumenMes(P.mesHoy());
    return {dias: document.querySelectorAll('#pulsoSvg [data-dia]').length,
            esperados: r.dias, trazo: !!document.querySelector('#pulsoSvg .trazo')};
  });
  ok(e.dias === e.esperados, 'hay una zona tocable por cada día del mes', `${e.dias} de ${e.esperados}`);
  ok(e.trazo, 'el trazo se dibuja');
  /* Tocar el día del pico tiene que decir el monto exacto */
  const pico = await p.evaluate(() => {
    const r = window.Pulso.resumenMes(window.Pulso.mesHoy());
    const i = r.porDia.indexOf(Math.max(...r.porDia));
    return {dia: i + 1, monto: r.porDia[i]};
  });
  await clic(p, `#pulsoSvg [data-dia="${pico.dia}"]`, 450);
  const txt = await p.evaluate(() => document.getElementById('pulsoSel').innerText);
  const leido = parseFloat(txt.replace(/[^0-9.,]/g,'').replace(/,/g,'').slice(-12)) || 0;
  ok(txt.includes(pico.monto.toLocaleString('es-GT',{minimumFractionDigits:2})),
     'tocar un día dice lo que se gastó ese día', txt.replace(/\n/g,' '));
  await p.cerrarCtx();
}

/* ---------- 9. Cabe en cualquier teléfono ---------- */
console.log('\n9. CABE EN CUALQUIER TELÉFONO\n');
for(const w of [320, 360, 384, 412, 430, 480]){
  const p = await pagina({viewport:{width:w, height:880}});
  const malos = [];
  for(const v of ['mes','movs','tarjeta','stats']){
    await clic(p, `.barra [data-v="${v}"]`, 380);
    const r = await p.evaluate(W => {
      const out = [];
      document.querySelectorAll('.cif, .cat-monto, .dato .v, .mov .val, .monto').forEach(el => {
        if(el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0)
          out.push('"' + el.textContent.trim().slice(0,18) + '"');
      });
      return {out: [...new Set(out)].slice(0,3), ancho: document.documentElement.scrollWidth > W + 1};
    }, w);
    if(r.out.length || r.ancho) malos.push(`[${v}] ${r.out.join(' ')}${r.ancho ? ' se desplaza a lo ancho' : ''}`);
  }
  ok(malos.length === 0 && p.errores.length === 0, `${w}px`,
     malos.length ? malos.join(' · ') : '4 vistas sin cifras cortadas');
  await p.cerrarCtx();
}

/* ---------- 10. Nada de lo que quitó sigue vivo ---------- */
console.log('\n10. LO QUE PIDIÓ QUITAR, NO ESTÁ\n');
{
  const p = await pagina();
  const e = await p.evaluate(() => {
    const txt = document.body.innerText.toLowerCase();
    const D = window.Pulso.D;
    const palabras = ['bóveda','boveda','patrimonio','disponible para gastar','meta de ahorro',
                      'planes de ahorro','presupuesto','transferir','reparto'];
    return {encontradas: palabras.filter(w => txt.includes(w)),
            campos: Object.keys(D).filter(k => ['metas','presupuestos','obligaciones','bancos','boveda'].includes(k))};
  });
  ok(e.encontradas.length === 0, 'no aparece nada de saldos, bóveda, metas ni presupuestos',
     e.encontradas.join(', ') || 'ninguna palabra');
  ok(e.campos.length === 0, 'ni quedan esos datos en el modelo', e.campos.join(', ') || 'ninguno');
  await p.cerrarCtx();
}

/* ---------- 11. La comprobación interna de la propia app ---------- */
console.log('\n11. COMPROBACIÓN INTERNA\n');
{
  const p = await pagina();
  const malos = await p.evaluate(() => window.Pulso.comprobar());
  ok(malos.length === 0, 'la app no se encuentra incoherencias', malos.slice(0,3).join(' | ') || 'limpio');
  await p.cerrarCtx();
}

console.log(`\n${'='.repeat(52)}\n${hechas} comprobaciones · ${fallos} fallo(s)\n`);
await nav.close();
process.exit(fallos ? 1 : 0);
