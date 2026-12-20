# Políticas de Seguridad de la Información — MUUMORIA

**Versión:** 1.0  
**Fecha:** Diciembre 2026  
**Ámbito:** Aplicación web/PWA MUUMORIA (`src/`), backend serverless (`api/`), base de datos PostgreSQL (Neon) y empaquetado móvil futuro (Android / Google Play primero; iOS / App Store a futuro).  
**Países de operación inicial:** Colombia, Ecuador y Venezuela.  
**Nota:** Este documento describe controles técnicos y operativos reales del repositorio en la rama `security/hardening`. No constituye asesoría legal definitiva; los apartados marcados con `[Revisión legal recomendada]` requieren validación de un abogado local antes del lanzamiento comercial.

---

## 1. Política de Clasificación y Manejo de Datos

Todos los datos tratados por MUUMORIA se clasifican en cuatro niveles según sensibilidad e impacto en caso de exposición o pérdida:

| Nivel | Ejemplos en MUUMORIA | Controles mínimos |
| :--- | :--- | :--- |
| **Público** | Página de inicio, guía `/eliminar-cuenta`, política de privacidad y términos (`LegalDocuments.tsx`), catálogo público de planes. | Servir sobre HTTPS/TLS, cabeceras de seguridad (`vercel.json`), sin datos personales ni internos. |
| **Interno** | Esquemas de base de datos, migraciones (`db/migrations/`), métricas agregadas sin PII, logs operativos estructurados (`api/_lib/logger.ts`). | Repositorio privado, redacción automática de campos sensibles en logs, acceso solo para personal autorizado. |
| **Confidencial** | Datos de negocio de la finca (inventario animal, producción de leche, pesajes, tratamientos sanitarios, finanzas, geolocalización de potreros, códigos de invitación, respaldos JSON). | Aislamiento por finca (`farm_id` + RLS `004_security_hardening_rls.sql`), verificación RBAC en servidor, respaldos cifrables con AES-256-GCM + PBKDF2-SHA256 (`src/utils/backupCrypto.ts`), caché de Service Worker restringida a recursos `basic` con HTTP `200`. |
| **Altamente Sensible / Restringido** | Credenciales y hashes de contraseña, secretos TOTP MFA, códigos de recuperación, tokens de sesión y CSRF, correos electrónicos, direcciones IP, variables de entorno (`DATABASE_URL`, `AUTH_SERVER_PEPPER`, `CRON_SECRET`, `GEMINI_API_KEY`, llaves de Wompi/Resend). | Cifrado en tránsito (TLS) y en reposo (AES-256-GCM en `api/_lib/mfa.ts` para TOTP), pepper del servidor, enlaces de verificación/restablecimiento vía fragmento `#` (no enviados en cabeceras `Referer`), nunca incluidos en logs ni en código fuente. |

### Reglas generales de manejo
- Prohibido copiar secretos reales, dumps de producción o datos personales reales en chats, tickets, commits o entornos de prueba.
- Los respaldos locales descargados por el usuario ofrecen cifrado opcional con contraseña (PBKDF2-SHA256, 310.000 iteraciones + AES-256-GCM) y validación Zod con protección contra *prototype pollution* al restaurar (`src/db/backup.ts`).
- El asistente de IA (`api/ai/chat.ts`) opera bajo minimización de datos: redacta PII antes de enviar contexto a Gemini, delimita métricas y pregunta del usuario (`<herd_metrics>`, `<user_question>`), y permite modo **100% local (sin nube IA)**.

---

## 2. Política de Control de Accesos

### Principios
- **Mínimo privilegio:** Cada rol solo ejecuta las operaciones estrictamente necesarias sobre su finca.
- **Verificación en servidor:** Ningún control de la interfaz sustituye la validación en `api/` y PostgreSQL.
- **Aislamiento multi-finca:** Toda lectura, escritura o sincronización valida membresía activa en la finca (`isActiveFarmMember`, `farm_memberships`) y se refuerza con políticas Row-Level Security (RLS) usando el rol de aplicación `NOBYPASSRLS` (`db/migrations/004_security_hardening_rls.sql`).

### Matriz de roles (RBAC)

