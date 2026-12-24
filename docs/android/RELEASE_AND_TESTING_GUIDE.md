# Guía de Compilación Release (`.aab`) y Pruebas Cerradas — MUUMORIA Android

Esta guía documenta la **Fase 5** del lanzamiento Android en Google Play.

## 1. Requisitos locales (Windows)

Verifica tu entorno en cualquier momento con:

```powershell
npm run android:doctor
```

Para compilar **localmente** necesitas:
- **JDK 21+** (Gradle 9 / AGP 9.4 requiere Java 21):
  ```powershell
  winget install Microsoft.OpenJDK.21
  ```
- **Android SDK Platform 37** (`platforms;android-37`), instalable desde Android Studio → **SDK Manager**.

> Si no quieres instalar JDK 21 ni Android Studio en tu PC, usa la **Opción B (GitHub Actions)** abajo.

## 2. Generación segura del Upload Keystore

Ejecuta **una sola vez** fuera del repositorio (por ejemplo en tu carpeta de Documentos o bóveda segura):

```powershell
keytool -genkeypair -v `
  -keystore muumoria-upload.keystore `
  -keyalg RSA -keysize 2048 -validity 10000 `
  -alias muumoria-upload
```

**Importante:**
- Guarda una copia de seguridad cifrada del archivo `.keystore` y sus contraseñas. Si lo pierdes, no podrás actualizar la app sin soporte de Google Play App Signing.
- **Nunca** subas `.keystore`, `.jks` ni `keystore.properties` a Git (ya están bloqueados en `.gitignore`).

Copia la plantilla y completa tus datos:

```powershell
Copy-Item android/keystore.properties.example android/keystore.properties
```

## 3. Compilar `.apk` de pruebas y `.aab` firmado para Google Play

### Opción A — Local (con JDK 21 + SDK 37)

```powershell
# APK de depuración para probar directo en tu celular
npm run android:apk:debug

# App Bundle (.aab) release firmado y minificado con R8
npm run android:bundle:release
```

Archivos generados:
- Debug APK: `android/app/build/outputs/apk/debug/app-debug.apk`
- Release AAB: `android/app/build/outputs/bundle/release/app-release.aab`
- Mapa de desofuscación R8: `android/app/build/outputs/mapping/release/mapping.txt`

### Opción B — GitHub Actions (sin instalar Android Studio)

En tu repositorio de GitHub → **Settings → Secrets and variables → Actions**, añade:
- `ANDROID_KEYSTORE_BASE64`: resultado de convertir el `.keystore` a Base64:
  ```powershell
  [Convert]::ToBase64String([IO.File]::ReadAllBytes("ruta\muumoria-upload.keystore")) | Set-Clipboard
  ```
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS` (`muumoria-upload`)
- `ANDROID_KEY_PASSWORD`
- `VITE_REVENUECAT_ANDROID_KEY` (llave pública `goog_...` de RevenueCat)

Luego ve a **Actions → Android Release Build (.aab / .apk) → Run workflow** y descarga los artefactos (`app-release.aab`, `app-debug.apk`, `mapping.txt`).

## 4. Checklist de QA en dispositivo físico / emulador

Valida estos 10 puntos antes de subir a Prueba Cerrada:

1. **Instalación limpia y arranque**: aparece el Splash verde `#0F3D36`, oculta correctamente y muestra la pantalla principal sin pantalla blanca.
2. **Login con Google (OAuth nativo)**: abre Chrome Custom Tab, autentica y regresa automáticamente vía `com.muumoria.app://auth-callback`.
3. **Persistencia de sesión**: cierra la app desde recientes y vuelve a abrir; la sesión sigue activa.
4. **Modo avión / offline en potrero**: crea un animal, ordeño o pesaje sin internet; verifica que queda guardado y se sincroniza automáticamente al volver la señal.
5. **Cámara y galería**: toma/elige foto en Crear Animal, Ficha de Animal y Búsqueda Visual.
6. **GPS nativo**: captura coordenadas al crear finca/animal y valida precisión.
7. **Exportar y compartir**: exporta un Excel, un PDF/reporte y un respaldo cifrado; debe abrir la hoja nativa de compartir de Android (WhatsApp/Drive/Correo).
8. **Botón físico Atrás**: cierra primero el modal/menú abierto; si estás en otra pestaña vuelve a Inicio; en Inicio minimiza la app sin cerrarla bruscamente.
9. **Notificaciones locales offline**: activa el toggle en Alertas Ganaderas; confirma permiso en Android 13+ y programación a las 7:00 a. m.
10. **Planes y Google Play Billing**: abre Planes y confirma **cero menciones a Wompi/PSE/Nequi**, precios de Google Play y botón **Restaurar compras** (probando con una cuenta de *License Testing* en Play Console).

## 5. Ruta de lanzamiento en Google Play Console

1. **Internal Testing (Pruebas internas)**: sube el primer `app-release.aab` firmado y valida instalación directa en tu celular + 1–2 testers de confianza.
2. **Closed Testing (Prueba cerrada — obligatorio para cuentas personales nuevas)**:
   - Invita al menos **12 testers** reales con correos de Google.
   - Deben mantener la app instalada y usarla de forma continua durante **14 días consecutivos**.
   - Recoge feedback y publica al menos una corrección si encuentras detalles.
3. **Producción**: una vez cumplidos los 14 días, responde el cuestionario de Play Console y solicita acceso a Producción (pasa directo a la **Fase 6** para el checklist final de ficha de tienda y *Data Safety*).
