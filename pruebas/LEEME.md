# Pruebas de Pulso

No se empaquetan en el APK: viven aquí, fuera de `www/`.

    node pruebas/motor.mjs      # categorías, métricas, tarjeta, importación
    node pruebas/interfaz.mjs   # las 4 vistas, hojas, flujos y anchos de pantalla

Ambas corren contra los datos reales de Josué, no contra ejemplos
inventados: `datos.json` es una copia de su Caudal.

Regla que no se salta: antes de dar una prueba por buena hay que
correrla contra el código ANTERIOR al arreglo y comprobar que falla.
Una prueba que pasa con y sin el arreglo no prueba nada.

`interfaz.mjs` acepta la ruta de otro `index.html` como argumento,
justo para eso:

    node pruebas/interfaz.mjs /ruta/a/una/copia/rota/index.html
