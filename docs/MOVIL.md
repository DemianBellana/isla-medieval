# Adaptación móvil (etapa 1)

## Auditoría
Movimiento en shared/movement.js (ya acepta valores analógicos y el servidor los limita a -1..1), teclado/mouse/cámara en public/js/main.js, paneles en ui.js e inventory-diablo.js.

## Cambios de optimización móvil
- Los ajustes de esta etapa están confinados a `public/mobile.css` y a `initTouch` en `public/js/mobile.js`; el CSS se descarga solo cuando `TOUCH` está activo.
- HUD compactos y reorganizados según orientación y tamaño, con áreas seguras de iPhone, hotbar desplazable y botones táctiles de al menos 44–48 px.
- Durante la partida, el área de juego bloquea gestos de zoom y rebote de página. Los paneles y campos editables conservan la manipulación táctil; no se usa `user-scalable=no`.
- Los gestos WebKit de zoom se cancelan solo durante la partida y fuera de paneles y campos editables.
- Se recalcula el renderizado al cambiar la orientación, el viewport visual o el estado de pantalla completa, agrupando los cambios por frame.
- La pantalla completa usa Fullscreen API y requiere gesto del usuario. La fijación horizontal se intenta solo si el navegador la permite. Safari y navegadores iOS pueden no ofrecer una API de pantalla completa para páginas web; en ese caso se mantiene el modo inmersivo del viewport y se indica girar el dispositivo.
- La optimización móvil no cambia gameplay ni servidor. Como pedido separado, `server/systems/gold.js` mantiene la búsqueda, multa y confiscación de la Guardia, pero ya no quita vida si el jugador no tiene oro.

## Validación
- `npm run build`: completado correctamente.
- `npm run test:all`: 5/5 suites aprobadas; `npm test`: 114 comprobaciones aprobadas, incluida la prueba de Guardia sin daño.
- Navegador integrado con `?movil=1`: emulación a 360×800, 390×844, 844×390, 1024×768 y 768×1024; no hubo desbordamiento de página. Los controles quedaron dentro del viewport y el joystick respondió al gesto sintético y volvió a reposo. Esto no sustituye un dedo/dispositivo real.
- Al activar `m-playing` en la emulación, `touch-action` resulta `none` para el juego y joystick y `manipulation` para los paneles; no se simuló un pellizco real del navegador.
- Regresión PC a 1366×768 con `?movil=0`: sin clase `touch`, hoja `mobile.css` ni controles móviles. La página quedó en el inicio de sesión; no se pudo comparar la partida activa en esta ejecución.
- El navegador integrado informa `document.fullscreenEnabled=true`, pero no se completó el ciclo de pantalla completa desde una partida activa. No se verificaron gestos de zoom ni orientación en dispositivos físicos.
- Brave/Chrome Android, Brave/Safari iPhone, tablets e iPad reales: pendientes de prueba física.

## Pendiente
1. Probar en Android, iPhone, tablet y iPad reales (Safari incluido); Brave y Chrome no son equivalentes a WebKit en iOS.
2. Confirmar gestos de zoom, joystick, botones, pantalla completa y salida en cada navegador/dispositivo físico.
3. Medir FPS, uso de memoria y temperatura en dispositivos reales; las métricas de navegador integrado no sustituyen esa prueba.
4. Arrastrar objetos a la barra 1–9 puede no funcionar en táctil (mantener apretado equipa/usa).

## Forzar modo
`?movil=1` activa los controles táctiles, `?movil=0` los desactiva.

## Perfiles gráficos móviles (etapa 7)

El selector BAJA, MEDIA, ALTA o AUTO aparece en los ajustes móviles. La elección se guarda como `movil-calidad`; AUTO conserva su propia selección y no la reemplaza por la recomendación. La activación normal requiere pantalla táctil y puntero grueso; `?movil=1` y `?movil=0` son overrides de prueba.

| Perfil | Alto máximo del buffer | Escala de render | Texturas HD | Sombras | Radio de sectores por defecto | Vegetación y partículas |
| --- | ---: | ---: | ---: | --- | ---: | ---: |
| BAJA | 540 px | 0.78 | 128×128 | Desactivadas | 2 | 50% |
| MEDIA | 720 px | 0.90 | 192×192 | 512×512 | 3 | 75% |
| ALTA | 960 px | 1.00 | 256×256 | 1024×1024 | 4 | 100% |

El alto del buffer se limita después de considerar el DPR; el radio efectivo también respeta el ajuste de distancia de visión. Las texturas HD se regeneran en tandas pequeñas al cambiar de perfil para evitar una pausa larga. El estilo PS1 mantiene sus texturas pixeladas existentes. Estas reglas solo se aplican con `TOUCH`; en escritorio se mantienen la resolución, sombras, texturas, vegetación, partículas y distancia previas.

AUTO estima la capacidad con memoria y núcleos reportados por el navegador, tamaño máximo de textura de WebGL y presupuesto de píxeles. No depende del user-agent y no todos los navegadores exponen todas esas señales. Si el FPS permanece bajo el 78% del objetivo durante dos muestras de tres segundos, baja la resolución interna en pasos de 10% (hasta 65%); si permanece sobre el 98% durante seis muestras, la recupera en pasos de 5%. El perfil elegido no cambia y cada ajuste se anuncia. Se usa una recomendación fija al iniciar; no hay una API térmica interoperable para medir temperatura.

### Validación gráfica registrada

- Los perfiles se compararon en emulación del navegador integrado a 390×844 CSS px. Las cifras de FPS corresponden a una máquina de desarrollo y no predicen Android, iPhone o tablet. `renderer.info.memory` informa conteos de texturas/geometrías, no bytes de memoria.
- Se probó el cambio entre perfiles y la persistencia del valor guardado; la adaptación AUTO se ejercitó con FPS sintético bajo y redujo la resolución interna, mostró aviso y mantuvo guardado `auto`.
- La regresión de escritorio se comprobó a 1366×768 con `?movil=0`: sin clase/estilos/controles móviles, canvas 1366×768, sombras activas y distancia predeterminada. No se hicieron mediciones en hardware físico.
- Pruebas reales de FPS sostenido, memoria en bytes, temperatura, calentamiento y sesiones prolongadas quedan pendientes junto con la matriz de dispositivos indicada arriba.
