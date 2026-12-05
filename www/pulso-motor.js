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
/* Los tipos salen del estado de cuenta de Promerica, no de una
   idea mía de cómo debería ser. Cada renglón del PDF cae en uno:

     COMPRA POR POS - X ................ gasto
     RETIRO EN ATM ..................... retiro  (efectivo que sale)
     OPERACIONES ACH / TRANSFERENCIAS .. envio   (se lo mandó a alguien)
     PAGO TC VIA INTERNET BANKING ...... pago    (baja la deuda, no es gasto)
     N.C. PAGO DE SUELDOS Y SALARIOS ... ingreso
     ACH <nombre> (crédito) ............ ingreso
     NC REV COMPRA POS ................. ingreso (le devolvieron)

   Lo que cuenta como "gastado" son gasto y retiro: lo demás o entra,
   o cambia de bolsillo. Mezclarlos infla el mes con dinero que no se
   consumió —pagar la tarjeta no es gastar: lo gastado fueron los
   consumos, y esos ya están contados uno por uno. */
const TIPOS = ['gasto', 'retiro', 'envio', 'pago', 'traslado', 'ingreso'];
const SALEN = ['gasto', 'retiro', 'envio', 'pago', 'traslado'];  // reducen la cuenta
const GASTADO = ['gasto', 'retiro'];                      // lo que de verdad consumió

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
  educacion: {n:'Universidad',  g:'🎓', c:'#9B8CFF'},
  ocio:      {n:'Salidas',      g:'🎟️', c:'#FF9FD6'},
  transporte:{n:'Transporte',   g:'🚗', c:'#7FD4C1'},
  descuento: {n:'Descuentos',   g:'📋', c:'#8E96A3'},
  cuota:     {n:'Cuotas',       g:'📆', c:'#F5C451'},
  otros:     {n:'Otros',        g:'•',  c:'#8E96A3'},
  /* Estas no son consumo; existen para poder verlas en la lista. */
  efectivo:  {n:'Efectivo',     g:'🏧', c:'#C0A062'},
  envio:     {n:'Enviado',      g:'↗',  c:'#8E96A3'},
  pago:      {n:'Pago tarjeta', g:'✓',  c:'#6FD6A8'},
  ingreso:   {n:'Entró',        g:'↙',  c:'#6FD6A8'},
};

/* Orden importante: gana la primera que coincida, así que lo
   específico va antes que lo general.
   Las cuotas van de primeras porque la línea del estado de
   cuenta arrastra el nombre del comercio original —"INTRACUOTAS
   # 2 Cuota 6/6 VC06 CLICK CHIMALTENANGO"— y si se evalúa
   después, "CLICK" la manda a tiendas y la cuota desaparece. */
