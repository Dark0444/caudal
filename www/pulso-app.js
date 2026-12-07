/* ==========================================================
   PULSO — pantalla
   ========================================================== */
'use strict';

const P = window.Pulso;
const $ = x => document.getElementById(x);
const vibrar = ms => { try{ navigator.vibrate && navigator.vibrate(ms); }catch(e){} };

let mesSel = P.mesHoy();
let vistaSel = 'mes';
let diaSel = null;          // día tocado en la línea de pulso
let filtroTipo = 'todos';
let filtroCuenta = '';
let editando = null;        // id del movimiento abierto en la hoja
let borrador = null;        // lo que se está escribiendo en la hoja
let accesoLector = null;    // ¿el teléfono dejó leer las notificaciones?

/* El fondo tenue de cada marca. Pegarle "22" al color solo
   funciona si es un hex: con var(--senal) producía CSS inválido y
   la marca salía sin fondo. color-mix acepta las dos formas. */
const tenue = (c, pct) => `color-mix(in srgb, ${c} ${pct || 14}%, transparent)`;

/* ---------- Avisos ---------- */
let avisoT = null;
function decir(txt, ms){
  const a = $('aviso');
  a.textContent = txt;
  a.classList.add('on');
  clearTimeout(avisoT);
  avisoT = setTimeout(() => a.classList.remove('on'), ms || 2600);
}

/* ---------- Ir atrás ----------
   El gesto de regresar del teléfono tiene que deshacer lo último:
   cerrar la hoja abierta, o volver a la pestaña anterior. Sin esto
   el gesto cierra la app entera, que es lo último que uno quiere
   cuando solo iba a cerrar una hoja.

   Se apoya en el historial del navegador, que es lo que Android
   consulta al recibir el gesto: cada hoja y cada cambio de pestaña
   mete un paso, y el gesto lo saca. */
const pila = [];
function apilar(paso){
  pila.push(paso);
  try{ history.pushState({pulso: pila.length}, ''); }catch(e){}
}
/* Deshace un paso sin tocar el historial: lo llama quien escucha
   el gesto, que ya consumió la entrada. */
function deshacer(){
  const paso = pila.pop();
  if(!paso) return false;
  if(paso.tipo === 'hoja') cerrarHoja();
  else if(paso.tipo === 'vista') mostrarVista(paso.de);
  return true;
}
/* Y esto lo llaman los botones de la app: retrocede el historial,
   que a su vez dispara el mismo camino. Así el gesto y el toque
   hacen exactamente lo mismo y no se descuadran. */
function atras(){
  if(pila.length){ try{ history.back(); return; }catch(e){} }
  deshacer();
}
window.addEventListener('popstate', () => { deshacer(); });

/* ---------- Hojas ---------- */
let hojaAbierta = null;
function abrir(idHoja){
  const yaHabia = !!hojaAbierta;
  if(hojaAbierta) $(hojaAbierta).classList.remove('on');
  hojaAbierta = idHoja;
  $(idHoja).classList.add('on');
  $('velo').classList.add('on');
  $(idHoja).scrollTop = 0;
  /* Si ya había una hoja, se reemplaza y no se apila otro paso:
     el gesto debe cerrar, no ir saltando entre hojas. */
  if(!yaHabia) apilar({tipo:'hoja'});
}
function cerrarHoja(){
  if(hojaAbierta) $(hojaAbierta).classList.remove('on');
  hojaAbierta = null;
  $('velo').classList.remove('on');
}
/* cerrar() es lo que usa la app; pasa por el historial para que el
   gesto no quede con un paso de más. */
function cerrar(){
  if(!hojaAbierta) return;
  const i = pila.map(x => x.tipo).lastIndexOf('hoja');
  if(i >= 0){ atras(); } else cerrarHoja();
}
$('velo').onclick = cerrar;

/* ==========================================================
   CABECERA Y MESES
   ========================================================== */
function pintarCabecera(){
  const h = new Date();
  const hr = h.getHours();
  const saludo = hr < 12 ? 'Buenos días' : hr < 19 ? 'Buenas tardes' : 'Buenas noches';
  $('saludo').childNodes[0].nodeValue = saludo;
  $('subSaludo').textContent = `${P.fechaLarga(P.hoy())} · ${P.nombreMes(P.mesHoy())}`;

  const n = P.sinVer().length;
  $('pendPunto').textContent = n > 9 ? '9+' : n;
  $('pendPunto').classList.toggle('oculto', n === 0);
}

function pintarMeses(){
  /* Siempre se ofrece el mes en curso, aunque todavía no tenga
     nada: es el que va a mirar al abrir la app. */
  const conDatos = P.mesesConDatos();
  const lista = [...new Set([P.mesHoy(), ...conDatos])].sort().reverse().slice(0, 14);
  if(lista.indexOf(mesSel) < 0) mesSel = lista[0];
  $('meses').innerHTML = lista.map(m =>
    `<button class="mes-chip${m === mesSel ? ' on' : ''}" data-m="${m}">${P.nombreMesCorto(m)}</button>`
  ).join('');
}
$('meses').onclick = e => {
  const b = e.target.closest('[data-m]');
  if(!b) return;
  mesSel = b.dataset.m; diaSel = null;
  pintarMeses(); pintarTodo(); vibrar(8);
};

/* ==========================================================
   VISTA: MES
   ========================================================== */
function pintarMes(){
  const c = P.comparar(mesSel);
  const r = c.hoy;

  /* La cifra grande es SOLO el dinero propio. Lo de la tarjeta va
     en su bloque: sumarlos en un número dice cuánto consumió pero
     no cuánto salió de su cuenta, que es lo que decide si le
     alcanza el mes. */
  const soloDebito = m => m.cuentaId !== P.D.tarjeta.cuentaId;
  const gastosDebito = P.movsDe(mesSel)
    .filter(m => P.GASTADO.indexOf(m.tipo) >= 0 && soloDebito(m));
  const totalDebito = gastosDebito.reduce((a, m) => a + m.monto, 0);

  $('mesRotulo').textContent = r.esMesActual ? 'Llevas gastado este mes' : 'Gastaste ese mes';
  $('mesTotal').textContent = P.fmt(totalDebito);

  const pie = [];
  if(c.pct !== null){
    const sube = c.dif > 0;
    const señal = sube ? '↑' : '↓';
    pie.push(`<span class="delta ${sube ? 'sube' : 'baja'}">${señal} ${Math.abs(c.pct).toFixed(0)}%</span>`);
    pie.push(`<span>${c.parcial ? 'que a estas alturas del mes pasado' : 'que el mes pasado'}</span>`);
  }else if(r.total > 0){
    pie.push('<span>no hay mes anterior con qué comparar</span>');
  }
  if(r.esMesActual) pie.push(`<span style="color:var(--texto-3)">· día ${r.transcurridos} de ${r.dias}</span>`);
  $('mesPie').innerHTML = pie.join('');

  pintarTramos(gastosDebito, r);
  pintarTarjetaEnMes();
  pintarPulso(r);
  pintarCats(r);
  pintarDatos(r, c);
  pintarComercios(r);
  pintarFijos();
}

/* ---------- La línea de pulso ----------
   Un trazo que recorre el mes: plano los días sin gasto, con
   una deflexión los días que sí. Es el nombre de la app hecho
   dibujo, y de un vistazo se ve el ritmo del mes: dónde
   estuvieron los picos y qué tan seguido gasta. */
function pintarPulso(r){
  const W = 320, H = 92, base = H - 16, techo = 10;
  const n = r.dias;
  const paso = W / n;
  const tope = Math.max(...r.porDia, 1);

  const x = i => i * paso;
  const centro = i => (i + 0.5) * paso;
  const alto = v => v <= 0 ? base : base - Math.max(4, (v / tope) * (base - techo));

  /* El trazo: va por la base y sube en punta los días con gasto. */
  let d = `M 0 ${base}`;
  for(let i = 0; i < n; i++){
    const v = r.porDia[i];
    if(v > 0.004){
      const cx = centro(i), y = alto(v), ala = Math.min(paso * .36, 5);
      d += ` L ${(cx - ala).toFixed(1)} ${base} L ${cx.toFixed(1)} ${y.toFixed(1)} L ${(cx + ala).toFixed(1)} ${base}`;
    }
  }
  d += ` L ${W} ${base}`;

  /* El relleno cierra el mismo contorno contra la base. */
  const relleno = d + ` L ${W} ${base} L 0 ${base} Z`;

  /* Marcas de los días de oficina, abajo del todo. */
  let oficina = '';
  for(let i = 0; i < n; i++){
    const f = `${mesSel}-${String(i + 1).padStart(2, '0')}`;
    if(P.esDiaOficina(f))
      oficina += `<rect class="oficina" x="${x(i).toFixed(1)}" y="${base + 3}" width="${(paso - 1).toFixed(1)}" height="5" rx="1"/>`;
  }

  /* Hoy, y el día tocado. */
  let marcas = '';
  if(r.esMesActual){
    const cx = centro(r.transcurridos - 1);
    marcas += `<line class="hoy-linea" x1="${cx.toFixed(1)}" y1="${techo - 6}" x2="${cx.toFixed(1)}" y2="${base + 9}"/>`;
  }
  const iSel = diaSel ? diaSel - 1 : -1;
  if(iSel >= 0 && iSel < n && r.porDia[iSel] > 0.004){
    marcas += `<circle class="punta" cx="${centro(iSel).toFixed(1)}" cy="${alto(r.porDia[iSel]).toFixed(1)}" r="3.2"/>`;
  }

  /* Zonas tocables, una por día, invisibles. */
  let toques = '';
  for(let i = 0; i < n; i++)
    toques += `<rect x="${x(i).toFixed(1)}" y="0" width="${paso.toFixed(1)}" height="${H}" fill="transparent" data-dia="${i + 1}"/>`;

  $('pulsoSvg').innerHTML = `
    <defs><linearGradient id="degPulso" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="var(--senal)"/><stop offset="100%" stop-color="var(--senal)" stop-opacity="0"/>
    </linearGradient></defs>
    ${oficina}
    <path class="relleno" d="${relleno}"/>
    <line class="base" x1="0" y1="${base}" x2="${W}" y2="${base}" vector-effect="non-scaling-stroke"/>
    <path class="trazo" d="${d}" vector-effect="non-scaling-stroke"/>
    ${marcas}
    ${toques}`;

  $('pulsoIni').textContent = '1';
  $('pulsoFin').textContent = String(n);
  pintarPulsoSel(r);
}

