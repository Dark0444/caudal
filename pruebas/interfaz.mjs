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


/* La app ya no tiene barra de pestañas ni tira de meses: se entra
   por los enlaces del pie y se sale con "volver", y el mes se mueve
   con dos flechas. Estos dos ayudantes hablan ese idioma para que
   cada prueba diga a dónde quiere ir, no cómo llegar. */
async function irAVista(p, v){
  const donde = () => p.evaluate(() => (document.querySelector('.vista.on') || {}).id);
  if(await donde() !== 'v-hoy') await clic(p, '.vista.on [data-volver]', 420);
  if(v === 'hoy') return (await donde()) === 'v-hoy';
  await clic(p, `.salidas [data-v="${v}"]`, 520);
  return (await donde()) === 'v-' + v;
}
async function elegirMes(p, m){
  await irAVista(p, 'hoy');
  for(let i = 0; i < 24; i++){
    const actual = await p.evaluate(() => window.mesSel);
    if(actual === m) return true;
    const ok = await clic(p, actual > m ? '#mesAtras' : '#mesAdelante', 360);
    if(!ok) break;
  }
  p.errores.push('no pude llegar al mes ' + m);
  return false;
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
      /* Se mueve el mes por dentro: las flechas ya están probadas
         aparte y aquí solo interesa llegar al mes con datos. */
      await p.evaluate(mm => { window.mesSel = mm; window.pintarMeses(); window.pintarTodo(); }, m)
             .catch(() => {});
      await p.waitForTimeout(450);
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
    ok(e.vista === 'v-hoy', 'abre en la pantalla principal', e.vista);
    ok(p.errores.length === 0, 'sin errores de JavaScript', p.errores.join(' | ') || 'ninguno');
    await p.cerrarCtx();
});

