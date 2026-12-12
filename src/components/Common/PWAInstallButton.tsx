import React, { useState } from 'react';
import {
  Download,
  CheckCircle2,
  Smartphone,
  Laptop,
  Share,
  MoreVertical,
  PlusSquare,
  X,
  Check,
  Info,
  Sparkles,
} from 'lucide-react';
import {
  usePWAInstall,
  PWADevicePlatform,
  PWAIosBrowser,
  PWAAndroidBrowser,
} from '../../hooks/usePWAInstall';
import { usePreferences } from '../../context/PreferencesContext';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'pill' | 'card' | 'dark';
  className?: string;
}

interface DeviceStepsViewProps {
  activePlatform: PWADevicePlatform;
  onSelectPlatform: (p: PWADevicePlatform) => void;
  detectedPlatform: PWADevicePlatform;
  iosBrowser: PWAIosBrowser;
  androidBrowser: PWAAndroidBrowser;
  hasNativePrompt: boolean;
  isInstalling: boolean;
  onTriggerNativeInstall: () => void;
  language: 'en' | 'hi';
  compact?: boolean;
}

const DeviceInstallGuideContent: React.FC<DeviceStepsViewProps> = ({
  activePlatform,
  onSelectPlatform,
  detectedPlatform,
  iosBrowser,
  androidBrowser,
  hasNativePrompt,
  isInstalling,
  onTriggerNativeInstall,
  language,
  compact = false,
}) => {
  const isHi = language === 'hi';

  const platformTabs: Array<{
    id: PWADevicePlatform;
    label: string;
    badge?: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'android',
      label: 'Android',
      badge: detectedPlatform === 'android' ? (isHi ? 'आपका फ़ोन' : 'Your Device') : undefined,
      icon: Smartphone,
    },
    {
      id: 'iphone',
      label: 'iPhone / iPad',
      badge: detectedPlatform === 'iphone' ? (isHi ? 'आपका फ़ोन' : 'Your Device') : undefined,
      icon: Smartphone,
    },
    {
      id: 'desktop',
      label: isHi ? 'लैपटॉप / PC' : 'Laptop / PC',
      badge: detectedPlatform === 'desktop' ? (isHi ? 'वर्तमान' : 'Your Device') : undefined,
      icon: Laptop,
    },
  ];

  return (
    <div className="space-y-3">
      {/* Separate Device Section Switcher (Android | iPhone | Laptop) */}
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
        {platformTabs.map((tab) => {
          const Icon = tab.icon;
          const isSelected = activePlatform === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectPlatform(tab.id)}
              className={`px-2 py-2 rounded-lg text-[11px] font-bold flex flex-col sm:flex-row items-center justify-center gap-1 transition-all cursor-pointer ${
                isSelected
                  ? 'bg-indigo-700 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-white hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
              {tab.badge && (
                <span
                  className={`text-[9px] px-1.5 py-0.5 rounded font-extrabold leading-none ${
                    isSelected
                      ? 'bg-emerald-400/25 text-emerald-100'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ANDROID PROCESS SECTION */}
      {activePlatform === 'android' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-700 shrink-0" />
              <span className="font-bold text-emerald-900">
                {isHi ? 'Android फ़ोन / टैबलेट इंस्टॉल प्रक्रिया' : 'Android Phone & Tablet Install Process'}
              </span>
            </div>
            {androidBrowser !== 'other' && (
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white text-emerald-800 border border-emerald-200">
                {androidBrowser === 'samsung'
                  ? 'Samsung Internet'
                  : androidBrowser === 'edge'
                  ? 'Microsoft Edge'
                  : androidBrowser === 'firefox'
                  ? 'Firefox'
                  : 'Google Chrome'}
              </span>
            )}
          </div>

          {hasNativePrompt && (
            <button
              type="button"
              onClick={onTriggerNativeInstall}
              disabled={isInstalling}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              <span>
                {isInstalling
                  ? isHi
                    ? 'इंस्टॉल शुरू हो रहा है...'
                    : 'Opening Install Prompt...'
                  : isHi
                  ? '1-क्लिक में Android पर इंस्टॉल करें'
                  : '1-Click Instant Install on Android'}
              </span>
            </button>
          )}

          <div className="space-y-2 text-xs text-slate-700">
            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <span className="leading-relaxed">
                {androidBrowser === 'samsung'
                  ? isHi
                    ? 'Samsung Internet में नीचे दाईं ओर Menu (≡) आइकन पर टैप करें।'
                    : 'Tap the Menu (≡) icon in the bottom-right corner of Samsung Internet.'
                  : isHi
                  ? 'Chrome ब्राउज़र के ऊपर दाईं ओर 3-Dots मेनू (⋮) पर टैप करें'
                  : 'Open Google Chrome and tap the 3-Dots menu (⋮) in the top-right corner'}{' '}
                <MoreVertical className="w-3.5 h-3.5 text-emerald-700 inline" />
              </span>
            </div>

            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <span className="leading-relaxed">
                {androidBrowser === 'samsung'
                  ? isHi
                    ? '"Add page to" -> "Home screen" चुनें।'
                    : 'Tap "Add page to" -> "Home screen".'
                  : isHi
                  ? 'मेनू में "Add to Home screen" या "Install app" विकल्प पर टैप करें।'
                  : 'Tap "Add to Home screen" or "Install app" from the menu.'}
              </span>
            </div>

            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <span className="leading-relaxed flex items-center gap-1.5 flex-wrap">
                <span>
                  {isHi
                    ? 'पॉपअप में "Install" पर टैप करें — Academiq आपके फ़ोन के App Drawer में ऐप की तरह सेव हो जाएगा!'
                    : 'Tap "Install" to confirm — Academiq will be added to your App Drawer & Home Screen and work offline too!'}
                </span>
                <Check className="w-3.5 h-3.5 text-emerald-600 inline" />
              </span>
            </div>
          </div>

          {!compact && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500 flex items-start gap-2">
              <Info className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                {isHi
                  ? 'यदि आप WhatsApp या किसी अन्य ऐप के अंदर लिंक खोल रहे हैं, तो ऊपर ⋮ दबाकर "Open in Chrome" चुनें।'
                  : 'Tip: If opened inside WhatsApp or an in-app browser, tap ⋮ and choose "Open in Chrome" first.'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* IPHONE / IPAD (iOS) PROCESS SECTION */}
      {activePlatform === 'iphone' && (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-xs">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-indigo-700 shrink-0" />
              <span className="font-bold text-indigo-900">
                {isHi ? 'iPhone / iPad (iOS) इंस्टॉल प्रक्रिया' : 'iPhone / iPad (iOS) Install Process'}
              </span>
            </div>
            {detectedPlatform === 'iphone' && (
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-white text-indigo-800 border border-indigo-200">
                {iosBrowser === 'safari'
                  ? 'Safari'
                  : iosBrowser === 'chrome'
                  ? 'Chrome on iOS'
                  : iosBrowser === 'inapp'
                  ? 'In-App Browser'
                  : 'iOS Browser'}
              </span>
            )}
          </div>

          {detectedPlatform === 'iphone' && iosBrowser === 'inapp' && (
            <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-medium">
              {isHi
                ? 'आप अभी इन-ऐप ब्राउज़र में हैं। बेस्ट इंस्टॉल के लिए पहले नीचे/ऊपर Safari आइकन से "Open in Safari" करें।'
                : 'You are inside an in-app browser. Tap "Open in Safari" first so iOS lets you save the app to your Home Screen.'}
            </div>
          )}

          <div className="space-y-2 text-xs text-slate-700">
            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-800 font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <span className="leading-relaxed flex items-center gap-1.5 flex-wrap">
                <span>
                  {iosBrowser === 'chrome'
                    ? isHi
                      ? 'iPhone Chrome में ऊपर दाईं ओर Address Bar के पास'
                      : 'In Chrome on iPhone, tap the top-right'
                    : isHi
                    ? 'iPhone Safari में स्क्रीन के नीचे बार में (या iPad में ऊपर)'
                    : 'In Apple Safari, tap the bottom toolbar (top bar on iPad)'}
                </span>
                <Share className="w-3.5 h-3.5 text-indigo-700 inline" />
                <strong>{isHi ? 'Share बटन दबाएं' : 'Share button'}</strong>
              </span>
            </div>

            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-800 font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <span className="leading-relaxed flex items-center gap-1.5 flex-wrap">
                <span>
                  {isHi
                    ? 'Share मेनू में थोड़ा नीचे स्क्रॉल करें और'
                    : 'Scroll down in the Share menu and tap'}
                </span>
                <PlusSquare className="w-3.5 h-3.5 text-indigo-700 inline" />
                <strong>"Add to Home Screen"</strong>
                <span>{isHi ? 'चुनें' : ''}</span>
              </span>
            </div>

            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-800 font-bold flex items-center justify-center shrink-0">
                3
              </span>
              <span className="leading-relaxed">
                {isHi
                  ? 'ऊपर दाईं ओर "Add" पर टैप करें — Academiq आपके iPhone Home Screen पर फुल-स्क्रीन ऐप की तरह जुड़ जाएगा!'
                  : 'Tap "Add" in the top-right corner — Academiq launches cleanly from your iPhone Home Screen like a native app!'}
              </span>
            </div>
          </div>

          {!compact && (
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500 flex items-start gap-2">
              <Info className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
              <span>
                {isHi
                  ? 'Apple iPhone सुरक्षा नियमों के कारण iOS पर सीधा Install पॉपअप नहीं आता — Safari Share -> Add to Home Screen ही आधिकारिक Apple तरीका है।'
                  : 'Apple iOS does not allow automatic browser popups — Safari Share -> Add to Home Screen is Apple’s official installation method.'}
              </span>
            </div>
          )}
        </div>
      )}

      {/* DESKTOP / LAPTOP PROCESS SECTION */}
      {activePlatform === 'desktop' && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs">
            <Laptop className="w-4 h-4 text-slate-700 shrink-0" />
            <span className="font-bold text-slate-900">
              {isHi ? 'लैपटॉप / डेस्कटॉप (Chrome / Edge) इंस्टॉल प्रक्रिया' : 'Desktop & Laptop (Chrome / Edge) Install Process'}
            </span>
          </div>

          {hasNativePrompt && (
            <button
              type="button"
              onClick={onTriggerNativeInstall}
              disabled={isInstalling}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>
                {isInstalling
                  ? isHi
                    ? 'इंस्टॉल शुरू हो रहा है...'
                    : 'Opening Install Prompt...'
                  : isHi
                  ? '1-क्लिक में कंप्यूटर पर इंस्टॉल करें'
                  : '1-Click Install on Desktop'}
              </span>
            </button>
          )}

          <div className="space-y-2 text-xs text-slate-700">
            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-800 font-bold flex items-center justify-center shrink-0">
                1
              </span>
              <span className="leading-relaxed">
                {isHi
                  ? 'Chrome या Edge में ऊपर Address Bar के दाईं ओर Install आइकन या 3-Dots (⋮) पर क्लिक करें।'
                  : 'In Chrome or Edge, click the Install icon in the right side of the address bar or open the 3-Dots (⋮) menu.'}
              </span>
            </div>
            <div className="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="w-5 h-5 rounded-full bg-indigo-100 text-indigo-800 font-bold flex items-center justify-center shrink-0">
                2
              </span>
              <span className="leading-relaxed">
                {isHi
                  ? '"Install Academiq" चुनें — डेस्कटॉप शॉर्टकट और अलग ऐप विंडो तैयार हो जाएगी।'
                  : 'Select "Install Academiq" to add a standalone desktop app window and shortcut.'}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  className = '',
}) => {
  const {
    isInstalled,
    isInstalling,
    hasNativePrompt,
    devicePlatform,
    iosBrowser,
    androidBrowser,
    installGuideOpen,
    selectedGuidePlatform,
    setSelectedGuidePlatform,
    openInstallGuide,
    closeInstallGuide,
    promptInstall,
    triggerNativeInstall,
  } = usePWAInstall();
  const { language, t } = usePreferences();
  const [cardPlatform, setCardPlatform] = useState<PWADevicePlatform>(devicePlatform);

  const label = isInstalled ? t('nav.installed') : t('nav.installApp');
  const detectedLabel =
    devicePlatform === 'iphone'
      ? language === 'hi'
        ? 'पहचाना गया डिवाइस: iPhone / iPad'
        : 'Detected: iPhone / iPad (iOS)'
      : devicePlatform === 'android'
      ? language === 'hi'
        ? 'पहचाना गया डिवाइस: Android फ़ोन'
        : 'Detected: Android Device'
      : language === 'hi'
      ? 'पहचाना गया डिवाइस: लैपटॉप / PC'
      : 'Detected: Desktop / Laptop';

  const buttonNode = (() => {
    if (variant === 'card') {
      return (
        <div
          className={`rounded-2xl border p-4 space-y-4 ${
            isInstalled
              ? 'bg-emerald-50/80 border-emerald-200'
              : 'bg-indigo-50/50 border-indigo-200/80'
          } ${className}`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isInstalled ? 'bg-emerald-600 text-white' : 'bg-indigo-700 text-white'
                }`}
              >
                {isInstalled ? <CheckCircle2 className="w-5 h-5" /> : <Download className="w-5 h-5" />}
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-xs sm:text-sm font-bold text-slate-900">{label}</p>
                  <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 text-[10px] font-bold text-indigo-700">
                    {detectedLabel}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  {isInstalled
                    ? language === 'hi'
                      ? 'यह डिवाइस स्टैंडअलोन ऐप मोड में चल रहा है'
                      : 'Running in installed standalone app mode'
                    : language === 'hi'
                    ? 'नीचे Android और iPhone के लिए अलग-अलग आसान इंस्टॉल स्टेप्स चुनें'
                    : 'Choose Android or iPhone below to follow the exact install process for your device'}
                </p>
              </div>
            </div>

            {!isInstalled && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void promptInstall()}
                  disabled={isInstalling}
                  className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isInstalling
                    ? '...'
                    : devicePlatform === 'iphone'
                    ? language === 'hi'
                      ? 'iPhone गाइड खोलें'
                      : 'iPhone Install Steps'
                    : hasNativePrompt
                    ? language === 'hi'
                      ? '1-क्लिक इंस्टॉल'
                      : '1-Click Install'
                    : language === 'hi'
                    ? 'गाइड खोलें'
                    : 'Full Guide'}
                </button>
              </div>
            )}
          </div>

          {!isInstalled && (
            <DeviceInstallGuideContent
              activePlatform={cardPlatform}
              onSelectPlatform={setCardPlatform}
              detectedPlatform={devicePlatform}
              iosBrowser={iosBrowser}
              androidBrowser={androidBrowser}
              hasNativePrompt={hasNativePrompt}
              isInstalling={isInstalling}
              onTriggerNativeInstall={() => void triggerNativeInstall()}
              language={language}
              compact
            />
          )}
        </div>
      );
    }

    if (variant === 'dark') {
      if (isInstalled) return null;
      return (
        <button
          type="button"
          onClick={() => void promptInstall()}
          disabled={isInstalling}
          title={`${label} (iPhone & Android)`}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/35 text-emerald-100 text-xs font-semibold transition-colors cursor-pointer ${className}`}
        >
          <Download className="w-3.5 h-3.5 text-emerald-300" />
          <span>{label}</span>
        </button>
      );
    }

    if (variant === 'pill') {
      if (isInstalled) {
        return (
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold ${className}`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{label}</span>
          </span>
        );
      }
      return (
        <button
          type="button"
          onClick={() => void promptInstall()}
          disabled={isInstalling}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer ${className}`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>{label}</span>
        </button>
      );
    }

    // compact header button
    if (isInstalled) return null;
    return (
      <button
        type="button"
        onClick={() => void promptInstall()}
        disabled={isInstalling}
        title={`${label} (${devicePlatform === 'iphone' ? 'iPhone' : devicePlatform === 'android' ? 'Android' : 'iPhone & Android'})`}
        aria-label={label}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-indigo-50/90 hover:bg-indigo-100 text-indigo-800 border border-indigo-200/80 text-xs font-semibold transition-colors cursor-pointer ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden xl:inline">{label}</span>
      </button>
    );
  })();

  return (
    <>
      {buttonNode}

      {installGuideOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg glass-modal rounded-3xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="bg-gradient-to-r from-indigo-800 to-indigo-950 px-5 py-4 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                  <Smartphone className="w-5 h-5 text-emerald-300" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">{t('nav.installApp')}</h3>
                  <p className="text-[11px] text-indigo-200">{detectedLabel}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeInstallGuide}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
              <DeviceInstallGuideContent
                activePlatform={selectedGuidePlatform}
                onSelectPlatform={setSelectedGuidePlatform}
                detectedPlatform={devicePlatform}
                iosBrowser={iosBrowser}
                androidBrowser={androidBrowser}
                hasNativePrompt={hasNativePrompt}
                isInstalling={isInstalling}
                onTriggerNativeInstall={() => void triggerNativeInstall()}
                language={language}
              />

              <div className="flex items-center justify-between gap-2 pt-1">
                {devicePlatform === 'desktop' && !hasNativePrompt && (
                  <button
                    type="button"
                    onClick={() => openInstallGuide('android')}
                    className="text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                  >
                    {language === 'hi' ? 'मोबाइल स्टेप्स देखें ↑' : 'Switch between Android & iPhone tabs above'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeInstallGuide}
                  className="ml-auto px-5 py-2.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold cursor-pointer"
                >
                  {language === 'hi' ? 'समझ गया' : 'Got it'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