function pintarPulsoSel(r){
  const el = $('pulsoSel');
  const i = diaSel ? diaSel - 1 : (r.esMesActual ? r.transcurridos - 1 : r.porDia.indexOf(Math.max(...r.porDia)));
  if(i < 0 || i >= r.dias){ el.textContent = ''; return; }
  const f = `${mesSel}-${String(i + 1).padStart(2, '0')}`;
  const v = r.porDia[i], cuantos = r.movsDia[i];
  const partes = [`<b>${P.fechaLarga(f)}</b>`];
  if(v > 0.004){
    partes.push(`<span class="cif">${P.fmt(v)}</span>`);
    partes.push(`${cuantos} ${cuantos === 1 ? 'movimiento' : 'movimientos'}`);
  }else{
    partes.push('no gastaste nada');
  }
  const oficina = P.esDiaOficina(f);
  if(oficina) partes.push('día de oficina');
  /* El botón solo aparece con un día tocado: así marcar un miércoles
     que sí subió al trabajo es un toque y medio, no entrar a ajustes. */
  el.innerHTML = partes.join(' · ') + (diaSel
    ? `<button class="marcar-of${oficina ? ' on' : ''}" data-of="${f}">${
        oficina ? 'no fui a la oficina' : 'fui a la oficina'}</button>` : '');
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-of]');
  if(!b) return;
  const f = b.dataset.of;
  P.marcarOficina(f, !P.esDiaOficina(f));
  P.guardarYa(); pintarTodo(); vibrar(10);
  decir(P.esDiaOficina(f) ? 'Marcado como día de oficina' : 'Ya no cuenta como oficina');
});

$('pulsoSvg').addEventListener('click', e => {
  const t = e.target.closest('[data-dia]');
  if(!t) return;
  const d = Number(t.dataset.dia);
  diaSel = (diaSel === d) ? null : d;
  pintarPulso(P.resumenMes(mesSel));
  vibrar(6);
});

/* ---------- Categorías ---------- */
let verTodasCats = false;
function pintarCats(r){
  const filas = Object.entries(r.porCat)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => ({k, v, c: P.CATS[k] || P.CATS.otros}));
  if(!filas.length){
    $('catsLista').innerHTML = `<div class="vacio"><b>Nada todavía</b>Cuando el banco avise un cobro, aparecerá aquí clasificado solo.</div>`;
    $('verTodasCats').style.display = 'none';
    return;
  }
  const tope = filas[0].v;
  const ver = verTodasCats ? filas : filas.slice(0, 6);
  $('verTodasCats').style.display = filas.length > 6 ? '' : 'none';
  $('verTodasCats').textContent = verTodasCats ? 'ver menos' : `ver las ${filas.length}`;
  $('catsLista').innerHTML = ver.map(f => {
    const pct = r.total > 0 ? (f.v / r.total) * 100 : 0;
    const cuantos = P.movsDe(mesSel).filter(m => P.GASTADO.indexOf(m.tipo) >= 0 && m.cat === f.k).length;
    return `<button class="cat-fila" data-cat="${f.k}">
      <span class="cat-ico" style="background:${tenue(f.c.c)};color:${f.c.c}">${f.c.g}</span>
      <span class="cat-cuerpo">
        <span class="n"><b>${f.c.n}</b><em>${cuantos} ${cuantos === 1 ? 'vez' : 'veces'}</em></span>
        <span class="cat-barra"><i style="width:${(f.v / tope * 100).toFixed(1)}%;background:${f.c.c}"></i></span>
      </span>
      <span class="cat-monto cif">${P.fmt(f.v)}<em>${pct.toFixed(0)}%</em></span>
    </button>`;
  }).join('');
}
$('verTodasCats').onclick = () => { verTodasCats = !verTodasCats; pintarCats(P.resumenMes(mesSel)); };
$('catsLista').onclick = e => {
  const b = e.target.closest('[data-cat]');
  if(!b) return;
  irA('movs');
  $('buscar').value = P.CATS[b.dataset.cat].n;
  pintarMovs();
};

/* ---------- El mes en números ---------- */
function pintarDatos(r, c){
  const d = [];
  d.push(['Promedio por día', P.fmt(r.promedio), `${r.transcurridos} ${r.transcurridos === 1 ? 'día' : 'días'}`]);
  if(r.esMesActual) d.push(['Va camino a', P.fmt(r.proyeccion), 'si sigues a este ritmo']);
  else d.push(['Movimientos', String(r.cuantos), 'en el mes']);
  d.push(['Días que gastaste', `${r.diasConGasto} de ${r.transcurridos}`,
          r.diasConGasto ? `${(r.diasConGasto / Math.max(r.transcurridos,1) * 100).toFixed(0)}% de los días` : '']);
  d.push(['Día más caro',
          r.picoDia ? P.fechaLarga(`${mesSel}-${String(r.picoDia).padStart(2,'0')}`).split(' ').slice(0,2).join(' ') : '—',
          r.picoDia ? P.fmt(r.picoMonto) : 'sin gastos']);
  d.push(['De oficina', P.fmt(r.trabajo),
          r.total > 0 ? `${(r.trabajo / r.total * 100).toFixed(0)}% del mes` : '']);
  d.push(['De descanso', P.fmt(r.personal),
          r.total > 0 ? `${(r.personal / r.total * 100).toFixed(0)}% del mes` : '']);
  if(r.totalIngresos > 0)
    d.push(['Entró', P.fmt(r.totalIngresos), `${r.cuantosIngresos} ${r.cuantosIngresos === 1 ? 'entrada' : 'entradas'}`]);
  if(r.totalIngresos > 0)
    d.push([r.queda >= 0 ? 'Te sobró' : 'Te faltó', P.fmt(Math.abs(r.queda)),
            'entró menos lo que salió']);
  if(r.totalEnvios > 0) d.push(['Enviado', P.fmt(r.totalEnvios), 'transferencias a otros']);
  if(r.totalPagos > 0) d.push(['Pagos a la tarjeta', P.fmt(r.totalPagos), 'no cuentan como gasto']);
  $('mesDatos').innerHTML = d.map(([k, v, s]) =>
    `<div class="dato"><div class="k">${k}</div><div class="v cif">${v}</div><div class="s">${s || ''}</div></div>`
  ).join('');
}

/* ---------- Comercios ---------- */
function pintarComercios(r){
  const filas = Object.values(r.porComercio).sort((a, b) => b.total - a.total).slice(0, 6);
  if(!filas.length){ $('comerciosLista').innerHTML = ''; return; }
  const tope = filas[0].total;
  $('comerciosLista').innerHTML = filas.map(f => `
    <div class="cat-fila">
      <span class="cat-ico" style="background:var(--sup-2);color:var(--texto-2)">${esc(f.nombre.charAt(0))}</span>
      <span class="cat-cuerpo">
        <span class="n"><b>${esc(f.nombre)}</b><em>${f.veces} ${f.veces === 1 ? 'vez' : 'veces'}</em></span>
        <span class="cat-barra"><i style="width:${(f.total / tope * 100).toFixed(1)}%;background:var(--texto-3)"></i></span>
      </span>
      <span class="cat-monto cif">${P.fmt(f.total)}</span>
    </div>`).join('');
}

/* ---------- Recordatorios en el mes ---------- */
function pintarFijos(){
  const f = P.fijosPendientes().filter(x => x.faltan >= -3 && x.faltan <= 12 && !x.visto);
  if(!f.length){ $('fijosBloque').innerHTML = ''; return; }
  $('fijosBloque').innerHTML = `<div class="titulo"><h2>Te toca pagar</h2><button class="acc" id="verFijos">gestionar</button></div>` +
    f.map(x => `<div class="cat-fila">
      <span class="cat-ico" style="background:${tenue('var(--senal)')};color:var(--senal)">📌</span>
      <span class="cat-cuerpo"><span class="n"><b>${esc(x.nombre)}</b><em>${
        x.faltan < 0 ? 'se pasó por ' + (-x.faltan) + ' días' :
        x.faltan === 0 ? 'hoy' : 'en ' + x.faltan + ' días'}</em></span></span>
      <span class="cat-monto cif">${x.monto ? P.fmt(x.monto) : ''}</span>
    </div>`).join('');
  const b = $('verFijos'); if(b) b.onclick = abrirFijos;
}

/* ==========================================================
   VISTA: MOVIMIENTOS
   ========================================================== */
function pintarFiltroCuenta(){
  /* Solo las cuentas que de verdad tienen movimientos. G&T y
     HINDUSTRIAL venían de fábrica y nunca han tenido ninguno:
     ocupaban media pantalla de filtros y hacían parecer que la app
     lleva cuatro tarjetas cuando lo que lleva es una cuenta y una
     tarjeta de crédito. Si algún día entra un cobro de ellas,
     aparecen solas. */
  const usadas = P.D.cuentas.filter(c =>
    c.id === filtroCuenta || P.D.movs.some(m => m.cuentaId === c.id));
  const lista = usadas.length ? usadas : P.D.cuentas.slice(0, 1);
  $('filtroCuenta').classList.toggle('oculto', lista.length < 2);
  $('filtroCuenta').innerHTML = `<button class="opcion${filtroCuenta === '' ? ' on' : ''}" data-c="">Todas</button>` +
    lista.map(c => `<button class="opcion${filtroCuenta === c.id ? ' on' : ''}" data-c="${c.id}">${esc(c.nombre)}</button>`).join('');
}
$('filtroCuenta').onclick = e => {
  const b = e.target.closest('[data-c]'); if(!b) return;
  filtroCuenta = b.dataset.c; rangoMovs = null;
  pintarFiltroCuenta(); pintarMovs(); vibrar(6);
};
$('filtroTipo').onclick = e => {
  const b = e.target.closest('[data-f]'); if(!b) return;
  filtroTipo = b.dataset.f; rangoMovs = null;
  [...$('filtroTipo').children].forEach(x => x.classList.toggle('on', x === b));
  pintarMovs(); vibrar(6);
};
$('buscar').oninput = () => { rangoMovs = null; pintarMovs(); };

/* Cuando llega desde un tramo (hoy / esta semana), la lista se
   acota a esas fechas. Se limpia en cuanto toca otro filtro, para
   que no quede un recorte invisible que haga creer que faltan
   movimientos. */
let rangoMovs = null;

function movsFiltrados(){
  const q = $('buscar').value.trim().toLowerCase();
  return P.movsDe(mesSel).filter(m => {
    if(rangoMovs && (m.fecha < rangoMovs.desde || m.fecha > rangoMovs.hasta)) return false;
    if(filtroTipo === 'gasto' && P.GASTADO.indexOf(m.tipo) < 0) return false;
    if(filtroTipo === 'ingreso' && m.tipo !== 'ingreso') return false;
    if(filtroTipo === 'pago' && m.tipo !== 'pago' && m.tipo !== 'traslado') return false;
    if(filtroTipo === 'trabajo' && m.ctx !== 'trabajo') return false;
    if(filtroCuenta && m.cuentaId !== filtroCuenta) return false;
    if(q){
      const cat = (P.CATS[m.cat] || {}).n || '';
      if(!(m.comercio + ' ' + cat + ' ' + m.nota).toLowerCase().includes(q)) return false;
    }
    return true;
  }).sort((a, b) => a.fecha < b.fecha ? 1 : a.fecha > b.fecha ? -1 : 0);
}

