import { isNativePlatform } from './apiConfig';

/**
 * Configures native Android StatusBar styling and hides the SplashScreen
 * once the React application shell has hydrated.
 */
export async function initNativeChrome(): Promise<void> {
  if (!isNativePlatform()) return;

  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#0F3D36' });
    await StatusBar.setOverlaysWebView({ overlay: false });
  } catch {
    // Ignore on platforms/versions where StatusBar APIs are unavailable
  }

  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide();
  } catch {
    // Ignore if splash screen already hidden
  }
}

/**
 * Subscribes to native Android network connectivity transitions so the
 * offline-first sync engine triggers immediately when signal returns in the field.
 */
export async function subscribeNativeNetwork(
  onStatusChange: (connected: boolean) => void
): Promise<() => void> {
  if (!isNativePlatform()) return () => {};

  try {
    const { Network } = await import('@capacitor/network');
    const current = await Network.getStatus();
    onStatusChange(current.connected);

    const handle = await Network.addListener('networkStatusChange', status => {
      onStatusChange(status.connected);
    });
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}

/**
 * Hooks the Android hardware Back button so open modals/drawers close first,
 * non-home tabs return to 'home', and pressing Back on Home minimizes cleanly.
 */
export async function subscribeHardwareBackButton(
  onBack: () => boolean
): Promise<() => void> {
  if (!isNativePlatform()) return () => {};

  try {
    const { App } = await import('@capacitor/app');
    const handle = await App.addListener('backButton', () => {
      const handled = onBack();
      if (!handled) {
        void App.minimizeApp();
      }
    });
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}
