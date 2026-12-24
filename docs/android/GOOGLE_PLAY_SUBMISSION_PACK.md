# Paquete de Envío a Google Play Console — MUUMORIA (Fase 6)

Documentación lista para copiar y pegar en cada sección de **Google Play Console** para el envío de `com.muumoria.app`.

---

## 1. Ficha Principal de Tienda (*Main Store Listing*)

| Campo | Texto listo para pegar | Longitud |
| :--- | :--- | :--- |
| **Nombre de la app** (máx. 30) | `MUUMORIA: Control Ganadero` | 26 / 30 |
| **Descripción breve** (máx. 80) | `Gestión de ganado, ordeño, sanidad y finanzas en potrero, 100% offline.` | 71 / 80 |
| **Categoría** | `Negocios` (*Business*) | — |
| **Sitio web** | `https://muumoria.vercel.app` | — |
| **Política de privacidad** | `https://muumoria.vercel.app/privacidad` | — |
| **Términos de servicio** | `https://muumoria.vercel.app/terminos` | — |
| **URL eliminación de cuenta** | `https://muumoria.vercel.app/eliminar-cuenta` | — |
| **Correo de soporte** | *(tu correo público de soporte antes de enviar)* | — |

### Descripción completa (máx. 4000 caracteres)

```text
MUUMORIA es una herramienta de gestión ganadera diseñada para trabajar en el potrero, con o sin conexión a internet. Lleva el control completo de tu hato lechero, de carne, doble propósito, cría, levante o ceba desde tu celular y sincroniza tus registros cuando vuelva la señal.

FUNCIONES PRINCIPALES

• Inventario y hoja de vida del animal
Registra cada animal con foto, chapeta visual, chip RFID, tatuaje, hierro, fecha de nacimiento, raza (incluidos cruces con porcentaje), genealogía (padre/madre) y ubicación por finca o lote.

• Producción de leche (individual y tanque general)
Registra el ordeño diario por tanque completo del hato o pesajes individuales por vaca, con control de litros comercializables, leche descartada, grasa, proteína y recuento de células somáticas (RCS).

• Reproducción y partos
Lleva control de inseminaciones, monta natural, transferencia de embriones, palpaciones, secado y fechas probables de parto (285 días por defecto, configurable por finca).

• Sanidad y retiros farmacológicos
Registra vacunaciones, tratamientos y diagnósticos con alertas automáticas de días de retiro en leche y carne para proteger la inocuidad del tanque y del beneficio.

• Pesajes y ganancia diaria
Calcula ganancia diaria de peso (GDP), historial de pesajes y alertas por etapa productiva.

• Finanzas, potreros e insumos
Controla ingresos, egresos, inventario de insumos, rotación de potreros, tareas de personal y reportes claros exportables a Excel (.xlsx) y PDF.

• Offline-first y sincronización en equipo
Todo se guarda primero en tu dispositivo. Al recuperar señal, los datos se sincronizan en la nube con respaldo y control de acceso por roles (Propietario, Administrador, Trabajador de campo y Veterinario).

• Exportación y respaldos
Genera respaldos cifrados y comparte reportes Excel o PDF directamente desde la hoja de compartir de Android.

Nota: el Asistente IA incluido es una herramienta informativa de apoyo; puedes usarlo de forma opcional o activar el modo 100% local. No reemplaza el diagnóstico de un médico veterinario.
```

---

## 2. Seguridad de los Datos (*Data Safety*)

### Declaraciones generales
- ¿La app recopila o comparte alguno de los tipos de datos de usuario obligatorios? **Sí** (recopila).
- ¿Todos los datos recopilados se cifran en tránsito? **Sí** (HTTPS/TLS + HSTS + `network_security_config` con certificados del sistema).
- ¿La app ofrece una forma de que los usuarios soliciten la eliminación de sus datos? **Sí**:
  - Dentro de la app: **Mi Cuenta → Privacidad y Eliminación**
  - Web pública: `https://muumoria.vercel.app/eliminar-cuenta`
- ¿Los datos se comparten con terceros para publicidad o *tracking*? **No**.

### Tabla por tipo de dato

| Categoría en Play Console | Tipo de dato | ¿Recopilado? | ¿Compartido para tracking/ads? | ¿Efímero? | ¿Opcional? | Finalidad |
| :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| Información personal | Nombre | Sí | No | No | Sí | Funcionalidad de la app, Gestión de cuenta |
| Información personal | Dirección de correo electrónico | Sí | No | No | No (para cuentas con correo) | Gestión de cuenta, Seguridad (verificación y recuperación) |
| Información personal | IDs de usuario | Sí | No | No | No | Funcionalidad de la app, Sincronización, Gestión de cuenta |
| Ubicación | Ubicación aproximada / precisa | Sí | No | No | Sí (solo si el usuario pulsa GPS) | Funcionalidad de la app (georreferenciar finca/tratamiento) |
| Fotos y videos | Fotos | Sí | No | No | Sí | Funcionalidad de la app (identificación visual de animales; guardadas localmente en dispositivo) |
| Información financiera | Historial de compras | Sí | No | No | Sí | Gestión de suscripciones vía Google Play Billing y RevenueCat |
| Mensajes / Otros | Contenido generado por el usuario (consultas al Asistente IA) | Sí | No | Sí | Sí (modo 100% local disponible) | Funcionalidad de la app (solo si el usuario envía consultas opcionales a IA) |
| Actividad de la app | Registros de seguridad/auditoría | Sí | No | No | No | Prevención de fraude, seguridad y cumplimiento |

