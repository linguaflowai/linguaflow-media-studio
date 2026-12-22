const { withAppBuildGradle } = require('@expo/config-plugins');

const MARKER = '// LinguaFlow release signing';

/**
 * Signiert den Release-Build (APK und AAB) mit einem eigenen Schlüssel.
 * Wird nur aktiv, wenn LF_KEYSTORE_PATH gesetzt ist (CI). Lokal und ohne
 * Variablen bleibt die Standard-Konfiguration von Expo unverändert.
 *
 * Erwartete Umgebungsvariablen:
 *   LF_KEYSTORE_PATH, LF_KEYSTORE_PASSWORD, LF_KEY_ALIAS, LF_KEY_PASSWORD
 */
function withReleaseSigning(config) {
  return withAppBuildGradle(config, (modConfig) => {
    if (!process.env.LF_KEYSTORE_PATH) {
      return modConfig;
    }

    if (modConfig.modResults.language !== 'groovy') {
      throw new Error(
        'withReleaseSigning: Es wird eine Groovy-build.gradle erwartet (kts wird nicht unterstützt).'
      );
    }

    const contents = modConfig.modResults.contents;
    if (contents.includes(MARKER)) {
      return modConfig;
    }

    const block = `
${MARKER}
android {
    signingConfigs {
        release {
            storeFile file(System.getenv('LF_KEYSTORE_PATH'))
            storePassword System.getenv('LF_KEYSTORE_PASSWORD')
            keyAlias System.getenv('LF_KEY_ALIAS')
            keyPassword System.getenv('LF_KEY_PASSWORD')
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
        }
    }
}
`;
    modConfig.modResults.contents = contents + block;
    return modConfig;
  });
}

module.exports = withReleaseSigning;