function pintarMovs(){
  /* Si la lista viene recortada a unas fechas, decirlo y dejar
     quitarlo: un recorte invisible hace creer que se perdieron
     movimientos, que es la peor cara que puede poner una app de
     dinero. */
  const av = $('avisoRango');
  if(av){
    av.classList.toggle('oculto', !rangoMovs);
    if(rangoMovs){
      av.innerHTML = `Viendo <b>${esc(String(rangoMovs.nombre).toLowerCase())}</b>` +
        `<button class="acc" id="quitarRango">ver todo el mes</button>`;
      $('quitarRango').onclick = () => { rangoMovs = null; pintarMovs(); vibrar(6); };
    }
  }
  const arr = movsFiltrados();
  const total = arr.filter(m => P.GASTADO.indexOf(m.tipo) >= 0).reduce((a, m) => a + m.monto, 0);
  $('movsTitulo').textContent = `${arr.length} ${arr.length === 1 ? 'movimiento' : 'movimientos'}`;
  $('movsCuenta').textContent = total > 0 ? P.fmt(total) : '';

  if(!arr.length){
    $('movsLista').innerHTML = `<div class="vacio"><b>Nada que mostrar</b>${
      P.movsDe(mesSel).length ? 'Prueba quitando algún filtro.' : 'Este mes todavía no tiene movimientos.'}</div>`;
    return;
  }

  /* Agrupados por día, como un libro de cuentas: la fecha
     encabeza el bloque y deja de repetirse en cada renglón. */
  const dias = [];
  arr.forEach(m => {
    const g = dias[dias.length - 1];
    if(g && g.f === m.fecha) g.movs.push(m); else dias.push({f: m.fecha, movs: [m]});
  });

  $('movsLista').innerHTML = dias.map(g => {
    const suma = g.movs.filter(m => P.GASTADO.indexOf(m.tipo) >= 0).reduce((a, m) => a + m.monto, 0);
    const oficina = P.esDiaOficina(g.f);
    return `<div class="dia-sep${oficina ? ' trabajo' : ''}">
        <span class="d">${P.fechaLarga(g.f)}</span>
        <span class="t cif">${suma > 0 ? P.fmt(suma) : ''}</span>
      </div>` + g.movs.map(fila).join('');
  }).join('');
}

function fila(m){
  const c = P.CATS[m.cat] || P.CATS.otros;
  const entra = m.tipo === 'ingreso';
  const col = entra ? 'var(--pago)' : c.c;
  const cuenta = P.D.cuentas.find(x => x.id === m.cuentaId);
  const sub = [c.n, cuenta ? cuenta.nombre : null, m.ctx === 'trabajo' ? 'oficina' : null]
    .filter(Boolean).join(' · ');
  return `<button class="mov" data-mov="${m.id}">
    <span class="cara" style="background:${tenue(col)};color:${col}">${c.g}</span>
    <span class="cuerpo"><b>${esc(m.comercio)}</b><span>${esc(sub)}</span></span>
    <span class="val cif"${entra ? ' style="color:var(--pago)"' : ''}>${entra ? '+' : '−'}${P.fmt(m.monto)}</span>
  </button>`;
}
$('movsLista').onclick = e => {
  const b = e.target.closest('[data-mov]');
  if(b) abrirMov(b.dataset.mov);
};

/* ==========================================================
   VISTA: TARJETA
   ========================================================== */
function pintarTarjeta(){
  const t = P.estadoTarjeta();
  /* Sin punto de partida, el saldo no se puede saber. Q0.00 ahí
     arriba es una afirmación falsa con cara de dato: mejor un
     guion y decir qué falta. */
  $('tcDeuda').textContent = t.anclada ? P.fmt(t.estimado) : '—';

  const pie = [];
  if(!t.anclada){
    $('tcPie').innerHTML = '<span class="delta sube">falta un dato</span>' +
      '<span>dile cuánto debes hoy y desde ahí lo calcula solo</span>';
  }else{
  if(t.alCorriente){
    pie.push(`<span class="delta baja">al día</span>`);
    pie.push(`<span>nada que pagar${t.proxCorte ? ' · corta el ' + P.fechaLarga(t.proxCorte) : ''}</span>`);
  }else{
    const d = t.diasParaPago;
    pie.push(`<span class="delta ${d !== null && d <= 5 ? 'sube' : ''}">${
      d === null ? 'sin fecha' :
      d < 0 ? 'se pasó por ' + (-d) + ' días' :
      d === 0 ? 'se paga hoy' :
      d === 1 ? 'se paga mañana' : 'faltan ' + d + ' días'}</span>`);
    pie.push(`<span>paga ${P.fmt(t.aPagar)}</span>`);
  }
  }
  if(t.anclada) $('tcPie').innerHTML = pie.join('');

  const d = [];
  if(t.limite > 0)
    d.push(['Disponible', P.fmt(t.disponible), `${((1 - t.usado) * 100).toFixed(0)}% de ${P.fmt0(t.limite)}`]);
  d.push(['Debes hoy', P.fmt(t.estimado),
          t.anclada ? 'desde lo que debías el ' + P.fechaLarga(t.ancla.fecha)
                    : 'solo con lo que has cargado']);
  d.push(['Saldo al corte', P.fmt(t.saldoCorte), t.fechaCorte ? P.fechaLarga(t.fechaCorte) : 'sin corte']);
  d.push(...[
    ['A pagar', P.fmt(t.aPagar), t.alCorriente ? 'estás al día'
      : (t.fechaPago ? (t.pagoEstimado ? 'hacia el ' + P.fechaLarga(t.fechaPago) + ' (estimado)'
                                       : 'antes del ' + P.fechaLarga(t.fechaPago)) : '')],
  ]);
  /* Lo comprado después del corte todavía no se le cobra: es la
     diferencia que más confunde entre la tarjeta y el débito. */
  if(t.flotante > 0.004)
    d.push(['Aún sin cobrar', P.fmt(t.flotante), 'comprado tras el corte: va en la factura siguiente']);
  /* Cero no es lo mismo que "no sé": si no hay estado cargado de
     este mes, decirlo en vez de pintar Q0.00 como si fuera un hecho. */
  const mes = P.movsDe(mesSel).filter(m => m.cuentaId === P.D.tarjeta.cuentaId && m.tipo === 'gasto');
  const hayDelMes = P.movsTarjeta().some(m => m.fecha.slice(0,7) === mesSel);
  d.push(['Gastado este mes', hayDelMes ? P.fmt(mes.reduce((a, m) => a + m.monto, 0)) : '—',
          hayDelMes ? `${mes.length} ${mes.length === 1 ? 'compra' : 'compras'} con la tarjeta`
                    : `no has cargado el estado de ${P.nombreMesCorto(mesSel)}`]);
  if(t.comprometido > 0)
    d.push(['Falta en cuotas', P.fmt(t.comprometido), 'se irá cobrando mes a mes']);
  if(t.puntos > 0) d.push(['Puntos Promerica', t.puntos.toLocaleString('es-GT'), 'acumulados']);
  if(t.dispCuotas > 0) d.push(['Línea de cuotas', P.fmt(t.dispCuotas), 'aparte del límite']);
  $('tcDatos').innerHTML = d.map(([k, v, s]) =>
    `<div class="dato"><div class="k">${k}</div><div class="v cif">${v}</div><div class="s">${s}</div></div>`).join('');

  /* El saldo se calcula de los renglones del estado; el ancla solo
     dice desde qué número empezar a contar. */
  $('tcSello').textContent = t.anclada
    ? 'Calculado desde lo que debías el ' + P.fechaLarga(t.ancla.fecha)
    : 'Falta decirle cuánto debes: toca "del banco"';

  if(!t.cuotas.length){
    $('tcCuotas').innerHTML = `<div class="vacio">Sin cuotas activas.</div>`;
  }else{
    $('tcCuotas').innerHTML = t.cuotas.map(q => {
      const pct = q.total > 0 ? (q.pagadas / q.total) * 100 : 0;
      return `<div class="cat-fila">
        <span class="cat-ico" style="background:${tenue('var(--senal)')};color:var(--senal)">📆</span>
        <span class="cat-cuerpo">
          <span class="n"><b>${esc(q.nombre)}</b><em>${q.pagadas} de ${q.total} · ${P.fmt(q.monto)} al mes</em></span>
          <span class="cat-barra"><i style="width:${pct.toFixed(1)}%;background:var(--senal)"></i></span>
        </span>
        <span class="cat-monto cif">${P.fmt(q.restante)}<em>${q.listo ? 'pagada' : 'faltan ' + q.faltan}</em></span>
      </div>`;
    }).join('');
  }

  $('tcMovs').innerHTML = t.movs.length
    ? t.movs.slice().reverse().map(fila).join('')
    : `<div class="vacio">Nada capturado desde que actualizaste los datos del banco.</div>`;
}
$('tcMovs').onclick = e => {
  const b = e.target.closest('[data-mov]'); if(b) abrirMov(b.dataset.mov);
};

/* ==========================================================
   VISTA: ESTADÍSTICAS
   ========================================================== */
function barrasHoriz(filas, color){
  if(!filas.length) return `<div class="vacio">Todavía no hay suficiente para comparar.</div>`;
  const tope = Math.max(...filas.map(f => f.v), 1);
  return `<div class="cats">` + filas.map(f => `
    <div class="cat-fila">
      <span class="cat-ico" style="background:${tenue(f.color || color)};color:${f.color || color}">${f.g || ''}</span>
      <span class="cat-cuerpo">
        <span class="n"><b>${esc(f.n)}</b>${f.sub ? `<em>${esc(f.sub)}</em>` : ''}</span>
        <span class="cat-barra"><i style="width:${(f.v / tope * 100).toFixed(1)}%;background:${f.color || color}"></i></span>
      </span>
      <span class="cat-monto cif">${P.fmt(f.v)}</span>
    </div>`).join('') + `</div>`;
}

