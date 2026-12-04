#!/usr/bin/env node
/* Copia a www/vendor/ las librerías y fuentes que la app necesita para
   funcionar SIN internet dentro del APK. Se ejecuta en la compilación,
   después de npm install, porque esos archivos no se versionan.

   Si algo falta, no rompe la compilación: solo avisa. La app tiene
   respaldo por CDN para SheetJS, y las fuentes caen al tipo del sistema. */
const fs = require('fs');
const path = require('path');

const raiz = path.resolve(__dirname, '..');
const destino = path.join(raiz, 'www', 'vendor');
fs.mkdirSync(destino, { recursive: true });

const avisos = [];

function copiar(origenRel, nombreDestino) {
  const origen = path.join(raiz, 'node_modules', origenRel);
  if (!fs.existsSync(origen)) { avisos.push('falta ' + origenRel); return false; }
  fs.copyFileSync(origen, path.join(destino, nombreDestino));
  return true;
}

/* ---- SheetJS (respaldo en Excel) ---- */
copiar('xlsx/dist/xlsx.full.min.js', 'xlsx.full.min.js');

/* ---- Fuentes ---- */
const fuentes = [
  /* DM Sans lleva el texto: humanista, abierta, cómoda de leer a
     15px en un teléfono. */
  { paq: '@fontsource/dm-sans', familia: 'DM Sans', pesos: [400, 500, 600, 700] },
  /* Space Grotesk lleva las cifras y los títulos: cifras de ancho
     fijo, cero cortado que no se confunde con la O, y un dibujo
     con carácter propio para que el monto grande sea el que manda.
     Si una descarga falla, el CSS cae a Manrope y no se rompe nada. */
  { paq: '@fontsource/space-grotesk', familia: 'Space Grotesk', pesos: [500, 600, 700] },
  { paq: '@fontsource/manrope', familia: 'Manrope', pesos: [500, 600, 700] }
];

let css = '/* Fuentes locales: el APK no depende de Google Fonts */\n';
for (const f of fuentes) {
  for (const peso of f.pesos) {
    const base = f.paq.split('/')[1];
    const archivo = `${base}-latin-${peso}-normal.woff2`;
    const rel = path.join(f.paq, 'files', archivo);
    if (copiar(rel, archivo)) {
      css += `@font-face{font-family:'${f.familia}';font-style:normal;font-weight:${peso};`
           + `font-display:swap;src:url('${archivo}') format('woff2');}\n`;
    }
  }
}
fs.writeFileSync(path.join(destino, 'fuentes.css'), css, 'utf8');

const copiados = fs.readdirSync(destino);
console.log(`vendor: ${copiados.length} archivo(s) en www/vendor`);
if (avisos.length) {
  console.log('::warning title=Recursos locales incompletos::' + avisos.join(', '));
}

/* Una fuente que no se copia no rompe nada: la app cae al tipo del
   sistema y se ve distinta sin que nadie lo note. Eso ya pasó una vez
   —el package.json no declaraba las fuentes que el CSS pedía y el APK
   salió con otra letra—, así que aquí se para la compilación. */
const esperadas = fuentes.reduce((n, f) => n + f.pesos.length, 0);
const woff = copiados.filter(x => x.endsWith('.woff2')).length;
if (woff < esperadas) {
  console.log(`::error title=Faltan fuentes::Se esperaban ${esperadas} archivos .woff2 y`
    + ` llegaron ${woff}. Revisa que cada @fontsource del CSS esté en package.json.`
    + ` Faltan: ${avisos.join(', ')}`);
  process.exit(1);
}
