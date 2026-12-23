# Adaptación móvil (etapa 1)

## Auditoría
Movimiento en shared/movement.js (ya acepta valores analógicos y el servidor los limita a -1..1), teclado/mouse/cámara en public/js/main.js, paneles en ui.js e inventory-diablo.js.

## Cambios
- Nuevos: public/js/mobile.js, public/mobile.css
- Modificado: public/js/main.js (todo condicionado a pantallas táctiles)
- dist/ regenerado con `npm run build`
- Al elegir un servidor, solicita pantalla completa y orientación horizontal cuando el navegador lo permite. El botón `⛶` permite alternarla durante el juego.
- En pantalla completa aparece el botón semitransparente `Achicar` para salir.
- Si el navegador no ofrece esas APIs (limitación habitual en algunos navegadores móviles), muestra un aviso y pide girar el dispositivo manualmente.

## Validación
- Modo táctil forzado (`?movil=1`) en navegador de desarrollo a 844×390: controles y CSS cargados, sin errores de JavaScript.
- Modo PC (`?movil=0`): no se crean controles táctiles ni se carga `mobile.css`.
- `npm run build` y `npm run test:all`: completados correctamente.
- No probado en dispositivos físicos.

## Pendiente
1. Probar en Android, iPhone, tablet y iPad reales (Safari incluido).
2. Probar espada, arco, pico, hacha, pesca, construcción y barcos con el dedo.
3. Revisar banco, mercado, crafteo, terrenos, NPC y mapa en pantalla chica.
4. Arrastrar objetos a la barra 1–9 puede no funcionar en táctil (mantener apretado equipa/usa).
5. Medir FPS y memoria; si hace falta, reducir vegetación y animales visibles solo en móvil.

## Forzar modo
`?movil=1` activa los controles táctiles, `?movil=0` los desactiva.
