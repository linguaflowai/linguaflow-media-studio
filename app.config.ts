import { ExpoConfig, ConfigContext } from 'expo/config';

const PRIVACY_URL_DE = ['https://', 'linguaflow.app', '/datenschutz'].join('');
const PRIVACY_URL_EN = ['https://', 'linguaflow.app', '/privacy'].join('');
const IMPRINT_URL_DE = ['https://', 'linguaflow.app', '/impressum'].join('');
const IMPRINT_URL_EN = ['https://', 'linguaflow.app', '/imprint'].join('');

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'LinguaFlow Media Studio',
  slug: 'linguaflow-media-studio',
  version: '1.0.0',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  newArchEnabled: true,
  scheme: 'linguaflowmediastudio',
  splash: {
    image: './assets/splash-icon.png',
    resizeMode: 'contain',
    backgroundColor: '#0B0F17',
  },
  assetBundlePatterns: ['**/*'],
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.linguaflow.mediastudio',
  },
  android: {
    package: 'com.linguaflow.mediastudio',
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-foreground.png',
      backgroundColor: '#0B0F17',
    },
    permissions: [
      'android.permission.READ_MEDIA_AUDIO',
      'android.permission.READ_MEDIA_VIDEO',
      'android.permission.READ_MEDIA_IMAGES',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
      'android.permission.WAKE_LOCK',
      'android.permission.POST_NOTIFICATIONS',
      'com.android.vending.BILLING',
    ],
    intentFilters: [
      {
        action: 'android.intent.action.SEND',
        category: ['android.intent.category.DEFAULT'],
        data: [{ mimeType: 'audio/*' }, { mimeType: 'video/*' }],
      },
      {
        action: 'android.intent.action.SEND_MULTIPLE',
        category: ['android.intent.category.DEFAULT'],
        data: [{ mimeType: 'audio/*' }, { mimeType: 'video/*' }],
      },
      {
        action: 'android.intent.action.VIEW',
        category: [
          'android.intent.category.DEFAULT',
          'android.intent.category.BROWSABLE',
        ],
        data: [
          { scheme: 'file', mimeType: 'audio/*' },
          { scheme: 'content', mimeType: 'audio/*' },
          { scheme: 'file', mimeType: 'video/*' },
          { scheme: 'content', mimeType: 'video/*' },
        ],
      },
    ],
  },
  web: {
    favicon: './assets/icon.png',
  },
  plugins: [
    'expo-sqlite',
    'expo-localization',
    'expo-document-picker',
    ['expo-audio', { microphonePermission: false }],
    [
      'expo-video',
      {
        supportsBackgroundPlayback: true,
        supportsPictureInPicture: true,
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission:
          'Allow LinguaFlow Media Studio to access your photos to select cover artwork.',
        cameraPermission:
          'Allow LinguaFlow Media Studio to use the camera to capture cover artwork.',
      },
    ],
    [
      'expo-media-library',
      {
        photosPermission:
          'Allow LinguaFlow Media Studio to access local audio and video files.',
        savePhotosPermission:
          'Allow LinguaFlow Media Studio to save exported audio and video files.',
        isAccessMediaLocationEnabled: true,
      },
    ],
    './plugins/withMediaSuiteAndroid',
  ],
  extra: {
    playStoreProductId: 'linguaflow_media_studio_pro',
    privacyUrlDe: PRIVACY_URL_DE,
    privacyUrlEn: PRIVACY_URL_EN,
    imprintUrlDe: IMPRINT_URL_DE,
    imprintUrlEn: IMPRINT_URL_EN,
    supportEmail: 'support@linguaflow.app',
  },
});
