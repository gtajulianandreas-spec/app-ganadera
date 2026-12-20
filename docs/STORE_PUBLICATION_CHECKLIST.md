# Checklist de Publicación en Tiendas y Seguridad Móvil (MUUMORIA)

Guía práctica basada en los requisitos actuales de **Google Play (prioridad actual: Android)** y la **hoja de ruta futura para Apple App Store (iOS)**, alineada con **OWASP MASVS**.

---

## 1. Google Play Store — Android (Prioridad actual)

### Requisitos de compilación y seguridad (Capacitor)
- [ ] `targetSdkVersion >= 35` y `compileSdkVersion >= 35` (requisito anual de Google Play).
- [ ] `cleartext: false`, `allowMixedContent: false`, `webContentsDebuggingEnabled: false` (ya configurados en [capacitor.config.json](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/capacitor.config.json)).
- [ ] Habilitar ofuscación **R8 / ProGuard** en `release` (`minifyEnabled true`, `shrinkResources true`).
- [ ] Firmar el `.aab` con **Play App Signing** y guardar la *upload keystore* fuera del repositorio.
- [ ] Evaluar almacenamiento de secretos/tokens nativos en **Android Keystore** (`@capacitor-community/secure-storage`) si se agregan tokens nativos.
- [ ] Validar certificados TLS estándar (evitar `network_security_config` con `trust-anchors` de usuario en `release`).

### Permisos mínimos en `AndroidManifest.xml`
- [ ] `INTERNET` y `ACCESS_NETWORK_STATE`.
- [ ] `CAMERA` (opcional — fotos de animales y lectura QR).
- [ ] `RECORD_AUDIO` (opcional — dictado por voz en asistente IA).
- [ ] `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` (opcional — georreferenciación de predios y potreros).
- [ ] `BLUETOOTH_SCAN` / `BLUETOOTH_CONNECT` (opcional — solo si se habilita lectura de báscula BLE nativa).
- [ ] **No** solicitar `READ_EXTERNAL_STORAGE` amplio, `READ_CONTACTS` ni `READ_PHONE_STATE`.

### Cumplimiento de Datos y Políticas (Play Console)
- [ ] **Política de privacidad pública:** `https://<tu-dominio>/privacidad` (ya implementada en la app).
- [ ] **URL externa de eliminación de cuenta:** `https://<tu-dominio>/eliminar-cuenta` (ya implementada en la app).
- [ ] **Eliminación dentro de la app:** `Mi Cuenta → Privacidad y Eliminación` (requiere contraseña y confirmación `ELIMINAR MI CUENTA`).
- [ ] **Sección Seguridad de los Datos (*Data Safety*):**
  - *Recopilados:* Nombre, Correo (opcional en cuentas de dispositivo), IDs de usuario, Fotos/adjuntos (locales/opcionales), Datos financieros de la finca, Ubicación aproximada/precisa de la finca (si el usuario la ingresa), Mensajes del usuario al asistente IA (opcional).
  - *Cifrado en tránsito:* **Sí** (HTTPS/TLS + HSTS).
  - *¿Se venden datos o se usan para publicidad?* **No**.
  - *¿El usuario puede solicitar eliminación?* **Sí** (in-app y web).
- [ ] **Pagos en Android:** si se cobran suscripciones o *lifetime* dentro del APK/AAB publicado en Google Play, usar **Google Play Billing** (no enlaces directos a Wompi dentro de la app nativa para evitar rechazo por política de pagos).
- [ ] **Clasificación de contenido y público objetivo:** herramienta profesional agropecuaria (mayores de 18 años).
- [ ] **Acceso para revisores:** proveer una cuenta de prueba verificada (sin bloqueo de verificación de correo) y datos semilla para el equipo de revisión de Google.

---

## 2. Apple App Store — iOS (Hoja de ruta futura)

- [ ] **Sign in with Apple obligatorio:** si se mantiene el botón **Continuar con Google**, Apple exige ofrecer *Sign in with Apple* con prominencia equivalente (Guideline 4.8).
- [ ] **StoreKit 2 (In-App Purchase):** las suscripciones y plan *lifetime* vendidos dentro de la app iOS deben usar Apple IAP con botón de **Restaurar compras** (Guideline 3.1.1).
- [ ] **Privacy Nutrition Labels:** declarar identidad, datos financieros/finca, ubicación opcional, fotos opcionales y consultas opcionales al asistente IA, marcando *No Tracking* (no se requiere ATT mientras no haya rastreo publicitario).
- [ ] **Eliminación de cuenta dentro de la app:** ya implementada en `Mi Cuenta → Privacidad y Eliminación` (Guideline 5.1.1(v)).
- [ ] **Transparencia de IA:** mantener el consentimiento y el botón **Modo 100% local (sin nube IA)** antes de enviar texto a terceros (Guideline 5.1.2(i)).
- [ ] **App Transport Security (ATS):** mantener HTTPS obligatorio sin excepciones `NSAllowsArbitraryLoads`.
- [ ] **Almacenamiento seguro iOS:** usar **Keychain** para cualquier secreto nativo futuro.
