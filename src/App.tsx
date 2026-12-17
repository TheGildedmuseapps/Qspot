import React, { useEffect, useState } from 'react';
import { CustomerStorefront } from './components/CustomerStorefront';
import { EmployeePortal } from './components/EmployeePortal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OwnerDashboard } from './components/OwnerDashboard';
import { OwnerOnboarding } from './components/OwnerOnboarding';
import { PublicHome } from './components/PublicHome';
import { TopNav } from './components/TopNav';
import { AuthProvider } from './context/AuthContext';
import { useOnlineStatus } from './hooks/useOnlineStatus';

const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
      <span className="h-2 w-2 rounded-full bg-white" />
      Offline Mode — Viewing cached storefront data
    </div>
  );
};

function parseSpotId(pathname: string): string {
  const match = pathname.match(/^\/spot\/([^/]+)/);
  return match ? decodeURIComponent(match[1]) : 'hearth-and-pour';
}

export default function App() {
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname || '/');

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = (nextPath: string) => {
    const currentFull = `${window.location.pathname}${window.location.search}`;
    if (nextPath !== currentFull) {
      window.history.pushState({}, '', nextPath);
    }
    const cleanPathname = nextPath.split('?')[0] || '/';
    setCurrentPath(cleanPathname);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeSpotId = parseSpotId(currentPath);

  return (
    <ErrorBoundary>
      <AuthProvider>
        <div className="min-h-screen bg-stone-50 text-slate-900 flex flex-col">
          <TopNav
            currentPath={currentPath}
            activeSpotId={activeSpotId}
            onNavigate={navigate}
          />

          <div className="flex-1">
            {currentPath.startsWith('/claim') ? (
              <OwnerOnboarding onNavigate={navigate} />
            ) : currentPath.startsWith('/dashboard') ? (
              <OwnerDashboard onNavigate={navigate} />
            ) : currentPath.startsWith('/participate') ? (
              <EmployeePortal onNavigate={navigate} />
            ) : currentPath.startsWith('/spot/') ? (
              <CustomerStorefront
                businessId={activeSpotId}
                onClaimClick={() => navigate('/claim')}
                onNavigate={navigate}
              />
            ) : (
              <PublicHome onNavigate={navigate} />
            )}
          </div>

          <OfflineIndicator />
        </div>
      </AuthProvider>
    </ErrorBoundary>
  );
}
