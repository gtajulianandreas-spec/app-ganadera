import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = process.cwd();

function parseJavaMajor(output) {
  const m = String(output || '').match(/version "(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  const first = Number(m[1]);
  if (first === 1 && m[2]) return Number(m[2]);
  return first;
}

function getJavaInfo(javaBin) {
  const res = spawnSync(javaBin, ['-version'], { encoding: 'utf8' });
  const text = `${res.stderr || ''}\n${res.stdout || ''}`.trim();
  const major = parseJavaMajor(text);
  return { ok: res.status === 0 && major !== null, major, raw: text.split('\n')[0] || '' };
}

function findCandidateJdks() {
  const candidates = [];
  if (process.platform === 'win32') {
    const roots = [
      join(homedir(), '.jdks'),
      'C:\\Program Files\\Android\\Android Studio\\jbr',
      'C:\\Program Files\\Microsoft',
      'C:\\Program Files\\Eclipse Adoptium',
      'C:\\Program Files\\Java',
      'C:\\Program Files\\Zulu',
    ];
    for (const r of roots) {
      if (!existsSync(r)) continue;
      if (existsSync(join(r, 'bin', 'java.exe'))) {
        candidates.push(r);
        continue;
      }
      try {
        for (const entry of readdirSync(r, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const p = join(r, entry.name);
          if (existsSync(join(p, 'bin', 'java.exe'))) candidates.push(p);
        }
      } catch {
        // ignore unreadable directories
      }
    }
  }
  return candidates;
}

function hasEnvVarInDotEnv(varName) {
  if (process.env[varName]?.trim()) return true;
  for (const name of ['.env.local', '.env']) {
    const p = join(root, name);
    if (!existsSync(p)) continue;
    const content = readFileSync(p, 'utf8');
    const re = new RegExp(`^${varName}\\s*=\\s*['"]?([^'"\\r\\n]+)`, 'm');
    const m = content.match(re);
    if (m && m[1].trim() && !m[1].includes('your_public_revenuecat')) return true;
  }
  return false;
}

console.log('\n=== MUUMORIA Android Doctor (Fase 5) ===\n');

// 1. Java / JDK check
const activeJava = getJavaInfo('java');
const jdks = findCandidateJdks().map((dir) => {
  const bin = join(dir, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
  return { dir, ...getJavaInfo(bin) };
});
const bestJdk21 = jdks.find((j) => j.major !== null && j.major >= 21);

if (activeJava.ok && activeJava.major !== null && activeJava.major >= 21) {
  console.log(`[OK] JDK en PATH: Java ${activeJava.major} (${activeJava.raw})`);
} else if (bestJdk21) {
  console.log(`[OK] JDK compatible encontrado: ${bestJdk21.dir} (Java ${bestJdk21.major})`);
  console.log(`     Nota: java en PATH es ${activeJava.major ?? 'desconocido'}. scripts/android-gradle.mjs lo usará automáticamente.`);
} else {
  console.log(`[WARN] JDK en PATH: Java ${activeJava.major ?? 'no encontrado'} (${activeJava.raw || 'sin salida'})`);
  if (jdks.length > 0) {
    console.log(`       Otros JDKs detectados: ${jdks.map((j) => `${j.dir} (Java ${j.major})`).join(', ')}`);
  }
  console.log('       Gradle 9 / AGP 9.4 requiere JDK 21+ para compilar localmente.');
  console.log('       Solución local (Windows): winget install Microsoft.OpenJDK.21');
  console.log('       Alternativa sin instalar nada: usa .github/workflows/android-release.yml en GitHub Actions.');
}

// 2. Android SDK check
const sdkDir =
  process.env.ANDROID_HOME ||
  process.env.ANDROID_SDK_ROOT ||
  (process.platform === 'win32' && process.env.LOCALAPPDATA
    ? join(process.env.LOCALAPPDATA, 'Android', 'Sdk')
    : '');

if (sdkDir && existsSync(sdkDir)) {
  const platformsDir = join(sdkDir, 'platforms');
  const buildToolsDir = join(sdkDir, 'build-tools');
  const platforms = existsSync(platformsDir) ? readdirSync(platformsDir) : [];
  const buildTools = existsSync(buildToolsDir) ? readdirSync(buildToolsDir) : [];
  const has37 = platforms.includes('android-37');
  console.log(`[OK] Android SDK: ${sdkDir}`);
  console.log(`     Plataformas: ${platforms.join(', ') || 'ninguna'}${has37 ? '' : ' (falta android-37 para compileSdk 37)'}`);
  console.log(`     Build-tools: ${buildTools.join(', ') || 'ninguna'}`);
} else {
  console.log('[WARN] ANDROID_HOME no encontrado. Instala Android Studio o usa GitHub Actions.');
}

// 3. Capacitor synced web assets check
const syncedIndex = join(root, 'android', 'app', 'src', 'main', 'assets', 'public', 'index.html');
if (existsSync(syncedIndex)) {
  console.log('[OK] Assets web sincronizados (android/app/src/main/assets/public/index.html)');
} else {
  console.log('[WARN] Faltan assets web en Android. Ejecuta: npm run android:sync');
}

// 4. Release signing check
const keystoreProps = join(root, 'android', 'keystore.properties');
const hasSigningEnv =
  Boolean(process.env.ANDROID_KEYSTORE_PATH) &&
  Boolean(process.env.ANDROID_KEYSTORE_PASSWORD) &&
  Boolean(process.env.ANDROID_KEY_ALIAS) &&
  Boolean(process.env.ANDROID_KEY_PASSWORD);

if (existsSync(keystoreProps) || hasSigningEnv) {
  console.log(`[OK] Firma release configurada (${existsSync(keystoreProps) ? 'android/keystore.properties' : 'variables de entorno'})`);
} else {
  console.log('[WARN] Firma release no configurada (solo necesario para generar .aab firmado de Play Store).');
  console.log('       Copia android/keystore.properties.example -> android/keystore.properties.');
}

// 5. RevenueCat key check
if (hasEnvVarInDotEnv('VITE_REVENUECAT_ANDROID_KEY')) {
  console.log('[OK] VITE_REVENUECAT_ANDROID_KEY configurada.');
} else {
  console.log('[WARN] VITE_REVENUECAT_ANDROID_KEY no configurada (las compras Google Play estarán en modo espera hasta definirla).');
}

console.log('\nRevisión finalizada.\n');
