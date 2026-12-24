import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const args = process.argv.slice(2);
if (args.length === 0) {
  console.error('Uso: node scripts/android-gradle.mjs <tarea-gradle> (ej: assembleDebug | bundleRelease)');
  process.exit(1);
}

function parseJavaMajor(output) {
  const m = String(output || '').match(/version "(\d+)(?:\.(\d+))?/);
  if (!m) return null;
  const first = Number(m[1]);
  if (first === 1 && m[2]) return Number(m[2]);
  return first;
}

function getJavaMajor(javaBin) {
  const res = spawnSync(javaBin, ['-version'], { encoding: 'utf8' });
  if (res.status !== 0) return null;
  return parseJavaMajor(`${res.stderr || ''}\n${res.stdout || ''}`);
}

function findJdk21Home() {
  if (process.env.JAVA_HOME) {
    const bin = join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
    const major = existsSync(bin) ? getJavaMajor(bin) : null;
    if (major !== null && major >= 21) return process.env.JAVA_HOME;
  }
  const activeMajor = getJavaMajor('java');
  if (activeMajor !== null && activeMajor >= 21) return null;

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
      const direct = join(r, 'bin', 'java.exe');
      if (existsSync(direct)) {
        const major = getJavaMajor(direct);
        if (major !== null && major >= 21) return r;
        continue;
      }
      try {
        for (const entry of readdirSync(r, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const p = join(r, entry.name);
          const bin = join(p, 'bin', 'java.exe');
          if (existsSync(bin)) {
            const major = getJavaMajor(bin);
            if (major !== null && major >= 21) return p;
          }
        }
      } catch {
        // ignore unreadable directories
      }
    }
  }
  return false;
}

const detectedJavaHome = findJdk21Home();
if (detectedJavaHome === false) {
  console.error('\n[ERROR] No se encontró JDK 21+ requerido por Gradle 9 / AGP 9.4.');
  console.error('Opciones:');
  console.error('  1. Instalar localmente: winget install Microsoft.OpenJDK.21');
  console.error('  2. Compilar en la nube con GitHub Actions: .github/workflows/android-release.yml\n');
  process.exit(1);
}

const env = { ...process.env };
if (typeof detectedJavaHome === 'string') {
  env.JAVA_HOME = detectedJavaHome;
  env.PATH = `${join(detectedJavaHome, 'bin')}${process.platform === 'win32' ? ';' : ':'}${env.PATH || ''}`;
}
if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT && process.platform === 'win32' && process.env.LOCALAPPDATA) {
  const fallbackSdk = join(process.env.LOCALAPPDATA, 'Android', 'Sdk');
  if (existsSync(fallbackSdk)) {
    env.ANDROID_HOME = fallbackSdk;
  }
}

const androidDir = join(process.cwd(), 'android');
const cmd = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const res = spawnSync(cmd, args, {
  cwd: androidDir,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

process.exit(res.status ?? 1);