function pintarStats(){
  const meses = P.mesesConDatos().slice(0, 6);

  /* Mes contra mes */
  $('statMeses').innerHTML = barrasHoriz(meses.map(m => {
    const r = P.resumenMes(m);
    return {n: P.nombreMes(m), v: r.total, g: '',
            sub: `${r.cuantos} movimientos · ${P.fmt(r.promedio)} al día`,
            color: m === mesSel ? 'var(--senal)' : 'var(--texto-3)'};
  }), 'var(--texto-3)');

  /* Oficina vs descanso, en todos los meses que hay */
  const todos = P.D.movs.filter(m => m.tipo === 'gasto');
  const trab = todos.filter(m => m.ctx === 'trabajo').reduce((a, m) => a + m.monto, 0);
  const pers = todos.filter(m => m.ctx === 'personal').reduce((a, m) => a + m.monto, 0);
  const nTrab = new Set(todos.filter(m => m.ctx === 'trabajo').map(m => m.fecha)).size;
  const nPers = new Set(todos.filter(m => m.ctx === 'personal').map(m => m.fecha)).size;
  $('statCtx').innerHTML = barrasHoriz([
    {n:'Días de oficina', v:trab, g:'', color:'var(--trabajo)',
     sub: nTrab ? `${nTrab} días · ${P.fmt(trab / nTrab)} por día` : ''},
    {n:'Días de descanso', v:pers, g:'', color:'var(--pago)',
     sub: nPers ? `${nPers} días · ${P.fmt(pers / nPers)} por día` : ''},
  ]);

  /* Qué día de la semana gasta más */
  const porDia = [0,0,0,0,0,0,0], diasVistos = [new Set(),new Set(),new Set(),new Set(),new Set(),new Set(),new Set()];
  todos.forEach(m => { const d = P.diaSemana(m.fecha); porDia[d] += m.monto; diasVistos[d].add(m.fecha); });
  const nombres = ['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
  const semana = porDia.map((v, i) => ({
    n: nombres[i], v, g: '',
    color: P.D.cfg.diasOficina.indexOf(i) >= 0 ? 'var(--trabajo)' : 'var(--texto-3)',
    sub: diasVistos[i].size ? `${P.fmt(v / diasVistos[i].size)} por día` : 'sin gastos',
  })).sort((a, b) => b.v - a.v);
  $('statSemana').innerHTML = barrasHoriz(semana);

  /* Categorías en todo el historial */
  const cats = {};
  todos.forEach(m => { cats[m.cat] = (cats[m.cat] || 0) + m.monto; });
  $('statCats').innerHTML = barrasHoriz(
    Object.entries(cats).sort((a, b) => b[1] - a[1]).map(([k, v]) => {
      const c = P.CATS[k] || P.CATS.otros;
      const veces = todos.filter(m => m.cat === k).length;
      return {n: c.n, v, g: c.g, color: c.c, sub: `${veces} ${veces === 1 ? 'vez' : 'veces'}`};
    }));

  /* Promedios */
  const total = todos.reduce((a, m) => a + m.monto, 0);
  const nMeses = Math.max(meses.length, 1);
  const fechas = new Set(todos.map(m => m.fecha));
  const dat = [
    ['Gastado en total', P.fmt(total), `${meses.length} ${meses.length === 1 ? 'mes' : 'meses'}`],
    ['Por mes', P.fmt(total / nMeses), 'promedio'],
    ['Por movimiento', todos.length ? P.fmt(total / todos.length) : P.fmt(0), `${todos.length} movimientos`],
    ['Días con gasto', String(fechas.size), fechas.size ? P.fmt(total / fechas.size) + ' por día' : ''],
  ];
  $('statDatos').innerHTML = dat.map(([k, v, s]) =>
    `<div class="dato"><div class="k">${k}</div><div class="v cif">${v}</div><div class="s">${s}</div></div>`).join('');
}

/* ==========================================================
   HOJA: MOVIMIENTO
   ========================================================== */
function abrirMov(mid){
  editando = mid || null;
  const m = mid ? P.D.movs.find(x => x.id === mid) : null;
  borrador = m
    ? {...m}
    : {monto:'', comercio:'', fecha:P.hoy(), cuentaId:P.D.cuentas[0].id, tipo:'gasto', cat:null, nota:'', cuotas:0};

  $('hMovTitulo').textContent = m ? 'Editar movimiento' : 'Nuevo movimiento';
  $('hMovSub').textContent = m
    ? (m.origen === 'aviso' ? 'Lo capturó el aviso del banco' :
       m.origen === 'caudal' ? 'Viene de tu historial de Caudal' : 'Lo escribiste tú')
    : 'Normalmente no hace falta: el banco los avisa solo.';
  $('mMonto').value = m ? m.monto.toFixed(2) : '';
  $('mComercio').value = m ? m.comercio : '';
  $('mFecha').value = borrador.fecha;
  $('mBorrarFila').style.display = m ? '' : 'none';

  pintarOpcionesMov();
  abrir('hMov');
  if(!m) setTimeout(() => $('mMonto').focus(), 320);
}

function pintarOpcionesMov(){
  $('mCuentas').innerHTML = P.D.cuentas.map(c =>
    `<button class="opcion${borrador.cuentaId === c.id ? ' on' : ''}" data-cu="${c.id}">${esc(c.nombre)}</button>`).join('');
  [...$('mTipo').children].forEach(b => b.classList.toggle('on', b.dataset.t === borrador.tipo));

  const esPago = borrador.tipo === 'pago';
  $('mCatCampo').style.display = esPago ? 'none' : '';
  pintarCuotasCampo();
  if(!esPago){
    const auto = P.categorizar($('mComercio').value || borrador.comercio || '', borrador.fecha);
    const elegida = borrador.cat || auto.cat;
    $('mCatAuto').textContent = borrador.cat ? '· la cambiaste tú' : '· la puso Pulso sola';
    $('mCats').innerHTML = Object.entries(P.CATS).map(([k, c]) =>
      `<button class="opcion${elegida === k ? ' on' : ''}" data-ca="${k}">${c.g} ${c.n}</button>`).join('');
  }
}
/* Las cuotas solo tienen sentido en la tarjeta: una compra a plazos
   no se gasta de golpe. Se puede decir al crearla, no solo después. */
function pintarCuotasCampo(){
  const caja = $('mCuotasCampo');
  const m = editando ? P.D.movs.find(x => x.id === editando) : null;
  const esTC = P.D.cuentas.some(c => c.id === borrador.cuentaId && c.tipo === 'tarjeta');
  if(!esTC || borrador.tipo === 'pago'){ caja.style.display = 'none'; caja.innerHTML = ''; return; }
  caja.style.display = '';

  if(m && m.cuotaDe){
    const plan = (P.D.tarjeta.cuotas || []).find(q => q.id === m.cuotaDe) || {};
    caja.innerHTML = `<label>A cuotas</label>
      <div style="font-size:12.5px;color:var(--texto-2);line-height:1.5">
        Cuota ${m.cuotaNum || 1} de ${plan.total || '?'} de ${esc(plan.nombre || '')}.
        El total fue ${P.fmt(plan.totalPlan || 0)} y te cobran ${P.fmt(plan.monto || 0)} al mes.
      </div>
      <button class="boton fantasma" id="mNoCuotas" style="margin-top:10px">No es a cuotas</button>`;
    $('mNoCuotas').onclick = () => {
      P.deshacerCuotas(m.id); P.guardarYa(); cerrar(); pintarTodo();
      decir('Vuelve a contar como compra de una vez'); vibrar(10);
    };
    return;
  }

  const n = borrador.cuotas || 0;
  const monto = parseFloat(String($('mMonto').value).replace(/[^\d.,-]/g,'').replace(',','.')) || 0;
  caja.innerHTML = `<label>¿A cuotas?${n > 1 ? ` <span style="color:var(--senal);font-weight:600">${
      n} de ${monto > 0 ? P.fmt(Math.round(monto / n * 100) / 100) : '…'}</span>` : ''}</label>
    <div style="font-size:12px;color:var(--texto-3);margin-bottom:9px;line-height:1.45">
      ${monto > 0
        ? `Si va a VisaCuotas, el banco no cobra los ${P.fmt(monto)} de golpe. Pulso contará solo la cuota del mes.`
        : 'Si va a VisaCuotas, Pulso contará solo la cuota del mes, no la compra entera.'}
    </div>
    <div class="opciones" id="mCuantasCuotas">
      <button class="opcion${n ? '' : ' on'}" data-qn="0">De una vez</button>
      ${[3,6,10,12,18,24].map(x => `<button class="opcion${n === x ? ' on' : ''}" data-qn="${x}">${x}</button>`).join('')}
    </div>`;
  $('mCuantasCuotas').onclick = e => {
    const b = e.target.closest('[data-qn]'); if(!b) return;
    borrador.cuotas = Number(b.dataset.qn);
    if(editando && borrador.cuotas > 1){
      const plan = P.convertirACuotas(editando, borrador.cuotas);
      if(plan){ P.guardarYa(); cerrar(); pintarTodo();
        decir(`${borrador.cuotas} cuotas de ${P.fmt(plan.monto)}. Este mes cuenta solo la primera.`, 4500);
        vibrar(12); return; }
    }
    pintarCuotasCampo(); vibrar(6);
  };
}

$('mCuentas').onclick = e => { const b = e.target.closest('[data-cu]'); if(!b) return;
  borrador.cuentaId = b.dataset.cu; pintarOpcionesMov(); vibrar(6); };
$('mTipo').onclick = e => { const b = e.target.closest('[data-t]'); if(!b) return;
  borrador.tipo = b.dataset.t; pintarOpcionesMov(); vibrar(6); };
$('mCats').onclick = e => { const b = e.target.closest('[data-ca]'); if(!b) return;
  borrador.cat = b.dataset.ca; pintarOpcionesMov(); vibrar(6); };
$('mComercio').oninput = () => { if(!borrador.cat) pintarOpcionesMov(); };
$('mMonto').oninput = () => { if(borrador.cuotas > 1 || $('mCuotasCampo').style.display !== 'none') pintarCuotasCampo(); };
$('mFecha').onchange = () => { borrador.fecha = $('mFecha').value || P.hoy(); pintarOpcionesMov(); };

$('mGuardar').onclick = () => {
  const monto = parseFloat(String($('mMonto').value).replace(/[^\d.,-]/g, '').replace(',', '.'));
  if(!(monto > 0)){ decir('Falta el monto'); $('mMonto').focus(); return; }
  const comercio = $('mComercio').value.trim();
  if(!comercio){ decir('Falta decir dónde fue'); $('mComercio').focus(); return; }

  const datos = {monto, comercio, fecha: $('mFecha').value || P.hoy(),
                 cuentaId: borrador.cuentaId, tipo: borrador.tipo, cat: borrador.cat};

  if(editando){
    /* Si cambió la categoría a mano, Pulso lo aprende para ese
       comercio y lo aplica a los anteriores: corregir una vez
       arregla el pasado y el futuro. */
    const antes = P.D.movs.find(x => x.id === editando);
    const cambioCat = borrador.cat && antes && antes.cat !== borrador.cat && borrador.tipo === 'gasto';
    P.editarMov(editando, datos);
    if(cambioCat){
      const n = P.aprenderRegla(comercio, borrador.cat);
      decir(n > 1 ? `Listo. Corregí ${n} movimientos de ${P.limpiarComercio(comercio)}` : 'Listo, y lo recordaré');
    }else decir('Actualizado');
  }else{
    const r = P.agregarMov(datos);
    if(!r){ decir('Ese movimiento ya estaba'); return; }
    if(borrador.cuotas > 1){
      const plan = P.convertirACuotas(r.id, borrador.cuotas);
      decir(plan
        ? `${borrador.cuotas} cuotas de ${P.fmt(plan.monto)}. Este mes cuenta solo la primera.`
        : 'Guardado', plan ? 4500 : 2600);
    }else decir('Guardado');
  }
  P.guardarYa();
  cerrar(); pintarTodo(); vibrar(10);
};

$('mBorrar').onclick = () => {
  if(!editando) return;
  P.borrarMov(editando); P.guardarYa();
  cerrar(); pintarTodo(); decir('Borrado'); vibrar(14);
};

/* ==========================================================
   HOJA: COBROS POR CONFIRMAR
   Nunca entran solos. Un monto mal leído —70.50 donde iban
   7.05— ensucia el registro, y eso es peor que no capturarlo.
   ========================================================== */
function abrirPend(){
  const nuevos = P.sinVer().sort((a,b) => a.fecha < b.fecha ? 1 : -1);
  const sinPermiso = (accesoLector === false) ? `<div style="padding:13px;border-radius:var(--r-m);background:${tenue('var(--gasto)',16)};border:1px solid ${tenue('var(--gasto)',34)};font-size:12.5px;line-height:1.5;margin-bottom:16px">
      <b style="color:var(--gasto)">Pulso no puede leer tus notificaciones.</b><br>
      Sin ese permiso no va a capturar ningún cobro. Está en Ajustes del teléfono → Notificaciones → Acceso a notificaciones → Pulso.
      <button class="boton fantasma" id="pedirAcceso" style="margin-top:11px">Abrir ajustes del teléfono</button>
    </div>` : '';

  $('hPendTitulo').textContent = nuevos.length
    ? (nuevos.length === 1 ? 'Entró 1 cobro' : `Entraron ${nuevos.length} cobros`)
    : 'Nada nuevo';
  $('hPendSub').textContent = nuevos.length
    ? 'Ya están guardados. Toca uno si hay que corregirlo.'
    : 'Los cobros que avise el banco entran solos y aparecen aquí.';

  $('pendLista').innerHTML = sinPermiso + (nuevos.length
    ? nuevos.map(fila).join('') +
      `<button class="boton fantasma" id="pendVistos" style="margin-top:16px">Listo, ya los vi</button>`
    : `<div class="vacio"><b>Al día</b>No hay cobros nuevos desde la última vez.</div>`);

  const pa = $('pedirAcceso');
  if(pa) pa.onclick = () => {
    const N = nativo();
    if(N && N.abrirAjustesAcceso){ try{ N.abrirAjustesAcceso(); decir('Actívalo ahí y vuelve'); }catch(e){} }
    else decir('Ábrelo desde los ajustes del teléfono');
  };
  const pv = $('pendVistos');
  if(pv) pv.onclick = () => { P.marcarVistos(); P.guardarYa(); cerrar(); pintarTodo(); vibrar(8); };
  abrir('hPend');
}
$('pendLista').onclick = e => {
  const b = e.target.closest('[data-mov]');
  if(b) abrirMov(b.dataset.mov);
};
$('btnPend').onclick = abrirPend;

/* ==========================================================
   HOJA: TARJETA — corte y cuotas
   ========================================================== */
function abrirCorte(){
  const t = P.D.tarjeta, b = t.banco || {}, a = t.ancla || {};
  const v = (id, x) => { const e = $(id); if(e) e.value = (x === undefined || x === null || x === '') ? '' : x; };
  v('cSaldo', a.saldo ? Number(a.saldo).toFixed(2) : '');
  v('cFecha', a.fecha || P.hoy());
  v('cLimite', t.limite ? Number(t.limite).toFixed(2) : '');
  v('cDiaCorte', t.diaCorte || 10);
  v('cPago', b.fechaPago || '');
  v('cPuntos', b.puntos || '');
  v('cDispCuotas', b.dispCuotas ? Number(b.dispCuotas).toFixed(2) : '');
  abrir('hCorte');
}
$('btnCorte').onclick = abrirCorte;

$('cGuardar').onclick = () => {
  const n = id => { const e = $(id); return e ? (parseFloat(String(e.value).replace(/[^\d.,-]/g,'').replace(',','.')) || 0) : 0; };
  const v = id => { const e = $(id); return e ? e.value : ''; };
  const t = P.D.tarjeta;
  /* El ancla: cuánto debía y cuándo. A partir de ahí el saldo de
     cualquier día sale de los movimientos del estado, así que al
     volver a copiar el número todo se reajusta y un cobro que no se
     capturó deja de arrastrarse para siempre. */
  t.ancla = {fecha: v('cFecha') || P.hoy(), saldo: n('cSaldo')};
  t.limite = n('cLimite');
  const dc = Math.round(n('cDiaCorte'));
  if(dc >= 1 && dc <= 28) t.diaCorte = dc;
  t.banco = {fechaPago: v('cPago'), puntos: n('cPuntos'), dispCuotas: n('cDispCuotas')};
  P.guardarYa(); cerrar(); pintarTodo();
  decir('Listo: el saldo se calcula desde ahí'); vibrar(10);
};

$('btnCuotas').onclick = abrirCuotas;
function abrirCuotas(){
  const q = P.D.tarjeta.cuotas || [];
  $('cuotasLista').innerHTML = q.length ? q.map((x, i) => `
    <div style="padding:12px 0;border-bottom:1px solid var(--linea)">
      <div style="display:flex;align-items:center;gap:10px">
        <div style="flex:1;min-width:0">
          <b style="font-size:14px">${esc(x.nombre)}</b>
          <div style="font-size:11.5px;color:var(--texto-3)">${P.fmt(x.monto)} × ${x.total} cuotas</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <button class="opcion" data-qm="${i}" style="padding:6px 12px">−</button>
          <b class="cif" style="min-width:42px;text-align:center">${x.pagadas}/${x.total}</b>
          <button class="opcion" data-qp="${i}" style="padding:6px 12px">+</button>
        </div>
        <button class="opcion" data-qx="${i}" style="padding:6px 11px;color:var(--gasto)">✕</button>
      </div>
    </div>`).join('') : `<div class="vacio">Sin cuotas.</div>`;
  abrir('hCuotas');
}
$('cuotasLista').onclick = e => {
  const q = P.D.tarjeta.cuotas;
  const p = e.target.closest('[data-qp]'), m = e.target.closest('[data-qm]'), x = e.target.closest('[data-qx]');
  if(p){ const i = +p.dataset.qp; q[i].pagadas = Math.min(q[i].total, q[i].pagadas + 1); }
  else if(m){ const i = +m.dataset.qm; q[i].pagadas = Math.max(0, q[i].pagadas - 1); }
  else if(x){ q.splice(+x.dataset.qx, 1); }
  else return;
  P.guardarYa(); abrirCuotas(); pintarTarjeta(); vibrar(8);
};
$('btnNuevaCuota').onclick = () => {
  $('qNombre').value = ''; $('qTotal').value = ''; $('qCuantas').value = '';
  $('qPagadas').value = '0';
  abrir('hNuevaCuota');
  setTimeout(() => $('qNombre').focus(), 320);
};
$('qGuardar').onclick = () => {
  const n = v => parseFloat(String(v).replace(/[^\d.,-]/g,'').replace(',','.')) || 0;
  const nombre = $('qNombre').value.trim();
  const total = n($('qTotal').value);
  const cuantas = Math.round(n($('qCuantas').value));
  const pagadas = Math.max(0, Math.min(cuantas, Math.round(n($('qPagadas').value))));
  if(!nombre){ decir('Falta de qué es'); return; }
  if(!(total > 0)){ decir('Falta el total de la compra'); return; }
  if(!(cuantas > 1)){ decir('Tienen que ser dos cuotas o más'); return; }
  P.D.tarjeta.cuotas = P.D.tarjeta.cuotas || [];
  P.D.tarjeta.cuotas.push({
    id: 'q' + Date.now().toString(36), nombre, totalPlan: total,
    monto: Math.round((total / cuantas) * 100) / 100,
    pagadas, total: cuantas, desde: P.hoy(),
  });
  P.guardarYa(); cerrar();
  setTimeout(() => { abrirCuotas(); pintarTarjeta(); }, 300);
  decir('Cuota agregada'); vibrar(10);
};

/* ==========================================================
   HOJA: RECORDATORIOS
   ========================================================== */
function abrirFijos(){
  const f = P.D.fijos || [];
  $('fijosLista').innerHTML = f.length ? f.map((x, i) => `
    <div style="display:flex;align-items:center;gap:10px;padding:12px 0;border-bottom:1px solid var(--linea)">
      <div style="flex:1;min-width:0">
        <b style="font-size:14px">${esc(x.nombre)}</b>
        <div style="font-size:11.5px;color:var(--texto-3)">cada día ${x.dia}${x.monto ? ' · ' + P.fmt(x.monto) : ''}</div>
      </div>
      <button class="opcion" data-fx="${i}" style="padding:6px 11px;color:var(--gasto)">✕</button>
    </div>`).join('') : `<div class="vacio">Sin recordatorios.</div>`;
  abrir('hFijos');
}
$('fijosLista').onclick = e => {
  const x = e.target.closest('[data-fx]'); if(!x) return;
  P.D.fijos.splice(+x.dataset.fx, 1); P.guardarYa(); abrirFijos(); pintarMes(); vibrar(8);
};
$('btnNuevoFijo').onclick = () => {
  const nombre = prompt('¿Qué pago quieres que te recuerde? (por ejemplo: Universidad)');
  if(!nombre) return;
  const dia = parseInt(prompt('¿Qué día del mes?') || '0', 10);
  if(!(dia >= 1 && dia <= 31)){ decir('El día tiene que ir de 1 a 31'); return; }
  const monto = parseFloat(prompt('¿De cuánto? (puedes dejarlo vacío)') || '0') || 0;
  P.D.fijos.push({nombre: nombre.trim(), dia, monto});
  P.guardarYa(); abrirFijos(); pintarMes();
};

/* ==========================================================
   HOJA: CARGAR UN ESTADO DE CUENTA
   Esta es la fuente de verdad. El aviso del banco captura al vuelo,
   pero el estado está completo y lo firma el banco. Antes de meter
   nada se enseña qué va a entrar y cuánto suma, para que se pueda
   contrastar con los totales que trae el propio PDF.
   ========================================================== */
let impCuenta = null, impFilas = null, impReemplazar = null;

function abrirImportar(){
  impCuenta = impCuenta || (P.D.cuentas[0] || {}).id;
  impFilas = null; impReemplazar = null;
  $('impTexto').value = '';
  $('impArchivo').value = '';
  pintarImpCuentas();
  pintarImpPrevia();
  abrir('hImportar');
}
function pintarImpCuentas(){
  $('impCuentas').innerHTML = P.D.cuentas.map(c =>
    `<button class="opcion${impCuenta === c.id ? ' on' : ''}" data-ic="${c.id}">${esc(c.nombre)}</button>`).join('');
}
$('impCuentas').onclick = e => {
  const b = e.target.closest('[data-ic]'); if(!b) return;
  impCuenta = b.dataset.ic; pintarImpCuentas(); leerLoPegado(); vibrar(6);
};

function pintarImpPrevia(){
  const c = $('impPrevia');
  if(!impFilas){ c.innerHTML = ''; $('impGuardar').disabled = true; return; }
  const r = impFilas;
  if(!r.filas.length){
    c.innerHTML = `<div class="vacio"><b>No reconocí ninguna fila</b>Asegúrate de que vengan la fecha, la descripción y las columnas de débito y crédito.</div>`;
    $('impGuardar').disabled = true; return;
  }
  const porTipo = {};
  r.filas.forEach(f => { porTipo[f.tipo] = (porTipo[f.tipo] || 0) + f.monto; });

  /* Si en esas fechas ya hay movimientos que entraron por otro
     camino, son los mismos hechos con otra huella: cargar encima
     los dejaría duplicados. Hay que decirlo ANTES, no después. */
  const fechas = r.filas.map(f => f.fecha).sort();
  const hay = P.queHayEn(impCuenta, fechas[0], fechas[fechas.length - 1]);
  const choque = hay.ajenos > 0;
  if(choque && impReemplazar === null) impReemplazar = true;
  const nom = {gasto:'Gastos', retiro:'Efectivo', envio:'Enviado', pago:'Pagos a la tarjeta', ingreso:'Entró'};
  c.innerHTML = `
    <div class="titulo" style="margin:18px 0 8px"><h2>${r.filas.length} movimientos</h2></div>
    <div class="datos" style="margin-bottom:14px">
      <div class="dato"><div class="k">Débitos</div><div class="v cif">${P.fmt(r.debitos)}</div><div class="s">lo que salió</div></div>
      <div class="dato"><div class="k">Créditos</div><div class="v cif">${P.fmt(r.creditos)}</div><div class="s">lo que entró</div></div>
    </div>
    <div class="sub" style="margin-bottom:12px">Compara estos dos con los totales que trae el PDF. Si cuadran, no se perdió nada.</div>
    <div class="cats">${Object.entries(porTipo).sort((a,b) => b[1]-a[1]).map(([t, v]) => `
      <div class="cat-fila"><span class="cat-ico" style="background:${tenue('var(--texto-3)')};color:var(--texto-3)"></span>
        <span class="cat-cuerpo"><span class="n"><b>${nom[t] || t}</b><em>${
          r.filas.filter(f => f.tipo === t).length}</em></span></span>
        <span class="cat-monto cif">${P.fmt(v)}</span></div>`).join('')}</div>
    ${choque ? `
      <div style="margin-top:16px;padding:13px;border-radius:var(--r-m);
                  background:${tenue('var(--senal)',14)};border:1px solid ${tenue('var(--senal)',34)};
                  font-size:12.5px;line-height:1.55">
        <b style="color:var(--senal)">Entre ${esc(P.fechaLarga(fechas[0]))} y ${esc(P.fechaLarga(fechas[fechas.length-1]))} ya tienes ${hay.ajenos} movimientos</b>
        que entraron por otro lado. Son los mismos hechos, con otra huella:
        si los dejas, te van a salir dos veces.
        <div class="opciones" id="impModo" style="margin-top:11px">
          <button class="opcion${impReemplazar ? ' on' : ''}" data-rm="1">Reemplazar esas fechas</button>
          <button class="opcion${impReemplazar ? '' : ' on'}" data-rm="0">Dejarlos y sumar</button>
        </div>
      </div>` : ''}
    ${r.avisos.length ? `<div class="sub" style="margin-top:12px">${r.avisos.map(esc).join(' · ')}</div>` : ''}`;
  const modo = $('impModo');
  if(modo) modo.onclick = e => {
    const b = e.target.closest('[data-rm]'); if(!b) return;
    impReemplazar = b.dataset.rm === '1'; pintarImpPrevia(); vibrar(6);
  };
  $('impGuardar').textContent = (choque && impReemplazar)
    ? `Reemplazar y cargar ${r.filas.length}` : `Cargar ${r.filas.length}`;
  $('impGuardar').disabled = false;
}

function leerLoPegado(){
  const t = $('impTexto').value;
  impFilas = t.trim() ? P.leerEstado(t, impCuenta) : null;
  pintarImpPrevia();
}
$('impTexto').oninput = leerLoPegado;

$('impArchivo').onchange = async e => {
  const f = e.target.files && e.target.files[0];
  if(!f) return;
  try{
    if(/\.(xlsx|xls)$/i.test(f.name)){
      if(typeof XLSX === 'undefined'){ decir('No pude abrir Excel aquí. Pega la tabla o usa CSV.', 5000); return; }
      const buf = await f.arrayBuffer();
      const libro = XLSX.read(buf, {type:'array', cellDates:true});
      /* Todas las hojas, por si el portal parte el reporte en varias. */
      const trozos = libro.SheetNames.map(n =>
        P.filasAtexto(XLSX.utils.sheet_to_json(libro.Sheets[n], {header:1, raw:true, defval:''})));
      $('impTexto').value = trozos.join('\n');
    }else{
      $('impTexto').value = await f.text();
    }
    leerLoPegado();
    decir(impFilas && impFilas.filas.length
      ? `Leí ${impFilas.filas.length} movimientos` : 'No reconocí filas en ese archivo', 3500);
  }catch(err){ decir('No pude leer ese archivo'); }
};

$('impGuardar').onclick = () => {
  if(!impFilas) return;
  const r = P.importarEstado($('impTexto').value, impCuenta, impReemplazar === true);
  cerrar(); pintarTodo();
  decir(`${r.traidos} ${r.traidos === 1 ? 'movimiento cargado' : 'movimientos cargados'}${
    r.borrados ? ` · ${r.borrados} reemplazados` : ''}${
    r.repetidos ? ` · ${r.repetidos} ya estaban` : ''}`, 5000);
  vibrar(14);
};

/* ==========================================================
   HOJA: AJUSTES
   ========================================================== */
$('btnAjustes').onclick = () => {
  const nMovs = P.D.movs.length, nMeses = P.mesesConDatos().length;
  const hayCaudal = !!P.leerCaudal();
  const fallos = P.comprobar();
  $('ajCuerpo').innerHTML = `
    <div class="datos" style="margin-bottom:18px">
      <div class="dato"><div class="k">Movimientos</div><div class="v cif">${nMovs}</div><div class="s">${nMeses} ${nMeses === 1 ? 'mes' : 'meses'}</div></div>
      <div class="dato"><div class="k">Reglas aprendidas</div><div class="v cif">${P.D.reglas.length}</div><div class="s">de comercios que corregiste</div></div>
    </div>

    <div class="titulo" style="margin-top:4px"><h2>Días de oficina</h2></div>
    <div class="sub" style="margin-bottom:10px">Lo que gastes esos días se marca como de trabajo.</div>
    <div class="opciones" id="ajDias">${
      ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'].map((d, i) =>
        `<button class="opcion${P.D.cfg.diasOficina.indexOf(i) >= 0 ? ' on' : ''}" data-d="${i}">${d}</button>`).join('')}</div>

    <div class="titulo"><h2>Lectura de avisos</h2></div>
    <div class="sub" id="ajLector">Consultando…</div>
    <div id="ajDiag"></div>

    <div class="titulo"><h2>Recordatorios de pago</h2></div>
    <button class="boton fantasma" id="ajFijos">Gestionar recordatorios (${(P.D.fijos || []).length})</button>

    <div class="titulo"><h2>Tus datos</h2></div>
    <button class="boton fantasma" id="ajImportarEdc" style="margin-bottom:9px">Cargar un estado de cuenta</button>
    ${hayCaudal ? `<button class="boton fantasma" id="ajImportar">Importar de Caudal otra vez</button>` : ''}
    <button class="boton fantasma" id="ajExportar" style="margin-top:9px">Guardar una copia</button>

    <div class="titulo"><h2>Revisión</h2></div>
    <div class="sub">${fallos.length
      ? '<span style="color:var(--gasto)">' + fallos.length + ' cosa' + (fallos.length === 1 ? '' : 's') + ' que revisar:</span><br>' + fallos.slice(0, 5).map(esc).join('<br>')
      : 'Todo cuadra: sin duplicados, sin montos raros y las métricas suman lo que deben.'}</div>
  `;
  $('ajDias').onclick = e => {
    const b = e.target.closest('[data-d]'); if(!b) return;
    const d = Number(b.dataset.d);
    const i = P.D.cfg.diasOficina.indexOf(d);
    if(i >= 0) P.D.cfg.diasOficina.splice(i, 1); else P.D.cfg.diasOficina.push(d);
    /* Cambiar los días de oficina reescribe el contexto de todo
       el historial: si no, lo viejo quedaría clasificado con la
       regla antigua y las estadísticas mezclarían dos criterios. */
    P.D.movs.forEach(m => { m.ctx = P.contextoDe(m.fecha); });
    P.guardarYa(); b.classList.toggle('on'); pintarTodo(); vibrar(8);
  };
  $('ajFijos').onclick = () => { cerrar(); setTimeout(abrirFijos, 300); };
  $('ajImportarEdc').onclick = () => { cerrar(); setTimeout(abrirImportar, 300); };
  const imp = $('ajImportar');
  if(imp) imp.onclick = () => {
    const r = P.importarDeCaudal();
    decir(r.ok ? `Traje ${r.traidos} movimientos` : r.motivo, 4000);
    cerrar(); pintarTodo();
  };
  $('ajExportar').onclick = exportar;
  pintarDiagnostico();
  abrir('hAjustes');
};

async function exportar(){
  const txt = JSON.stringify(P.D, null, 1);
  const nombre = `Pulso_${P.hoy()}.json`;

  /* Dentro de la app no hay descarga de navegador: el archivo se
     escribe en Documentos y se abre el menú de compartir, que es
     de donde él puede mandárselo a sí mismo. En el navegador, la
     descarga de siempre. */
  const FS = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Filesystem;
  const SH = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Share;
  if(FS && FS.writeFile){
    try{
      const r = await FS.writeFile({path:nombre, data:txt, directory:'DOCUMENTS', encoding:'utf8'});
      if(SH && SH.share && r && r.uri){
        try{ await SH.share({title:'Copia de Pulso', url:r.uri}); }catch(e){ /* si cancela, el archivo ya quedó */ }
      }
      decir('Guardado en Documentos como ' + nombre, 4500);
      return;
    }catch(e){ /* sigue por el camino del navegador */ }
  }
  try{
    const b = new Blob([txt], {type:'application/json'});
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b); a.download = nombre;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400);
    decir('Copia guardada');
  }catch(e){ decir('No pude guardar la copia'); }
}

