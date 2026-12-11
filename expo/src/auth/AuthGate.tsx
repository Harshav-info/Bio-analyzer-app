import type { ReactNode } from 'react';
import { useAuth } from './AuthProvider';
import { AuthLoadingScreen, AuthScreen } from './AuthScreen';

/** Shows the loading screen, the login screen, or the protected app depending on auth state. */
export function AuthGate({ children }: { children: ReactNode }) {
  const { initializing, session } = useAuth();
  if (initializing) return <AuthLoadingScreen />;
  if (!session) return <AuthScreen />;
  return <>{children}</>;
}