const REGLAS = [
  [/INTRACUOTAS|EXTRAFINANCIAMIENTO|\bCUOTA\s*#|VISACUOTAS/i, 'cuota'],
  [/UNIVERSIDAD|MARIANO\s*GALVE|\bUMG\b|COLEGIO|MATRICULA/i, 'educacion'],
  [/ESTACION\s+DE\s+SERVICIO|PERZAGAS|\bPUMA\b|\bSHELL\b|TEXACO|COMBUSTIBLES|\bUNO\b.*(GASOL|SERVI)|GASOLINERA/i, 'gasolina'],
  [/LA\s+TORRE|DESPENSA|\bPAIZ\b|WALMART|\bMAXI\s*DESPENSA|SUPERMERCAD|OFERTON|DISTRIBUIDORA|LA\s+BODEGONA|BODEGA\s+DE\s+ALIMENTOS/i, 'super'],
  [/SUBWAY|MC\s*DONALD|BURGER\s*KING|POLLO\s+CAMPERO|DOMINO|PIZZA|TACO|CAFE|CAFÉ|RESTAURANT|ICE\s+PENGUIN|XICOTENCATL|SARITA|PANADER|UBER\s*\*?\s*EATS|PEDIDOSYA|PANDA\s+EXPRESS|LAI\s*LAI|ISOPAN|MONOLOCO|LAS\s+CREPAS|EL\s+TOLDO|DOBLADAS|GO\s+GREEN|LA\s+LLORONA|EL\s+CAYUCO|BARISTA|HELADER|MISTER\s+TACO|LATABERNA|LA\s+TABERNA|HELADOS|PANORAMA|BOREAL/i, 'comida'],
  [/MEGAPACA|ECONOPACA|\bPACA\b|SIMAN|\bZARA\b|BATA\b/i, 'ropa'],
  [/ANTHROPIC|CLAUDE\s+BY|STEAM|STEAMGAMES|NETFLIX|SPOTIFY|GOOGLE|ROBLOX|YOUTUBE|MICROSOFT|OPENAI|APPLE\.COM|PLAYSTATION|XBOX|EPIC\s*GAMES|HBOMAX|\bHBO\b|DISNEY|SUPERCELL|FSPRG|NINTENDO|TWITCH/i, 'digital'],
  [/CLARO|TIGO|MOVISTAR|TELEFON/i, 'telefonia'],
  [/SEGURO|MAFRE|MAPFRE|ASEGURADORA/i, 'seguro'],
  [/CURACAO|\bCLICK\b|ELEKTRA|INTELAF|ABCOMPANY|CEMACO|NOVEX|TIENDA|PUNTO\s+NARANJ|GYKS|ACCESORIOS/i, 'tienda'],
  [/PARQUEO|GARITA|PARKING|ESTACIONAMIENTO/i, 'parqueo'],
  [/UBER\s+RIDES|\bUBER\b(?!\s*\*?\s*EATS)|\bTAXI\b|INDRIVE/i, 'transporte'],
  [/FARMACIA|GALENO|CRUZ\s+VERDE|FENIX|BATTERY|CLINICA|HOSPITAL|LABORATORIO|SUPER\s+AHORRO/i, 'salud'],
  [/\bIRTRA\b|VALLE\s+DORADO|CINE|CINEPOLIS|PARQUE|CONVIVIO|MUSEO|BOLICHE|HOTEL|RESORT|HOSTAL/i, 'ocio'],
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
/* Entre "Cuota" y el número puede venir "#", y el OCR a veces lo
   lee como "+" o como "º". Se acepta cualquier signo suelto. */
const RE_CUOTA_N = /cuota\s*[#+ºo*.-]?\s*(\d{1,2})\s*(?:\/|\s+de\s+)\s*(\d{1,2})\b/i;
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
      /* La tarjeta se calcula de los movimientos del estado, igual
         que la cuenta. Aquí no va ningún saldo escrito a mano: lo
         que se escribe hoy es mentira mañana, y durante semanas la
         pantalla de la tarjeta mostró una foto congelada que no
         tenía nada que ver con lo que él cargaba.

         Lo único que hace falta del banco es un ancla: cuánto debía
         en una fecha. Con eso, el saldo de cualquier otro día sale
         de sumar y restar los movimientos, y siempre cuadra con el
         papel. Sin ancla también funciona, contando solo desde el
         primer movimiento cargado, y la app lo dice. */
      ancla: {fecha:'', saldo:0},
      limite: 0,
      banco: {},            // puntos y línea de cuotas: informativo
      cuotas: [],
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
  const tipo = TIPOS.indexOf(m.tipo) >= 0 ? m.tipo : 'gasto';
  const auto = categorizar(comercio, fecha);
  const mov = {
    id: m.id || id(),
    fecha,
    hora: m.hora || '',
    monto: Math.abs(num(m.monto)),
    comercio,
    cuentaId: m.cuentaId || D.cuentas[0].id,
    tipo,
    cat: tipo === 'gasto' ? (m.cat && CATS[m.cat] ? m.cat : auto.cat)
       : tipo === 'retiro' ? 'efectivo'
       : tipo === 'envio'  ? 'envio'
       : tipo === 'pago'   ? 'pago'
       : tipo === 'traslado' ? 'traslado' : 'ingreso',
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
  /* "Gastado" son los consumos y el efectivo que sacó. Pagar la
     tarjeta no es gastar —esos consumos ya están contados uno por
     uno— y lo que manda por ACH cambia de bolsillo, no se consume.
     Cada cosa va por su lado para que el número del mes signifique
     algo. */
  const gastos = movs.filter(x => GASTADO.indexOf(x.tipo) >= 0);
  const pagos  = movs.filter(x => x.tipo === 'pago');
  const envios = movs.filter(x => x.tipo === 'envio');
  const entradas = movs.filter(x => x.tipo === 'ingreso');

  const total = gastos.reduce((a, x) => a + x.monto, 0);
  const totalPagos = pagos.reduce((a, x) => a + x.monto, 0);
  const totalEnvios = envios.reduce((a, x) => a + x.monto, 0);
  const totalIngresos = entradas.reduce((a, x) => a + x.monto, 0);
  const queda = totalIngresos - total - totalEnvios - totalPagos;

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
    total, totalPagos, totalEnvios, totalIngresos, queda,
    cuantos: gastos.length, cuantosIngresos: entradas.length,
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

   El estado de cuenta de la tarjeta es un documento con su propia
   aritmética: un saldo que viene de antes, las compras del ciclo,
   los pagos recibidos, y un corte que cierra la cuenta cada día 10.
   Todo eso está en los renglones que él carga; no hay que pedírselo
   a mano.

   Antes esta parte vivía de una foto escrita a mano en el código
   —saldo, corte, cuotas—, congelada en una fecha. Por eso no cuadró
   nunca con sus papeles: la app ignoraba los movimientos cargados y
   repetía los números de otro mes.

   Ahora el saldo sale de los renglones. Lo único que se le pide al
   banco es un ancla: cuánto debía en una fecha. Con eso el saldo de
   cualquier día se calcula sumando y restando movimientos desde
   ahí, hacia adelante o hacia atrás, y coincide con el papel. Sin
   ancla también funciona, contando desde el primer movimiento
   cargado, y la app avisa de que eso no es el saldo real.
   ========================================================== */

/* Movimientos de la tarjeta, en orden. */
/* Redondeo a centavos: el dinero de un estado de cuenta no tiene
   más decimales, y arrastrarlos hace que dos cifras iguales no
   parezcan iguales. */
function red2(v){ return Math.round(v * 100) / 100; }

function movsTarjeta(){
  return D.movs.filter(m => m.cuentaId === D.tarjeta.cuentaId)
               .sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0);
}

/* Cuánto se movió la deuda en (desde, hasta]: las compras suman y
   los pagos restan, que es como lo apunta el estado. */
function movimientoDeuda(desde, hasta){
  return movsTarjeta().reduce((a, m) => {
    if(desde && m.fecha <= desde) return a;
    if(hasta && m.fecha > hasta) return a;
    if(m.tipo === 'gasto') return a + m.monto;
    if(m.tipo === 'pago')  return a - m.monto;
    return a;
  }, 0);
}

/* Lo que se debía al cerrar un día. */
function saldoTarjetaEn(fecha){
  const a = D.tarjeta.ancla || {};
  if(!a.fecha) return red2(movimientoDeuda('', fecha));
  return red2(fecha >= a.fecha
    ? num(a.saldo) + movimientoDeuda(a.fecha, fecha)
    : num(a.saldo) - movimientoDeuda(fecha, a.fecha));
}

/* Los cortes caen el día N de cada mes. */
function diaDeCorte(){ return Math.min(Math.max(num(D.tarjeta.diaCorte) || 10, 1), 28); }
function corteDelMes(mes){
  return `${mes}-${String(Math.min(diaDeCorte(), diasDelMes(mes))).padStart(2, '0')}`;
}
function corteAntesDe(fecha){
  const m = mesDe(fecha);
  return num(fecha.slice(8)) > diaDeCorte() ? corteDelMes(m) : corteDelMes(mesMenos(m, 1));
}
function corteDespuesDe(fecha){
  return corteDelMes(mesMenos(mesDe(corteAntesDe(fecha)), -1));
}

function estadoTarjeta(){
  const t = D.tarjeta;
  const h = hoy();
  const hayDatos = movsTarjeta().length > 0 || !!(t.ancla && t.ancla.fecha);

  const estimado   = Math.max(0, saldoTarjetaEn(h));
  const ultCorte   = corteAntesDe(h);
  const proxCorte  = corteDespuesDe(h);
  const saldoCorte = Math.max(0, saldoTarjetaEn(ultCorte));

  /* Lo que debe pagar es el saldo del corte menos lo abonado desde
     entonces: tal cual lo liquida el banco. */
  const abonadoTrasCorte = movsTarjeta()
    .filter(m => m.tipo === 'pago' && m.fecha > ultCorte)
    .reduce((a, m) => a + m.monto, 0);
  const aPagar = Math.max(0, red2(saldoCorte - abonadoTrasCorte));
  const alCorriente = aPagar <= 0.004;

  /* Lo comprado después del corte aún no se le ha cobrado: va en la
     factura siguiente. Es la diferencia que más confunde entre la
     tarjeta y el débito, y por eso se muestra aparte. */
  const flotante = Math.max(0, red2(estimado - aPagar));

  /* El pago vence unos 23 días después del corte. Va marcada como
     estimada y nunca sustituye a la del banco: una fecha inventada
     con cara de certeza es como se le pasa un pago. */
  const b = t.banco || {};
  let fechaPago = b.fechaPago || '', pagoEstimado = false;
  if(!fechaPago){
    const d = new Date(ultCorte + 'T12:00:00');
    d.setDate(d.getDate() + 23);
    fechaPago = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    pagoEstimado = true;
  }
  const diasParaPago = fechaPago
    ? Math.round((new Date(fechaPago + 'T12:00:00') - new Date(h + 'T12:00:00')) / 86400000)
    : null;

  const limite = num(t.limite) || num(b.limite) || 0;
  const disponible = limite > 0 ? Math.max(0, red2(limite - estimado)) : null;

  const cuotas = (t.cuotas || []).map(q => {
    const faltan = Math.max(0, num(q.total) - num(q.pagadas));
    /* Multiplicar la cuota por las que faltan arrastra el redondeo:
       5 × 666.67 da 3,333.35 cuando debe 3,333.33. Si el plan sabe
       cuánto fue en total, lo que falta se resta. */
    const plan = num(q.totalPlan) || num(q.monto) * num(q.total);
    const restante = faltan === 0 ? 0 : Math.max(0, red2(plan - num(q.monto) * num(q.pagadas)));
    return {...q, faltan, restante, listo: faltan === 0};
  });

  return {
    hayDatos,
    anclada: !!(t.ancla && t.ancla.fecha),
    ancla: t.ancla || {fecha:'', saldo:0},
    limite, disponible,
    usado: limite > 0 ? estimado / limite : null,
    estimado, saldoCorte, flotante, abonadoTrasCorte,
    ultCorte, proxCorte, fechaCorte: ultCorte,
    aPagar, minimo: 0, fechaPago, pagoEstimado, diasParaPago, alCorriente,
    puntos: num(b.puntos), dispCuotas: num(b.dispCuotas),
    actualizado: (t.ancla && t.ancla.fecha) || '',
    movs: movsTarjeta(),
    cuotas, comprometido: cuotas.reduce((a, q) => a + q.restante, 0),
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
   IMPORTAR UN ESTADO DE CUENTA DE PROMERICA
   ----------------------------------------------------------
   Esta es la fuente de verdad. Las notificaciones capturan al
   vuelo, pero el que manda es el estado de cuenta: está completo,
   lo firma el banco y no se le escapa nada. Pegando la tabla del
   portal —"TRANSACCIONES POR FECHA"— el mes queda exacto.

   La tabla viene así, con tabuladores o con varios espacios:
     17/9/2026  286086  COMPRA POR POS - UBER*EATS GUATEMALA GT  77.38  0.00
     19/9/2026  91987222  ACH JOSUE ERASMO RODRIGUEZ  0.00  5,000.00
   y en la tarjeta, con el número de tarjeta en la segunda columna.
   ========================================================== */

/* Qué es cada renglón, por su descripción. El orden importa: lo
   específico antes que lo general. */
const RENGLONES = [
  [/^\s*PAGO\s+TC\b|PAGO\s+DE\s+TARJETA/i,                 'pago'],
  [/^\s*N\.?C\.?\s*PAGO\s+DE\s+SUELDOS|SUELDOS\s+Y\s+SALARIOS/i, 'ingreso'],
  [/^\s*N\.?C\.?\s*REV|REVERSO|DEVOLUCI/i,                   'ingreso'],
  [/RETIRO\s*EN\s*ATM|RETIRO\s*ATM|RETIROEN/i,                  'retiro'],
  [/^\s*OPERACIONES\s+ACH|TRANSFERENCIAS?\s+A\s+TERCEROS/i,   'envio'],
  [/^\s*ACH\b/i,                                              'ingreso'],   // ACH <nombre>: recibido
  [/^\s*COMPRA\s+POR\s+POS\s*-?\s*/i,                       'gasto'],
];

/* "COMPRA POR POS - UBER*EATS GUATEMALA GT" → "UBER EATS GUATEMALA" */
function comercioDeRenglon(desc){
  let d = String(desc || '').trim();
  d = d.replace(/^\s*COMPRA\s+POR\s+POS\s*-?\s*/i, '');
  d = d.replace(/^\s*N\.?C\.?\s*/i, '');
  /* En una cuota, el nombre del comercio viene detrás de todo el
     papeleo del plan: "# 2 Cuota # 4/6 VC06 CLICK CHIMALTENANGO".
     Lo que interesa es CLICK CHIMALTENANGO, que es lo que él
     reconoce y por lo que se agrupan las cuotas de un mismo plan. */
  d = d.replace(/^[#\s\d]*cuota\s*[#+ºo*.-]?\s*\d{1,2}\s*(?:\/|\s+de\s+)\s*\d{1,2}\s*/i, '');
  d = d.replace(/^\s*VC[O0]*\s*\d{0,2}\s+/i, '');   // VC06, VCO6, VCO06: el OCR cambia O por 0
  d = d.replace(/^\s*(?:INTRACUOTAS|EXTRAFINANCIAMIENTO)[\s#\d-]*/i, '');
  /* Colas del estado de la tarjeta: " -GT -CHIMALTENANGO", " --" */
  d = d.replace(/\s*-{2,}\s*$/, '');
  d = d.replace(/\s*-\s*(?:GT|US|MX|ES|PA|CR|SV|HN|NI)\b.*$/i, '');
  return limpiarComercio(d);
}

function montoDeTexto(t){
  const n = String(t || '').replace(/[^\d.,-]/g, '').replace(/,/g, '');
  const v = parseFloat(n);
  return isFinite(v) ? Math.abs(v) : 0;
}

/* dd/mm/aaaa o d/m/aaaa → aaaa-mm-dd */
function fechaDeTexto(t){
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(t || '').trim());
  if(!m) return null;
  return `${m[3]}-${String(num(m[2])).padStart(2,'0')}-${String(num(m[1])).padStart(2,'0')}`;
}

/* Parte un renglón en columnas. El portal se copia con tabuladores
   o con varios espacios; un CSV viene con comas o puntos y coma. La
   coma es delicada porque los montos la llevan dentro —"1,567.92"—,
   así que ahí se respetan las comillas y, si no las hay, se vuelven
   a pegar los trozos que son un monto partido por su propia coma. */
function columnas(l){
  if(/\t/.test(l) || /\s{2,}/.test(l))
    return l.split(/\t+|\s{2,}/).map(x => x.trim()).filter(x => x !== '');

  const sep = (l.split(';').length > l.split(',').length) ? ';' : ',';
  const fuera = [];
  let act = '', comillas = false;
  for(let i = 0; i < l.length; i++){
    const c = l[i];
    if(c === '"'){ comillas = !comillas; continue; }
    if(c === sep && !comillas){ fuera.push(act); act = ''; continue; }
    act += c;
  }
  fuera.push(act);

  if(sep === ','){
    /* "1" + "567.92" volvían partidos: se reúnen. */
    for(let i = fuera.length - 2; i >= 0; i--){
      if(/^\d{1,3}$/.test(fuera[i].trim()) && /^\d{3}(\.\d{2})?$/.test(fuera[i+1].trim())){
        fuera[i] = fuera[i].trim() + ',' + fuera[i+1].trim();
        fuera.splice(i+1, 1);
      }
    }
  }
  return fuera.map(x => x.trim()).filter(x => x !== '');
}

/* Lee la tabla pegada y devuelve los movimientos, sin guardarlos:
   así se puede enseñar lo que va a entrar antes de tocar nada. */
function leerEstado(texto, cuentaId){
  const filas = [];
  const avisos = [];
  let debitos = 0, creditos = 0, saltadas = 0;
  const repes = {};

  String(texto || '').split(/\r?\n/).forEach(linea => {
    const l = linea.trim();
    if(!l) return;
    const col = columnas(l);
    if(col.length < 3) return;
    const fecha = fechaDeTexto(col[0]);
    if(!fecha) return;                       // encabezados, totales, basura

    /* Los dos últimos números son débito y crédito; lo de en medio,
       la descripción. En la tarjeta sobra además la moneda al final. */
    let fin = col.length;
    if(/^[A-ZÁÉÍÓÚ]+$/i.test(col[fin-1]) && !/\d/.test(col[fin-1])) fin--;   // QUETZALES
    const credito = montoDeTexto(col[fin-1]);
    const debito  = montoDeTexto(col[fin-2]);
    /* La segunda columna es el documento (cuenta) o el número de
       tarjeta (TC). Se quita mirando la columna, no con una
       expresión sobre el texto: "2817 N.C. PAGO DE SUELDOS" tiene
       un documento de cuatro dígitos y una descripción que empieza
       por letras, y cualquier regla por longitud se equivoca con
       uno de los dos lados. */
    const medio = col.slice(1, fin-2);
    if(medio.length > 1 && /^[\/]?(\d+|[\d*]{8,})$/.test(medio[0])) medio.shift();
    /* y si el número se pegó al texto: "/925862 COMPRA POR POS - ..." */
    if(medio.length) medio[0] = medio[0].replace(/^\/?\d{3,}\s+(?=[A-ZÁÉÍÓÚ])/i, '');
    const desc = medio.join(' ').trim();
    if(!desc) return;

    const monto = debito > 0 ? debito : credito;
    if(monto <= 0){ saltadas++; return; }    // seguros en 0.00 y demás

    let tipo = null;
    for(const [re, t] of RENGLONES){ if(re.test(desc)){ tipo = t; break; } }
    if(!tipo){
      /* Sin patrón conocido: manda la columna. En la tarjeta un
         débito es un consumo; en la cuenta, un cargo. */
      tipo = credito > 0 ? 'ingreso' : 'gasto';
    }
    /* Un ACH puede ir en cualquiera de las dos columnas. */
    if(/^\s*ACH\b/i.test(desc) && debito > 0) tipo = 'envio';
    if(tipo === 'ingreso' && debito > 0 && credito === 0) tipo = 'envio';
    /* El pago de la tarjeta sale DOS veces: como débito en la cuenta
       y como crédito en la tarjeta. Es el mismo dinero. El que baja
       la deuda es el de la tarjeta; el de la cuenta es un traslado
       entre sus propios bolsillos. Contar los dos como pago duplica
       la cifra, y contarlos como gasto la duplicaría dos veces. */
    if(tipo === 'pago' && !esTarjetaId(cuentaId)) tipo = 'traslado';

    const comercio = comercioDeRenglon(desc);
    const cuota = leerCuota(desc);
    /* La huella lleva en qué repetición va. El mismo comercio puede
       cobrar dos veces lo mismo el mismo día —le pasó con dos cargos
       de 3.84 el 19 de noviembre— y sin esto el segundo se perdía
       por parecer repetido. */
    const base = 'edc:' + cuentaId + ':' + fecha + ':' + monto.toFixed(2) + ':'
               + claveComercio(desc).slice(0, 18);
    repes[base] = (repes[base] || 0) + 1;
    filas.push({fecha, monto, comercio, tipo, cuota, desc,
                huella: base + (repes[base] > 1 ? ':' + repes[base] : '')});
    debitos += debito; creditos += credito;
  });

  if(saltadas) avisos.push(`${saltadas} renglón(es) en 0.00 omitidos`);
  return {filas, debitos: Math.round(debitos*100)/100,
          creditos: Math.round(creditos*100)/100, avisos};
}

/* Una hoja de Excel o un CSV se convierten a las mismas líneas que
   entiende leerEstado: así hay un solo lector de estados de cuenta
   y no dos que se van separando con el tiempo. */
function filasAtexto(filas){
  return filas.map(f => (f || []).map(c => {
    if(c == null) return '';
    /* Excel puede traer la fecha como número de serie o como Date. */
    if(c instanceof Date)
      return `${c.getDate()}/${c.getMonth()+1}/${c.getFullYear()}`;
    if(typeof c === 'number' && c > 40000 && c < 60000 && Number.isInteger(c)){
      const d = new Date(Date.UTC(1899, 11, 30) + c * 86400000);
      return `${d.getUTCDate()}/${d.getUTCMonth()+1}/${d.getUTCFullYear()}`;
    }
    if(typeof c === 'number') return c.toFixed(2);
    return String(c).trim();
  }).join('\t')).join('\n');
}

/* Mete lo leído. Lo que ya estaba no se repite: la huella lleva
   fecha, monto y comercio, así que volver a pegar el mismo estado
   —o uno que se traslape con el anterior— no duplica nada. */
/* Qué hay ya metido en el periodo que cubre un estado, y de dónde
   vino. Sirve para avisar antes de cargar: si en esas fechas ya hay
   movimientos que llegaron por otro camino —el aviso del banco, la
   importación de Caudal, escritos a mano— son los MISMOS hechos con
   otra huella, y cargar encima los deja por duplicado. */
function queHayEn(cuentaId, desde, hasta){
  const dentro = D.movs.filter(m => m.cuentaId === cuentaId && m.fecha >= desde && m.fecha <= hasta);
  const porOrigen = {};
  dentro.forEach(m => { const o = m.origen || 'manual'; porOrigen[o] = (porOrigen[o] || 0) + 1; });
  return {total: dentro.length, porOrigen,
          ajenos: dentro.filter(m => m.origen !== 'estado').length};
}

/* Un estado de cuenta es la verdad de su periodo: lo que el banco
   dice que pasó entre dos fechas, completo. Por eso 'reemplazar'
   borra lo que hubiera en ese rango PARA ESA CUENTA y deja solo lo
   del estado. No toca otras cuentas ni otras fechas. */
function importarEstado(texto, cuentaId, reemplazar){
  const r = leerEstado(texto, cuentaId);
  if(!r.filas.length) return {...r, traidos:0, repetidos:0, borrados:0, leidas:0};

  const fechas = r.filas.map(f => f.fecha).sort();
  const desde = fechas[0], hasta = fechas[fechas.length - 1];
  let borrados = 0;
  if(reemplazar){
    const antes = D.movs.length;
    D.movs = D.movs.filter(m =>
      !(m.cuentaId === cuentaId && m.fecha >= desde && m.fecha <= hasta));
    borrados = antes - D.movs.length;
  }

  const yaHay = new Set(D.movs.map(x => x.huella).filter(Boolean));
  let traidos = 0, repetidos = 0;
  r.filas.forEach(f => {
    if(yaHay.has(f.huella)){ repetidos++; return; }
    yaHay.add(f.huella);
    const m = agregarMov({
      fecha: f.fecha, monto: f.monto, comercio: f.comercio, tipo: f.tipo,
      cuentaId, origen: 'estado', huella: f.huella, cuota: f.cuota,
    });
    if(m) traidos++; else repetidos++;
  });
  D.movs.sort((a,b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
  guardarYa();
  return {...r, traidos, repetidos, borrados, desde, hasta, leidas: r.filas.length};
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
    resumenMes, comparar, estadoTarjeta, saldoTarjetaEn, movsTarjeta, corteAntesDe, corteDespuesDe, movimientoDeuda, fijosPendientes, TIPOS, GASTADO, SALEN,
    importarDeCaudal, leerCaudal, comprobar, leerEstado, importarEstado, filasAtexto, queHayEn,
    fmt, fmt0, hoy, mesHoy, mesDe, mesMenos, diasDelMes, diaSemana,
    nombreMes, nombreMesCorto, fechaLarga, CATS, REGLAS, LLAVE, LLAVE_CAUDAL,
  };
}
