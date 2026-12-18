import React, { Component, ErrorInfo, ReactNode, useEffect } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import '@/i18n';
import { PlayerProvider } from '@/context/PlayerContext';
import { PurchaseProvider } from '@/context/PurchaseContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { loadSavedLanguagePreference } from '@/i18n';
import { RootNavigator } from '@/navigation/RootNavigator';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  componentStack: string;
}

class AppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
    componentStack: '',
  };

  static getDerivedStateFromError(error: unknown): Partial<ErrorBoundaryState> {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
    };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    this.setState({
      errorMessage: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      componentStack: info.componentStack || '',
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={errorStyles.container}>
          <ScrollView contentContainerStyle={errorStyles.scroll}>
            <Text style={errorStyles.title}>Startfehler erkannt</Text>
            <Text style={errorStyles.message}>{this.state.errorMessage}</Text>
            {Boolean(this.state.componentStack) && (
              <Text style={errorStyles.stack}>{this.state.componentStack}</Text>
            )}
            <TouchableOpacity
              onPress={() =>
                this.setState({ hasError: false, errorMessage: '', componentStack: '' })
              }
              style={errorStyles.retryBtn}
            >
              <Text style={errorStyles.retryText}>Erneut versuchen</Text>
            </TouchableOpacity>
          </ScrollView>
        </SafeAreaView>
      );
    }
    return this.props.children;
  }
}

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
        <AppErrorBoundary>
          <ThemeProvider>
            <PurchaseProvider>
              <PlayerProvider>
                <AppShell />
              </PlayerProvider>
            </PurchaseProvider>
          </ThemeProvider>
        </AppErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const errorStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0B0F17',
  },
  scroll: {
    padding: 20,
    paddingTop: 48,
  },
  title: {
    color: '#F87171',
    fontSize: 20,
    fontWeight: '800',
    marginBottom: 12,
  },
  message: {
    color: '#F1F5F9',
    fontSize: 14,
    marginBottom: 14,
  },
  stack: {
    color: '#94A3B8',
    fontSize: 11,
    marginBottom: 20,
  },
  retryBtn: {
    backgroundColor: '#38BDF8',
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  retryText: {
    color: '#0B0F17',
    fontWeight: '700',
    fontSize: 14,
  },
});
