# ISLA MEDIEVAL

Videojuego 3D multijugador persistente de supervivencia medieval en navegador, desarrollado con **JavaScript (ES Modules)**, **Three.js** en el cliente y un servidor autoritativo en **Node.js**, **WebSockets (`ws`)** y **SQLite (`node:sqlite`)**.

---

## Características implementadas

- **Mundo global persistente:** mapa determinista compartido por todos los jugadores con Plaza Central segura, ciudad medieval (iglesia con campana y bancos, Banco Real, herrería, carpintería, carnicería, puerto y cultivos), biomas, ciclo de día/noche (2 horas reales por día), clima y 4 estaciones persistentes en servidor.
- **Personajes, equipamiento e inventario:** modelo 3D humanoide (masculino y femenino), cámara en primera y tercera persona con zoom, postura de combate y recolección por brazo, inventario visual en grilla de 9 ranuras de equipamiento, barra rápida `1–9`, peso y durabilidad real.
- **Recolección con herramientas obligatorias (validadas en servidor):**
  - Talar árboles exige un **hacha** equipada; picar rocas y vetas exige un **pico** equipado.
  - Piedritas sueltas (`piedrita`), ramas secas (`rama_seca`), plantas y frutos pueden recolectarse a mano. Cada rama recogida entrega 1 `rama` (recurso propio): con 2 se prepara 1 madera y también sirven como leña. Hay como máximo 8 por sector de 64×64 m, reaparecen 30 minutos después y talar árboles sigue requiriendo un hacha y rinde más.
  - Las herramientas consumen durabilidad en cada uso; al romperse se eliminan del inventario/equipamiento y no permiten seguir recolectando.
- **Combate, construcción, barcos, carretas, pesca y fauna:** armas medievales y escudos redondos con bloqueo, arco con tensado, 5 niveles de herramientas y oficios, construcción/cerraduras/llaves/saqueos PvP, embarcaciones navegables, pesca con caña y redes, carreta de carga, animales domesticables, fauna silvestre (incluyendo gallinas con conducta propia y monos trepadores).
- **Sistema económico de oro finito y Banco Real:** libro mayor de partida doble (`diff = 0`), minería con vetas limitadas, fundición y acuñación, cuentas de ahorro, fondo común de préstamos con reserva fraccional del 30% y préstamo inicial único por cuenta de 100 monedas (15% interés inicial → deuda `115,00` + 5% compuesto por semana del calendario del mundo).
- **Procedencia real de objetos (P1) y economía física de NPC (P2–P3):**
  - Cada objeto/lote guarda su historia real (`item_assets`, `item_lineage`, `item_events`): recolector, fabricante, materiales, comerciantes y traspasos, visible en la ficha **Historia del Objeto**.
  - Los 8 NPC permanentes de la ciudad (5 comerciantes, Sacerdote, Banquero y Guía de Colonos) operan con cuentas individuales, producción física a partir de insumos reales, comercio inter-NPC y precios dinámicos por oferta y demanda (sin reposición mágica).
  - Los cinco comerciantes pueden publicar encargos de trueque según sus faltantes y existencias reales. Las recompensas salen de su stock físico, quedan reservadas, se transfieren con procedencia P1 y nunca generan oro; vencen y no repiten enseguida el mismo pedido. La negociación tiene límites del servidor. El comercio jugador a jugador permanece independiente.
  - Conversación libre con **Google Gemini** del lado del servidor (con memoria persistente, contexto económico real, límites diarios/por minuto y respaldo local; la IA solo propone términos autorizados y nunca altera oro ni inventarios).
