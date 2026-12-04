/* ==========================================================
   PULSO — motor
   ----------------------------------------------------------
   Lo que NO hay aquí, a propósito: saldos, "disponible",
   patrimonio, bóveda, metas, presupuestos, transferencias,
   reparto de ingresos. Nada de eso existe porque todo eso
   obligaba a mantener la app cuadrada a mano, y en cuanto se
   olvidaba un ingreso o una transferencia, todo lo calculado
   encima quedaba mal sin avisar.

   Pulso solo guarda lo que pasó: gastos y pagos. Un registro
   no se puede desincronizar, porque no tiene nada que cuadrar.

   La única excepción es la tarjeta de crédito, donde sí hay
   una deuda real con el banco y cuotas que se acaban. Esa sí
   se lleva, pero se alimenta del corte del estado de cuenta,
   no de una suma a mano.
   ========================================================== */
'use strict';

const LLAVE = 'pulso.v1';
const LLAVE_CAUDAL = 'nebula.finanzas.v1';   // de dónde se importa el historial

/* ---------- Utilidades ---------- */
const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};
const mesDe = f => (f || '').slice(0, 7);
const mesHoy = () => mesDe(hoy());
const diasDelMes = m => new Date(num(m.slice(0,4)), num(m.slice(5,7)), 0).getDate();
const mesMenos = (m, n) => {
  const d = new Date(num(m.slice(0,4)), num(m.slice(5,7)) - 1 - n, 1);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`;
};
/* 0 domingo … 6 sábado. Se fija el mediodía para que el huso no
   corra la fecha un día: un gasto del viernes tiene que seguir
   siendo viernes, que es lo que decide si fue día de oficina. */
const diaSemana = f => new Date(f + 'T12:00:00').getDay();
const esFinde = f => [0,6].indexOf(diaSemana(f)) >= 0;

const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio',
               'agosto','septiembre','octubre','noviembre','diciembre'];
const DIAS = ['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
const DIAS_C = ['dom','lun','mar','mié','jue','vie','sáb'];

const nombreMes = m => `${MESES[num(m.slice(5,7)) - 1]} ${m.slice(0,4)}`;
/* "nov 26" se lee como el día 26 de noviembre. El año solo
   aparece cuando no es el de hoy, que es cuando hace falta. */
const nombreMesCorto = m => {
  const n = MESES[num(m.slice(5,7)) - 1];
  const corto = n.length > 5 ? n.slice(0,3) : n;
  return m.slice(0,4) === String(new Date().getFullYear()) ? corto : corto + " '" + m.slice(2,4);
};
const fechaLarga = f => `${DIAS_C[diaSemana(f)]} ${num(f.slice(8))} ${MESES[num(f.slice(5,7))-1].slice(0,3)}`;

/* El quetzal con espacio duro: el símbolo nunca se separa de la
   cifra al cortar renglón. Se fija a mano porque el Intl del
   teléfono escribe "GTQ", dos caracteres más anchos, y eso
   desbordaba las columnas. */
const fmt = n => {
  const v = num(n);
  const s = Math.abs(v).toLocaleString('es-GT', {minimumFractionDigits:2, maximumFractionDigits:2});
  return (v < -0.004 ? '−' : '') + 'Q ' + s;
};
const fmt0 = n => 'Q ' + Math.round(Math.abs(num(n))).toLocaleString('es-GT');

const esc = s => String(s == null ? '' : s)
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  .replace(/"/g,'&quot;').replace(/'/g,'&#39;');

const id = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2,7);

/* ==========================================================
   CATEGORÍAS
   Josué no elige ninguna: se deducen del comercio y del día.
   La lista sale de sus tres estados de cuenta de Promerica y
   de los avisos que ya capturó la app, no de un catálogo
   genérico, así que acierta desde el primer movimiento.
   ========================================================== */
const CATS = {
  gasolina:  {n:'Gasolina',     g:'⛽', c:'#FF9F5A'},
  super:     {n:'Súper',        g:'🛒', c:'#6FD6A8'},
  comida:    {n:'Comida',       g:'🍔', c:'#FFD166'},
  ropa:      {n:'Ropa',         g:'👕', c:'#C58BFF'},
  digital:   {n:'Digital',      g:'💻', c:'#7FB3FF'},
  telefonia: {n:'Teléfono',     g:'📱', c:'#5AC8E8'},
  seguro:    {n:'Seguros',      g:'🛡️', c:'#9AA3B2'},
  tienda:    {n:'Tiendas',      g:'🏬', c:'#FF8FB1'},
  parqueo:   {n:'Parqueo',      g:'🅿️', c:'#A0D468'},
  salud:     {n:'Salud',        g:'💊', c:'#FF7A6B'},
  hogar:     {n:'Hogar',        g:'🏠', c:'#E8A87C'},
  descuento: {n:'Descuentos',   g:'📋', c:'#8E96A3'},
  cuota:     {n:'Cuotas',       g:'📆', c:'#F5C451'},
  otros:     {n:'Otros',        g:'•',  c:'#8E96A3'},
};

/* Orden importante: gana la primera que coincida, así que lo
   específico va antes que lo general.
   Las cuotas van de primeras porque la línea del estado de
   cuenta arrastra el nombre del comercio original —"INTRACUOTAS
   # 2 Cuota 6/6 VC06 CLICK CHIMALTENANGO"— y si se evalúa
   después, "CLICK" la manda a tiendas y la cuota desaparece. */
const REGLAS = [
  [/INTRACUOTAS|EXTRAFINANCIAMIENTO|\bCUOTA\s*#|VISACUOTAS/i, 'cuota'],
  [/ESTACION\s+DE\s+SERVICIO|PERZAGAS|\bPUMA\b|\bSHELL\b|TEXACO|\bUNO\b.*(GASOL|SERVI)|GASOLINERA/i, 'gasolina'],
  [/LA\s+TORRE|DESPENSA|\bPAIZ\b|WALMART|\bMAXI\s*DESPENSA|SUPERMERCADO/i, 'super'],
  [/SUBWAY|MC\s*DONALD|BURGER\s*KING|POLLO\s+CAMPERO|DOMINO|PIZZA|TACO|CAFE|CAFÉ|RESTAURANT|ICE\s+PENGUIN|XICOTENCATL|SARITA|PANADER/i, 'comida'],
  [/MEGAPACA|ECONOPACA|\bPACA\b|SIMAN|\bZARA\b|BATA\b/i, 'ropa'],
  [/ANTHROPIC|STEAM|STEAMGAMES|NETFLIX|SPOTIFY|GOOGLE\s*\*|YOUTUBE|MICROSOFT|OPENAI|APPLE\.COM|PLAYSTATION|XBOX|EPIC\s*GAMES/i, 'digital'],
  [/CLARO|TIGO|MOVISTAR|TELEFON/i, 'telefonia'],
  [/SEGURO|MAFRE|MAPFRE|ASEGURADORA/i, 'seguro'],
  [/CURACAO|\bCLICK\b|ELEKTRA|INTELAF|ABCOMPANY|CEMACO|NOVEX|TIENDA/i, 'tienda'],
  [/PARQUEO|GARITA|PARKING|ESTACIONAMIENTO/i, 'parqueo'],
  [/FARMACIA|GALENO|BATTERY|CLINICA|HOSPITAL|LABORATORIO/i, 'salud'],
  [/ASOCIACION\s+SOLIDARISTA|SOLIDARISTA/i, 'descuento'],
];

/* Cómo avisa Promerica una compra a cuotas, palabra por palabra:

     Consumo en Cuotas
     Consumo con CUOTAS PROMERICA en tarjeta **8240 Monto 3,000.00
     QUETZALES en 10 CUOTAS de 300.00 Comercio PUNTO NARANJ
     el 27/11/2026 08:35:15 Aut 018200

   El aviso trae todo: el total, cuántas cuotas y de cuánto. Lo que
   NO hay que anotar son los 3,000: el banco no se los cobra de
   golpe, le cobra 300 al mes. Si se anotaran los 3,000, el mes se
   vería disparado y el límite ocupado por algo que todavía no debe. */
const RE_CUOTAS_COMPRA = /\ben\s+(\d{1,2})\s+CUOTAS?\s+de\s+([\d.,]+)/i;
/* Y así viene el cobro mensual de un plan que ya iba andando. */
const RE_CUOTA_N = /cuota\s*#?\s*(\d{1,2})\s*(?:\/|\s+de\s+)\s*(\d{1,2})\b/i;
const RE_ESCUOTA = /visacuotas|intracuotas|extrafinanciamiento|cuotas\s+promerica|consumo\s+en\s+cuotas/i;

function aMonto(t){
  const n = String(t || '').replace(/,/g, '');
  const v = parseFloat(n);
  return isFinite(v) ? v : 0;
}

/* Devuelve qué clase de cuota es, o null si el aviso no habla de
   cuotas. Se mira el texto crudo del aviso, que es el que trae la
   frase completa. */
function leerCuota(texto){
  const t = String(texto || '');
  const c = RE_CUOTAS_COMPRA.exec(t);
  if(c){
    const cuantas = num(c[1]), cuota = aMonto(c[2]);
    if(cuantas > 1 && cuota > 0){
      /* El total que diga el aviso manda; si no lo dice, se deduce. */
      const m = /Monto\s+([\d.,]+)/i.exec(t);
      const total = m ? aMonto(m[1]) : Math.round(cuota * cuantas * 100) / 100;
      return {clase:'compra', cuantas, cuota, total, n:1};
    }
  }
  const q = RE_CUOTA_N.exec(t);
  if(q && num(q[2]) > 1) return {clase:'cobro', n:num(q[1]), de:num(q[2])};
  if(RE_ESCUOTA.test(t)) return {clase:'suelta'};
  return null;
}

/* "ANTHROPIC* CLAUDE SUB, ANTHROPIC.COM CA US - $20.00" no es
   un nombre: es una línea de estado de cuenta. Se le quita la
   cola de país, teléfono, monto en dólares y referencia para
   que al agrupar por comercio no salgan diez variantes del
   mismo lugar. */
function limpiarComercio(s){
  let c = String(s || '').trim().replace(/\s+/g, ' ');
  c = c.replace(/\s*-\s*\$[\d.,]+\s*$/i, '');              // "- $20.00"
  c = c.replace(/,\s*[^,]*\b(GT|US|MX|ES|PA|CR|SV|HN|NI|CA)\b\s*$/i, '');
  c = c.replace(/\s+\+?\d{8,15}\s*$/,'');                   // teléfono
  c = c.replace(/\s*\b\d{3}-\d{3}-?\d{4}\b\s*/g, ' ');
  c = c.replace(/\s*-\s*\d?DS?-?I?-?\s*$/i, '');            // "-3DS-I-"
  c = c.replace(/^\d{1,3}\s+(?=[A-ZÁÉÍÓÚÑ])/, '');          // "78 MEGAPACA" → "MEGAPACA"
  c = c.replace(/\s+el\s*$/i, '');     // "Comercio PUNTO NARANJ el 27/11/2026"
  c = c.replace(/\s*\*\s*/g, ' ').replace(/\s+/g,' ').trim();
  return c || 'Sin nombre';
}

/* La clave con la que se agrupa un comercio entre meses. */
const claveComercio = s => limpiarComercio(s).toUpperCase()
  .normalize('NFD').replace(/[̀-ͯ]/g,'')
  .replace(/[^A-Z0-9 ]/g,'').split(' ').slice(0,3).join(' ');

/* ==========================================================
   EL ESTADO
   ========================================================== */
let D = null;

function porDefecto(){
  return {
    v: 1,
    cuentas: [
      {id:'pro',  nombre:'PROMERICA',   tipo:'banco',   color:'#6FD6A8', ult:''},
      {id:'gt',   nombre:'G&T',         tipo:'banco',   color:'#7FB3FF', ult:''},
      {id:'hin',  nombre:'HINDUSTRIAL', tipo:'banco',   color:'#C58BFF', ult:''},
      {id:'tc',   nombre:'Visa Promerica', tipo:'tarjeta', color:'#F5C451', ult:'8240'},
    ],
    movs: [],
    tarjeta: {
      cuentaId:'tc',
      diaCorte: 10,
      /* Lo que dice la app del banco, copiado tal cual. Es la
         verdad; Pulso no la deduce. Sobre esa foto le suma lo que
         capturó después, y al volver a copiarla el estimado se
         reajusta solo: un cobro que no se capturó desaparece en la
         siguiente actualización en vez de arrastrarse para siempre. */
      banco: {
        fecha:'2026-11-30',
        limite: 4000,
        alDia: 1113.07,        // lo que debe hoy
        flotante: 94.00,       // consumos que el banco aún no aplica
        utilizado: 1207.07,    // alDia + flotante: lo que ocupa el límite
        disponible: 2792.93,
        puntos: 977,
        dispCuotas: 6333.34,   // línea de cuotas, aparte del límite
      },
      corte: {fecha:'2026-11-10', saldo:666.67, contado:0, minimo:0, pago:'2026-12-03'},
      cuotas: [
        {nombre:'La Curacao', monto:666.67, totalPlan:4000, pagadas:1, total:6, desde:'2026-11-09'},
      ],
    },
    fijos: [],            // solo recordatorios, no reservan nada
    reglas: [],           // las que él corrige a mano, y Pulso aprende
    pend: [],             // cobros capturados por confirmar
    cfg: {
      diasOficina: [1, 5],              // lunes y viernes, por defecto
      oficinaSi: [],                    // días sueltos que SÍ fue
      oficinaNo: [],                    // días de oficina que NO fue
      importado: false,
      verDecimales: true,
    },
  };
}

function cargar(){
  try{
    const crudo = localStorage.getItem(LLAVE);
    if(crudo){
      D = JSON.parse(crudo);
      const base = porDefecto();
      /* Se completa con lo que falte sin pisar lo que haya, por
         si una versión nueva añade campos. */
      for(const k in base) if(D[k] === undefined) D[k] = base[k];
      for(const k in base.cfg) if(D.cfg[k] === undefined) D.cfg[k] = base.cfg[k];
      if(!Array.isArray(D.movs)) D.movs = [];
      return;
    }
  }catch(e){ console.warn('no se pudo leer lo guardado', e); }
  D = porDefecto();
}

let guardarT = null;
function guardar(){
  clearTimeout(guardarT);
  guardarT = setTimeout(() => {
    try{ localStorage.setItem(LLAVE, JSON.stringify(D)); }
    catch(e){ console.warn('no se pudo guardar', e); }
  }, 120);
}
function guardarYa(){
  clearTimeout(guardarT);
  try{ localStorage.setItem(LLAVE, JSON.stringify(D)); return true; }
  catch(e){ console.warn('no se pudo guardar', e); return false; }
}

const cuenta = cid => D.cuentas.find(c => c.id === cid) || null;
const esTarjetaId = cid => { const c = cuenta(cid); return !!c && c.tipo === 'tarjeta'; };
const esTarjeta = cid => { const c = cuenta(cid); return !!c && c.tipo === 'tarjeta'; };

/* ==========================================================
   CATEGORIZAR
   Primero lo que él mismo corrigió (eso manda siempre),
   después el catálogo de comercios conocidos. El contexto
   —trabajo o personal— sale del día: lunes y viernes va a la
   oficina, a 70 km, y eso se nota en lo que gasta.
   ========================================================== */
function categorizar(comercio, fecha){
  const texto = String(comercio || '');
  const clave = claveComercio(texto);

  let cat = null;
  const mia = D.reglas.find(r => r.clave === clave);
  if(mia) cat = mia.cat;
  if(!cat){
    for(const [re, c] of REGLAS){ if(re.test(texto)){ cat = c; break; } }
  }
  if(!cat) cat = 'otros';
  if(!CATS[cat]) cat = 'otros';

  return { cat, ctx: contextoDe(fecha) };
}

/* Normalmente va a la oficina lunes y viernes, pero no siempre:
   a veces sube un miércoles, y a veces un lunes no va. Por eso el
   día de la semana es solo el valor por defecto y cualquier fecha
   suelta puede decir lo contrario. Si no, un miércoles de oficina
   —70 km— se contaría como gasto de descanso y la comparación
   entre oficina y descanso dejaría de significar nada. */
function esDiaOficina(fecha){
  if(!fecha) return false;
  if((D.cfg.oficinaNo || []).indexOf(fecha) >= 0) return false;
  if((D.cfg.oficinaSi || []).indexOf(fecha) >= 0) return true;
  return D.cfg.diasOficina.indexOf(diaSemana(fecha)) >= 0;
}
function contextoDe(fecha){
  return esDiaOficina(fecha) ? 'trabajo' : 'personal';
}
/* Marcar o desmarcar un día concreto. Reetiqueta los movimientos de
   ese día en el momento: de nada sirve marcarlo si lo ya anotado
   sigue contando como descanso. */
function marcarOficina(fecha, si){
  if(!fecha) return false;
  D.cfg.oficinaSi = D.cfg.oficinaSi || [];
  D.cfg.oficinaNo = D.cfg.oficinaNo || [];
  const quitar = (a, f) => { const i = a.indexOf(f); if(i >= 0) a.splice(i, 1); };
  quitar(D.cfg.oficinaSi, fecha); quitar(D.cfg.oficinaNo, fecha);
  const porDefecto = D.cfg.diasOficina.indexOf(diaSemana(fecha)) >= 0;
  /* Solo se guarda la excepción, no lo que ya dice el día de la
     semana: así cambiar los días de oficina más adelante no deja
     marcas sueltas contradiciéndolo. */
  if(si && !porDefecto) D.cfg.oficinaSi.push(fecha);
  if(!si && porDefecto) D.cfg.oficinaNo.push(fecha);
  const ctx = si ? 'trabajo' : 'personal';
  D.movs.forEach(m => { if(m.fecha === fecha) m.ctx = ctx; });
  guardar();
  return true;
}

/* Cuando él corrige la categoría de un movimiento, Pulso lo
   recuerda para ese comercio y lo aplica a los que ya estaban:
   corregir una vez arregla el pasado y el futuro. */
function aprenderRegla(comercio, cat){
  const clave = claveComercio(comercio);
  if(!clave || !CATS[cat]) return 0;
  const i = D.reglas.findIndex(r => r.clave === clave);
  if(i >= 0) D.reglas[i].cat = cat; else D.reglas.push({clave, cat});
  let tocados = 0;
  D.movs.forEach(m => {
    if(m.tipo === 'gasto' && claveComercio(m.comercio) === clave && m.cat !== cat){
      m.cat = cat; tocados++;
    }
  });
  return tocados;
}

/* ==========================================================
   MOVIMIENTOS
   Un movimiento es un hecho: pasó, con este monto, este día,
   en esta cuenta. No se valida contra ningún saldo porque no
   hay saldos que proteger.
   ========================================================== */
function agregarMov(m){
  const fecha = m.fecha || hoy();
  const comercio = limpiarComercio(m.comercio);
  const tipo = m.tipo === 'pago' ? 'pago' : 'gasto';
  const auto = categorizar(comercio, fecha);
  const mov = {
    id: m.id || id(),
    fecha,
    hora: m.hora || '',
    monto: Math.abs(num(m.monto)),
    comercio,
    cuentaId: m.cuentaId || D.cuentas[0].id,
    tipo,
    cat: tipo === 'pago' ? 'pago' : (m.cat && CATS[m.cat] ? m.cat : auto.cat),
    ctx: m.ctx || auto.ctx,
    origen: m.origen || 'manual',
    huella: m.huella || '',
    nota: m.nota || '',
    /* nuevo: entró solo y todavía no lo ha visto. dudoso: el lector
       no estaba seguro del monto. Ninguno de los dos frena nada;
       solo sirven para distinguirlos al hojear. */
    nuevo: !!m.nuevo,
    dudoso: !!m.dudoso,
  };
  if(mov.monto <= 0) return null;
  if(mov.huella && D.movs.some(x => x.huella === mov.huella)) return null;  // ya estaba

  /* El aviso habló de cuotas. Dos casos:
     · compra nueva a plazos: se anota solo la primera cuota y se
       abre el plan con el total, que es como lo cobra el banco.
     · cobro mensual de un plan que ya iba: se engancha y se sube
       el contador, sin que él tenga que tocarlo. */
  const q = m.cuota;
  if(q && (q.clase === 'compra' || q.clase === 'cobro')){
    D.tarjeta.cuotas = D.tarjeta.cuotas || [];
    const clave = claveComercio(mov.comercio);
    const cuantas = q.clase === 'compra' ? q.cuantas : q.de;
    let plan = D.tarjeta.cuotas.find(x =>
      claveComercio(x.nombre) === clave && num(x.total) === cuantas);

    if(q.clase === 'compra'){
      mov.monto = q.cuota;                       // la cuota, no el total
      if(!plan){
        plan = {id:'q' + id(), nombre: mov.comercio, monto: q.cuota,
                totalPlan: q.total, pagadas: 0, total: cuantas, desde: mov.fecha,
                ultimoAvance: periodoCorte(mov.fecha)};
        D.tarjeta.cuotas.push(plan);
      }
      mov.cuotaNum = 1;
    }else{
      if(!plan){
        plan = {id:'q' + id(), nombre: mov.comercio, monto: mov.monto,
                totalPlan: Math.round(mov.monto * cuantas * 100) / 100,
                pagadas: 0, total: cuantas, desde: mov.fecha};
        D.tarjeta.cuotas.push(plan);
      }
      /* El aviso dice qué cuota están COBRANDO ahora; las pagadas
         son las anteriores. La que se cobra se cubrirá al pagar ese
         estado de cuenta. */
      plan.pagadas = Math.max(num(plan.pagadas), num(q.n) - 1);
      mov.cuotaNum = num(q.n);
    }
    mov.cuotaDe = plan.id;
    mov.cat = 'cuota';
  }

  D.movs.push(mov);
  /* Un pago a la tarjeta cubre la cuota del mes de cada plan: el
     contador se llena solo, que es lo que él pidió. */
  if(mov.tipo === 'pago' && esTarjetaId(mov.cuentaId)) avanzarCuotasPorPago(mov.fecha);
  guardar();
  return mov;
}

function editarMov(mid, cambios){
  const m = D.movs.find(x => x.id === mid);
  if(!m) return null;
  if(cambios.monto !== undefined) m.monto = Math.abs(num(cambios.monto));
  if(cambios.fecha){ m.fecha = cambios.fecha; m.ctx = contextoDe(cambios.fecha); }
  if(cambios.comercio !== undefined) m.comercio = limpiarComercio(cambios.comercio);
  if(cambios.cuentaId) m.cuentaId = cambios.cuentaId;
  if(cambios.nota !== undefined) m.nota = cambios.nota;
  if(cambios.ctx) m.ctx = cambios.ctx;
  if(cambios.cat && CATS[cambios.cat] && m.tipo === 'gasto') m.cat = cambios.cat;
  guardar();
  return m;
}

/* Una compra a cuotas no se gasta de golpe. Si compra una tele de
   Q4,000 a 6 cuotas, al mes le cobran Q666.67, y eso es lo que
   ocupa su límite y lo que gastó ese mes. Los Q4,000 enteros nunca
   entran: el movimiento se vuelve la primera cuota y el resto queda
   como plan pendiente, que es exactamente como lo cobra el banco. */
function convertirACuotas(mid, cuantas, nombre){
  const m = D.movs.find(x => x.id === mid);
  if(!m || !(cuantas > 1)) return null;
  if(m.cuotaDe) return null;                       // ya es una cuota
  const total = m.monto;
  const mensual = Math.round((total / cuantas) * 100) / 100;
  const plan = {
    id: 'q' + id(), nombre: nombre || m.comercio,
    monto: mensual, totalPlan: total,
    /* "pagadas" son las que ya cubrió, no las que el banco ya
       cobró. Una compra recién hecha no tiene ninguna pagada: la
       primera se cubre cuando pague el estado donde aparezca. */
    pagadas: 0, total: cuantas, desde: m.fecha,
    ultimoAvance: periodoCorte(m.fecha),
  };
  D.tarjeta.cuotas = D.tarjeta.cuotas || [];
  D.tarjeta.cuotas.push(plan);
  m.monto = mensual;
  m.cuotaDe = plan.id;
  m.cuotaNum = 1;
  m.cat = 'cuota';
  guardar();
  return plan;
}

/* Deshacerlo: vuelve a ser una compra normal por su monto entero. */
function deshacerCuotas(mid){
  const m = D.movs.find(x => x.id === mid);
  if(!m || !m.cuotaDe) return false;
  const i = (D.tarjeta.cuotas || []).findIndex(q => q.id === m.cuotaDe);
  if(i >= 0){
    const plan = D.tarjeta.cuotas[i];
    m.monto = num(plan.totalPlan) || m.monto * num(plan.total);
    D.tarjeta.cuotas.splice(i, 1);
  }
  delete m.cuotaDe; delete m.cuotaNum;
  m.cat = categorizar(m.comercio, m.fecha).cat;
  guardar();
  return true;
}

/* A qué corte pertenece una fecha. Sirve para no adelantar dos
   cuotas si en un mismo mes hace dos abonos a la tarjeta. */
function periodoCorte(fecha){
  const dc = num((D.tarjeta || {}).diaCorte) || 1;
  const m = mesDe(fecha), dia = num(fecha.slice(8));
  return dia > dc ? m : mesMenos(m, 1);
}

/* El contador de cuotas se llena solo. Cada mes el banco cobra una
   cuota dentro del estado de cuenta, así que al registrar un pago a
   la tarjeta esa cuota quedó cubierta. Se avanza una sola vez por
   corte: dos abonos en el mismo mes no adelantan dos cuotas, y un
   plan que empezó después del pago no se toca. */
function avanzarCuotasPorPago(fecha){
  const planes = (D.tarjeta || {}).cuotas || [];
  const periodo = periodoCorte(fecha);
  let movidos = 0;
  planes.forEach(q => {
    if(num(q.pagadas) >= num(q.total)) return;      // ya terminó
    /* Se compara contra el corte en que se contó la última: así un
       plan recién abierto no se adelanta por el pago de su propio
       primer corte, y dos abonos del mismo mes no cuentan doble. */
    if(q.ultimoAvance && periodo <= q.ultimoAvance) return;
    q.pagadas = Math.min(num(q.total), num(q.pagadas) + 1);
    q.ultimoAvance = periodo;
    movidos++;
  });
  if(movidos) guardar();
  return movidos;
}

function borrarMov(mid){
  const i = D.movs.findIndex(x => x.id === mid);
  if(i < 0) return false;
  D.movs.splice(i, 1);
  guardar();
  return true;
}

const movsDe = m => D.movs.filter(x => mesDe(x.fecha) === m);
const sinVer = () => D.movs.filter(x => x.nuevo);
function marcarVistos(){
  let n = 0;
  D.movs.forEach(x => { if(x.nuevo){ delete x.nuevo; n++; } });
  if(n) guardar();
  return n;
}
const mesesConDatos = () => [...new Set(D.movs.map(x => mesDe(x.fecha)))].filter(Boolean).sort().reverse();

/* ==========================================================
   MÉTRICAS
   Lo que pidió: cuánto lleva del mes, en qué, y contra qué mes.
   ========================================================== */
function resumenMes(m){
  const movs = movsDe(m);
  const gastos = movs.filter(x => x.tipo === 'gasto');
  const pagos  = movs.filter(x => x.tipo === 'pago');

  const total = gastos.reduce((a, x) => a + x.monto, 0);
  const totalPagos = pagos.reduce((a, x) => a + x.monto, 0);

  const porCat = {};
  gastos.forEach(x => { porCat[x.cat] = (porCat[x.cat] || 0) + x.monto; });

  const porCuenta = {};
  gastos.forEach(x => { porCuenta[x.cuentaId] = (porCuenta[x.cuentaId] || 0) + x.monto; });

  const porComercio = {};
  gastos.forEach(x => {
    const k = claveComercio(x.comercio);
    if(!porComercio[k]) porComercio[k] = {nombre: limpiarComercio(x.comercio), total:0, veces:0};
    porComercio[k].total += x.monto; porComercio[k].veces++;
  });

  const trabajo  = gastos.filter(x => x.ctx === 'trabajo').reduce((a,x) => a + x.monto, 0);
  const personal = total - trabajo;

  /* Por día: el trazo del pulso. */
  const n = diasDelMes(m);
  const porDia = new Array(n).fill(0);
  const movsDia = new Array(n).fill(0);
  gastos.forEach(x => {
    const d = num(x.fecha.slice(8)) - 1;
    if(d >= 0 && d < n){ porDia[d] += x.monto; movsDia[d]++; }
  });

  /* Cuántos días han pasado: el mes en curso va hasta hoy; un
     mes cerrado, entero. Sin esto el promedio diario de un mes
     a medias sale bajísimo y la proyección no sirve. */
  const esMesActual = (m === mesHoy());
  const transcurridos = esMesActual ? num(hoy().slice(8)) : n;
  const promedio = transcurridos > 0 ? total / transcurridos : 0;
  const proyeccion = esMesActual ? promedio * n : total;

  const diasConGasto = porDia.filter(v => v > 0.004).length;
  const picoDia = porDia.indexOf(Math.max(...porDia, 0));

  return {
    mes: m, esMesActual, dias: n, transcurridos,
    total, totalPagos, cuantos: gastos.length,
    porCat, porCuenta, porComercio, porDia, movsDia,
    trabajo, personal, promedio, proyeccion, diasConGasto,
    picoDia: porDia[picoDia] > 0 ? picoDia + 1 : null,
    picoMonto: porDia[picoDia] || 0,
  };
}

function comparar(m){
  const a = resumenMes(m);
  const b = resumenMes(mesMenos(m, 1));
  /* Comparar un mes a medias contra uno entero engaña. Para el
     mes en curso se compara contra los MISMOS días del anterior:
     "vas 12% arriba al día 14", no "vas 60% abajo porque el mes
     no ha terminado". */
  let previo = b.total, parcial = false;
  if(a.esMesActual && b.total > 0){
    const corte = Math.min(a.transcurridos, b.dias);
    previo = b.porDia.slice(0, corte).reduce((x, y) => x + y, 0);
    parcial = true;
  }
  const dif = a.total - previo;
  const pct = previo > 0.004 ? (dif / previo) * 100 : null;
  return {hoy:a, antes:b, previo, dif, pct, parcial};
}

/* ==========================================================
   TARJETA
   Única parte con una deuda que sí hay que llevar. Parte del
   corte que dijo el banco y le suma lo de después, en vez de
   sumar todo desde cero: así un consumo que no se capturó
   desaparece del cálculo en el siguiente corte, en lugar de
   quedarse arrastrando el error para siempre.
   ========================================================== */
function estadoTarjeta(){
  const t = D.tarjeta;
  const b = t.banco || {};
  const c = t.corte || {};
  const limite = num(b.limite) || 4000;

  /* Desde que copió la foto del banco, lo capturado se suma. */
  const desde = b.fecha || '';
  const post = D.movs.filter(m => m.cuentaId === t.cuentaId && m.fecha > desde);
  const consumos = post.filter(m => m.tipo === 'gasto').reduce((a,m) => a + m.monto, 0);
  const abonos   = post.filter(m => m.tipo === 'pago').reduce((a,m) => a + m.monto, 0);

  const alDia      = num(b.alDia);
  const flotante   = num(b.flotante);
  const utilizado  = num(b.utilizado) || (alDia + flotante);
  const estimado   = Math.max(0, utilizado + consumos - abonos);
  const disponible = Math.max(0, limite - estimado);

  const cuotas = (t.cuotas || []).map(q => {
    const faltan = Math.max(0, num(q.total) - num(q.pagadas));
    /* Multiplicar la cuota por las que faltan arrastra el redondeo:
       5 × 666.67 da 3,333.35 cuando lo que debe son 3,333.33. Si el
       plan sabe cuánto fue en total, lo que falta se resta. */
    const plan = num(q.totalPlan) || num(q.monto) * num(q.total);
    const restante = faltan === 0 ? 0
      : Math.max(0, Math.round((plan - num(q.monto) * num(q.pagadas)) * 100) / 100);
    return {...q, faltan, restante, listo: faltan === 0};
  });

  /* Lo que toca pagar es lo que diga el estado de cuenta, no una
     suma propia: si el banco dice cero, está al día. */
  const aPagar = num(c.contado);
  const minimo = num(c.minimo);
  let diasParaPago = null;
  if(c.pago){
    const ms = new Date(c.pago + 'T12:00:00') - new Date(hoy() + 'T12:00:00');
    diasParaPago = Math.round(ms / 86400000);
  }
  const alCorriente = aPagar <= 0.004 && minimo <= 0.004;

  /* El próximo corte, para saber hasta cuándo "cabe" un gasto en
     el mes siguiente de la tarjeta. */
  let proxCorte = null;
  const dc = num(t.diaCorte);
  if(dc >= 1 && dc <= 31){
    const h = hoy(), hoyDia = num(h.slice(8));
    let m = mesDe(h);
    if(hoyDia >= dc) m = mesMenos(m, -1);
    proxCorte = `${m}-${String(Math.min(dc, diasDelMes(m))).padStart(2,'0')}`;
  }

  return {
    limite, alDia, flotante, utilizado, estimado, disponible,
    usado: limite > 0 ? estimado / limite : 0,
    puntos: num(b.puntos), dispCuotas: num(b.dispCuotas),
    actualizado: b.fecha || '',
    saldoCorte: num(c.saldo), fechaCorte: c.fecha || '',
    aPagar, minimo, fechaPago: c.pago || '', diasParaPago, alCorriente,
    consumosPost: consumos, abonosPost: abonos, movs: post,
    cuotas, comprometido: cuotas.reduce((a,q) => a + q.restante, 0),
    proxCorte,
  };
}

/* ==========================================================
   RECORDATORIOS DE PAGOS FIJOS
   Avisan y nada más: no reservan dinero ni descuentan de nada.
   Cuando el banco mande el aviso del cobro, entra como
   cualquier otro movimiento.
   ========================================================== */
function fijosPendientes(){
  const h = hoy(), diaHoy = num(h.slice(8));
  const m = mesHoy();
  return (D.fijos || []).map(f => {
    const dia = Math.min(num(f.dia) || 1, diasDelMes(m));
    const fecha = `${m}-${String(dia).padStart(2,'0')}`;
    const faltan = dia - diaHoy;
    /* ¿Ya se pagó este mes? Se busca un movimiento parecido en
       nombre dentro del mes; es una pista, no una certeza, así
       que el aviso se atenúa pero no desaparece. */
    const clave = claveComercio(f.nombre);
    const visto = movsDe(m).some(x => claveComercio(x.comercio) === clave);
    return {...f, fecha, faltan, visto};
  }).sort((a,b) => a.faltan - b.faltan);
}

/* ==========================================================
   IMPORTAR DESDE CAUDAL
   Se queda solo con gastos y pagos, que es lo que Pulso
   entiende. Ingresos, transferencias, ahorros y retiros se
   descartan: eran justo lo que había que mantener a mano y lo
   que hacía que todo se desajustara.
   ========================================================== */
function leerCaudal(){
  try{
    const crudo = localStorage.getItem(LLAVE_CAUDAL);
    return crudo ? JSON.parse(crudo) : null;
  }catch(e){ return null; }
}

function importarDeCaudal(datos){
  const C = datos || leerCaudal();
  if(!C || !Array.isArray(C.transacciones)) return {ok:false, motivo:'No encontré datos de Caudal en este teléfono'};

  /* Las cuentas de Caudal se mapean por nombre a las de Pulso;
     la que no exista se crea, para no perder de dónde salió
     cada gasto. */
  const mapa = {};
  const soloTarjeta = D.cuentas.filter(x => x.tipo === 'tarjeta');
  (C.bancos || []).forEach(b => {
    const nom = String(b.nombre || '').trim();
    let c = D.cuentas.find(x => x.nombre.toUpperCase() === nom.toUpperCase());
    /* La tarjeta de Caudal se llama "Tc PROMERICA" y la de Pulso
       "Visa Promerica": por nombre no casan y se creaba una
       segunda tarjeta, con lo que los consumos quedaban fuera de
       la deuda. Si hay una sola tarjeta de cada lado, es la misma. */
    if(!c && b.tipo === 'credito' && soloTarjeta.length === 1) c = soloTarjeta[0];
    if(!c){
      c = {id:'c' + (D.cuentas.length + 1), nombre: nom || 'Cuenta',
           tipo: b.tipo === 'credito' ? 'tarjeta' : 'banco',
           color: b.color || '#8E96A3', ult:''};
      D.cuentas.push(c);
    }
    mapa[b.id] = c.id;
  });

  let traidos = 0, saltados = 0;
  const yaHay = new Set(D.movs.map(m => m.huella).filter(Boolean));

  (C.transacciones || []).forEach(t => {
    const tipo = t.tipo;
    /* gasto y gastoTC entran como gasto; "tarjeta" era el abono
       a la tarjeta y entra como pago. El resto se descarta. */
    let nuevo = null;
    if(tipo === 'gasto' || tipo === 'gastoTC') nuevo = 'gasto';
    else if(tipo === 'tarjeta' || tipo === 'pagoTC') nuevo = 'pago';
    if(!nuevo){ saltados++; return; }

    const monto = Math.abs(num(t.monto));
    if(monto <= 0){ saltados++; return; }

    const huella = 'caudal:' + (t.id || (t.fecha + ':' + monto + ':' + (t.descripcion || '')));
    if(yaHay.has(huella)){ saltados++; return; }
    yaHay.add(huella);

    const comercio = limpiarComercio(t.descripcion || t.categoria || 'Movimiento');
    const fecha = t.fecha || hoy();
    const auto = categorizar(comercio, fecha);
    D.movs.push({
      id: id(), fecha, hora: t.hora || '',
      monto, comercio,
      cuentaId: mapa[t.tarjetaId] || mapa[t.bancoId] || D.cuentas[0].id,
      tipo: nuevo,
      cat: nuevo === 'pago' ? 'pago' : auto.cat,
      ctx: auto.ctx,
      origen: 'caudal', huella, nota:'',
    });
    traidos++;
  });

  D.movs.sort((a,b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  D.cfg.importado = true;
  guardarYa();
  return {ok:true, traidos, saltados, meses: mesesConDatos().length};
}

/* ==========================================================
   COMPROBACIÓN INTERNA
   Pulso tiene poco que poder romper —no cuadra saldos—, pero
   lo poco que hay se revisa: que nada esté duplicado, que
   ningún monto sea absurdo y que las sumas de las métricas
   coincidan con los movimientos que las originan.
   ========================================================== */
function comprobar(){
  const fallos = [];
  const vistas = new Set();
  D.movs.forEach(m => {
    if(!m.fecha || !/^\d{4}-\d{2}-\d{2}$/.test(m.fecha)) fallos.push(`Fecha rara en ${m.comercio}: ${m.fecha}`);
    if(!(m.monto > 0)) fallos.push(`Monto no positivo en ${m.comercio}: ${m.monto}`);
    if(!cuenta(m.cuentaId)) fallos.push(`${m.comercio} apunta a una cuenta que no existe`);
    if(m.tipo === 'gasto' && !CATS[m.cat]) fallos.push(`${m.comercio} tiene una categoría desconocida: ${m.cat}`);
    if(m.huella){
      if(vistas.has(m.huella)) fallos.push(`Movimiento duplicado: ${m.comercio} ${fmt(m.monto)}`);
      vistas.add(m.huella);
    }
  });
  mesesConDatos().forEach(m => {
    const r = resumenMes(m);
    const sumaCat = Object.values(r.porCat).reduce((a,b) => a + b, 0);
    if(Math.abs(sumaCat - r.total) > 0.02)
      fallos.push(`${m}: las categorías suman ${fmt(sumaCat)} pero el total es ${fmt(r.total)}`);
    const sumaDia = r.porDia.reduce((a,b) => a + b, 0);
    if(Math.abs(sumaDia - r.total) > 0.02)
      fallos.push(`${m}: los días suman ${fmt(sumaDia)} pero el total es ${fmt(r.total)}`);
    if(Math.abs((r.trabajo + r.personal) - r.total) > 0.02)
      fallos.push(`${m}: trabajo + personal no da el total`);
  });
  return fallos;
}

/* Para las pruebas y para la consola. */
if(typeof window !== 'undefined'){
  window.Pulso = {
    get D(){ return D; },
    cargar, guardar, guardarYa, porDefecto,
    agregarMov, editarMov, borrarMov, movsDe, mesesConDatos, sinVer, marcarVistos,
    categorizar, aprenderRegla, limpiarComercio, claveComercio, contextoDe, leerCuota,
  esDiaOficina, marcarOficina,
  convertirACuotas, deshacerCuotas, avanzarCuotasPorPago, periodoCorte,
    resumenMes, comparar, estadoTarjeta, fijosPendientes,
    importarDeCaudal, leerCaudal, comprobar,
    fmt, fmt0, hoy, mesHoy, mesDe, mesMenos, diasDelMes, diaSemana,
    nombreMes, nombreMesCorto, fechaLarga, CATS, REGLAS, LLAVE, LLAVE_CAUDAL,
  };
}
