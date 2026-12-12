import { useState, useEffect, useCallback } from 'react';

export type PWADevicePlatform = 'android' | 'iphone' | 'desktop';
export type PWAIosBrowser = 'safari' | 'chrome' | 'inapp' | 'other';
export type PWAAndroidBrowser = 'chrome' | 'edge' | 'samsung' | 'firefox' | 'other';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

// Capture early beforeinstallprompt fired before React mounts
let capturedDeferredPrompt: BeforeInstallPromptEvent | null = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    capturedDeferredPrompt = e as BeforeInstallPromptEvent;
  });
}

function detectStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true ||
    document.referrer.startsWith('android-app://')
  );
}

function detectDeviceInfo(): {
  devicePlatform: PWADevicePlatform;
  iosBrowser: PWAIosBrowser;
  androidBrowser: PWAAndroidBrowser;
  isIosSafari: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      devicePlatform: 'desktop',
      iosBrowser: 'other',
      androidBrowser: 'other',
      isIosSafari: false,
    };
  }

  const ua = window.navigator.userAgent || '';
  const platform = (window.navigator as { platform?: string }).platform || '';
  const maxTouch = window.navigator.maxTouchPoints || 0;

  const isIPhoneOrIPad =
    /iphone|ipad|ipod/i.test(ua) || (platform === 'MacIntel' && maxTouch > 1);
  const isAndroid = /android/i.test(ua);

  const isInAppWebView =
    /fban|fbav|instagram|whatsapp|line\/|micromessenger|gsa\/|; wv\)/i.test(ua);

  let iosBrowser: PWAIosBrowser = 'other';
  if (isIPhoneOrIPad) {
    if (isInAppWebView) {
      iosBrowser = 'inapp';
    } else if (/crios/i.test(ua)) {
      iosBrowser = 'chrome';
    } else if (/safari/i.test(ua) && !/fxios|edgios|opios|crios/i.test(ua)) {
      iosBrowser = 'safari';
    }
  }

  let androidBrowser: PWAAndroidBrowser = 'other';
  if (isAndroid) {
    if (/samsungbrowser/i.test(ua)) androidBrowser = 'samsung';
    else if (/edga/i.test(ua)) androidBrowser = 'edge';
    else if (/firefox|fxr/i.test(ua)) androidBrowser = 'firefox';
    else if (/chrome|chromium/i.test(ua)) androidBrowser = 'chrome';
  }

  const devicePlatform: PWADevicePlatform = isIPhoneOrIPad
    ? 'iphone'
    : isAndroid
    ? 'android'
    : 'desktop';

  return {
    devicePlatform,
    iosBrowser,
    androidBrowser,
    isIosSafari: isIPhoneOrIPad && iosBrowser === 'safari',
  };
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => capturedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectStandaloneMode());
  const [isInstalling, setIsInstalling] = useState(false);

  const deviceInfo = detectDeviceInfo();
  const [installGuideOpen, setInstallGuideOpen] = useState(false);
  const [selectedGuidePlatform, setSelectedGuidePlatform] = useState<PWADevicePlatform>(
    deviceInfo.devicePlatform
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      const evt = e as BeforeInstallPromptEvent;
      capturedDeferredPrompt = evt;
      setDeferredPrompt(evt);
    };

    const handleAppInstalled = () => {
      capturedDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsInstalled(true);
      setInstallGuideOpen(false);
    };

    const mql = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => {
      setIsInstalled(detectStandaloneMode());
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    mql.addEventListener('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mql.removeEventListener('change', handleDisplayChange);
    };
  }, []);

  const openInstallGuide = useCallback(
    (platform?: PWADevicePlatform) => {
      setSelectedGuidePlatform(platform || deviceInfo.devicePlatform);
      setInstallGuideOpen(true);
    },
    [deviceInfo.devicePlatform]
  );

  const closeInstallGuide = useCallback(() => {
    setInstallGuideOpen(false);
  }, []);

  const triggerNativeInstall = useCallback(async () => {
    if (isInstalled) return 'installed' as const;
    const promptEvent = deferredPrompt || capturedDeferredPrompt;
    if (!promptEvent) return 'unavailable' as const;

    setIsInstalling(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === 'accepted') {
        capturedDeferredPrompt = null;
        setDeferredPrompt(null);
        setIsInstalled(true);
        setInstallGuideOpen(false);
        return 'accepted' as const;
      }
      return 'dismissed' as const;
    } catch {
      return 'unavailable' as const;
    } finally {
      setIsInstalling(false);
    }
  }, [deferredPrompt, isInstalled]);

  const promptInstall = useCallback(async () => {
    if (isInstalled) return 'installed' as const;

    // On Android or Desktop, try Chromium's 1-click native install prompt first if available
    if (deviceInfo.devicePlatform !== 'iphone') {
      const result = await triggerNativeInstall();
      if (result === 'accepted') return 'accepted' as const;
    }

    // Fallback or iPhone: open the device-aware Install App Guide pre-selected to current device
    setSelectedGuidePlatform(deviceInfo.devicePlatform);
    setInstallGuideOpen(true);
    return 'guide' as const;
  }, [deviceInfo.devicePlatform, isInstalled, triggerNativeInstall]);

  return {
    isInstalled,
    isInstalling,
    hasNativePrompt: !!(deferredPrompt || capturedDeferredPrompt),
    devicePlatform: deviceInfo.devicePlatform,
    iosBrowser: deviceInfo.iosBrowser,
    androidBrowser: deviceInfo.androidBrowser,
    isIosSafari: deviceInfo.isIosSafari,
    installGuideOpen,
    installGuideMode: installGuideOpen ? selectedGuidePlatform : ('none' as const),
    selectedGuidePlatform,
    setSelectedGuidePlatform,
    openInstallGuide,
    closeInstallGuide,
    promptInstall,
    triggerNativeInstall,
  };
}