/* ==========================================================
   PUENTE CON ANDROID
   El lector de notificaciones del teléfono deja los cobros
   capturados; Pulso los recoge y los pone a confirmar.
   ========================================================== */
function nativo(){
  try{ return (window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.CaudalNativo) || null; }
  catch(e){ return null; }
}
async function recogerPendientes(silencioso){
  const N = nativo();
  if(!N || !N.obtenerPendientes) return;
  let r = null;
  try{ r = await N.obtenerPendientes(); }catch(e){ return; }

  /* El plugin devuelve { cola, acceso }. Si el permiso de leer
     notificaciones no está concedido no va a llegar nada nunca, y
     eso hay que decirlo: una app que no captura y no avisa de por
     qué es peor que una que no captura. */
  accesoLector = !!(r && r.acceso);
  const lista = (r && r.cola) || [];
  if(!lista.length) return;

  /* Entran directo, sin preguntar. En Caudal había que confirmar
     cada cobro porque un monto mal leído descuadraba los saldos y
     el error se propagaba a todo lo calculado encima. Pulso no
     tiene saldos: un cobro mal leído es una fila que se edita o se
     borra, y nada más. El paso de confirmar solo era fricción, y
     la fricción es exactamente por lo que dejó de usar la otra. */
  const resueltos = [], metidos = [];
  let nuevos = 0;
  lista.forEach(x => {
    /* Si lo borró desde la notificación, no entra. El teléfono lo
       deja en la cola marcado, así que hay que mirarlo: sin esto,
       borrarlo en la notificación no servía de nada. */
    if(x.estado === 'descartado'){ if(x.id) resueltos.push(x.id); return; }
    const m = P.agregarMov({
      monto: x.monto, comercio: x.comercio, fecha: x.fecha || P.hoy(), hora: x.hora || '',
      cuentaId: cuentaDeAviso(x), tipo: x.tipo === 'pago' ? 'pago' : 'gasto',
      origen: 'aviso', huella: x.huella || '',
      /* El texto crudo del aviso es el que trae la frase de las
         cuotas; el monto que ya trae el lector es el TOTAL, y en una
         compra a plazos ese total no es lo que se gastó este mes. */
      cuota: P.leerCuota(x.textoCrudo || ((x.titulo || '') + ' ' + (x.comercio || ''))),
      /* Los que el lector no leyó con seguridad quedan marcados para
         que se distingan al hojear, pero entran igual. */
      dudoso: x.confianza === 'revisar',
      nuevo: true,
    });
    if(m){ nuevos++; metidos.push(m); }
    if(x.id) resueltos.push(x.id);          // aunque fuera repetido: ya está resuelto
  });

  if(resueltos.length) soltarEnTelefono(resueltos);
  if(nuevos){
    P.guardarYa(); pintarTodo();
    /* Siempre se anuncia, y con nombre y monto. Antes iba en
       silencio al abrir la app: el cobro entraba bien pero lo único
       que se veía era la campana en rojo, que parece "te falta
       hacer algo". Sin esta frase no hay forma de saber que
       funcionó salvo ir a buscarlo a la lista. */
    const ult = metidos[metidos.length - 1];
    decir(nuevos === 1 && ult
      ? `Anotado: ${P.fmt(ult.monto)} en ${P.limpiarComercio(ult.comercio || 'un comercio')}`
      : `${nuevos} cobros anotados`, 4200);
  }
}

