# Checklist de Publicación en Tiendas y Seguridad Móvil (MUUMORIA)

Guía práctica basada en los requisitos actuales de **Google Play (prioridad actual: Android)** y la **hoja de ruta futura para Apple App Store (iOS)**, alineada con **OWASP MASVS**.

---

## 1. Google Play Store — Android (Prioridad actual)

Guías completas de ejecución:
- Compilación `.aab` y Prueba Cerrada (12 testers / 14 días): [RELEASE_AND_TESTING_GUIDE.md](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/docs/android/RELEASE_AND_TESTING_GUIDE.md)
- Ficha de tienda, *Data Safety* y *App Access*: [GOOGLE_PLAY_SUBMISSION_PACK.md](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/docs/android/GOOGLE_PLAY_SUBMISSION_PACK.md)

### Requisitos de compilación y seguridad (Capacitor)
- [x] `targetSdkVersion = 37` y `compileSdkVersion = 37` (configurados en `android/variables.gradle` y `android/app/build.gradle`).
- [x] `cleartext: false`, `allowMixedContent: false`, `webContentsDebuggingEnabled: false` (ya configurados en [capacitor.config.json](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/capacitor.config.json)).
- [x] Ofuscación **R8 / ProGuard** en `release` (`minifyEnabled true`, `shrinkResources true` + reglas keep en `android/app/proguard-rules.pro`).
- [ ] Firmar el `.aab` con **Play App Signing** y guardar la *upload keystore* fuera del repositorio (plantilla `android/keystore.properties.example` y workflow `.github/workflows/android-release.yml` listos).
- [x] Certificados TLS estrictos (`android/app/src/main/res/xml/network_security_config.xml` con `cleartextTrafficPermitted="false"` y solo CAs del sistema).
- [x] Sin almacenamiento amplio (`READ_EXTERNAL_STORAGE` / `WRITE_EXTERNAL_STORAGE` omitidos; exportación vía `Directory.Cache` + `FileProvider`).

### Permisos mínimos en `AndroidManifest.xml`
- [x] `INTERNET` y `ACCESS_NETWORK_STATE`.
- [x] `CAMERA` (`android.hardware.camera` con `required="false"`).
- [x] `ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION` (`android.hardware.location.gps` con `required="false"`).
- [x] `POST_NOTIFICATIONS` (avisos locales offline, opt-in desde Alertas Ganaderas).
- [x] **No** solicita `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `ACCESS_BACKGROUND_LOCATION`, `READ_CONTACTS`, `READ_PHONE_STATE` ni `AD_ID`.

### Cumplimiento de Datos y Políticas (Play Console)
- [x] **Política de privacidad pública:** `https://muumoria.vercel.app/privacidad`.
- [x] **URL externa de eliminación de cuenta:** `https://muumoria.vercel.app/eliminar-cuenta`.
- [x] **Eliminación dentro de la app:** `Mi Cuenta → Privacidad y Eliminación` (requiere contraseña y confirmación `ELIMINAR MI CUENTA`).
- [x] **Sección Seguridad de los Datos (*Data Safety*):** tabla completa lista en [GOOGLE_PLAY_SUBMISSION_PACK.md](file:///c:/Users/JulianPC/Desktop/Antigravity/APP%20GANADERA/docs/android/GOOGLE_PLAY_SUBMISSION_PACK.md).
- [x] **Pagos en Android:** **Google Play Billing vía RevenueCat** (`@revenuecat/purchases-capacitor`) implementado en Fase 4; 0 referencias a Wompi/PSE/Nequi dentro del flujo nativo Android.
- [ ] **Clasificación de contenido y público objetivo:** completar en Play Console (herramienta profesional agropecuaria, mayores de 18 años, sin anuncios).
- [ ] **Acceso para revisores:** crear cuenta demo verificada sin MFA y pegar credenciales en Play Console (plantilla lista en `GOOGLE_PLAY_SUBMISSION_PACK.md`).
- [ ] **Verificación automática pre-envío:** ejecutar `npm run android:precheck -- --live`.

---

## 2. Apple App Store — iOS (Hoja de ruta futura)

- [ ] **Sign in with Apple obligatorio:** si se mantiene el botón **Continuar con Google**, Apple exige ofrecer *Sign in with Apple* con prominencia equivalente (Guideline 4.8).
- [ ] **StoreKit 2 (In-App Purchase):** las suscripciones y plan *lifetime* vendidos dentro de la app iOS deben usar Apple IAP con botón de **Restaurar compras** (Guideline 3.1.1).
- [ ] **Privacy Nutrition Labels:** declarar identidad, datos financieros/finca, ubicación opcional, fotos opcionales y consultas opcionales al asistente IA, marcando *No Tracking* (no se requiere ATT mientras no haya rastreo publicitario).
- [ ] **Eliminación de cuenta dentro de la app:** ya implementada en `Mi Cuenta → Privacidad y Eliminación` (Guideline 5.1.1(v)).
- [ ] **Transparencia de IA:** mantener el consentimiento y el botón **Modo 100% local (sin nube IA)** antes de enviar texto a terceros (Guideline 5.1.2(i)).
- [ ] **App Transport Security (ATS):** mantener HTTPS obligatorio sin excepciones `NSAllowsArbitraryLoads`.
- [ ] **Almacenamiento seguro iOS:** usar **Keychain** para cualquier secreto nativo futuro.
