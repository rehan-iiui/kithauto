import { AuthProvider, useAuth } from './contexts/AuthContext';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MessengerShell } from './components/MessengerShell';
import { NameOnboardingModal } from './components/NameOnboardingModal';
import { OfflineIndicator } from './components/OfflineIndicator';

function AppRouter() {
  const { authReady, user, profileLoading, needsOnboarding } = useAuth();

  if (!authReady || (user && profileLoading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7F5] dark:bg-[#0B1210]">
        <div className="flex flex-col items-center gap-3">
          <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="Kith" className="h-11 w-11 rounded-xl" />
          <p className="text-xs font-medium text-[#546560] dark:text-[#9EB0AA]">
            Preparing your encrypted session…
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen />;
  }

  if (needsOnboarding) {
    return <NameOnboardingModal />;
  }

  return <MessengerShell />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppRouter />
        <OfflineIndicator />
      </AuthProvider>
    </ErrorBoundary>
  );
}
