/* Pulso — prueba exhaustiva de la interfaz, con los datos reales de Josué.
   Cada caso comprueba algo que se puede romper de verdad; nada decorativo. */
import { chromium } from '/opt/node-tools/node_modules/playwright/index.mjs';
import fs from 'fs';


import path from 'path';
const RAIZ = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const APP = 'file://' + path.resolve(process.argv[2] || path.join(RAIZ, 'www/index.html'));
const caudal = JSON.parse(fs.readFileSync(path.join(RAIZ,'pruebas/datos.json'),'utf8'))['nebula.finanzas.v1'];

/* La interfaz se prueba con los 291 movimientos reales de sus estados,
   no con una muestra: si se prueba con poco, un fallo que solo sale con
   retiros, cuotas o meses viejos pasa desapercibido. Se arma aquí
   corriendo el mismo motor que usa la app. */
const pulsoReal = (() => {
  const real = JSON.parse(fs.readFileSync(path.join(RAIZ,'pruebas/estados-reales.json'),'utf8'));
  const caja = {};
  const ventana = {
    localStorage: {getItem: k => (k in caja ? caja[k] : null),
                   setItem: (k,v) => { caja[k] = String(v); },
                   removeItem: k => { delete caja[k]; }},
  };
  ventana.window = ventana;
  new Function('window','localStorage',
    fs.readFileSync(path.join(RAIZ,'www/pulso-motor.js'),'utf8'))(ventana, ventana.localStorage);
  const P = ventana.Pulso;
  const aTabla = f => f.map(x => {
    const [a,m,d] = x.fecha.split('-');
    return `${+d}/${+m}/${a}\t\t${x.desc}\t${x.deb.toFixed(2)}\t${x.cre.toFixed(2)}`;
  }).join('\n');
  P.cargar();
  P.D.cuentas = [{id:'pro',nombre:'Cuenta Promerica',tipo:'banco',color:'#6FD6A8',ult:''},
                 {id:'tc', nombre:'Visa 8240',tipo:'tarjeta',color:'#F5C451',ult:'8240'}];
  P.D.movs = []; P.D.tarjeta.cuotas = [];
  P.importarEstado(aTabla(real.cuenta), 'pro');
  P.importarEstado(aTabla(real.tarjeta), 'tc');
  P.guardar();
  return caja[P.LLAVE];
})();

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


/* Igual que los clics: mirar la página tampoco puede tumbar la
   batería. Si la app se fue a otro lado —que es justo lo que pasa
   cuando el gesto de regresar está roto— se anota y se sigue. */
async function mirar(p, fn, arg){
  try{
    const u = p.url();
    const r = await p.evaluate(fn, arg);
    if(!/index\.html$/.test(p.url()))
      p.errores.push('la página se fue de la app: ' + p.url());
    return r;
  }catch(e){
    p.errores.push('no se pudo leer la página: ' + String(e.message).split('\n')[0].slice(0,90));
    return {};
  }
}

/* Escribir, retroceder y leer selectores tampoco pueden tumbar la
   batería. Todo lo que toca la página va envuelto. */
async function tecla(p, sel, txt){
  try{ await p.fill(sel, txt, {timeout:3500}); return true; }
  catch(e){ p.errores.push('no se pudo escribir en ' + sel); return false; }
}
async function atrasGesto(p){
  try{ await p.goBack({timeout:4000}); }
  catch(e){ p.errores.push('el gesto de regresar falló'); }
  await p.waitForTimeout(450);
  if(!/index\.html$/.test(p.url())) p.errores.push('el gesto sacó de la app: ' + p.url());
}
async function contar(p, sel){
  try{ return await p.$$eval(sel, e => e.length); }catch(e){ return 0; }
}
async function texto(p, sel){
  try{ return await p.$eval(sel, el => (el.innerText||'').trim().length); }catch(e){ return 0; }
}
async function valor(p, sel){
  try{ return await p.inputValue(sel, {timeout:3000}); }catch(e){ return ''; }
}

/* Cada bloque va aislado. Si uno revienta —y revienta justo
   cuando la app está rota, que es cuando más importa— se anota
   como fallo y los demás siguen corriendo. */
async function seccion(nombre, fn){
  try{ await fn(); }
  catch(e){
    fallos++; hechas++;
    console.log(`  ✗ ${nombre}: la prueba no pudo terminar → ${String(e.message).split('\n')[0].slice(0,110)}`);
  }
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
  /* Salvo que la prueba pida arrancar desde cero (o desde Caudal), la app
     abre con los 291 movimientos reales ya dentro. */
  if(!(opts && opts.sinDatos))
    await p.addInitScript(d => localStorage.setItem('pulso.v1', d), pulsoReal);
  await p.goto(APP);
  await p.waitForTimeout(1500);
  /* Las pruebas miran el mes más reciente CON datos, no el mes en
     curso: si no, en cuanto pasa el primero de mes todo falla por
     una pantalla vacía que en realidad está bien. */
  if(!(opts && opts.mesEnCurso)){
    const m = await p.evaluate(() => {
      const ms = window.Pulso ? window.Pulso.mesesConDatos() : [];
      return ms.length ? ms[0] : null;
    }).catch(() => null);
    if(m){
      await p.click(`.meses [data-m="${m}"]`, {timeout:3000}).catch(() => {});
      await p.waitForTimeout(400);
    }
    p.mesProbado = m;
  }
  p.cerrarCtx = () => ctx.close();
  return p;
}

