# Isla Primitiva — Aplicación de Escritorio Windows (Electron)

Este paquete envuelve el mismo cliente web de **Isla Primitiva** para jugarlo como aplicación nativa de Windows (pantalla completa con `F11` / `Alt+Enter`, acceso directo en escritorio e instalador `.exe`), compartiendo **exactamente el mismo servidor global, cuentas, personajes, parcelas, inventario y economía** que la versión de navegador.

## Requisitos
- Node.js 22+ instalado.
- Servidor global de Isla Primitiva corriendo (local en `http://127.0.0.1:3000` o en tu dominio público vía `ISLA_SERVER_URL`).

## Ejecutar en modo escritorio
```powershell
cd desktop
npm install
$env:ISLA_SERVER_URL="http://127.0.0.1:3000"
npm start
```

## Generar instalador `.exe` para Windows
```powershell
cd desktop
npm run dist
```
El instalador quedará en `desktop/dist/Isla Primitiva Setup 1.0.0.exe`.