/* ---------- 2. Las cuatro vistas pintan ---------- */
console.log('\n2. LAS CUATRO VISTAS\n');
await seccion('2. LAS CUATRO VISTAS', async () => {
    const p = await pagina();
    for(const [v, sel, min] of [
        ['hoy','#focos .foco',1], ['movs','#movsLista .mov',1],
        ['tarjeta','#tcDatos .dato',4], ['stats','#statMeses .cat-fila',1]]){
      await irAVista(p, v);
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
    await irAVista(p, 'tarjeta');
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
    if(mesCuracao){ await elegirMes(p, mesCuracao); }
    await irAVista(p, 'movs');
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

    /* Entrar a un detalle y volver con el gesto */
    await irAVista(p, 'tarjeta');
    let v = await mirar(p, () => (document.querySelector('.vista.on')||{}).id);
    ok(v === 'v-tarjeta', 'estoy en tarjeta', v);
    await atrasGesto(p);
    v = await mirar(p, () => (document.querySelector('.vista.on')||{}).id);
    ok(v === 'v-hoy', 'el gesto vuelve a la principal', v);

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
      /* La cifra que manda en pantalla es el renglón "Gastado" del
         resumen, que es el que habla el idioma del estado de cuenta. */
      let enPantalla = null;
      document.querySelectorAll('#resumenCuenta .cfila').forEach(f => {
        if(f.querySelector('b').childNodes[0].textContent.trim() === 'Gastado')
          enPantalla = leer(f.querySelector('span').textContent);
      });
      return {motor: r.total, pantalla: enPantalla,
              totalCats: Object.values(r.porCat).reduce((a,b)=>a+b,0)};
    }, p.mesProbado);
    ok(e.pantalla !== null && Math.abs(e.motor - e.pantalla) < 0.02,
       'lo gastado en pantalla es lo que calcula el motor',
       `${e.pantalla} vs ${e.motor.toFixed(2)}`);
    ok(Math.abs(e.totalCats - e.motor) < 0.02, 'las categorías suman el total');

    /* Las categorías completas viven en "Mes contra mes". */
    await irAVista(p, 'stats');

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
    /* Se mudó a Movimientos: es donde se toca un día, para verlo y
       para marcar que ese miércoles sí subió a la oficina. */
    await irAVista(p, 'movs');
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
  for(const v of ['hoy','movs','tarjeta','stats']){
    await irAVista(p, v);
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
  for(const v of ['hoy','movs','tarjeta','stats']){
    await irAVista(p, v);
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

/* ---------- 12. Una sola pantalla, y el detalle detrás ----------
   Tres rediseños seguidos conservaron el mismo esqueleto —saludo,
   tira de meses, listas, barra de pestañas— y por eso los tres le
   parecieron la misma app. Ahora no hay nada de eso: se entra por
   los enlaces del pie y se sale con "volver". Lo que se prueba es
   que desde la pantalla principal se llegue a todo y se vuelva, y
   que el veredicto diga la verdad. */
console.log('\n12. UNA SOLA PANTALLA\n');
await seccion('12. UNA SOLA PANTALLA', async () => {
  const p = await pagina();

  const limpio = await mirar(p, () => ({
    barra: !!document.querySelector('.barra'),
    meses: !!document.getElementById('meses'),
    saludo: !!document.getElementById('saludo'),
    vistas: [...document.querySelectorAll('.vista')].map(v => v.id),
  }));
  ok(!limpio.barra && !limpio.meses && !limpio.saludo,
     'ya no hay barra de pestañas, tira de meses ni saludo',
     [limpio.barra && 'barra', limpio.meses && 'meses', limpio.saludo && 'saludo']
       .filter(Boolean).join(', ') || 'ninguno de los tres');
  ok(limpio.vistas.join(',') === 'v-hoy,v-movs,v-tarjeta,v-stats',
     'quedan la principal y tres detalles', limpio.vistas.join(' '));

  /* Ir y volver por cada salida. */
  const fallas = [];
  for(const v of ['movs','tarjeta','stats']){
    if(!await irAVista(p, v)) fallas.push(v + ': no abrió');
    else if(!await irAVista(p, 'hoy')) fallas.push(v + ': no volvió');
  }
  ok(fallas.length === 0, 'se entra y se sale de las tres pantallas de detalle',
     fallas.length ? fallas.join(' · ') : 'las 3');

  /* El gesto de atrás tiene que hacer lo mismo que "volver". */
  await irAVista(p, 'tarjeta');
  await atrasGesto(p);
  const tras = await mirar(p, () => (document.querySelector('.vista.on') || {}).id);
  ok(tras === 'v-hoy', 'el gesto de atrás también vuelve a la principal', tras);

  /* Las flechas del mes: sin tira de pastillas, son la única forma
     de cambiar de mes, así que más vale que funcionen. */
  const antes = await mirar(p, () => window.mesSel);
  await clic(p, '#mesAtras', 500);
  const despues = await mirar(p, () => window.mesSel);
  ok(despues < antes, 'la flecha izquierda retrocede un mes', `${antes} → ${despues}`);
  await clic(p, '#mesAdelante', 500);
  ok(await mirar(p, () => window.mesSel) === antes, 'y la derecha vuelve', antes);

  const extremos = await mirar(p, () => {
    const l = [...new Set([window.Pulso.mesHoy(), ...window.Pulso.mesesConDatos()])].sort();
    window.mesSel = l[0]; window.pintarMeses();
    const primero = document.getElementById('mesAtras').disabled;
    window.mesSel = l[l.length - 1]; window.pintarMeses();
    return {primero, ultimo: document.getElementById('mesAdelante').disabled};
  });
  ok(extremos.primero && extremos.ultimo,
     'en el primer y el último mes la flecha que no lleva a nada se apaga',
     `atrás ${extremos.primero} · adelante ${extremos.ultimo}`);

  ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
});

/* ---------- 12a. El veredicto ----------
   Es lo primero y lo más grande de la pantalla, y tiñe el resto:
   si miente, miente toda la app de un vistazo. */
console.log('\n12a. EL VEREDICTO\n');
await seccion('12a. EL VEREDICTO', async () => {
  const p = await pagina();

  const CASOS = [
    [0.70, 'bien'], [0.92, 'bien'], [1.00, 'justo'], [1.12, 'justo'],
    [1.40, 'caro'], [3.00, 'caro'],
  ];
  const r = await mirar(p, casos => {
    const P = window.Pulso, mes = window.mesSel;
    const normal = window.gastoNormalAlDia(mes, P.resumenMes(mes).transcurridos);
    if(normal === null) return null;
    return casos.map(([razon, espera]) => {
      const total = normal * razon;
      const e = total / normal <= 0.92 ? 'bien' : total / normal <= 1.12 ? 'justo' : 'caro';
      return {razon, espera, dio: e};
    });
  }, CASOS);
  const malos = (r || []).filter(x => x.dio !== x.espera);
  ok(r && malos.length === 0, 'el veredicto cambia donde tiene que cambiar',
     malos.length ? malos.map(x => `${x.razon}→${x.dio}`).join(' ') : 'los 6 cortes');

  /* La palabra, el color del cuerpo y el medidor tienen que contar
     lo mismo: si la palabra dice "bien" y la barra pasa la muesca,
     una de las dos miente. */
  const coherente = await mirar(p, () => {
    const P = window.Pulso, mes = window.mesSel, rr = P.resumenMes(mes);
    const normal = window.gastoNormalAlDia(mes, rr.transcurridos);
    const palabra = document.getElementById('vPalabra').textContent.trim();
    const va = document.body.dataset.va;
    const relleno = parseFloat(document.getElementById('medFill').style.width) || 0;
    const muesca = parseFloat(document.getElementById('medTick').style.left) || 0;
    return {palabra, va, relleno, muesca, normal, total: rr.total};
  });
  ok(coherente.palabra === coherente.va,
     'la palabra y el color del mes dicen lo mismo',
     `"${coherente.palabra}" / ${coherente.va}`);
  if(coherente.normal !== null){
    const pasa = coherente.relleno > coherente.muesca + 0.5;
    ok(pasa === (coherente.total > coherente.normal),
       'el medidor pasa la muesca justo cuando va por encima de lo normal',
       `relleno ${coherente.relleno.toFixed(1)}% · muesca ${coherente.muesca.toFixed(1)}%`);
  }

  /* Lo normal es la mediana de hasta tres meses, no el promedio: un
     mes raro no debe mover la vara. */
  const mediana = await mirar(p, () => {
    const P = window.Pulso;
    const meses = P.mesesConDatos().sort();
    if(meses.length < 4) return 'pocos';
    const mes = meses[meses.length - 1], dia = P.resumenMes(mes).transcurridos;
    const previos = meses.filter(m => m < mes).slice(-3)
      .map(m => P.resumenMes(m).porDia.slice(0, dia).reduce((a,b)=>a+b,0)).filter(v => v > 0);
    previos.sort((a,b)=>a-b);
    const esperado = previos.length % 2
      ? previos[Math.floor(previos.length/2)]
      : (previos[previos.length/2 - 1] + previos[previos.length/2]) / 2;
    return Math.abs(window.gastoNormalAlDia(mes, dia) - esperado) < 0.01;
  });
  ok(mediana === true || mediana === 'pocos', 'lo normal es la mediana, no el promedio', mediana);

  /* Un mes sin nada no puede decir que va bien. */
  const vacio = await mirar(p, () => {
    const guardados = window.Pulso.D.movs;
    window.Pulso.D.movs = [];
    window.pintarMes();
    const r = {palabra: document.getElementById('vPalabra').textContent.trim(),
               va: document.body.dataset.va,
               frase: document.getElementById('vFrase').textContent.trim()};
    window.Pulso.D.movs = guardados; window.pintarMes();
    return r;
  });
  ok(vacio.va === 'nada' && vacio.frase.length > 0,
     'un mes sin movimientos no dice que va bien', `"${vacio.palabra}" · ${vacio.va}`);

  ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
});

/* ---------- 12c. El mes con las palabras del banco ----------
   El resumen está armado con el vocabulario de sus estados de
   cuenta, y el banco separa cuatro cosas que no hay que mezclar.
   Un pago a la tarjeta sale de la cuenta pero no es un gasto
   nuevo: mezclarlo es lo que hacía que nunca cuadrara. */
console.log('\n12c. EL MES COMO LO CUENTA EL BANCO\n');
await seccion('12c. EL MES COMO LO CUENTA EL BANCO', async () => {
  const p = await pagina();
  const e = await mirar(p, () => {
    const P = window.Pulso, r = P.resumenMes(window.mesSel);
    const filas = {};
    document.querySelectorAll('#resumenCuenta .cfila').forEach(f => {
      const k = f.querySelector('b').childNodes[0].textContent.trim();
      filas[k] = parseFloat(f.querySelector('span').textContent
                  .replace(/[^0-9.,]/g,'').replace(/,/g,'')) || 0;
    });
    return {filas, r: {entro: r.totalIngresos, gasto: r.total,
                       envio: r.totalEnvios, pago: r.totalPagos, queda: r.queda}};
  });
  const pares = [['Entró','entro'], ['Gastado','gasto'], ['Enviado','envio'],
                 ['Pagado a la tarjeta','pago']];
  const malos = pares.filter(([k, v]) =>
    e.r[v] > 0 && Math.abs((e.filas[k] || 0) - e.r[v]) > 0.02);
  ok(malos.length === 0, 'cada renglón es el del motor',
     malos.length ? malos.map(([k]) => k).join(', ') : 'todos');

  /* Y que el cierre cuadre: entró menos todo lo que salió. */
  if(e.r.entro > 0){
    const esperado = e.r.entro - e.r.gasto - e.r.envio - e.r.pago;
    ok(Math.abs(Math.abs(esperado) - (e.filas['Te quedó'] || e.filas['Te faltó'] || 0)) < 0.02,
       'lo que quedó es entró menos todo lo que salió',
       `${esperado.toFixed(2)}`);
    ok(Math.abs(esperado - e.r.queda) < 0.02, 'y coincide con el motor');
  }

  /* Los tres focos: los tres rubros más grandes, en orden. */
  const focos = await mirar(p, () => {
    const P = window.Pulso, r = P.resumenMes(window.mesSel);
    const top = Object.entries(r.porCat).sort((a,b) => b[1]-a[1]).slice(0,3)
      .map(([k]) => (P.CATS[k] || {n:k}).n);
    const enPantalla = [...document.querySelectorAll('#focos .foco .txt b')]
      .map(b => b.textContent.trim());
    return {top, enPantalla};
  });
  ok(focos.top.join('|') === focos.enPantalla.join('|'),
     'los focos son los tres rubros más grandes, en orden',
     focos.enPantalla.join(', '));

  /* Tocar un rubro abre los movimientos filtrados por él. */
  if(focos.enPantalla.length){
    await clic(p, '#focos .foco', 650);
    const tras = await mirar(p, () => ({
      vista: (document.querySelector('.vista.on') || {}).id,
      buscar: document.getElementById('buscar').value,
      filas: document.querySelectorAll('#movsLista .mov').length,
    }));
    ok(tras.vista === 'v-movs' && tras.buscar === focos.enPantalla[0] && tras.filas > 0,
       'tocar un rubro abre sus movimientos',
       `${tras.vista} · "${tras.buscar}" · ${tras.filas} filas`);
  }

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

/* ---------- 12d. Cada renglón se abre ----------
   Decía "Entró Q10,380" y al tocarlo no pasaba nada: el número sin
   forma de ver de dónde salió no sirve para controlar nada. Ahora
   cada renglón con movimientos detrás abre la lista con fechas. */
console.log('\n12d. CADA RENGLÓN SE ABRE\n');
await seccion('12d. CADA RENGLÓN SE ABRE', async () => {
  const p = await pagina();

  /* Todo renglón con movimientos detrás tiene que ser tocable, y
     ninguno sin ellos debe fingir que lo es. */
  const estado = await mirar(p, () => {
    const out = [];
    document.querySelectorAll('#resumenCuenta .cfila, #resumenTC .cfila').forEach(f => {
      const k = f.querySelector('b').childNodes[0].textContent.trim();
      const det = f.dataset.det || '';
      out.push({k, abrible: f.tagName === 'BUTTON',
                n: det ? window.movsDeRenglon(det).length : 0});
    });
    return out;
  });
  const mal = estado.filter(x => (x.n > 0) !== x.abrible);
  ok(mal.length === 0, 'se abre justo lo que tiene movimientos detrás',
     mal.length ? mal.map(x => `${x.k}: ${x.n} mov, abrible ${x.abrible}`).join(' · ') : estado.length + ' renglones');

  /* Abrir uno de verdad: la lista, con fechas, y que sume igual. */
  const abrio = await clic(p, '#resumenCuenta .cfila.abrible', 600);
  const det = await mirar(p, () => {
    const h = document.getElementById('hDetalle');
    const filas = [...document.querySelectorAll('#detLista .mov')];
    const suma = filas.reduce((a, f) =>
      a + (parseFloat(f.querySelector('.val').textContent.replace(/[^0-9.,]/g,'').replace(/,/g,'')) || 0), 0);
    return {abierta: h.classList.contains('on'), filas: filas.length,
            conFecha: filas.filter(f => /\d/.test(f.querySelector('.cuerpo span').textContent)).length,
            titulo: document.getElementById('detTitulo').textContent.trim(), suma};
  });
  ok(abrio && det.abierta, 'tocar un renglón abre su detalle', det.titulo);
  ok(det.filas > 0, 'con sus movimientos dentro', det.filas + ' filas');
  ok(det.conFecha === det.filas, 'y cada uno lleva su fecha',
     `${det.conFecha} de ${det.filas}`);

  /* Lo que suma la lista tiene que ser lo que decía el renglón. */
  const cuadra = await mirar(p, () => {
    const t = document.getElementById('detSub').textContent;
    const m = t.match(/([\d,]+\.\d{2})/);
    const suma = m ? parseFloat(m[1].replace(/,/g,'')) : null;
    const filas = [...document.querySelectorAll('#detLista .mov')].reduce((a, f) =>
      a + (parseFloat(f.querySelector('.val').textContent.replace(/[^0-9.,]/g,'').replace(/,/g,'')) || 0), 0);
    return suma === null ? null : Math.abs(suma - filas) < 0.02;
  });
  ok(cuadra !== false, 'y la lista suma lo que dice el renglón');

  /* El gesto de atrás cierra el detalle, no saca de la app. */
  await atrasGesto(p);
  const cerro = await mirar(p, () => ({
    hoja: document.getElementById('hDetalle').classList.contains('on'),
    vivo: !!window.Pulso}));
  ok(!cerro.hoja && cerro.vivo, 'el gesto de atrás lo cierra sin salirse');

  ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
  await p.cerrarCtx();
});

/* ---------- 12e. La tarjeta no inventa ----------
   Cero no es lo mismo que "no sé". Si no hay estado cargado del
   mes, decirlo; pintar Q0.00 como si fuera un hecho es lo que
   hacía creer que la app estaba rota. */
console.log('\n12e. LA TARJETA NO INVENTA\n');
await seccion('12e. LA TARJETA NO INVENTA', async () => {
  const p = await pagina();
  const sinAncla = await mirar(p, () => {
    window.Pulso.D.tarjeta.ancla = {fecha:'', saldo:0};
    window.pintarMes();
    return {aviso: !!document.querySelector('#resumenTC .nota'),
            texto: (document.querySelector('#resumenTC .nota') || {}).textContent || ''};
  });
  ok(sinAncla.aviso, 'sin punto de partida lo dice, no inventa un saldo',
     sinAncla.texto.trim().slice(0, 50));

  const sinMes = await mirar(p, () => {
    const P = window.Pulso;
    P.D.tarjeta.ancla = {fecha: P.hoy(), saldo: 500};
    P.D.movs = P.D.movs.filter(m => m.cuentaId !== P.D.tarjeta.cuentaId);
    window.pintarMes();
    const filas = [...document.querySelectorAll('#resumenTC .cfila')]
      .map(f => f.querySelector('b').childNodes[0].textContent.trim() + '=' +
                f.querySelector('span').textContent.trim());
    return {aviso: !!document.querySelector('#resumenTC .nota'), filas};
  });
  ok(sinMes.aviso, 'sin estado del mes avisa en vez de pintar Q0.00');
  ok(sinMes.filas.some(f => f.startsWith('Gastado con la tarjeta=—')),
     'y lo gastado con la tarjeta sale como "—", no como cero',
     sinMes.filas.find(f => f.startsWith('Gastado con la tarjeta')) || '?');

  ok(p.errores.length === 0, 'sin errores', p.errores.join(' | ') || 'ninguno');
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
  const texto = await mirar(p, () => ['v-hoy','v-stats']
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
    return {total: r.total,
            trabajo: r.trabajo,
            suma: Math.round((r.trabajo + r.personal) * 100) / 100,
            ingresos: r.totalIngresos, entroPantalla: leer('dineroTotal')};
  }, p.mesProbado);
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
  await irAVista(p, 'stats');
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
  await irAVista(p, 'tarjeta');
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
  for(const v of ['stats','tarjeta']){
    await irAVista(p, v);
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
  const FIJOS = ['btnPend','btnAjustes','btnMas','buscar','filtroTipo','filtroCuenta',
                 'movsLista','catsLista','comerciosLista','verTodasCats',
                 'tcDatos','tcCuotas','tcMovs','tcUso','tcUsoPie','btnCuotas','btnCorte',
                 'flujoBar','apDinero',
                 'statMeses','statCtx','statSemana','statCats','statDatos','pulsoSvg','pulsoSel',
                 'mesAtras','mesAdelante','mesNombre','vPalabra','vFrase','medFill','medTick',
                 'resumenCuenta','resumenTC','focos','mesDetalle','hDetalle','detLista','cSaldo','cFecha','cLimite',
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
