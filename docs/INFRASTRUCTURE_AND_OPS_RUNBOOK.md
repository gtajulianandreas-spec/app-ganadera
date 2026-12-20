# Runbook de Infraestructura, Backups y Operación — MUUMORIA

Guía de configuración en consolas externas (**Neon PostgreSQL**, **Vercel**, **GitHub**) para alcanzar operación comercial resiliente.

---

## 1. Separación de Entornos (`dev` / `staging` / `prod`)

| Entorno | Rama Git | Rama Neon PostgreSQL | Variables Vercel |
| :--- | :--- | :--- | :--- |
| **Producción** | `main` | `main` (protegida, sin TTL) | Scope: `Production` |
| **Staging / Preview** | PRs y `security/**` | Rama temporal (TTL `7d` en [neon.ts](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/neon.ts)) | Scope: `Preview` (con **claves de prueba**, nunca las de Prod) |
| **Local** | Local | Rama dev o `.env.local` | `.env.local` (ignorado por Git) |

---

## 2. Base de Datos Neon PostgreSQL — Rol Mínimo `NOBYPASSRLS`

1. Ejecutar las migraciones pendientes en orden desde **Neon SQL Editor** (como `neondb_owner`):
   - `db/migrations/004_security_hardening_rls.sql`
   - `db/migrations/005_mfa_totp_and_recovery.sql`
2. Crear el rol de aplicación sin privilegio de bypass RLS:
   ```sql
   CREATE ROLE muumoria_app LOGIN PASSWORD '<PASSWORD_ALEATORIA_32+_CHARS>' NOBYPASSRLS;
   GRANT USAGE ON SCHEMA public TO muumoria_app;
   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO muumoria_app;
   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO muumoria_app;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public
     GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO muumoria_app;
   ALTER DEFAULT PRIVILEGES IN SCHEMA public
     GRANT USAGE, SELECT ON SEQUENCES TO muumoria_app;
   ```
3. Verificar que el rol **no** puede evadir RLS:
   ```sql
   SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'muumoria_app';
   -- Esperado: rolsuper = false, rolbypassrls = false
   ```
4. Actualizar `DATABASE_URL` en Vercel (`Production`) para conectar con `muumoria_app` usando el endpoint **pooler** con `sslmode=require`.

---

## 3. Vercel WAF, Rate Limiting y Variables de Producción

1. Activar en **Vercel → Firewall**:
   - **DDoS Mitigation** (activo por defecto) y **Attack Challenge Mode** ante incidentes.
   - Regla de Rate Limit perimetral en `/api/auth/*` y `/api/ai/chat` (complementa los límites en PostgreSQL).
2. Confirmar que **cada secreto** es único y exclusivo de `Production` (generados con `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`):
   - `AUTH_SERVER_PEPPER`
   - `MFA_ENCRYPTION_KEY`
   - `ENTITLEMENT_SIGNING_SECRET`
   - `CRON_SECRET`
   - `ADMIN_EMAILS`
   - `REQUIRE_ADMIN_MFA="true"` *(activar solo después de haber enrolado MFA en tu cuenta SuperAdmin)*
   - `GEMINI_API_KEY` *(configurar presupuesto/tope de gasto en Google Cloud)*
   - `RESEND_API_KEY` y `EMAIL_FROM` *(una vez verificado el dominio con SPF, DKIM y DMARC)*

---

## 4. Monitoreo y Alertas

- **Uptime check externo** (ej. Better Stack / UptimeRobot gratuito): consultar `GET https://<tu-dominio>/api/health` cada 5 minutos con alerta por correo/Telegram si responde `!= 200`.
- **Errores en tiempo real (recomendado):** integrar `@sentry/node` / `@sentry/react` (plan gratuito) filtrando PII (`sendDefaultPii: false`) y conectando con `api/_lib/logger.ts`.
- **GitHub Security:** revisar semanalmente las pestañas **Security → Code scanning (CodeQL)**, **Dependabot** y el artefacto **SBOM (`muumoria-sbom-cyclonedx`)** generado en cada run del workflow `Security & Quality CI`.

---

## 5. Backups y Prueba Trimestral de Restauración

1. **Neon PITR:** confirmar ventana de retención activa en el plan de Neon.
2. **Respaldo lógico cifrado (mensual/trimestral):**
   ```bash
   pg_dump "$DATABASE_URL_UNPOOLED" --format=custom --no-owner --no-acl -f muumoria_backup.dump
   gpg --symmetric --cipher-algo AES256 muumoria_backup.dump
   rm muumoria_backup.dump
   ```
3. **Simulacro de restauración trimestral:** crear una rama efímera en Neon, restaurar el `.dump` (o usar PITR), verificar `SELECT COUNT(*) FROM users; SELECT COUNT(*) FROM farm_entities;`, registrar fecha/resultado y eliminar la rama temporal.