### Datos NO recopilados
- **ID de publicidad (`AD_ID`)**: No.
- **Contactos, SMS, Registro de llamadas**: No.
- **Audio/Micrófono en segundo plano**: No.
- **Archivos de almacenamiento amplio del dispositivo**: No (usa `Directory.Cache` + `FileProvider` para exportar/compartir).
- **Ubicación en segundo plano**: No.

---

## 3. Anuncios, Público Objetivo, IARC y Política de IA

- **Anuncios**: **No**, la app no muestra publicidad ni contiene SDKs de anuncios.
- **Público objetivo**: **Mayores de 18 años** (herramienta profesional agropecuaria; no diseñada ni dirigida a niños).
- **Clasificación de contenido (IARC)**: Completa el cuestionario declarando que no hay violencia, contenido sexual, apuestas ni contenido sensible generado por usuarios públicos.
- **Contenido generado por IA**: Declara que el asistente es opcional, consultivo (no médico-veterinario), con aviso de privacidad antes de enviar consultas externas y opción de **Modo 100% local**.

---

## 4. Acceso para Revisores de Google Play (*App Access*)

Si tu app exige inicio de sesión para probar sincronización y planes:
1. En **Play Console → Política de la app → Acceso a la app**, selecciona **"Todas o algunas funciones están restringidas"**.
2. Crea **una cuenta demo dedicada y verificada (sin MFA)** en producción con una finca de ejemplo (animales, ordeños, pesajes y sanidad). **Nunca** pongas contraseñas reales en este archivo ni en Git.
3. Texto listo para pegar en **Instrucciones para el revisor**:

```text
Demo reviewer account (verified, MFA disabled, preloaded sample farm):
Email: <PEGAR_CORREO_DEMO_VERIFICADO>
Password: <PEGAR_CONTRASENA_DEMO_EN_PLAY_CONSOLE>

Steps to review:
1. Open the app and tap "Sign in / Iniciar sesión" -> enter the email and password above.
2. You will access a preloaded cattle farm ("Hacienda Demo") with animals, milking, weight, reproduction, and health records.
3. Offline-first mode can be tested by enabling Airplane Mode and creating a milking or weight record.
4. Billing UI (Google Play Billing via RevenueCat) can be inspected from the menu -> "Planes y licencia".
5. Account deletion is available inside the app under "Mi Cuenta -> Privacidad y Eliminación" and on the web at https://muumoria.vercel.app/eliminar-cuenta.
```

---

## 5. Catálogo de Productos Google Play + RevenueCat

Crea estos **exactos** IDs de producto para que coincidan con el código de producción (`api/_lib/revenuecat.ts` y `src/services/nativeBilling.ts`):

| Plan interno | ID de producto en Google Play | Tipo | Precio referencia USD | Precio referencia COP | Entitlement RevenueCat |
| :--- | :--- | :--- | :---: | :---: | :---: |
| `pro_monthly` | `muumoria_pro_monthly` | Suscripción mensual | \$3.50 USD | \$15.000 COP | `pro` |
| `pro_annual` | `muumoria_pro_annual` | Suscripción anual | \$30.00 USD | \$129.000 COP | `pro` |
| `pro_lifetime` | `muumoria_pro_lifetime` | Producto único (no consumible) | \$90.00 USD | \$389.000 COP | `pro` |

Configuración en **RevenueCat**:
- **Offering actual**: `default` (con los 3 paquetes vinculados a los SKUs anteriores).
- **Webhook URL**: `https://muumoria.vercel.app/api/billing/revenuecat-webhook`
- **Authorization Header**: valor idéntico a `REVENUECAT_WEBHOOK_AUTH_SECRET` en Vercel.
- **Variables en Vercel**: `REVENUECAT_SECRET_API_KEY`, `REVENUECAT_WEBHOOK_AUTH_SECRET`.
- **Variable en build Android (`.env.local` / GitHub Secret)**: `VITE_REVENUECAT_ANDROID_KEY`.

---

## 6. Activos Gráficos para Google Play

- **Ícono de la app (512×512 PNG)**:
  - Principal: `public/brand/icons/app-icon-forest-512.png`
  - Alternativo claro: `public/brand/icons/app-icon-cream-512.png`
- **Gráfico de funciones (1024×500)**:
  - Fuente vectorial lista: `docs/android/store-assets/feature-graphic.svg`
  - Exportar a **PNG 1024×500 px** sin transparencia antes de subir a Play Console.
- **Capturas de pantalla de teléfono (mínimo 2, recomendado 6, relación 9:16 — 1080×1920)**:
  1. Pantalla de Inicio / Resumen diario del hato.
  2. Inventario de animales con filtros y chapetas.
  3. Registro de Ordeño (switch **Tanque general** / **Por vaca**).
  4. Ficha detallada del animal (genealogía, foto y etapas).
  5. Sanidad y alertas de retiro en leche/carne.
  6. Finanzas o planes de suscripción en Android (sin menciones a Wompi).

---

## 7. Verificación Automatizada Pre-Envío

Ejecuta antes de subir tu `.aab` a Producción:

```powershell
npm run android:precheck -- --live
```

Valida configuración Capacitor, permisos mínimos del manifest, R8/ProGuard, TLS, consistencia de SKUs, íconos 512×512 y respuesta HTTP 200 de `/privacidad`, `/terminos`, `/eliminar-cuenta` y `/api/health`.
