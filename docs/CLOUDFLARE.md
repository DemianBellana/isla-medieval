# Guía de arquitectura y futura conexión con Cloudflare — ISLA MEDIEVAL

> **Estado actual:** este repositorio está preparado para conectarse a Cloudflare en una etapa posterior. Todavía **no** se realizó ningún despliegue en Cloudflare ni se modificaron DNS, Workers ni bases de datos.

**Cuenta de Cloudflare (dato no secreto):**
- **Account ID:** `f88aa9f8d7c14d1824e785e78e63d6dd`
- **Repositorio oficial:** `https://github.com/DemianBellana/isla-medieval`

---

## 1. Análisis real de compatibilidad

| Componente actual | Tecnología | ¿Corre directo en Cloudflare Pages / Workers? | Motivo técnico |
|---|---|---|---|
| Frontend (`public/` + `shared/` + Three.js) | HTML, CSS, ES Modules, Web Audio, assets WAV/JPG (~9,5 MB) | **Sí (Cloudflare Pages)** | 100% estático; el archivo más grande pesa `1,50 MB` (`three.core.js`), muy por debajo del límite de `25 MiB` por archivo de Pages. |
| Servidor de juego (`server/index.js`, `server/game.js`) | Node.js `>=22.13`, `node:http`, `ws`, bucle en RAM de `100 ms` | **No en Pages ni Workers puros** | Requiere proceso persistente en memoria para simulación continua (fauna, clima, combate, barcos, NPCs) y WebSockets stateful. |
| Base de datos (`server/db.js`, `server/storage/*`) | `node:sqlite` en disco (`data/world.db`, WAL, transacciones síncronas `BEGIN IMMEDIATE`) | **No en Pages ni Workers puros** | Workers no ofrece sistema de archivos persistente en disco ni `node:sqlite` síncrono. |
| IA NPC (`server/ai/llm-client.js`) | `fetch` HTTPS a Google Gemini con `GEMINI_API_KEY` en servidor | **Sí en servidor Node.js externo** (o futuro Worker) | La clave vive únicamente del lado del servidor y nunca se expone al navegador. |

---

## 2. Arquitectura recomendada (cero pérdida de funcionalidades)

Para publicar **ISLA MEDIEVAL** con todos sus sistemas intactos (multijugador, SQLite transaccional, oro finito `diff = 0`, procedencia P1, economía NPC P2–P3, Gemini server-side y parcelas P4) **sin reescribir el backend ni migrar la base de datos**:

```text
[Jugador PC / Android / iPhone]
        │
        ├── HTTPS (estáticos) ──▶ Cloudflare Pages (dist/: public + shared + Three.js)
        │                          └─ dist/servers.json → ["https://srv.tudominio.com"]
        │
        └── HTTPS /api/status + WSS /ws ──▶ Cloudflare Proxy / Tunnel (TLS + DDoS)
                                                │
                                                ▼
                                     Servidor Node.js >=22.13 (Docker)
                                     ├─ server/index.js (TRUST_PROXY=1)
                                     ├─ Volumen persistente /app/data/world.db (SQLite WAL)
                                     └─ GEMINI_API_KEY y ADMIN_TOKEN (solo servidor)
```

### Por qué funciona sin modificar el juego
- El cliente lee `/servers.json` al iniciar, consulta `GET {url}/api/status` (el servidor ya envía `Access-Control-Allow-Origin: *`) y abre `wss://{host}/ws`.
- Al construir el frontend con `PUBLIC_SERVER_URLS=https://srv.tudominio.com npm run build`, `dist/servers.json` queda apuntando automáticamente al backend Node.js externo.
- El `Dockerfile` del repositorio ya está listo para ejecutar el backend con volumen persistente en `/app/data`.

---

## 3. Configuración futura de Cloudflare Pages (Frontend)

Cuando decidas conectar GitHub con Cloudflare Pages:

- **Producto:** Cloudflare Pages (conectado a Git)
- **Repositorio:** `DemianBellana/isla-medieval`
- **Rama de producción:** `main`
- **Directorio raíz:** `/`
- **Comando de instalación:** `npm ci`
- **Comando de build:** `npm run build`
- **Directorio de salida:** `dist`
- **Versión de Node.js en build:** `NODE_VERSION=22`
- **Variable de entorno (no secreta) en Pages:**
  - `PUBLIC_SERVER_URLS` = `https://srv.tudominio.com` *(URL pública HTTPS de tu backend Node.js)*

> **No** cargues `GEMINI_API_KEY` ni `ADMIN_TOKEN` en Cloudflare Pages: esas variables pertenecen **exclusivamente** al servidor Node.js del backend.

---

## 4. Configuración futura del Backend Node.js + HTTPS

En tu servidor Docker (VPS, Fly.io, Railway, Render con disco persistente o Cloudflare Tunnel hacia tu servidor):

1. Levantá la imagen construida con `Dockerfile` montando un volumen persistente en `/app/data`.
2. Definí las variables de entorno en el host del backend:
   - `PORT=3000`
   - `DB_PATH=/app/data/world.db`
   - `TRUST_PROXY=1`
   - `SERVER_NAME=ISLA MEDIEVAL`
   - `GEMINI_API_KEY=<tu clave secreta>`
   - `ADMIN_TOKEN=<token administrativo secreto>`
3. Exponé el puerto `3000` únicamente a través de **HTTPS/WSS** (Cloudflare Tunnel o Caddy/Nginx detrás de Cloudflare DNS con Proxy activo y SSL en modo **Full (Strict)**).
4. Verificá:
   - `https://srv.tudominio.com/api/status` responde HTTP 200 JSON.
   - `https://tudominio.com` carga el cliente desde Cloudflare Pages sin errores 404 en `/three/three.module.js`, `/shared/*` ni `/assets/*`.
   - Dos navegadores conectados ven movimiento, chat, economía y persistencia tras reiniciar el servidor.

---

## 5. Hoja de ruta futura opcional (100% nativo Cloudflare)

Si en el futuro quisieras eliminar por completo el host Node.js externo, la arquitectura nativa de Cloudflare equivalente sería:
- **Cloudflare Pages** para el frontend (`dist/`).
- **Cloudflare Durable Objects (con SQLite Storage de DO)** manteniendo una instancia autoritativa por región para el estado en RAM, WebSockets Hibernation API y SQLite transaccional por región.
- **Cloudflare Workers** como puerta de entrada de autenticación, routing y proxy de Gemini.

Esta migración requeriría adaptar `server/index.js`, `server/db.js` y `server/storage/*`, por lo que **no** se realizó en esta etapa para preservar la estabilidad y compatibilidad completa del servidor actual.