/* A qué cuenta va un cobro capturado. El aviso trae los últimos
   cuatro dígitos; con eso basta. Y como solo tiene una tarjeta,
   cualquier cobro que venga con terminación de tarjeta es de esa:
   sin esa regla, un aviso con otros dígitos caía en la primera
   cuenta de la lista, que es una cuenta de banco. */
function cuentaDeAviso(x){
  const tarjetas = P.D.cuentas.filter(c => c.tipo === 'tarjeta');
  const bancos   = P.D.cuentas.filter(c => c.tipo === 'banco');

  /* Solo tiene una tarjeta de crédito: la Visa Promerica. Todo lo
     demás que pague —con la débito que sea, por Wallet o por POS—
     sale de su cuenta, y no hace falta registrar ninguna tarjeta
     para saberlo. Pedirle los cuatro dígitos de cada una era
     trabajo suyo para resolver un problema que no existe.

     Va a la tarjeta solo si el aviso dice "crédito", si los dígitos
     son los de la Visa, o si es un "pago recibido", que únicamente
     lo manda ella. */
  const esDeLaTarjeta = tarjetas.length > 0 && (
       x.clase === 'credito'
    || x.tipo === 'pago'
    || (x.tarjeta && tarjetas.some(c => c.ult && String(c.ult) === String(x.tarjeta)))
  );
  if(esDeLaTarjeta) return tarjetas[0].id;
  if(x.cuentaId && bancos.some(c => c.id === x.cuentaId)) return x.cuentaId;
  return (bancos[0] || P.D.cuentas[0]).id;
}

