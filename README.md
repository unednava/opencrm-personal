# OpenCRM Personal

CRM personal visual, instalable (PWA) y compatible con IA para gestionar amigos, familiares y conocidos desde computadora o teléfono, construido con **Cloudflare Workers + D1 + Workers AI + Hono + React + Tailwind CSS**.

## Vista rápida

| Menú móvil unificado | Estudio de avatar (piezas aisladas) | Vista en escritorio |
| :---: | :---: | :---: |
| <img src="docs/screenshots/mobile-menu.png" alt="Menú móvil unificado" width="220" /> | <img src="docs/screenshots/avatar-studio-mobile.png" alt="Estudio de avatar en móvil" width="220" /> | <img src="docs/screenshots/desktop-avatar-studio.png" alt="Estudio de avatar en escritorio" width="380" /> |

## Características principales

- **Panel «Hoy»**: próximos cumpleaños, alertas de seguimiento, hábitos del día y captura rápida en lenguaje natural con IA.
- **Directorio y fichas completas**: gustos/preferencias, regalos (dados y recibidos), historial de charlas, relaciones entre personas y deudas.
- **Estudio de avatar integrado**: creador local sin servicios externos (DiceBear Adventurer) con vista previa protagonista fija y selector por piezas aisladas.
- **Plaza visual y mapa de relaciones**: vista interactiva por círculos con salas y zoom.
- **Finanzas personales, tareas Kanban y hábitos**: seguimiento mensual multimoneda, metas de ahorro y hábitos diarios.
- **Seguridad privada**: contraseña personal, 2FA (TOTP con códigos de recuperación), Passkeys (Face ID / Huella) y respaldo completo JSON/Markdown.
- **Servidor MCP integrado (`/mcp`)**: conecta tus asistentes de IA mediante un token privado (`API_TOKEN`).

## Desarrollo local

Requisitos: **Node.js 20+** y una cuenta gratuita de [Cloudflare](https://dash.cloudflare.com).

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run db:seed:local
npm run dev
```

Edita `.dev.vars` para definir tu contraseña local (`APP_PASSWORD`) y tu firma de sesión (`SESSION_SECRET`).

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
5. Genera valores aleatorios seguros para `SESSION_SECRET` (y para `API_TOKEN` si usarás MCP):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
6. Configura los secretos obligatorios en tu Worker:
   ```bash
   npx wrangler secret put APP_PASSWORD
   npx wrangler secret put SESSION_SECRET
   ```
   *(Opcional, para conectar IAs por MCP en `/mcp`)*:
   ```bash
   npx wrangler secret put API_TOKEN
   ```
7. Compila y despliega:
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

## Licencia

Distribuido bajo licencia [MIT](LICENSE).
