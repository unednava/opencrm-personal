# CRM Personal

CRM visual y compatible con IA para gestionar amigos, familiares y conocidos desde computadora o teléfono (PWA instalable), construido con **Cloudflare Workers + D1 + Workers AI + Hono + React + Tailwind CSS**.

## Características principales

- **Panel «Hoy»**: próximos cumpleaños, alertas de seguimiento, hábitos del día y captura rápida en lenguaje natural con IA.
- **Directorio y fichas completas**: gustos/preferencias, regalos (dados y recibidos), historial de charlas, relaciones entre personas y deudas.
- **Plaza visual y mapa de relaciones**: vista interactiva por círculos con salas y zoom.
- **Finanzas personales, tareas Kanban y hábitos**: seguimiento mensual multicurrency, metas de ahorro y hábitos diarios.
- **Seguridad privada**: contraseña personal, 2FA (TOTP con códigos de recuperación), Passkeys (Face ID / Huella) y respaldo completo JSON/Markdown.
- **Servidor MCP integrado (`/mcp`)**: conecta tus asistentes de IA mediante un token privado (`API_TOKEN`).

## Desarrollo local

Requisitos: Node.js 20+ y una cuenta gratuita de [Cloudflare](https://dash.cloudflare.com).

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run db:seed:local
npm run dev
```

Edita `.dev.vars` para definir tu contraseña local (`APP_PASSWORD`) y firma de sesión (`SESSION_SECRET`).

## Despliegue en tu propia cuenta de Cloudflare (plan gratuito)

1. Inicia sesión con Wrangler:
   ```bash
   npx wrangler login
   ```
2. Crea tu base de datos D1:
   ```bash
   npx wrangler d1 create crm-personal-db
   ```
3. Copia el `database_id` que devuelve Cloudflare y reemplaza `REEMPLAZA_CON_TU_D1_DATABASE_ID` en `wrangler.jsonc`.
4. Aplica las migraciones en producción:
   ```bash
   npx wrangler d1 migrations apply crm-personal-db --remote
   ```
5. Configura los secretos obligatorios en tu Worker:
   ```bash
   npx wrangler secret put APP_PASSWORD
   npx wrangler secret put SESSION_SECRET
   ```
   *(Opcional, para conectar IAs por MCP en `/mcp`)*:
   ```bash
   npx wrangler secret put API_TOKEN
   ```
6. Compila y despliega:
   ```bash
   npm run deploy
   ```

## Pruebas

```bash
npm run typecheck
npm test
npm run build
```

## Estructura

- `migrations/`: esquema SQL incremental para Cloudflare D1.
- `seeds/`: datos ficticios de ejemplo para desarrollo local.
- `src/shared/`: tipos y lógica compartida entre frontend y backend.
- `src/worker/`: API REST en Hono, autenticación, respaldo y servidor MCP.
- `src/client/`: aplicación React + Vite + Tailwind CSS (PWA).
