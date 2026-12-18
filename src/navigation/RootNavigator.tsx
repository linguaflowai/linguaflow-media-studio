import React, { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  BottomTabBar,
  BottomTabBarProps,
  createBottomTabNavigator,
} from '@react-navigation/bottom-tabs';
import {
  createNavigationContainerRef,
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { FullPlayerModal } from '@/components/player/FullPlayerModal';
import { MediaEngineHost } from '@/components/player/MediaEngineHost';
import { useTheme } from '@/context/ThemeContext';
import { EditorScreen } from '@/screens/EditorScreen';
import { LibraryScreen } from '@/screens/LibraryScreen';
import { MetadataScreen } from '@/screens/MetadataScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';

export type RootTabParamList = {
  LibraryTab: undefined;
  EditorTab: undefined;
  SettingsTab: undefined;
};

const Tab = createBottomTabNavigator<RootTabParamList>();
const rootNavRef = createNavigationContainerRef<RootTabParamList>();

export const RootNavigator: React.FC = () => {
  const { t } = useTranslation();
  const { theme, scaledFont } = useTheme();
  const [libraryRefreshSignal, setLibraryRefreshSignal] = useState(0);

  const bumpLibraryRefresh = useCallback(() => {
    setLibraryRefreshSignal((prev) => prev + 1);
  }, []);

  const navigateToEditor = useCallback(() => {
    if (rootNavRef.isReady()) {
      rootNavRef.navigate('EditorTab');
    }
  }, []);

  const navigateToSettings = useCallback(() => {
    if (rootNavRef.isReady()) {
      rootNavRef.navigate('SettingsTab');
    }
  }, []);

  const navTheme = useMemo(
    () =>
      theme.isDark
        ? {
            ...DarkTheme,
            colors: {
              ...DarkTheme.colors,
              primary: theme.colors.primary,
              background: theme.colors.background,
              card: theme.colors.surface,
              text: theme.colors.text,
              border: theme.colors.border,
              notification: theme.colors.accent,
            },
          }
        : {
            ...DefaultTheme,
            colors: {
              ...DefaultTheme.colors,
              primary: theme.colors.primary,
              background: theme.colors.background,
              card: theme.colors.surface,
              text: theme.colors.text,
              border: theme.colors.border,
              notification: theme.colors.accent,
            },
          },
    [theme]
  );

  const renderTabBar = useCallback(
    (props: BottomTabBarProps) => (
      <View style={{ backgroundColor: theme.colors.background }}>
        <MediaEngineHost />
        <BottomTabBar {...props} />
      </View>
    ),
    [theme.colors.background]
  );

  return (
    <NavigationContainer theme={navTheme} ref={rootNavRef}>
      <Tab.Navigator
        tabBar={renderTabBar}
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: theme.colors.primary,
          tabBarInactiveTintColor: theme.colors.textMuted,
          tabBarLabelStyle: {
            fontSize: scaledFont(11),
            fontWeight: '600',
          },
          tabBarStyle: {
            backgroundColor: theme.colors.surface,
            borderTopColor: theme.colors.border,
          },
          tabBarIcon: ({ focused, color, size }) => {
            if (route.name === 'LibraryTab') {
              return (
                <Ionicons
                  name={focused ? 'musical-notes' : 'musical-notes-outline'}
                  size={size}
                  color={color}
                />
              );
            }
            if (route.name === 'EditorTab') {
              return (
                <Ionicons
                  name={focused ? 'cut' : 'cut-outline'}
                  size={size}
                  color={color}
                />
              );
            }
            return (
              <Ionicons
                name={focused ? 'settings' : 'settings-outline'}
                size={size}
                color={color}
              />
            );
          },
        })}
      >
        <Tab.Screen
          name="LibraryTab"
          options={{ tabBarLabel: t('tabs.library') }}
        >
          {() => (
            <LibraryScreen
              refreshSignal={libraryRefreshSignal}
              onNavigateToEditor={navigateToEditor}
            />
          )}
        </Tab.Screen>

        <Tab.Screen
          name="EditorTab"
          options={{ tabBarLabel: t('tabs.editor') }}
        >
          {() => (
            <EditorScreen
              onLibraryChanged={bumpLibraryRefresh}
              onRequestPaywall={navigateToSettings}
            />
          )}
        </Tab.Screen>

        <Tab.Screen
          name="SettingsTab"
          options={{ tabBarLabel: t('tabs.settings') }}
        >
          {() => <SettingsScreen />}
        </Tab.Screen>
      </Tab.Navigator>

      <FullPlayerModal
        onNavigateToEditor={navigateToEditor}
        onNavigateToMetadata={() => {}}
      />

      <MetadataScreen
        onLibraryChanged={bumpLibraryRefresh}
        onRequestPaywall={navigateToSettings}
      />
    </NavigationContainer>
  );
};
