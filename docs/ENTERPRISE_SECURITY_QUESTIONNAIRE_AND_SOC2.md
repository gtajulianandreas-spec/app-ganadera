# Cuestionario de Seguridad B2B y Hoja de Ruta SOC 2 / ISO 27001 — MUUMORIA

**Versión:** 1.0  
**Fecha:** Diciembre 2026  
**Uso:** Respuestas base (estilo SIG Lite / CAIQ) para clientes empresariales, cooperativas ganaderas o entidades interesadas en evaluar la postura de seguridad de MUUMORIA. Todas las respuestas reflejan el estado real del código en la rama `security/hardening` tras completar las Fases 2–6; lo que aún requiere configuración manual en consolas externas o auditoría formal se marca explícitamente.

---

## 1. Cuestionario de Seguridad para Clientes Empresariales

### Gobierno, Políticas y Cumplimiento
| ID | Pregunta | Estado | Evidencia / Respuesta |
| :--- | :--- | :--- | :--- |
| GOV-01 | ¿Existen políticas documentadas de seguridad, acceso, retención y gestión de cambios? | **Sí** | Documentadas en `docs/SECURITY_POLICIES.md`. Pendiente revisión legal formal para contratos locales en CO/EC/VE. |
| GOV-02 | ¿Existe un plan de respuesta a incidentes? | **Sí** | Documentado en `docs/INCIDENT_RESPONSE_PLAN.md` y procedimientos operativos en `docs/INFRASTRUCTURE_AND_OPS_RUNBOOK.md`. |
| GOV-03 | ¿Cuentan con certificación SOC 2 o ISO 27001 vigente? | **En hoja de ruta** | No certificada aún. Controles técnicos base implementados; ver Sección 2 para roadmap en 4 etapas. |
| GOV-04 | ¿Qué marcos de privacidad consideran? | **Parcial (diseño)** | Controles alineados con Ley 1581/2012 y Decreto 1074/2015 (CO), LOPDP (EC) y Art. 28 CRBV / LECDI (VE). `[Revisión legal recomendada]` |

### Control de Acceso e Identidad
| ID | Pregunta | Estado | Evidencia / Respuesta |
| :--- | :--- | :--- | :--- |
| IAM-01 | ¿Se exige verificación de correo sin mecanismos fail-open? | **Sí** | Implementado en `api/_handlers/auth/register.ts` y `login.ts` (`SEC-01`). |
| IAM-02 | ¿Soportan autenticación multifactor (MFA)? | **Sí** | TOTP (RFC 6238) + 8 códigos de recuperación de un solo uso con secretos cifrados en AES-256-GCM (`api/_lib/mfa.ts`, `db/migrations/005_mfa_totp_and_recovery.sql`). Obligatorio para SuperAdmin (`REQUIRE_ADMIN_MFA=true`) y opcional para propietarios. |
| IAM-03 | ¿Aplican control de acceso basado en roles (RBAC) en servidor? | **Sí** | Roles `owner`, `admin`, trabajador de campo y veterinario validados en servidor (`api/_handlers/sync/push.ts`, `team.ts`, `api/_lib/billing.ts`). |
| IAM-04 | ¿Cómo protegen contra ataques de fuerza bruta y CSRF? | **Sí** | Rate limiting por IP/usuario y validación de `csrfTokenHash` en rutas mutantes. |

### Protección de Datos y Aislamiento
| ID | Pregunta | Estado | Evidencia / Respuesta |
| :--- | :--- | :--- | :--- |
| DAT-01 | ¿Cómo se aíslan los datos entre distintas fincas/clientes? | **Sí** | Validación de membresía activa (`isActiveFarmMember`) en cada endpoint + políticas PostgreSQL Row-Level Security (`db/migrations/004_security_hardening_rls.sql`) para rol `NOBYPASSRLS`. *Acción operativa pendiente: aplicar migración en consola Neon de producción.* |
| DAT-02 | ¿Los datos están cifrados en tránsito y en reposo? | **Sí** | HTTPS/TLS en Vercel y Neon; AES-256-GCM para secretos TOTP; respaldos locales cifrables con PBKDF2-SHA256 (310k) + AES-256-GCM (`src/utils/backupCrypto.ts`). |
| DAT-03 | ¿Qué ocurre con los datos locales en modo offline al cerrar sesión? | **Sí** | `purgeUserLocalData` (`src/db/index.ts`) limpia IndexedDB y estado de usuario al hacer logout. |
| DAT-04 | ¿El cliente puede exportar y eliminar su cuenta y datos? | **Sí** | Exportación en `GET /api/account/profile` (filtrada por RBAC) y respaldos JSON/Excel saneados. Eliminación in-app (`DELETE /api/account/profile`) y página pública `/eliminar-cuenta`. |