- **Tutorial opcional de 10 misiones:** ofrecido por Maese Aldric en la Plaza Central y conectado con recolección, crafting, equipamiento, combate, refugio, banco, comercio y terrenos; al completarlo, el jugador queda libre.
- **Parcelas globales clasificadas y límites 3D (P4):** catálogo mundial validado en servidor en 4 categorías (`granja`, `residencial`, `comercial`, `especial`), compra/venta/permisos persistentes y resaltador 3D en el terreno que diferencia parcelas libres, propias, en venta y ocupadas.
- **Audio medieval y soporte PC + móvil:** música instrumental adaptativa, efectos ambientales/combate/herramientas/animales, controles de teclado/mouse y controles táctiles adaptados a móviles y tablets.

---

## Tecnologías utilizadas

- **Cliente:** HTML5, CSS3, JavaScript ES Modules nativos, Three.js (`^0.188.0`), Web Audio API.
- **Servidor:** Node.js (`>=22.13`), `node:http`, `ws` (`^8.23.4`), `node:sqlite` (modo WAL), `node:crypto`.
- **IA NPC (opcional):** API REST de Google Gemini ejecutada exclusivamente desde el servidor mediante `GEMINI_API_KEY`.
- **Empaquetado opcional de escritorio:** wrapper Electron en [`desktop/`](desktop/).

---

## Arquitectura

```text
survival-ps1/
├── public/          # Cliente web 3D, HUD, estilos, audio y modelos
├── shared/          # Mundo determinista, recetas, ítems, economía NPC, parcelas y física compartida
├── server/          # Servidor autoritativo HTTP + WebSocket, persistencia SQLite, sistemas y IA NPC
│   ├── ai/          # Cliente Gemini, memoria, percepción real, acciones y cuota/protección de costos
│   ├── storage/     # SQLite (libro mayor, procedencia P1, memoria/uso IA, bloqueos atómicos)
│   └── systems/     # Acciones, animales, fauna, banco, barcos, economía, encargos NPC, oro, redes, NPCs, parcelas, raids, tutorial
├── scripts/         # Build estático para Cloudflare Pages (`build-pages.mjs`), runner de tests y prueba Gemini
├── test/            # Suites automatizadas (e2e, banco, tutorial, NPC IA, procedencia P1–P4 y herramientas)
├── docs/            # Documentación de arquitectura y despliegue futuro en Cloudflare
├── desktop/         # Cliente de escritorio opcional (Electron)
├── Dockerfile       # Imagen Docker lista para ejecutar el backend Node.js con volumen persistente `/app/data`
└── .env.example     # Plantilla de variables de entorno (sin secretos)
```

- **Autoridad del servidor:** toda acción de inventario, combate, recolección, herramientas, crafting, comercio, banco, parcelas y procedencia se valida y ejecuta de forma atómica en el servidor.
- **Persistencia:** SQLite local (`data/world.db` con WAL) guarda personajes, estructuras, barcos, parcelas, escrituras, libro mayor, cuentas bancarias, préstamos, linaje de objetos y memoria de NPCs.
- **Multijugador:** protocolo WebSocket en `/ws` con bucle de simulación de `100 ms`, guardado periódico y soporte para traspaso entre regiones (`REGION_ID` / `REGION_URLS`).

---

## Requisitos

- **Node.js `>= 22.13`** (requerido por `node:sqlite` nativo).
- **npm** (incluido con Node.js).
- Opcional: clave de Google AI Studio (`GEMINI_API_KEY`) si querés habilitar conversaciones con Gemini (sin clave, los NPC funcionan con el motor local).

---

## Instalación

```bash
git clone https://github.com/DemianBellana/isla-medieval.git
cd isla-medieval
npm ci
```

---

## Variables de entorno

Copiá `.env.example` a `.env` y completá únicamente los valores que necesites en tu entorno local o servidor:

```bash
cp .env.example .env
```

Variables principales:

| Variable | Por defecto | Descripción |
|---|---|---|
| `PORT` | `3000` | Puerto HTTP y WebSocket del servidor |
| `SERVER_NAME` | `ISLA MEDIEVAL` | Nombre visible en el selector de servidores |
| `MAX_PLAYERS` | `60` | Cupo máximo de jugadores simultáneos |
| `ANIMALS` | `420` | Cantidad base de fauna inicial |
| `DB_PATH` | `data/world.db` | Ruta de la base de datos SQLite |
| `TRUST_PROXY` | `0` | Usar `1` detrás de proxy inverso (Cloudflare, Caddy, Nginx) |
| `ADMIN_TOKEN` | *(vacío)* | Token privado para consultar `/api/admin/economy` |
| `GEMINI_API_KEY` | *(vacío)* | Clave de Google AI Studio (solo servidor, nunca en cliente) |
| `NPC_AI_PROVIDER` | `gemini` | `gemini` o `local` |
| `NPC_AI_MODEL` | `gemini-3.1-flash-lite` | Modelo principal de Gemini (con fallback automático) |
| `NPC_AI_MAX_DAILY_USD` | `0.25` | Tope de gasto diario por servidor |
| `PUBLIC_SERVER_URLS` | *(vacío)* | URLs HTTPS del backend para generar `dist/servers.json` en `npm run build` |

> **Seguridad:** jamás subas `.env`, claves de API, `ADMIN_TOKEN` ni bases de datos reales (`data/world.db`) a GitHub. Todos están excluidos en `.gitignore`.

---

## Ejecución local

```bash
npm start
```

El servidor levanta tanto el backend WebSocket (`/ws`) como el cliente web en `http://localhost:3000`.

Para probar multijugador en la misma PC, abrí una ventana normal y otra de incógnito con cuentas distintas.

---

## Pruebas

- Suite principal de punta a punta:
  ```bash
  npm test
  ```
- **Todas las suites (P1–P4, ramas del suelo, encargos NPC, herramientas obligatorias, banco, tutorial, NPC IA y E2E):**
  ```bash
  npm run test:all
  ```
- Prueba en vivo de integración Gemini (requiere `GEMINI_API_KEY` en `.env`):
  ```bash
  npm run test:gemini
  ```

---

## Compilación del frontend estático

Para generar la carpeta `dist/` lista para alojamiento estático (por ejemplo, Cloudflare Pages):

```bash
npm run build
```

Empaqueta `public/`, `shared/` y los módulos ES de Three.js (`three.module.js` y `three.core.js`) en `dist/`. Si se define `PUBLIC_SERVER_URLS`, escribe automáticamente `dist/servers.json` apuntando al backend público.

---

## Despliegue y compatibilidad futura con Cloudflare

ISLA MEDIEVAL tiene dos capas claramente diferenciadas:

1. **Frontend estático (`dist/`):** 100% compatible con **Cloudflare Pages** (`npm run build`, salida `dist`, ~9,5 MB totales).
2. **Backend autoritativo persistente (`server/`):** requiere un proceso **Node.js `>=22.13`** permanente con WebSockets (`ws`) y disco persistente para **SQLite** (`data/world.db`). **No** puede ejecutarse directamente dentro de Cloudflare Pages ni Workers sin reescribir la capa de persistencia y simulación.

La arquitectura recomendada sin perder ninguna funcionalidad es:
- **Cloudflare Pages** para el frontend global con HTTPS (Account ID configurado: `f88aa9f8d7c14d1824e785e78e63d6dd`).
- **Backend Node.js en Docker** (usando el `Dockerfile` del repositorio con volumen `/app/data`) detrás de **Cloudflare DNS/Proxy o Cloudflare Tunnel** (`wss://` + `TRUST_PROXY=1`).

Consultá la guía completa paso a paso en [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md).

---

## Cómo actualizar futuras versiones

1. Realizá tus cambios en una rama local y ejecutá `npm run test:all` y `npm run build`.
2. Verificá que `git status` no incluya `.env`, archivos `.db` ni respaldos temporales.
3. Hacé commit y `git push origin main`.
4. En el servidor del backend, realizá backup de `data/world.db` antes de reconstruir/reiniciar el contenedor o proceso Node.js.
