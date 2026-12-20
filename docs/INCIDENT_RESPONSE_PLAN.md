# Plan de Respuesta a Incidentes de Seguridad — MUUMORIA

Documento operativo para detectar, contener, erradicar y comunicar incidentes de seguridad o brechas de datos personales en **MUUMORIA**.

---

## 1. Clasificación de Severidad

| Nivel | Ejemplos | Tiempo objetivo de respuesta |
| :--- | :--- | :--- |
| **SEV-1 (Crítica)** | Fuga de datos entre fincas, compromiso de cuenta SuperAdmin, filtración de `DATABASE_URL` / `AUTH_SERVER_PEPPER`, indisponibilidad total prolongada. | Inmediato (≤ 30 min) |
| **SEV-2 (Alta)** | Abuso masivo de `/api/ai/chat`, vulnerabilidad crítica explotable en producción, compromiso de cuenta de propietario con MFA desactivado. | ≤ 4 horas |
| **SEV-3 (Media)** | Errores aislados 500, intentos repetidos de fuerza bruta bloqueados por rate limit, dependencia alta en `npm audit` sin explotación conocida. | ≤ 24 horas |
| **SEV-4 (Baja)** | Bugs menores de UI, avisos informativos de Dependabot, ajustes de documentación. | Próximo ciclo semanal |

---

## 2. Flujo de Respuesta (PICERL)

### 2.1 Preparación
- Mantener acceso con **MFA obligatoria** en GitHub, Vercel, Neon, Google Cloud y Resend.
- Conservar copia actualizada de variables de entorno en un gestor de contraseñas (nunca en Git ni WhatsApp).

### 2.2 Detección y Triage
- Revisar logs estructurados JSON (`ts`, `level`, `event`) en Vercel → Logs buscando picos de `sync_push_error`, `admin_error`, `healthcheck_failed` o eventos en `security_audit_logs` (`admin_access_denied`, `login_locked`, `mfa_challenge_failed`).
- Determinar alcance: ¿qué usuarios, fincas, tablas o claves están afectados?

### 2.3 Contención Inmediata
1. **Revocar todas las sesiones activas de un usuario afectado (Neon SQL):**
   ```sql
   UPDATE user_sessions SET revoked_at = NOW() WHERE user_id = '<UUID>' AND revoked_at IS NULL;
   ```
2. **Revocar TODAS las sesiones de la plataforma (SEV-1 global):**
   ```sql
   UPDATE user_sessions SET revoked_at = NOW() WHERE revoked_at IS NULL;
   ```
3. **Activar modo de emergencia en Vercel:**
   - Activar **Attack Challenge Mode** en Vercel Firewall/WAF.
   - Si una clave se filtró, **rotarla inmediatamente** en el proveedor origen (Neon, Google Cloud, Gemini, Resend) y actualizarla en Vercel → Settings → Environment Variables → Redeploy.
   - *Nota al rotar `AUTH_SERVER_PEPPER`:* invalidará temporalmente los hashes IP de rate limiting (seguro) y, si no hay `ENTITLEMENT_SIGNING_SECRET`/`MFA_ENCRYPTION_SECRET` independientes, afectará leases/secretos MFA (por eso siempre definir claves separadas).

### 2.4 Erradicación y Recuperación
- Corregir causa raíz en una rama `fix/incident-<fecha>` con prueba de regresión.
- Si hubo corrupción o borrado de datos, restaurar mediante **Point-in-Time Recovery (PITR)** de Neon a una rama nueva, validar registros y promover/copiar de forma controlada.
- Desplegar en Vercel Production y validar `/api/health` (`status: "healthy"`).

### 2.5 Notificación Legal de Brechas *(Revisión legal recomendada)*
- **Colombia (Ley 1581 de 2012 / SIC):** si existe riesgo para los derechos de los titulares, reportar el incidente de seguridad ante la **Superintendencia de Industria y Comercio (SIC)** dentro de los **15 días hábiles** siguientes a la detección (y notificar a los titulares afectados).
- **Ecuador (LOPDP):** notificar a la autoridad de protección de datos en un plazo máximo de **5 días** tras la constatación de la vulneración (y a los titulares si hay riesgo elevado).
- **Venezuela (Art. 28 CRBV / LECDI):** documentar el incidente y notificar a los usuarios afectados de forma diligente y transparente.

### 2.6 Lecciones Aprendidas (Post-mortem)
Documentar en máximo 72 horas: línea de tiempo UTC, causa raíz, impacto exacto, acciones tomadas y controles preventivos añadidos para evitar recurrencia.