| Rol | Alcance en servidor |
| :--- | :--- |
| **Propietario (`owner`)** | Control total de la finca, gestión de miembros/invitaciones, borrado lógico y restauración de animales, resolución de conflictos críticos, exportación y facturación de su licencia. |
| **Administrador (`admin`)** | Gestión operativa completa, miembros/invitaciones, resolución de conflictos críticos y restauración de borrados lógicos; no puede transferir ni eliminar la finca ni degradar al `owner`. |
| **Trabajador de campo** | Registro de eventos (append-only con UUID del cliente) y edición de fichas básicas permitidas; no puede borrar animales ni gestionar miembros. |
| **Veterinario** | Lectura del hato y registro de eventos sanitarios; sin acceso a mutaciones financieras ni borrado de animales. |
| **SuperAdmin de plataforma** | Definido explícitamente por `ADMIN_EMAILS` con correo verificado (`isVerifiedSuperAdmin` en `api/_lib/env.ts`) y verificación MFA obligatoria (`REQUIRE_ADMIN_MFA=true` en producción). |

### Autenticación, sesiones y MFA
- Sesiones protegidas con token y verificación de `csrfTokenHash` en rutas mutantes.
- **MFA (TOTP + 8 códigos de recuperación):** Obligatorio para cuentas SuperAdmin y opcional para propietarios/administradores de finca (`api/_lib/mfa.ts`, `db/migrations/005_mfa_totp_and_recovery.sql`).
- **Verificación de correo y restablecimiento:** Sin auto-verificación fail-open (`SEC-01`); enlaces enviados por fragmento `#` y consumidos/limpiados en cliente (`AuthContext.tsx`).
- **Limitación de tasa (rate limiting):** Aplicada en inicio de sesión, recuperación/restablecimiento de contraseña, unión por código de finca, rutas administrativas y chat de IA.
- **Ciclo de vida y revocación:** Al cerrar sesión en el cliente, `purgeUserLocalData` (`src/db/index.ts`) limpia datos locales del usuario. Al revocar un miembro o eliminar cuenta, se invalidan sesiones activas y tokens asociados (sin afectar cuentas con membresías activas en otras fincas).

---

## 3. Política de Retención, Portabilidad y Eliminación de Datos

> **[Revisión legal recomendada]** Los plazos exactos de retención fiscal/contable y los formatos de notificación ante autoridades deben ser validados por asesoría jurídica en Colombia, Ecuador y Venezuela.

### Marco normativo de referencia
- **Colombia:** Ley 1581 de 2012 y Decreto 1074 de 2015 (principios de finalidad, autorización, acceso, rectificación, supresión y revocación).
- **Ecuador:** Ley Orgánica de Protección de Datos Personales (LOPDP) (derechos de acceso, rectificación, eliminación, portabilidad y oposición).
- **Venezuela:** Artículo 28 de la Constitución (CRBV) / Habeas Data y Ley Especial contra los Delitos Informáticos (LECDI).

### Derechos de los titulares en la aplicación
- **Acceso y portabilidad:** `GET /api/account/profile` devuelve perfil, entidades de finca filtradas según RBAC y estado de licencia (`entitlement`). Además, la app permite exportar respaldos locales en JSON y hojas de cálculo con saneamiento contra inyección de fórmulas (`src/services/excelService.ts`).
- **Eliminación de cuenta y datos:** Disponible **dentro de la app** (`AccountSecurityModal.tsx` → `DELETE /api/account/profile`, requiere texto de confirmación y contraseña) y **fuera de la app / públicamente** en `/eliminar-cuenta` (`/delete-account`) para cumplimiento con Google Play y futuras tiendas.
- **Limpieza offline al cierre de sesión:** `purgeUserLocalData` borra datos de usuario en IndexedDB al hacer logout para reducir exposición en dispositivos compartidos o perdidos.

### Tabla de retención operativa

