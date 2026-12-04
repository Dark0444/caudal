#!/bin/sh
# Prueba el lector de notificaciones contra los avisos REALES de Promerica.
# Usa un org.json mínimo porque aquí no hay Android: lo que se prueba son las
# expresiones del Analizador, que es donde se rompe cuando el banco cambia una
# palabra en el aviso.
set -e
raiz=$(cd "$(dirname "$0")/../.." && pwd)
tmp=$(mktemp -d)
mkdir -p "$tmp/com/caudal/finanzas"
cp "$raiz/android-plugin/Analizador.java" "$tmp/com/caudal/finanzas/"
cp -r "$raiz/pruebas/lector/org" "$tmp/"
cp "$raiz/pruebas/lector/Prueba.java" "$tmp/"
cd "$tmp"
javac -encoding UTF-8 -d . org/json/*.java com/caudal/finanzas/Analizador.java Prueba.java
java -Dfile.encoding=UTF-8 Prueba
