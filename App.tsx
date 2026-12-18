import React, { Component, ErrorInfo, ReactNode, useCallback, useEffect, useState } from 'react';
import {
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import '@/i18n';
import { loadSavedLanguagePreference } from '@/i18n';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { PurchaseProvider } from '@/context/PurchaseContext';
import { PlayerProvider, usePlayer } from '@/context/PlayerContext';
import { LibraryScreen } from '@/screens/LibraryScreen';
import { EditorScreen } from '@/screens/EditorScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';
import { MetadataScreen } from '@/screens/MetadataScreen';
import { MiniPlayerBar } from '@/components/player/MiniPlayerBar';
import { FullPlayerModal } from '@/components/player/FullPlayerModal';
import { PaywallModal } from '@/components/billing/PaywallModal';
import { runDatabaseMigrations } from '@/database/schema';
import { consumePendingSharedFiles } from 'native-media-engine';
import { importSingleLocalFile } from '@/services/mediaScanner';
import { upsertMediaItem } from '@/database/mediaRepository';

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

const Tab = createBottomTabNavigator();

const MainTabsShell: React.FC = () => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const { playItem } = usePlayer();
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [paywallVisible, setPaywallVisible] = useState(false);
  const [activeTab, setActiveTab] = useState<'Library' | 'Editor' | 'Settings'>('Library');

  const bumpLibrary = useCallback(() => {
    setLibraryVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const checkShared = async () => {
      try {
        const shared = await consumePendingSharedFiles();
        if (!active || shared.length === 0) return;
        let lastImported = null;
        for (const f of shared) {
          const item = await importSingleLocalFile(f.uri, f.fileName);
          if (item) {
            await upsertMediaItem(item);
            lastImported = item;
          }
        }
        if (active && lastImported) {
          bumpLibrary();
          playItem(lastImported);
        }
      } catch {
        // Ignore share-intent error on cold start
      }
    };
    checkShared();
    return () => {
      active = false;
    };
  }, [bumpLibrary, playItem]);
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <StatusBar
        barStyle={theme.isDark ? 'light-content' : 'dark-content'}
        backgroundColor={theme.colors.background}
      />

      <NavigationContainer>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarStyle: {
              backgroundColor: theme.colors.surface,
              borderTopColor: theme.colors.border,
            },
            tabBarActiveTintColor: theme.colors.primary,
            tabBarInactiveTintColor: theme.colors.textMuted,
            tabBarIcon: ({ color, size }) => {
              const iconName =
                route.name === 'Library'
                  ? 'musical-notes-outline'
                  : route.name === 'Editor'
                  ? 'cut-outline'
                  : 'settings-outline';
              return <Ionicons name={iconName} size={size} color={color} />;
            },
          })}
        >
          <Tab.Screen
            name="Library"
            options={{ title: t('tabs.library') }}
            listeners={{ tabPress: () => setActiveTab('Library') }}
          >
            {() => (
              <LibraryScreen
                refreshTrigger={libraryVersion}
                onRequestPaywall={() => setPaywallVisible(true)}
              />
            )}
          </Tab.Screen>

          <Tab.Screen
            name="Editor"
            options={{ title: t('tabs.editor') }}
            listeners={{ tabPress: () => setActiveTab('Editor') }}
          >
            {() => (
              <EditorScreen
                onLibraryChanged={bumpLibrary}
                onRequestPaywall={() => setPaywallVisible(true)}
              />
            )}
          </Tab.Screen>

          <Tab.Screen
            name="Settings"
            options={{ title: t('tabs.settings') }}
            listeners={{ tabPress: () => setActiveTab('Settings') }}
          >
            {() => (
              <SettingsScreen
                onRequestPaywall={() => setPaywallVisible(true)}
              />
            )}
          </Tab.Screen>
        </Tab.Navigator>
      </NavigationContainer>

      <MiniPlayerBar />

      <FullPlayerModal
        onNavigateToEditor={() => setActiveTab('Editor')}
        onNavigateToMetadata={() => {}}
      />

      <MetadataScreen
        onLibraryChanged={bumpLibrary}
        onRequestPaywall={() => setPaywallVisible(true)}
      />

      <PaywallModal
        visible={paywallVisible}
        onClose={() => setPaywallVisible(false)}
      />
    </View>
  );
};

export default function App() {
  const [bootError, setBootError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const boot = async () => {
      try {
        await loadSavedLanguagePreference();
        await runDatabaseMigrations();
      } catch (err) {
        if (active) {
          setBootError(err instanceof Error ? `${err.name}: ${err.message}` : String(err));
        }
      }
    };
    boot();
    return () => {
      active = false;
    };
  }, []);

  if (bootError) {
    return (
      <SafeAreaView style={errorStyles.container}>
        <ScrollView contentContainerStyle={errorStyles.scroll}>
          <Text style={errorStyles.title}>Initialisierungsfehler</Text>
          <Text style={errorStyles.message}>{bootError}</Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppErrorBoundary>
        <ThemeProvider>
          <PurchaseProvider>
            <PlayerProvider>
              <MainTabsShell />
            </PlayerProvider>
          </PurchaseProvider>
        </ThemeProvider>
      </AppErrorBoundary>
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
