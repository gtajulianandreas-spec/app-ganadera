import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readRepoFile = (relPath: string) =>
  readFileSync(resolve(process.cwd(), relPath), 'utf8');

describe('Android Phase 5 — Release build hardening integrity', () => {
  it('enables R8 minification, resource shrinking, signingConfigs, and explicit targetSdkVersion in build.gradle', () => {
    const gradle = readRepoFile('android/app/build.gradle');
    expect(gradle).toContain('minifyEnabled true');
    expect(gradle).toContain('shrinkResources true');
    expect(gradle).toContain('signingConfigs');
    expect(gradle).toContain('targetSdkVersion rootProject.ext.targetSdkVersion');
    expect(gradle).toContain("debugSymbolLevel 'SYMBOL_TABLE'");
  });

  it('keeps Capacitor, RevenueCat, BillingClient, and JavascriptInterface in ProGuard rules', () => {
    const proguard = readRepoFile('android/app/proguard-rules.pro');
    expect(proguard).toContain('com.getcapacitor.**');
    expect(proguard).toContain('com.revenuecat.**');
    expect(proguard).toContain('com.android.billingclient.**');
    expect(proguard).toContain('android.webkit.JavascriptInterface');
    expect(proguard).toContain('SourceFile,LineNumberTable');
  });

  it('enforces HTTPS-only network security config and minimal Play-compliant manifest permissions', () => {
    const netCfg = readRepoFile('android/app/src/main/res/xml/network_security_config.xml');
    expect(netCfg).toContain('cleartextTrafficPermitted="false"');
    expect(netCfg).toContain('<certificates src="system" />');

    const manifest = readRepoFile('android/app/src/main/AndroidManifest.xml');
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).toContain('android:usesCleartextTraffic="false"');
    expect(manifest).toContain('android:networkSecurityConfig="@xml/network_security_config"');
    expect(manifest).not.toContain('READ_EXTERNAL_STORAGE');
    expect(manifest).not.toContain('WRITE_EXTERNAL_STORAGE');
    expect(manifest).not.toContain('ACCESS_BACKGROUND_LOCATION');
  });
});
