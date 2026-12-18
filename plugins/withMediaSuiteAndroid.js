const { withAndroidManifest, withAppBuildGradle } = require('@expo/config-plugins');

const REQUIRED_PERMISSIONS = [
  'android.permission.READ_MEDIA_AUDIO',
  'android.permission.READ_MEDIA_VIDEO',
  'android.permission.READ_MEDIA_IMAGES',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK',
  'android.permission.WAKE_LOCK',
  'android.permission.POST_NOTIFICATIONS',
  'com.android.vending.BILLING',
];

function withMediaSuiteAndroid(config) {
  config = withAppBuildGradle(config, (modConfig) => {
    const contents = modConfig.modResults.contents;
    if (!contents.includes('missingDimensionStrategy')) {
      const line =
        modConfig.modResults.language === 'kts'
          ? '        missingDimensionStrategy("store", "play")'
          : "        missingDimensionStrategy 'store', 'play'";
      modConfig.modResults.contents = contents.replace(
        /defaultConfig\s*\{/,
        `defaultConfig {\n${line}`
      );
    }
    return modConfig;
  });

  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;

    if (!Array.isArray(manifest['uses-permission'])) {
      manifest['uses-permission'] = [];
    }

    const existingPerms = new Set(
      manifest['uses-permission']
        .map((entry) => entry?.$?.['android:name'])
        .filter(Boolean)
    );

    for (const perm of REQUIRED_PERMISSIONS) {
      if (!existingPerms.has(perm)) {
        manifest['uses-permission'].push({
          $: { 'android:name': perm },
        });
      }
    }

    const application = manifest.application?.[0];
    if (application) {
      application.$['android:requestLegacyExternalStorage'] = 'true';

      const activities = application.activity || [];
      const mainActivity = activities.find(
        (act) => act?.$?.['android:name'] === '.MainActivity'
      );

      if (mainActivity && mainActivity.$) {
        mainActivity.$['android:supportsPictureInPicture'] = 'true';
        mainActivity.$['android:launchMode'] = 'singleTask';

        const currentConfigChanges = mainActivity.$['android:configChanges'] || '';
        const requiredTokens = [
          'screenSize',
          'smallestScreenSize',
          'screenLayout',
          'orientation',
        ];
        const tokens = new Set(
          currentConfigChanges
            .split('|')
            .map((s) => s.trim())
            .filter(Boolean)
        );
        for (const token of requiredTokens) {
          tokens.add(token);
        }
        mainActivity.$['android:configChanges'] = Array.from(tokens).join('|');
      }
    }

    return modConfig;
  });
}

module.exports = withMediaSuiteAndroid;
