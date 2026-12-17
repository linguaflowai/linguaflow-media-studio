import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { PlayerProvider } from '@/context/PlayerContext';
import { PurchaseProvider } from '@/context/PurchaseContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { loadSavedLanguagePreference } from '@/i18n';
import { RootNavigator } from '@/navigation/RootNavigator';

const AppShell: React.FC = () => {
  const { theme } = useTheme();

  useEffect(() => {
    loadSavedLanguagePreference().catch(() => {});
  }, []);

  return (
    <>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <RootNavigator />
    </>
  );
};

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <ThemeProvider>
          <PurchaseProvider>
            <PlayerProvider>
              <AppShell />
            </PlayerProvider>
          </PurchaseProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
