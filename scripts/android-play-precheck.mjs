import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const checkLive = process.argv.includes('--live');
const failures = [];

function check(label, ok, detail = '') {
  if (ok) {
    console.log(`[PASS] ${label}`);
  } else {
    console.error(`[FAIL] ${label}${detail ? ` — ${detail}` : ''}`);
    failures.push(`${label}${detail ? `: ${detail}` : ''}`);
  }
}

function readRel(relPath) {
  return readFileSync(join(root, relPath), 'utf8');
}

console.log('\n=== MUUMORIA Google Play Pre-Submission Check (Fase 6) ===\n');

// 1. capacitor.config.json
try {
  const cap = JSON.parse(readRel('capacitor.config.json'));
  check('capacitor.config.json appId', cap.appId === 'com.muumoria.app', `got ${cap.appId}`);
  check('capacitor.config.json cleartext=false', cap.server?.cleartext === false);
  check('capacitor.config.json allowMixedContent=false', cap.android?.allowMixedContent === false);
  check(
    'capacitor.config.json webContentsDebuggingEnabled=false',
    cap.android?.webContentsDebuggingEnabled === false
  );
} catch (err) {
  check('capacitor.config.json legible', false, err.message);
}

// 2. AndroidManifest.xml minimal permissions & security attributes
const manifest = readRel('android/app/src/main/AndroidManifest.xml');
check('AndroidManifest allowBackup=false', manifest.includes('android:allowBackup="false"'));
check(
  'AndroidManifest usesCleartextTraffic=false',
  manifest.includes('android:usesCleartextTraffic="false"')
);
check(
  'AndroidManifest networkSecurityConfig',
  manifest.includes('android:networkSecurityConfig="@xml/network_security_config"')
);
check('AndroidManifest OAuth deep link', manifest.includes('android:scheme="com.muumoria.app"'));

const disallowedPerms = [
  'READ_EXTERNAL_STORAGE',
  'WRITE_EXTERNAL_STORAGE',
  'ACCESS_BACKGROUND_LOCATION',
  'READ_CONTACTS',
  'READ_PHONE_STATE',
  'RECORD_AUDIO',
  'AD_ID',
];
const foundDisallowed = disallowedPerms.filter((p) => manifest.includes(p));
check(
  'AndroidManifest sin permisos excesivos',
  foundDisallowed.length === 0,
  foundDisallowed.join(', ')
);

// 3. Gradle & ProGuard
const gradle = readRel('android/app/build.gradle');
check('build.gradle minifyEnabled true', gradle.includes('minifyEnabled true'));
check('build.gradle shrinkResources true', gradle.includes('shrinkResources true'));
check(
  'build.gradle targetSdkVersion explícito',
  gradle.includes('targetSdkVersion rootProject.ext.targetSdkVersion')
);
check('build.gradle signingConfigs', gradle.includes('signingConfigs'));

const proguard = readRel('android/app/proguard-rules.pro');
check(
  'proguard-rules.pro conserva Capacitor & RevenueCat',
  proguard.includes('com.getcapacitor.**') &&
    proguard.includes('com.revenuecat.**') &&
    proguard.includes('com.android.billingclient.**')
);

// 4. Consistent SKUs across backend & frontend
const skus = ['muumoria_pro_monthly', 'muumoria_pro_annual', 'muumoria_pro_lifetime'];
const skuFiles = [
  'api/_lib/billing.ts',
  'api/_lib/revenuecat.ts',
  'src/services/billingService.ts',
  'src/services/nativeBilling.ts',
];
for (const file of skuFiles) {
  const content = readRel(file);
  const missing = skus.filter((s) => !content.includes(s));
  check(`SKUs consistentes en ${file}`, missing.length === 0, missing.join(', '));
}

// 5. Legal routes in App.tsx & store assets
const appTsx = readRel('src/App.tsx');
check(
  'Rutas legales en App.tsx (/privacidad, /terminos, /eliminar-cuenta)',
  appTsx.includes("'/privacidad'") &&
    appTsx.includes("'/terminos'") &&
    appTsx.includes("'/eliminar-cuenta'")
);
check(
  'Ícono 512x512 PNG presente',
  existsSync(join(root, 'public/brand/icons/app-icon-forest-512.png'))
);
check(
  'Feature graphic SVG presente',
  existsSync(join(root, 'docs/android/store-assets/feature-graphic.svg'))
);
check(
  'Submission pack presente',
  existsSync(join(root, 'docs/android/GOOGLE_PLAY_SUBMISSION_PACK.md'))
);

// 6. Optional live HTTPS URL verification
if (checkLive) {
  const urls = [
    'https://muumoria.vercel.app/privacidad',
    'https://muumoria.vercel.app/terminos',
    'https://muumoria.vercel.app/eliminar-cuenta',
    'https://muumoria.vercel.app/api/health',
  ];
  console.log('\nVerificando URLs públicas en producción...');
  for (const url of urls) {
    try {
      const res = await fetch(url, { method: 'GET' });
      check(`LIVE ${url}`, res.status === 200, `HTTP ${res.status}`);
    } catch (err) {
      check(`LIVE ${url}`, false, err.message);
    }
  }
}

console.log('');
if (failures.length > 0) {
  console.error(`Resultado: ${failures.length} verificación(es) fallida(s).`);
  process.exit(1);
}
console.log('Resultado: TODAS las verificaciones de Google Play pasaron.');