| Categoría de dato | Retención recomendada | Disposición al vencer / al solicitar eliminación |
| :--- | :--- | :--- |
| Cuenta y perfil personal | Mientras la cuenta esté activa. | Anonimización/eliminación en `DELETE /api/account/profile` y revocación de sesiones. |
| Tokens de sesión, retos MFA y enlaces temporales | TTL corto (minutos a días según flujo). | Purga periódica automatizada por job de limpieza (`api/cron/cleanup.ts`). |
| Registros operativos de finca (animales, eventos, potreros) | Mientras la finca esté activa; borrados son **lógicos** para evitar pérdida por sincronización offline. | Eliminación definitiva cuando el `owner` elimina su cuenta/finca o tras solicitud verificada. |
| Logs estructurados operativos | 30–90 días en proveedor de hosting. | Rotación automática; sin PII ni secretos (redacción en `api/_lib/logger.ts`). |
| Registros mínimos de transacciones / auditoría de pago | `[Revisión legal recomendada]` Según obligación tributaria/contable aplicable. | Conservación separada y anonimizada respecto a datos operativos cuando aplique. |
| Conversaciones con IA (modo nube) | No almacenadas permanentemente por MUUMORIA para entrenamiento. | Revisar retención de Google Gemini según plan (gratuito vs. pago) — ver sección 4. |

---

## 4. Política de Gestión de Cambios y Proveedores

### Gestión de cambios técnicos
1. **Ramas protegidas (acción manual en GitHub):** Ningún cambio directo a `main`; todo ingresa vía Pull Request revisado.
2. **Integración continua obligatoria (`.github/workflows/security-ci.yml`):**
   - `npm ci` (uso estricto de lockfile).
   - `npm run check` (`tsc -b --noEmit`, `tsc -p tsconfig.api.json --noEmit` y suite Vitest).
   - `npm run build`.
   - `npm audit --omit=dev --audit-level=high` (0 vulnerabilidades de producción permitidas).
   - Generación de **SBOM CycloneDX** como artefacto.
   - Escaneo de secretos en historial completo con **Gitleaks**.
   - Análisis estático (**CodeQL** `javascript-typescript`).
3. **Actualizaciones de dependencias:** Supervisadas por `.github/dependabot.yml`.
4. **Migraciones de base de datos:** Versionadas secuencialmente en `db/migrations/` y probadas en rama/entorno de staging antes de producción.
5. **Reversión:** Cada mejora se realiza en commits pequeños y reversibles; ante regresiones críticas se revierte el PR/deployment en Vercel siguiendo `docs/INCIDENT_RESPONSE_PLAN.md`.

### Gestión de proveedores y encargados de tratamiento (Sub-procesadores)

| Proveedor | Función en MUUMORIA | Datos tratados | Revisión / DPA |
| :--- | :--- | :--- | :--- |
| **Vercel** | Hosting frontend/PWA y funciones serverless (`api/`). | Tráfico HTTP, IP, logs técnicos, variables de entorno. | Revisar DPA estándar y retención de logs anualmente. `[Revisión legal recomendada]` |
| **Neon (PostgreSQL)** | Base de datos principal administrada. | Datos de cuentas, fincas, eventos, auditoría y membresías. | Confirmar región, backups, TLS y rol `NOBYPASSRLS` en producción. `[Revisión legal recomendada]` |
| **Google (OAuth / Gemini API)** | Inicio de sesión opcional con Google y asistente de IA en la nube (solo con sesión iniciada y si el usuario no activa modo 100% local). | Correo/perfil básico (OAuth) y métricas redactadas + pregunta del usuario (Gemini). | **Importante:** En el nivel gratuito de Gemini, validar términos de retención/entrenamiento; para operación comercial empresarial, migrar a nivel pago / Vertex AI con acuerdo de no entrenamiento y DPA. `[Revisión legal recomendada]` |
| **Resend** | Correo transaccional (verificación de correo, recuperación de contraseña). | Dirección de correo y enlaces con fragmento `#`. | Configurar dominio propio con SPF, DKIM y DMARC antes de operar comercialmente. `[Revisión legal recomendada]` |
| **Wompi** | Procesamiento de pagos en COP (cuando se active cobro). | Referencias de pago y metadatos de transacción (MUUMORIA no almacena tarjetas). | Verificar firma de webhooks, entorno sandbox vs. prod y DPA. `[Revisión legal recomendada]` |

**Cadencia de revisión:** Anual, o ante cualquier cambio de proveedor, región de almacenamiento o plan (por ejemplo, transición de Gemini gratuito a nivel comercial).
