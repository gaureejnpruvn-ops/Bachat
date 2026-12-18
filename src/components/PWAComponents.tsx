import React, { useState } from 'react';
import { Download, Languages, Moon, Sun, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { usePreferences } from '../context/PreferencesContext';

export const LanguageThemeControls: React.FC = () => {
  const { lang, setLang, theme, toggleTheme, t } = usePreferences();

  return (
    <div className="flex items-center gap-2 shrink-0">
      <div
        role="group"
        aria-label={t('भाषा निवडा', 'Select language')}
        className="inline-flex items-center p-0.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 text-xs font-semibold"
      >
        <Languages className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 mx-1.5 shrink-0" />
        <button
          type="button"
          onClick={() => setLang('mr')}
          className={`px-2 py-1 rounded-md transition-colors whitespace-nowrap ${
            lang === 'mr'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          मराठी
        </button>
        <button
          type="button"
          onClick={() => setLang('en')}
          className={`px-2 py-1 rounded-md transition-colors whitespace-nowrap ${
            lang === 'en'
              ? 'bg-emerald-700 text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          EN
        </button>
      </div>

      <button
        type="button"
        onClick={toggleTheme}
        title={theme === 'dark' ? t('लाईट मोड सुरू करा', 'Switch to Light Mode') : t('डार्क मोड सुरू करा', 'Switch to Dark Mode')}
        aria-label={theme === 'dark' ? t('लाईट मोड सुरू करा', 'Switch to Light Mode') : t('डार्क मोड सुरू करा', 'Switch to Dark Mode')}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0"
      >
        {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-slate-600" />}
        <span className="hidden sm:inline">{theme === 'dark' ? t('लाईट', 'Light') : t('डार्क', 'Dark')}</span>
      </button>
    </div>
  );
};

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const { t } = usePreferences();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        onClick={install}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-medium hover:bg-emerald-600 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        {t('ॲप इन्स्टॉल करा', 'Install App')}
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          {t('iPhone वर इन्स्टॉल करा', 'Install on iPhone')}
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
            <div className="w-full max-w-sm rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-lg">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t('iPhone / iPad वर इन्स्टॉल करा', 'Install on iPhone / iPad')}
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {t('१. Safari च्या खालच्या पट्टीतील ', '1. Tap the ')}
                <strong>Share</strong>
                {t(' बटणावर टॅप करा.', ' button in Safari bottom bar.')}
                <br />
                {t('२. खाली स्क्रोल करून ', '2. Scroll down and select ')}
                <strong>Add to Home Screen</strong>
                {t(' निवडा.', '.')}
              </p>
              <button
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full py-2 rounded-lg bg-emerald-700 text-white text-sm font-medium hover:bg-emerald-600"
              >
                {t('बंद करा', 'Close')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { t } = usePreferences();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-md">
      <WifiOff className="w-3.5 h-3.5" />
      {t('ऑफलाइन मोड — जतन केलेला डेटा वापरला जात आहे.', 'Offline mode — using cached data.')}
    </div>
  );
};