/* Avisarle al teléfono qué cobros ya se resolvieron, para que los
   saque de su cola. Sin esto vuelven en cada apertura, para
   siempre, aunque ya estén registrados. */
async function soltarEnTelefono(ids){
  const N = nativo();
  if(!N || !N.marcarProcesados || !ids.length) return;
  try{ await N.marcarProcesados({ids}); }catch(e){ /* se reintenta la próxima */ }
}

/* ==========================================================
   NAVEGACIÓN Y ARRANQUE
   ========================================================== */
function irA(v){
  if(v !== vistaSel) apilar({tipo:'vista', de: vistaSel});
  mostrarVista(v);
}
function mostrarVista(v){
  vistaSel = v;
  ['mes','movs','tarjeta','stats'].forEach(x => $('v-' + x).classList.toggle('on', x === v));
  /* La tarjeta no se mira por meses: lleva su propio corte. Dejar
     ahí la tira de meses invita a tocarla esperando que cambie
     algo que no cambia. */
  $('meses').classList.toggle('oculto', v === 'tarjeta');
  [...document.querySelectorAll('.barra button')].forEach(b => b.classList.toggle('on', b.dataset.v === v));
  window.scrollTo({top:0, behavior:'instant'});
  pintarVista();
}
document.querySelector('.barra').onclick = e => {
  const b = e.target.closest('[data-v]'); if(!b) return;
  irA(b.dataset.v); vibrar(8);
};

function pintarVista(){
  if(vistaSel === 'mes') pintarMes();
  else if(vistaSel === 'movs'){ pintarFiltroCuenta(); pintarMovs(); }
  else if(vistaSel === 'tarjeta') pintarTarjeta();
  else if(vistaSel === 'stats') pintarStats();
}
function pintarTodo(){
  pintarCabecera(); pintarMeses(); pintarVista();
}

/* esc, fmt, hoy y demás vienen de pulso-motor.js: los dos archivos
   comparten el ámbito global, así que redeclararlos rompe la carga. */

function arrancar(){
  P.cargar();

  /* Un primer estado propio: sin esto, el primer gesto de regresar
     saldría del historial y cerraría la app. */
  try{ history.replaceState({pulso:0}, ''); }catch(e){}

  /* Android manda el gesto por aquí. Al registrar este oyente,
     Capacitor deja de hacer lo suyo, así que hay que atender los
     dos casos: deshacer un paso, o si no queda ninguno, mandar la
     app al fondo en vez de cerrarla —que es lo que espera uno al
     gesticular hacia atrás en la pantalla principal. */
  const APP = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.App;
  if(APP && APP.addListener){
    try{
      APP.addListener('backButton', () => {
        if(pila.length){ atras(); return; }
        if(APP.minimizeApp) APP.minimizeApp();
        else if(APP.exitApp) APP.exitApp();
      });
    }catch(e){}
  }

  /* Primera vez: si hay datos de Caudal en este teléfono, se
     traen solos los gastos y pagos. Así la app abre con
     estadísticas en vez de una pantalla vacía. */
  if(!P.D.cfg.importado && !P.D.movs.length && P.leerCaudal()){
    const r = P.importarDeCaudal();
    if(r.ok && r.traidos) setTimeout(() =>
      decir(`Traje ${r.traidos} gastos y pagos de Caudal, de ${r.meses} meses`, 5000), 900);
  }

  mesSel = P.mesHoy();
  pintarTodo();
  pedirPermisoAvisos();
  recogerPendientes(true);

  document.addEventListener('visibilitychange', () => {
    if(!document.hidden){ recogerPendientes(true); pintarCabecera(); }
  });
}

if(document.readyState === 'loading') document.addEventListener('DOMContentLoaded', arrancar);
else arrancar();

$('btnMas').onclick = () => abrirMov(null);


/* ---------- Por qué un aviso no se registró ----------
   El teléfono ya anotaba qué leyó de cada notificación y qué hizo
   con ella, pero eso vivía solo en el almacén del plugin y no se
   veía en ninguna parte. Cuando un cobro no entra, sin esto no hay
   forma de saber si fue el permiso, el texto o la cuenta: solo
   queda probar a ciegas, que es lo que llevamos haciendo. */
