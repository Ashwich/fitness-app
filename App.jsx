import 'react-native-gesture-handler';
import { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './src/context/AuthContext';
import { AppNavigator } from './src/navigation/AppNavigator';
import { IntroSplash } from './src/components/IntroSplash';
import ErrorBoundary from './src/components/ErrorBoundary';
import { installCrashHandler, showLastCrash } from './src/services/crashLog';

installCrashHandler();

const queryClient = new QueryClient();

export default function App() {
  useEffect(() => {
    // After the intro, so the alert isn't hidden behind it.
    const t = setTimeout(() => showLastCrash(), 3500);
    return () => clearTimeout(t);
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ErrorBoundary>
          <QueryClientProvider client={queryClient}>
            <AuthProvider>
              <StatusBar style="dark" />
              <AppNavigator />
            </AuthProvider>
          </QueryClientProvider>
        </ErrorBoundary>
        <IntroSplash />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
