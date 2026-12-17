import React, { useState } from 'react';
import { Building2, Download, QrCode, Store, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { DEMO_STORES } from '../lib/demoData';

interface TopNavProps {
  currentPath: string;
  activeSpotId: string;
  onNavigate: (path: string) => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  currentPath,
  activeSpotId,
  onNavigate,
}) => {
  const { user, userProfile } = useAuth();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const hasActiveSub = userProfile?.subscriptionStatus === 'active';
  const isOwnerArea = currentPath.startsWith('/claim') || currentPath.startsWith('/dashboard');
  const isHome = currentPath === '/';
  const isEmployeePortal = currentPath.startsWith('/participate');

  return (
    <>
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3 sm:gap-6">
          {/* Zone 1: Brand mark -> Public Community Home */}
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 rounded-lg"
          >
            <span className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center text-amber-400 shrink-0">
              <QrCode className="w-4 h-4" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              Qspot
            </span>
          </button>

          {/* Zone 2: Public Navigation & Demo Storefront Switcher */}
          <nav className="flex items-center gap-2 sm:gap-4 min-w-0">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className={`hidden md:inline-flex items-center min-h-[38px] px-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                isHome
                  ? 'text-slate-900 underline underline-offset-4 decoration-amber-500 decoration-2'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Discover
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/participate')}
              className={`hidden sm:inline-flex items-center gap-1.5 min-h-[38px] px-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                isEmployeePortal
                  ? 'text-emerald-800 underline underline-offset-4 decoration-emerald-600 decoration-2'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 text-emerald-700" />
              <span>For Employees</span>
            </button>

            <div className="relative flex items-center">
              <label htmlFor="demo-store-switcher" className="sr-only">
                Switch storefront preview
              </label>
              <Store className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 pointer-events-none" />
              <select
                id="demo-store-switcher"
                value={
                  currentPath.startsWith('/spot/') &&
                  DEMO_STORES.some((s) => s.business.id === activeSpotId)
                    ? activeSpotId
                    : 'browse'
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'browse') {
                    onNavigate('/');
                  } else {
                    onNavigate(`/spot/${val}`);
                  }
                }}
                className="min-h-[38px] max-w-[148px] sm:max-w-[210px] pl-8 pr-6 py-1.5 text-xs sm:text-sm font-medium text-slate-800 bg-stone-100 hover:bg-stone-200/70 border border-stone-200 rounded-lg truncate cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 transition-colors"
              >
                <option value="browse">All Public Spots</option>
                {DEMO_STORES.map((s) => (
                  <option key={s.business.id} value={s.business.id}>
                    {s.business.name}
                  </option>
                ))}
              </select>
            </div>
          </nav>

          {/* Zone 3: PWA Install + Business Owner Action */}
          <div className="flex items-center gap-2 shrink-0">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => install()}
                className="hidden lg:inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-stone-200 bg-white text-slate-700 hover:bg-stone-50 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-amber-600" />
                Install App
              </button>
            )}
            {!isInstalled && !isInstallable && isIOS && (
              <button
                type="button"
                onClick={() => setShowIOSGuide(true)}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white text-slate-700 hover:bg-stone-50 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-amber-600" />
                <span className="hidden sm:inline">Install</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate(hasActiveSub ? '/dashboard' : '/claim')}
              className={`min-h-[40px] px-3 sm:px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 ${
                isOwnerArea
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              <Building2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {hasActiveSub
                  ? 'Owner Dashboard'
                  : user
                  ? 'Owner Setup'
                  : 'For Business Owners'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white border border-stone-200 p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-display text-lg font-bold text-slate-900">
              Install Qspot on iPhone / iPad
            </h3>
            <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal list-inside">
              <li>
                Tap the <strong className="text-slate-900">Share</strong> button in the Safari toolbar.
              </li>
              <li>
                Scroll down and tap <strong className="text-slate-900">Add to Home Screen</strong>.
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