async function pintarDiagnostico(){
  const el = $('ajLector'), caja = $('ajDiag');
  if(!el) return;
  const N = nativo();
  if(!N || !N.diagnostico){
    el.textContent = 'La lectura de avisos solo funciona en el teléfono.';
    if(caja) caja.innerHTML = '';
    return;
  }
  let r = null;
  try{ r = await N.diagnostico(); }catch(e){ r = null; }
  const acceso = !!(r && r.acceso);
  /* Dos permisos distintos, y los dos pueden faltar: uno para LEER
     los avisos del banco y otro para MOSTRARTE los de Pulso. */
  const mostrar = await pedirPermisoAvisos(false);
  el.innerHTML =
    (acceso
      ? 'Puede leer tus notificaciones. Esto es lo último que leyó:'
      : '<span style="color:var(--gasto)">Sin permiso para leer notificaciones.</span> '
        + 'Nada se va a capturar hasta que lo concedas.')
    + (mostrar === false
      ? '<br><span style="color:var(--gasto)">Y no puede mostrarte las suyas:</span> '
        + 'captura el cobro pero no te avisa. '
        + '<button class="acc" id="ajAvisos" style="color:var(--senal);font-weight:600">activar sus avisos</button>'
      : mostrar === true ? '<br>Y sí puede avisarte cuando anote un cobro.' : '');

  const filas = (r && r.registro) || [];
  const apps  = (r && r.apps) || [];
  const enCola = ((r && r.cola) || []).length;

  /* Las apps que el teléfono ha visto. Si la billetera aparece
     apagada, ese es el problema entero y se arregla con un toque:
     los nombres de paquete cambian, y en un Samsung el pago puede
     salir por Samsung Wallet y no por Google. */
  const listaApps = !apps.length ? '' :
    `<div class="titulo" style="margin-top:16px"><h2 style="font-size:12.5px">Apps que han avisado</h2></div>
     <div class="opciones" id="ajApps">${apps.map(a =>
       `<button class="opcion${a.permitida ? ' on' : ''}" data-p="${esc(a.paquete)}"
         >${esc(a.etiqueta || a.paquete)}${a.capturados ? ' ·' + a.capturados : ''}</button>`).join('')}</div>
     <div class="sub" style="margin-top:7px">Encendida = se le leen los cobros. Toca para cambiar.</div>`;

  caja.innerHTML =
    (acceso ? '' : `<button class="boton" id="ajPermiso" style="margin-top:10px">Dar el permiso</button>`) +
    (enCola ? `<div class="sub" style="margin-top:8px;color:var(--senal)">${enCola} aviso(s) esperando en la cola del teléfono.</div>` : '') +
    (!filas.length
      ? `<div class="sub" style="margin-top:10px">No ha llegado ningún aviso todavía. Paga algo con la billetera y vuelve aquí.</div>`
      : `<div class="cats" style="margin-top:8px">${filas.slice().reverse().map(f => {
          const ok = /^capturado/.test(f.resultado || '');
          return `<div class="cat-fila sinico">
            <span class="cat-cuerpo">
              <span class="n"><b>${esc((f.texto || '').slice(0, 90))}</b></span>
              <span class="n" style="margin-top:3px"><em style="color:${ok ? 'var(--pago)' : 'var(--gasto)'}">${esc(f.resultado || '')}</em></span>
            </span>
            <span class="cat-monto"><em>${f.cuando ? P.fechaLarga(new Date(f.cuando).toISOString().slice(0,10)).split(' ').slice(0,2).join(' ') : ''}</em></span>
          </div>`;
        }).join('')}</div>
        <button class="boton fantasma" id="ajLimpiarDiag" style="margin-top:10px">Borrar este rastro</button>`)
    + listaApps;

  const ap = $('ajApps');
  if(ap) ap.onclick = async e => {
    const b = e.target.closest('[data-p]'); if(!b) return;
    const permitir = !b.classList.contains('on');
    try{ await N.permitirApp({paquete: b.dataset.p, permitir}); }catch(err){}
    b.classList.toggle('on', permitir); vibrar(8);
    decir(permitir ? 'Se le van a leer los cobros' : 'Ya no se le leen los cobros', 2200);
  };
  const bp = $('ajPermiso');
  if(bp) bp.onclick = () => { try{ N.abrirAjustesAcceso(); }catch(e){} };
  const ba = $('ajAvisos');
  if(ba) ba.onclick = async () => {
    const ya = await pedirPermisoAvisos(true);
    if(ya !== true){ try{ N.abrirAjustesAvisos(); }catch(e){} }
    pintarDiagnostico();
  };
  const bl = $('ajLimpiarDiag');
  if(bl) bl.onclick = async () => {
    try{ await N.limpiarDiagnostico(); }catch(e){}
    pintarDiagnostico();
  };
}


/* ---------- Permiso para MOSTRAR notificaciones ----------
   Es distinto del de leerlas. Desde Android 13 hay que pedirlo en
   ejecución, y nunca se pedía: estaba declarado en el manifiesto y
   nada más. Sin él, notify() no hace nada y tampoco falla, así que
   Pulso capturaba el cobro correctamente y se quedaba mudo —se veía
   igual que si no hubiera capturado nada. */
let avisosOk = null;
async function pedirPermisoAvisos(pedir){
  const N = nativo();
  if(!N || !N.permisoAvisos){ avisosOk = null; return null; }
  try{
    const r = await N.permisoAvisos({pedir: pedir !== false});
    avisosOk = !!(r && r.concedido && r.activadas);
  }catch(e){ avisosOk = null; }
  return avisosOk;
}


/* ---------- Hoy · esta semana · el mes ----------
   Los tres tramos del mismo dinero, del más cercano al más amplio.
   "Hoy" es lo que de verdad puede cambiar todavía; el mes es el
   marco. Solo cuenta el débito: lo de la tarjeta va en su bloque.
   La semana arranca en lunes, que es como la vive él —lunes y
   viernes sube a la oficina. */
function lunesDe(iso){
  const d = new Date(iso + 'T12:00:00');
  const dow = (d.getDay() + 6) % 7;            // 0 = lunes
  d.setDate(d.getDate() - dow);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

function pintarTramos(gastos, r){
  const hoy = P.hoy();
  /* En un mes pasado no existe "hoy": el tramo se ancla al último
     día con movimiento de ese mes, y se dice cuál es. */
  const ancla = r.esMesActual ? hoy
    : (gastos.length ? gastos.map(m => m.fecha).sort().slice(-1)[0] : mesSel + '-01');
  const lunes = lunesDe(ancla);

  const deDia  = gastos.filter(m => m.fecha === ancla);
  const deSem  = gastos.filter(m => m.fecha >= lunes && m.fecha <= ancla);
  const suma   = l => l.reduce((a, m) => a + m.monto, 0);
  const veces  = n => `${n} ${n === 1 ? 'movimiento' : 'movimientos'}`;

  $('gHoy').textContent = P.fmt(suma(deDia));
  $('gHoySub').textContent = r.esMesActual
    ? (deDia.length ? veces(deDia.length) : 'nada todavía')
    : P.fechaLarga(ancla).split(' ').slice(0, 2).join(' ');

  $('gSemana').textContent = P.fmt(suma(deSem));
  $('gSemanaSub').textContent = `desde el lunes ${(+lunes.slice(8))}`;

  $('gMes').textContent = P.fmt(suma(gastos));
  $('gMesSub').textContent = veces(gastos.length);

  /* Guardamos el rango para que tocar un tramo abra justo eso. */
  $('gHoy').dataset.desde = ancla;    $('gHoy').dataset.hasta = ancla;
  $('gSemana').dataset.desde = lunes; $('gSemana').dataset.hasta = ancla;
  $('gMes').dataset.desde = mesSel + '-01';
  $('gMes').dataset.hasta = mesSel + '-' + String(P.diasDelMes(mesSel)).padStart(2, '0');
}

/* Tocar un tramo lleva a los movimientos de ese rango. */
document.querySelector('.tres').onclick = e => {
  const b = e.target.closest('[data-tramo]'); if(!b) return;
  const v = b.querySelector('.v');
  rangoMovs = {desde: v.dataset.desde, hasta: v.dataset.hasta, nombre: b.querySelector('.k').textContent};
  filtroTipo = 'gasto';
  irA('movs'); vibrar(8);
};

/* ---------- La tarjeta, dentro del mes ----------
   Lo gastado con ella y lo que hay que saber: cuánto debe, cuándo
   corta, cuándo vence y cómo van las cuotas. Cero no es lo mismo
   que "no sé": si no hay estado cargado de ese mes, se dice. */
function pintarTarjetaEnMes(){
  const t = P.estadoTarjeta();
  const tcId = P.D.tarjeta.cuentaId;
  const compras = P.movsDe(mesSel).filter(m => m.tipo === 'gasto' && m.cuentaId === tcId);
  const hayDelMes = P.movsTarjeta().some(m => m.fecha.slice(0, 7) === mesSel);
  const dm = f => f ? P.fechaLarga(f).split(' ').slice(0, 2).join(' ') : '';

  /* Sin estado cargado no se sabe: un guion del tamaño del monto
     parece un error de pintado, así que va en pequeño y apagado. */
  $('tcMesGasto').textContent = hayDelMes ? P.fmt(compras.reduce((a, m) => a + m.monto, 0)) : 'sin datos';
  $('tcMesGasto').classList.toggle('nodato', !hayDelMes);
  const pie = [];
  if(hayDelMes)
    pie.push(`<span>${compras.length} ${compras.length === 1 ? 'compra' : 'compras'} en ${P.nombreMesCorto(mesSel)}</span>`);
  else
    pie.push(`<span>no has cargado el estado de ${P.nombreMesCorto(mesSel)}</span>`);
  if(t.anclada){
    const atrasado = t.diasParaPago !== null && t.diasParaPago < 0;
    pie.push(t.alCorriente
      ? '<span class="delta baja">al día</span>'
      : `<span class="delta sube">${atrasado ? 'se pasó: ' : 'paga '}${P.fmt(t.aPagar)}</span>`);
  }
  $('tcMesPie').innerHTML = pie.join('');

  const d = [];
  if(!t.anclada){
    /* Sin ancla no se sabe nada del saldo, y entonces tampoco se
       sabe cuánto queda de límite. Decir "Disponible Q4,000 de
       Q4,000" junto a "Debes —" es contradictorio: una de las dos
       está inventada, y es la del disponible. Mejor un solo
       renglón honesto y el botón para arreglarlo. */
    d.push(['Falta un dato', '—', 'dile cuánto debes hoy y lo calcula solo']);
    if(t.limite > 0) d.push(['Límite', P.fmt0(t.limite), 'de la tarjeta']);
  }else{
    d.push(['Debes hoy', P.fmt(t.estimado), 'desde el ' + dm(t.ancla.fecha)]);
    /* Si la fecha de pago ya pasó, decirlo en pasado: "vence el 3"
       el día 7 suena a que queda tiempo cuando lo que hay es un
       pago encima. */
    const vencido = t.diasParaPago !== null && t.diasParaPago < 0;
    d.push([t.alCorriente ? 'Nada que pagar' : (vencido ? 'Se pasó el pago' : 'A pagar'),
            P.fmt(t.aPagar),
            t.alCorriente ? 'corta el ' + dm(t.proxCorte)
              : `${vencido ? 'venció' : 'vence'} el ${dm(t.fechaPago)}${t.pagoEstimado ? ' (estimado)' : ''}`]);
    if(t.limite > 0)
      d.push(['Disponible', P.fmt(t.disponible), `de ${P.fmt0(t.limite)}`]);
    if(t.flotante > 0.004)
      d.push(['Aún sin cobrar', P.fmt(t.flotante), 'va en la factura siguiente']);
  }
  if(!t.anclada)
    d.push(['', '<button class="acc" id="tcPonerDatos">poner los datos de la tarjeta</button>', '']);
  $('tcMesDatos').innerHTML = d.map(([k, v, sub]) =>
    `<div class="dato"><div class="k">${k}</div><div class="v cif">${v}</div><div class="s">${sub || ''}</div></div>`
  ).join('');

  const bd = $('tcPonerDatos');
  if(bd) bd.onclick = abrirCorte;

  const vivas = (t.cuotas || []).filter(q => !q.listo);
  $('tcMesCuotas').innerHTML = !vivas.length ? '' :
    `<div class="cuotas-mini">` + vivas.map(q => {
      const pips = Array.from({length: Math.min(q.total, 12)},
        (_, i) => `<i class="${i < q.pagadas ? 'lleno' : ''}"></i>`).join('');
      return `<div class="cuota-mini"><b>${esc(q.nombre)}</b>
        <span class="pips">${pips}</span>
        <span class="cif">${P.fmt(q.monto)}<em>${q.pagadas} de ${q.total}</em></span></div>`;
    }).join('') + `</div>`;
}