/* ---------- 1. Arranque e importación ---------- */
console.log('\n1. ARRANQUE\n');
await seccion('1. ARRANQUE', async () => {
    const p = await pagina({sinDatos: true});   // arranque limpio: solo lo de Caudal
    const e = await mirar(p, () => ({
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
});

/* ---------- 2. Las cuatro vistas pintan ---------- */
console.log('\n2. LAS CUATRO VISTAS\n');
await seccion('2. LAS CUATRO VISTAS', async () => {
    const p = await pagina();
    for(const [v, sel, min] of [
        ['mes','#catsLista .cat-fila',1], ['movs','#movsLista .mov',1],
        ['tarjeta','#tcDatos .dato',4], ['stats','#statMeses .cat-fila',1]]){
      await clic(p, `.barra [data-v="${v}"]`, 450);
      const n = await contar(p, sel);
      const largo = await texto(p, `#v-${v}`);
      ok(n >= min && largo > 60, `${v}: pinta contenido`, `${n} filas · ${largo} caracteres`);
    }
    ok(p.errores.length === 0, 'sin errores al recorrer las vistas', p.errores.join(' | ') || 'ninguno');
    await p.cerrarCtx();
});

/* ---------- 3. Todas las hojas abren ---------- */
console.log('\n3. LAS HOJAS\n');
await seccion('3. LAS HOJAS', async () => {
    const p = await pagina();
    const hojas = [
      ['hPend', '#btnPend'], ['hAjustes', '#btnAjustes'], ['hMov', '#btnMas'],
    ];
    for(const [h, boton] of hojas){
      await mirar(p, () => document.getElementById('velo').click());
      await p.waitForTimeout(400);
      await clic(p, boton, 480);
      const r = await mirar(p, h => {
        const el = document.getElementById(h);
        const b = el.getBoundingClientRect();
        return {abierta: el.classList.contains('on'), alto: Math.round(b.height),
                dentro: b.top < window.innerHeight - 40, texto: (el.innerText||'').trim().length};
      }, h);
      ok(r.abierta && r.alto > 80 && r.dentro && r.texto > 20,
         `${h} abre y se ve`, `${r.alto}px · ${r.texto} caracteres`);
    }
    /* Las de la tarjeta viven en su vista */
    await mirar(p, () => document.getElementById('velo').click());
    await clic(p, '.barra [data-v="tarjeta"]', 400);
    for(const [h, boton] of [['hCorte','#btnCorte'], ['hCuotas','#btnCuotas']]){
      await mirar(p, () => document.getElementById('velo').click());
      await p.waitForTimeout(400);
      await clic(p, boton, 480);
      const r = await mirar(p, h => {
        const el = document.getElementById(h), b = el.getBoundingClientRect();
        return {abierta: el.classList.contains('on'), alto: Math.round(b.height), dentro: b.top < window.innerHeight - 40};
      }, h);
      ok(r.abierta && r.alto > 80 && r.dentro, `${h} abre y se ve`, `${r.alto}px`);
    }
    ok(p.errores.length === 0, 'sin errores al abrir hojas', p.errores.join(' | ') || 'ninguno');
    await p.cerrarCtx();
});

/* ---------- 4. Registrar un gasto a mano ---------- */
console.log('\n4. REGISTRAR UN GASTO A MANO\n');
await seccion('4. REGISTRAR UN GASTO A MANO', async () => {
    const p = await pagina();
    const antes = await mirar(p, () => window.Pulso.D.movs.length);
    await clic(p, '#btnMas', 450);
    await tecla(p, '#mMonto', '123.45');
    await tecla(p, '#mComercio', 'ESTACION DE SERVICIO ROOS');
    await clic(p, '#mGuardar', 600);
    const e = await mirar(p, () => {
      const D = window.Pulso.D, m = D.movs[D.movs.length - 1];
      return {total: D.movs.length, monto: m.monto, cat: m.cat, ctx: m.ctx,
              comercio: m.comercio, hojaCerrada: !document.getElementById('hMov').classList.contains('on')};
    });
    ok(e.total === antes + 1, 'se guardó', `${antes} → ${e.total}`);
    ok(Math.abs(e.monto - 123.45) < 0.005, 'con el monto correcto', e.monto);
    ok(e.cat === 'gasolina', 'y Pulso le puso la categoría sola', e.cat);
    ok(e.hojaCerrada, 'la hoja se cierra al guardar');

    /* Sin monto no debe guardar ni cerrar */
    const n1 = await mirar(p, () => window.Pulso.D.movs.length);
    await clic(p, '#btnMas', 400);
    await tecla(p, '#mComercio', 'SIN MONTO');
    await clic(p, '#mGuardar', 400);
    const e2 = await mirar(p, () => ({
      total: window.Pulso.D.movs.length,
      sigueAbierta: document.getElementById('hMov').classList.contains('on'),
      aviso: document.getElementById('aviso').textContent}));
    ok(e2.total === n1 && e2.sigueAbierta, 'sin monto no guarda y deja corregir', e2.aviso);
    ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
    await p.cerrarCtx();
});

/* ---------- 5. Corregir una categoría enseña una regla ---------- */
console.log('\n5. CORREGIR UNA CATEGORÍA\n');
await seccion('5. CORREGIR UNA CATEGORÍA', async () => {
    const p = await pagina();
    /* La lista solo muestra el mes elegido: hay que pararse en el mes
       donde de verdad está la compra, no en el último con datos. */
    const mesCuracao = await mirar(p, () => {
      const m = (window.Pulso.D.movs.find(x => /curacao/i.test(x.comercio || '')) || {}).fecha;
      return m ? m.slice(0,7) : null;
    });
    if(mesCuracao){ await clic(p, `.meses [data-m="${mesCuracao}"]`, 400); }
    await clic(p, '.barra [data-v="movs"]', 450);
    await tecla(p, '#buscar', 'curacao'); await p.waitForTimeout(400);
    const hay = await contar(p, '#movsLista .mov');
    if(hay){
      await clic(p, '#movsLista .mov', 480);
      const comercio = await valor(p, '#mComercio');
      await clic(p, '#mCats [data-ca="hogar"]', 200);
      await clic(p, '#mGuardar', 600);
      const e = await mirar(p, c => {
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
});

/* ---------- 6. Un cobro del banco entra solo, sin confirmar ---------- */
console.log('\n6. UN COBRO DEL BANCO ENTRA SOLO\n');
await seccion('6. UN COBRO DEL BANCO ENTRA SOLO', async () => {
    const p = await pagina();
    /* Se simula la cola tal como la deja el lector de Android y se
       dispara la recogida igual que al volver a la app. */
    await mirar(p, () => {
      window.Capacitor = {Plugins: {CaudalNativo: {
        obtenerPendientes: async () => ({acceso:true, cola:[{
          id:'p1700000001', tipo:'gasto', monto:72.50, moneda:'GTQ', tarjeta:'8240',
          comercio:'SUPERMERCADOS LA TORRE GU, GUASTATOYA GT', fecha:'2026-11-27', hora:'14:05',
          autorizacion:'991234', huella:'aut:991234', confianza:'alta', origen:'com.promerica',
        }]}),
        marcarProcesados: async ({ids}) => { window.__soltados = ids; return {}; },
      }}};
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await p.waitForTimeout(900);

    const e = await mirar(p, () => {
      const D = window.Pulso.D, m = D.movs.find(x => x.huella === 'aut:991234');
      return {entro: !!m, cat: m && m.cat, cuenta: m && m.cuentaId, ctx: m && m.ctx,
              monto: m && m.monto, nuevo: m && m.nuevo,
              soltados: window.__soltados || [],
              badge: document.getElementById('pendPunto').textContent,
              oculto: document.getElementById('pendPunto').classList.contains('oculto')};
    });
    ok(e.entro, 'entra al registro sin que él confirme nada');
    ok(Math.abs(e.monto - 72.50) < 0.005, 'con el monto del aviso', e.monto);
    ok(e.cat === 'super', 'clasificado solo', e.cat);
    ok(e.cuenta === 'tc', 'y en la tarjeta, porque solo tiene una', e.cuenta);
    ok(e.ctx === 'trabajo', 'el 27 de noviembre fue viernes: va como de oficina', e.ctx);
    ok(e.nuevo === true, 'queda marcado como no visto');
    ok(e.soltados.includes('p1700000001'), 'y se le avisa al teléfono que lo saque de su cola', e.soltados.join(','));
    ok(!e.oculto && e.badge === '1', 'la campana dice que entró uno', e.badge);

    /* La campana lleva a verlo, ya guardado */
    await clic(p, '#btnPend', 500);
    const hoja = await mirar(p, () => document.getElementById('hPend').innerText.replace(/\n+/g,' · ').slice(0,120));
    ok(/Entró 1 cobro/i.test(hoja) && /LA TORRE/i.test(hoja), 'la campana lo muestra ya guardado', hoja);
    await clic(p, '#pendVistos', 500);
    const tras = await mirar(p, () => ({
      sinVer: window.Pulso.sinVer().length,
      oculto: document.getElementById('pendPunto').classList.contains('oculto'),
      sigue: window.Pulso.D.movs.some(m => m.huella === 'aut:991234')}));
    ok(tras.sinVer === 0 && tras.oculto, 'al darlos por vistos la campana se apaga');
    ok(tras.sigue, 'y el movimiento sigue ahí: nunca se pidió confirmarlo');

    /* El mismo cobro no entra dos veces */
    await mirar(p, () => {
      Capacitor.Plugins.CaudalNativo.obtenerPendientes = async () => ({acceso:true, cola:[{
        id:'p2', monto:72.50, comercio:'SUPERMERCADOS LA TORRE GU', fecha:'2026-11-27',
        huella:'aut:991234', confianza:'alta'}]});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await p.waitForTimeout(800);
    const dobles = await mirar(p, () => window.Pulso.D.movs.filter(m => m.huella === 'aut:991234').length);
    ok(dobles === 1, 'el mismo cobro no entra dos veces aunque vuelva a la cola', dobles);
    ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
    await p.cerrarCtx();
});

/* ---------- 6b. El gesto de regresar ---------- */
console.log('\n6b. EL GESTO DE REGRESAR\n');
await seccion('6b. EL GESTO DE REGRESAR', async () => {
    const p = await pagina();
    /* Abrir una hoja y regresar debe cerrarla, no salir de la app */
    await clic(p, '#btnMas', 500);
    let abierta = await mirar(p, () => document.getElementById('hMov').classList.contains('on'));
    ok(abierta, 'la hoja abre');
    await atrasGesto(p);
    const e1 = await mirar(p, () => ({
      hoja: document.getElementById('hMov').classList.contains('on'),
      velo: document.getElementById('velo').classList.contains('on'),
      sigueEnPulso: !!window.Pulso}));
    ok(!e1.hoja && !e1.velo, 'el gesto la cierra');
    ok(e1.sigueEnPulso, 'y no sale de la app');

    /* Cambiar de pestaña y regresar debe volver a la anterior */
    await clic(p, '.barra [data-v="stats"]', 450);
    await clic(p, '.barra [data-v="tarjeta"]', 450);
    let v = await mirar(p, () => (document.querySelector('.vista.on')||{}).id);
    ok(v === 'v-tarjeta', 'estoy en tarjeta', v);
    await atrasGesto(p);
    v = await mirar(p, () => (document.querySelector('.vista.on')||{}).id);
    ok(v === 'v-stats', 'el gesto vuelve a la pestaña anterior', v);
    await atrasGesto(p);
    v = await mirar(p, () => (document.querySelector('.vista.on')||{}).id);
    ok(v === 'v-mes', 'y otra vez al mes', v);

    /* Tocar fuera de una hoja también la cierra, sin dejar pasos sueltos */
    await clic(p, '#btnAjustes', 500);
    await mirar(p, () => document.getElementById('velo').click());
    await p.waitForTimeout(500);
    const e2 = await mirar(p, () => ({
      hoja: document.getElementById('hAjustes').classList.contains('on'),
      pasos: window.__pasos}));
    ok(!e2.hoja, 'tocar fuera también cierra');
    ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
    await p.cerrarCtx();
});

/* ---------- 7. Las cifras de la pantalla coinciden con los datos ---------- */
console.log('\n7. LO QUE SE VE ES LO QUE HAY\n');
await seccion('7. LO QUE SE VE ES LO QUE HAY', async () => {
    const p = await pagina();
    const e = await mirar(p, mes => {
      const P = window.Pulso;
      const leer = t => parseFloat(String(t).replace(/[^0-9.,]/g,'').replace(/,/g,'')) || 0;
      const r = P.resumenMes(mes);
      const enPantalla = leer(document.getElementById('mesTotal').textContent);
      const cats = [...document.querySelectorAll('#catsLista .cat-monto')].map(x => leer(x.childNodes[0].textContent));
      return {motor: r.total, pantalla: enPantalla, sumaCatsVisibles: cats.reduce((a,b)=>a+b,0),
              totalCats: Object.values(r.porCat).reduce((a,b)=>a+b,0)};
    }, p.mesProbado);
    ok(Math.abs(e.motor - e.pantalla) < 0.02, 'el total grande es el que calcula el motor',
       `${e.pantalla.toFixed(2)} vs ${e.motor.toFixed(2)}`);
    ok(Math.abs(e.totalCats - e.motor) < 0.02, 'las categorías suman el total');

    /* una categoría con dinero tiene que tener al menos un movimiento detrás */
    const sinVeces = await mirar(p, () => {
      const malos = [];
      document.querySelectorAll('#catsLista .cat-fila').forEach(f => {
        const q = parseFloat((f.querySelector('.cat-monto').childNodes[0].textContent || '')
                    .replace(/[^0-9.,]/g,'').replace(/,/g,'')) || 0;
        const veces = parseInt((f.querySelector('.cat-cuerpo em').textContent || '').trim(), 10);
        if(q > 0 && veces === 0) malos.push(f.querySelector('.n').childNodes[0].textContent.trim());
      });
      return malos;
    });
    ok(sinVeces.length === 0, 'ninguna categoría dice 0 veces teniendo monto',
       sinVeces.length ? sinVeces.join(', ') : 'todas cuadran');
    await p.cerrarCtx();
});

/* ---------- 8. La línea de pulso ---------- */
console.log('\n8. LA LÍNEA DE PULSO\n');
await seccion('8. LA LÍNEA DE PULSO', async () => {
    const p = await pagina();
    const e = await mirar(p, mes => {
      const P = window.Pulso, r = P.resumenMes(mes);
      return {dias: document.querySelectorAll('#pulsoSvg [data-dia]').length,
              esperados: r.dias, trazo: !!document.querySelector('#pulsoSvg .trazo')};
    }, p.mesProbado);
    ok(e.dias === e.esperados, 'hay una zona tocable por cada día del mes', `${e.dias} de ${e.esperados}`);
    ok(e.trazo, 'el trazo se dibuja');
    /* Tocar el día del pico tiene que decir el monto exacto */
    const pico = await mirar(p, mes => {
      const r = window.Pulso.resumenMes(mes);
      const i = r.porDia.indexOf(Math.max(...r.porDia));
      return {dia: i + 1, monto: r.porDia[i]};
    }, p.mesProbado);
    await clic(p, `#pulsoSvg [data-dia="${pico.dia}"]`, 450);
    const txt = await mirar(p, () => document.getElementById('pulsoSel').innerText);
    const leido = parseFloat(txt.replace(/[^0-9.,]/g,'').replace(/,/g,'').slice(-12)) || 0;
    ok(txt.includes(pico.monto.toLocaleString('es-GT',{minimumFractionDigits:2})),
       'tocar un día dice lo que se gastó ese día', txt.replace(/\n/g,' '));
    await p.cerrarCtx();
});

/* ---------- 9. Cabe en cualquier teléfono ---------- */
console.log('\n9. CABE EN CUALQUIER TELÉFONO\n');
for(const w of [320, 360, 384, 412, 430, 480]){
  const p = await pagina({viewport:{width:w, height:880}});
  const malos = [];
  for(const v of ['mes','movs','tarjeta','stats']){
    await clic(p, `.barra [data-v="${v}"]`, 380);
    const r = await mirar(p, W => {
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

/* ---------- 9b. El botón + y la barra no tapan contenido ---------- */
await seccion('9b. NADA SE ESCONDE DEBAJO DEL BOTÓN', async () => {
  const p = await pagina({viewport:{width:412, height:880}});
  for(const v of ['mes','movs','tarjeta','stats']){
    await clic(p, `.barra [data-v="${v}"]`, 380);
    const tapados = await mirar(p, () => {
      window.scrollTo(0, document.body.scrollHeight);
      const fab  = document.querySelector('.mas');
      const nav  = document.querySelector('.barra');
      const zonas = [fab, nav].filter(Boolean).map(e => e.getBoundingClientRect());
      const fuera = '.mas,.barra,.velo,.hoja,.aviso,script,style';
      const out = [];
      document.querySelectorAll('.vista.on *').forEach(el => {
        if(el.closest(fuera)) return;
        if(el.children.length) return;                 // solo hojas con texto propio
        const t = el.textContent.trim();
        if(!t) return;
        const r = el.getBoundingClientRect();
        if(r.width < 1 || r.height < 1) return;
        for(const z of zonas)
          if(r.left < z.right && r.right > z.left && r.top < z.bottom && r.bottom > z.top)
            out.push('"' + t.slice(0, 22) + '"');
      });
      return [...new Set(out)].slice(0, 4);
    });
    ok(tapados.length === 0, `al final de ${v} se ve todo`,
       tapados.length ? 'tapado: ' + tapados.join(' ') : 'nada tapado');
  }
  await p.cerrarCtx();
});

/* ---------- 10. Nada de lo que quitó sigue vivo ---------- */
console.log('\n10. LO QUE PIDIÓ QUITAR, NO ESTÁ\n');
await seccion('10. LO QUE PIDIÓ QUITAR, NO ESTÁ', async () => {
    const p = await pagina();
    const e = await mirar(p, () => {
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
});

/* ---------- 11. La comprobación interna de la propia app ---------- */
console.log('\n11. COMPROBACIÓN INTERNA\n');
await seccion('11. COMPROBACIÓN INTERNA', async () => {
    const p = await pagina();
    const malos = await mirar(p, () => window.Pulso.comprobar());
    ok(malos.length === 0, 'la app no se encuentra incoherencias', malos.slice(0,3).join(' | ') || 'limpio');
    await p.cerrarCtx();
});

/* ---------- 12. Las cinco pestañas de abajo ----------
   Antes el mes era una baraja que se pasaba con el dedo. En su
   teléfono el gesto no respondía, así que solo veía la primera
   carta y el rediseño entero era invisible. Ahora cada grupo tiene
   su pestaña: lo que se prueba es que las cinco existan, que cada
   una abra lo suyo y que el gesto de atrás siga sirviendo. */
console.log('\n12. LAS CINCO PESTAÑAS DE ABAJO\n');
await seccion('12. LAS CINCO PESTAÑAS DE ABAJO', async () => {
  const p = await pagina();
  const VISTAS = ['mes','gastos','movs','tarjeta','stats'];

  const n = await contar(p, '.barra [data-v]');
  ok(n === 5, 'la barra de abajo tiene cinco pestañas', n + ' pestañas');

  /* Cada pestaña abre SU vista y se queda marcada. */
  const fallas = [];
  for(const v of VISTAS){
    await clic(p, `.barra [data-v="${v}"]`, 480);
    const e = await mirar(p, x => ({
      abierta: (document.querySelector('.vista.on') || {}).id,
      marcada: document.querySelector(`.barra [data-v="${x}"]`).classList.contains('on'),
      marcadas: document.querySelectorAll('.barra button.on').length,
    }), v);
    if(e.abierta !== 'v-' + v) fallas.push(`${v}: abrió ${e.abierta}`);
    if(!e.marcada) fallas.push(`${v}: no queda marcada`);
    if(e.marcadas !== 1) fallas.push(`${v}: ${e.marcadas} pestañas marcadas a la vez`);
  }
  ok(fallas.length === 0, 'cada pestaña abre la suya y solo esa queda marcada',
     fallas.length ? fallas.join(' · ') : 'las 5');

  /* Las etiquetas no se pueden cortar: cinco columnas aprietan. */
  for(const w of [320, 360, 412]){
    const q = await pagina({viewport:{width:w, height:880}});
    const cortadas = await mirar(q, () =>
      [...document.querySelectorAll('.barra button')]
        .filter(b => b.scrollWidth > b.clientWidth + 1)
        .map(b => b.textContent.trim()));
    ok(Array.isArray(cortadas) && cortadas.length === 0,
       `las cinco etiquetas caben a ${w}px`,
       Array.isArray(cortadas) && cortadas.length ? 'cortada: ' + cortadas.join(', ') : 'todas');
    await q.cerrarCtx();
  }

  /* Y el gesto de atrás sigue deshaciendo el cambio de pestaña. */
  await clic(p, '.barra [data-v="mes"]', 400);
  await clic(p, '.barra [data-v="gastos"]', 450);
  await atrasGesto(p);
  const vuelta = await mirar(p, () => (document.querySelector('.vista.on') || {}).id);
  ok(vuelta === 'v-mes', 'el gesto de atrás vuelve a la pestaña anterior', vuelta);

  /* Nada que deslizar: ya no debe quedar ningún carril horizontal
     en las vistas, que es lo que no le respondía. */
  const carriles = await mirar(p, () => {
    const malos = [];
    document.querySelectorAll('.vista').forEach(v => {
      v.querySelectorAll('*').forEach(el => {
        const o = getComputedStyle(el).overflowX;
        if((o === 'auto' || o === 'scroll') && el.scrollWidth > el.clientWidth + 4)
          malos.push(el.id || el.className);
      });
    });
    return [...new Set(malos)];
  });
  ok(carriles.length === 0, 'no quedó nada que haya que deslizar de lado',
     carriles.length ? carriles.join(', ') : 'ninguno');

  ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
});

/* ---------- 12b. A qué cuenta va cada cobro capturado ----------
   Paga con Google Wallet usando la tarjeta de DÉBITO (••3377), que
   sale de la cuenta del banco. Como solo tiene una tarjeta de
   crédito registrada, la app daba por hecho que cualquier cobro con
   dígitos desconocidos era de ella: todo lo pagado con la billetera
   se cargaba a la Visa. El mes salía bien, pero la deuda, el
   disponible y las cuotas de la tarjeta mentían. */
console.log('\n12b. CADA COBRO A SU CUENTA\n');
await seccion('12b. CADA COBRO A SU CUENTA', async () => {
  const p = await pagina();
  const CASOS = [
    [{tarjeta:'3377', clase:'debito',  tipo:'gasto'}, 'banco',   'débito con dígitos que no conoce'],
    [{tarjeta:'8240', clase:'credito', tipo:'gasto'}, 'tarjeta', 'crédito con los dígitos de la Visa'],
    [{tarjeta:'',     clase:'debito',  tipo:'gasto'}, 'banco',   'débito sin dígitos'],
    [{tarjeta:'9999', clase:'',        tipo:'gasto'}, 'banco',   'sin saber de qué tarjeta salió'],
    [{tarjeta:'8240', clase:'',        tipo:'pago'},  'tarjeta', 'un "pago recibido"'],
  ];
  const r = await mirar(p, casos => casos.map(([aviso, espera, nombre]) => {
    const id = window.cuentaDeAviso(aviso);
    const c = window.Pulso.D.cuentas.find(x => x.id === id) || {};
    return {nombre, espera, dio: c.tipo, cuenta: c.nombre};
  }), CASOS);
  const malos = (r || []).filter(x => x.dio !== x.espera);
  ok(Array.isArray(r) && r.length === CASOS.length && malos.length === 0,
     'cada cobro cae en la cuenta que le toca',
     malos.length ? malos.map(x => `${x.nombre} → ${x.cuenta}`).join(' · ') : `los ${CASOS.length}`);

  /* Y si le pone los dígitos a una cuenta, esos mandan sobre todo. */
  const porDigitos = await mirar(p, () => {
    const P = window.Pulso;
    const banco = P.D.cuentas.find(c => c.tipo === 'banco');
    banco.ult = '3377';
    const id = window.cuentaDeAviso({tarjeta:'3377', clase:'', tipo:'gasto'});
    const r = id === banco.id;
    banco.ult = '';
    return r;
  });
  ok(porDigitos === true, 'si le pone los 4 dígitos a una cuenta, esos mandan');

  await p.cerrarCtx();
});

/* ---------- 13. No se perdió ningún dato al rediseñar ----------
   El riesgo real de mover la pantalla entera es que una cifra se
   quede en el camino sin que nadie lo note. Esta lista es la de la
   pantalla vieja: si alguna deja de aparecer, falla. */
console.log('\n13. NO SE PERDIÓ NINGÚN DATO\n');
await seccion('13. NO SE PERDIÓ NINGÚN DATO', async () => {
  const p = await pagina();
  const DEBEN = ['Promedio por día','Días que gastaste','Día más caro','Gastado',
                 'Enviado','Pagos a la tarjeta','Te sobró','oficina','descanso',
                 'En qué se te va','Dónde más gastas'];
  /* El mes vive repartido en tres pestañas: hay que mirarlas todas. */
  const texto = await mirar(p, () => ['v-mes','v-gastos','v-stats']
    .map(v => document.getElementById(v).innerText).join('\n'));
  const faltan = DEBEN.filter(k => !String(texto).toLowerCase().includes(k.toLowerCase()));
  ok(faltan.length === 0, 'siguen todas las cifras de la pantalla vieja',
     faltan.length ? 'falta: ' + faltan.join(', ') : DEBEN.length + ' de ' + DEBEN.length);

  /* Y que cuadren con el motor, no solo que estén escritas. */
  const e = await mirar(p, mes => {
    const P = window.Pulso, r = P.resumenMes(mes);
    const leer = s => {
      const el = document.getElementById(s);
      return el ? parseFloat(el.textContent.replace(/[^0-9.,]/g,'').replace(/,/g,'')) || 0 : null;
    };
    return {total: r.total, pantalla: leer('mesTotal'),
            trabajo: r.trabajo, ofiPantalla: leer('ritmoOficina'),
            suma: Math.round((r.trabajo + r.personal) * 100) / 100,
            ingresos: r.totalIngresos, entroPantalla: leer('dineroTotal')};
  }, p.mesProbado);
  ok(Math.abs(e.total - e.pantalla) < 0.02, 'la cifra grande del mes es la del motor');
  ok(Math.abs(e.trabajo - e.ofiPantalla) < 0.02, 'la de oficina también', `${e.ofiPantalla} vs ${e.trabajo}`);
  ok(Math.abs(e.suma - Math.round(e.total * 100) / 100) < 0.02,
     'oficina + descanso da el total del mes', `${e.suma} vs ${e.total}`);
  if(e.ingresos > 0)
    ok(Math.abs(e.ingresos - e.entroPantalla) < 0.02, 'lo que entró es lo del motor');

  /* La barra de "a dónde se fue" tiene que repartir el 100%. */
  const flujo = await mirar(p, () => {
    const t = [...document.querySelectorAll('#flujoBar i')]
      .map(i => parseFloat(i.style.width) || 0);
    return {tramos: t.length, suma: Math.round(t.reduce((a,b)=>a+b,0))};
  });
  ok(flujo.tramos === 0 || Math.abs(flujo.suma - 100) <= 1,
     'la barra de entró y salió reparte el 100%', flujo.suma + '%');

  /* Las barras de proporción tienen que medirse: si son <span> sin
     display:block la altura se ignora y quedan invisibles. Se miran
     en la pestaña Gastos, que es donde viven; una vista escondida
     mide cero y la prueba mentiría. */
  await clic(p, '.barra [data-v="gastos"]', 550);
  const barras = await mirar(p, () => {
    const b = [...document.querySelectorAll('.vista.on .cat-barra')];
    const planas = b.filter(x => x.getBoundingClientRect().height < 2).length;
    return {total: b.length, planas};
  });
  ok(barras.total > 0 && barras.planas === 0, 'las barras de proporción se ven',
     `${barras.total - barras.planas} de ${barras.total} con altura`);

  /* Un nombre aplastado dentro de la columna del icono se corta a
     cuatro letras ("CLICK CHIMALTENANGO" → "CLIC"). No es el corte
     normal con puntos: es la fila mal armada. Se caza midiendo que
     el nombre tenga de verdad sitio en su fila. */
  await clic(p, '.barra [data-v="tarjeta"]', 600);
  const aplastados = await mirar(p, () => {
    const malos = [];
    document.querySelectorAll('.vista.on .cat-fila').forEach(f => {
      const c = f.querySelector('.cat-cuerpo'); if(!c) return;
      const af = f.getBoundingClientRect().width, ac = c.getBoundingClientRect().width;
      if(af > 0 && ac / af < 0.45)
        malos.push('"' + c.textContent.trim().slice(0,16) + '" ' + Math.round(ac / af * 100) + '%');
    });
    return malos;
  });
  ok(aplastados.length === 0, 'ningún nombre queda aplastado en su fila',
     aplastados.length ? aplastados.join(' · ') : 'todos con sitio');

  /* Un nombre largo tiene que cortarse con puntos, no pisar el
     monto: text-overflow no hace nada sobre un contenedor flex, y
     así "MCDONALDS LAS HUERTAS ANTSACAPÁN" se iba encima de la
     cifra. Se comprueba en todas las pestañas que llevan listas. */
  const encimados = [];
  for(const v of ['gastos','tarjeta','stats']){
    await clic(p, `.barra [data-v="${v}"]`, 550);
    const malos = await mirar(p, vista => {
      const out = [];
      document.querySelectorAll('.vista.on .cat-fila').forEach(f => {
        const n = f.querySelector('.cat-cuerpo .n'), m = f.querySelector('.cat-monto');
        if(!n || !m) return;
        const rn = n.getBoundingClientRect(), rm = m.getBoundingClientRect();
        if(rn.right > rm.left + 1)
          out.push(vista + ': "' + n.textContent.trim().slice(0,20) + '"');
      });
      return out;
    }, v);
    if(Array.isArray(malos)) encimados.push(...malos);
  }
  ok(encimados.length === 0, 'ningún nombre largo se monta sobre el monto',
     encimados.length ? encimados.slice(0,3).join(' · ') : 'todos se cortan bien');

  ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
});

/* ---------- 14. Todos los controles siguen existiendo ----------
   Pidió no perder funcionalidades. Esta es la lista completa de lo
   que se puede tocar; si al rediseñar se cae un botón, falla aquí
   y no en su teléfono. */
console.log('\n14. NO SE PERDIÓ NINGÚN CONTROL\n');
await seccion('14. NO SE PERDIÓ NINGÚN CONTROL', async () => {
  const p = await pagina();
  const FIJOS = ['btnPend','btnAjustes','btnMas','meses','buscar','filtroTipo','filtroCuenta',
                 'movsLista','catsLista','comerciosLista','verTodasCats',
                 'tcDatos','tcCuotas','tcMovs','tcUso','tcUsoPie','btnCuotas','btnCorte',
                 'flujoBar','ritmoSemana','repartoBar','apGasto','apRitmo','apDinero',
                 'statMeses','statCtx','statSemana','statCats','statDatos','pulsoSvg','pulsoSel',
                 'hMov','hPend','hAjustes','hCorte','hCuotas','hImportar','hNuevaCuota','hFijos',
                 'mMonto','mComercio','mFecha','mCuentas','mTipo','mCats','mGuardar','mBorrar',
                 'cGuardar','qGuardar','impCuentas','impArchivo','impTexto','impGuardar',
                 'cuotasLista','fijosLista','btnNuevaCuota','btnNuevoFijo','velo','aviso'];
  const faltan = await mirar(p, l => l.filter(x => !document.getElementById(x)), FIJOS);
  ok(Array.isArray(faltan) && faltan.length === 0,
     `los ${FIJOS.length} controles de siempre siguen ahí`,
     Array.isArray(faltan) && faltan.length ? 'falta: ' + faltan.join(', ') : 'todos');

  /* Los de Ajustes se pintan al abrir la hoja. */
  await clic(p, '#btnAjustes', 650);
  const AJ = ['ajDias','ajFijos','ajImportarEdc','ajExportar'];
  const faltanAj = await mirar(p, l => l.filter(x => !document.getElementById(x)), AJ);
  ok(Array.isArray(faltanAj) && faltanAj.length === 0, 'y los de Ajustes al abrirlos',
     Array.isArray(faltanAj) && faltanAj.length ? 'falta: ' + faltanAj.join(', ') : 'todos');

  /* Una cuenta por cada cuenta, para los últimos cuatro dígitos, y
     que el número quepa: con letras muy separadas el cuarto dígito
     se salía de la caja y no se veía. */
  const dig = await mirar(p, () => {
    const i = [...document.querySelectorAll('#ajDigitos input[data-c]')];
    return {cuantos: i.length, cuentas: window.Pulso.D.cuentas.length,
            cortados: i.filter(x => x.scrollWidth > x.clientWidth + 1)
                       .map(x => x.value || x.dataset.c)};
  });
  ok(dig.cuantos === dig.cuentas, 'hay un campo de dígitos por cuenta',
     `${dig.cuantos} de ${dig.cuentas}`);
  ok(dig.cortados.length === 0, 'y los cuatro dígitos caben en su caja',
     dig.cortados.length ? 'cortado: ' + dig.cortados.join(', ') : 'todos');
  await atrasGesto(p);

  ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
});

console.log(`\n${'='.repeat(52)}\n${hechas} comprobaciones · ${fallos} fallo(s)\n`);
await nav.close();
process.exit(fallos ? 1 : 0);