### Seguridad de Aplicación, IA y Cadena de Suministro
| ID | Pregunta | Estado | Evidencia / Respuesta |
| :--- | :--- | :--- | :--- |
| APP-01 | ¿Están implementadas cabeceras HTTP estrictas y CSP? | **Sí** | Configuradas en `vercel.json` (CSP estricta, `Permissions-Policy`, `X-Content-Type-Options`, HSTS en HTTPS). |
| APP-02 | ¿Se realizan pruebas automatizadas y análisis de seguridad en CI/CD? | **Sí** | `.github/workflows/security-ci.yml`: TypeScript, Vitest (17 archivos / 87 pruebas), `npm audit --omit=dev --audit-level=high` (0 CVEs en producción), SBOM CycloneDX, Gitleaks y CodeQL. |
| APP-03 | ¿Se gestionan dependencias de forma proactiva? | **Sí** | `.github/dependabot.yml` activo; librería vulnerable `xlsx 0.18.5` reemplazada por `read-excel-file` + `write-excel-file`. |
| AI-01 | ¿Qué controles protegen los datos en el asistente de IA? | **Sí** | Sesión autenticada + CSRF + cuota fail-closed (`api/ai/chat.ts`), redacción de PII, delimitadores contra prompt injection y opción **"Modo 100% local (sin nube IA)"**. En nivel gratuito de Gemini, se muestra aviso de privacidad. |

### Operación, Monitoreo y Disponibilidad
| ID | Pregunta | Estado | Evidencia / Respuesta |
| :--- | :--- | :--- | :--- |
| OPS-01 | ¿Los logs omiten secretos y datos personales? | **Sí** | Logger JSON estructurado con redacción recursiva en `api/_lib/logger.ts`. |
| OPS-02 | ¿Cuentan con respaldos y procedimiento de restauración? | **Parcial** | Backups gestionados por Neon; procedimiento documentado en `docs/INFRASTRUCTURE_AND_OPS_RUNBOOK.md`. *Pendiente ejecutar prueba periódica de restauración en rama staging y registrar evidencia.* |
| OPS-03 | ¿Cuentan con WAF/CDN y monitoreo de disponibilidad (uptime)? | **Parcial** | Infraestructura desplegada en Vercel; *pendiente activar reglas WAF/rate-limit de borde y monitor externo sobre `/api/health` en consola.* |
| OPS-04 | ¿Se ha realizado un pentest externo independiente? | **No aún** | Alcance y checklist listos en `docs/PENTEST_CHECKLIST.md`. Recomendado antes de grandes contratos B2B. |

---

## 2. Hoja de Ruta Pragmática hacia SOC 2 Type I/II e ISO/IEC 27001

Esta ruta evita gastos prematuros de auditoría hasta que la tracción comercial lo justifique, manteniendo el orden de mayor retorno de seguridad primero:

### Etapa 1 — Cierre operativo inmediato (Semanas 1–4)
- Aplicar migraciones `004_security_hardening_rls.sql` y `005_mfa_totp_and_recovery.sql` en Neon (staging y luego producción) y verificar rol `muumoria_app` con `NOBYPASSRLS`.
- Configurar variables de entorno y `REQUIRE_ADMIN_MFA=true` en Vercel; activar ramas protegidas en GitHub exigiendo CI verde.
- Adquirir dominio propio y configurar SPF, DKIM y DMARC en Resend.
- Activar monitor externo de uptime (`/api/health`) y realizar una primera **prueba documentada de restauración** de backup en Neon.
- Revisión legal de `LegalDocuments.tsx` y `docs/SECURITY_POLICIES.md` para CO, EC y VE.

### Etapa 2 — Evidencia continua y pruebas externas (Meses 2–4)
- Ejecutar el primer **pentest externo** (caja gris) usando `docs/PENTEST_CHECKLIST.md` y cerrar hallazgos Críticos/Altos.
- Formalizar registro trimestral de revisión de accesos (`ADMIN_EMAILS`, miembros de GitHub, Vercel y Neon).
- Si se comercializa el asistente de IA a clientes empresariales, migrar de nivel gratuito a nivel comercial de Gemini / Vertex AI con acuerdo de no entrenamiento y DPA.
- Implementar alertas automáticas de errores `5xx` y picos `429` / fallos MFA.

### Etapa 3 — Preparación formal SOC 2 Type I (Meses 5–9)
- Seleccionar criterios de confianza prioritarios (**Security**, **Availability** y **Confidentiality**).
- Consolidar matriz de riesgos, inventario de activos y evidencia automatizada (exportes de CI/CD, logs de cambios, revisiones de permisos, simulacros de incidentes).
- Adoptar una plataforma ligera de cumplimiento continuo solo si el volumen de clientes B2B lo exige.
- Auditoría externa **SOC 2 Type I** (evalúa diseño de controles en un punto en el tiempo).

### Etapa 4 — Madurez SOC 2 Type II / ISO/IEC 27001 (Meses 10–18)
- Mantener evidencia operativa continua durante una ventana de 3 a 12 meses para **SOC 2 Type II**.
- Mapear los controles existentes al Anexo A de **ISO/IEC 27001:2022** y completar SGSI (revisión por la dirección, auditoría interna anual, evaluación de proveedores críticos).
- Incorporar requisitos adicionales de iOS / App Store si se amplía más allá de Android.
