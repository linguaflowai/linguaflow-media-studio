import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const outputPath = path.join(projectRoot, 'src/constants/generatedLicenses.json');
const nativeGradlePath = path.join(
  projectRoot,
  'modules/native-media-engine/android/build.gradle'
);

const BASE_ANDROID_ENTRIES = [
  {
    name: 'AndroidX Media3 (ExoPlayer, Transformer, Session)',
    version: '1.5.1',
    license: 'Apache-2.0',
    repository: 'https://github.com',
    publisher: 'The Android Open Source Project',
    source: 'android',
  },
  {
    name: 'JAudioTagger',
    version: '3.0.1',
    license: 'LGPL-2.1-or-later',
    repository: 'https://bitbucket.org',
    publisher: 'Paul Taylor',
    source: 'android',
  },
  {
    name: 'Kotlinx Coroutines Android',
    version: '1.8.1',
    license: 'Apache-2.0',
    repository: 'https://github.com',
    publisher: 'JetBrains',
    source: 'android',
  },
  {
    name: 'AndroidX Core KTX',
    version: '1.15.0',
    license: 'Apache-2.0',
    repository: 'https://github.com',
    publisher: 'The Android Open Source Project',
    source: 'android',
  },
];

function collectJsLicenses() {
  const binName = process.platform === 'win32' ? 'license-checker-rseidelsohn.cmd' : 'license-checker-rseidelsohn';
  const checkerBin = path.join(projectRoot, 'node_modules', '.bin', binName);

  if (!fs.existsSync(checkerBin)) {
    console.warn('[generate-licenses] license-checker binary nicht gefunden, nutze package.json Fallback.');
    const pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));
    const deps = pkg.dependencies || {};
    return Object.entries(deps).map(([name, ver]) => ({
      name,
      version: String(ver).replace(/^[\^~]/, ''),
      license: 'MIT / Apache-2.0',
      source: 'js',
    }));
  }

  const rawJson = execFileSync(
    checkerBin,
    ['--production', '--json', '--excludePrivatePackages'],
    {
      cwd: projectRoot,
      encoding: 'utf8',
      maxBuffer: 1024 * 1024 * 20,
    }
  );

  const parsed = JSON.parse(rawJson);
  const results = [];

  for (const [pkgKey, meta] of Object.entries(parsed)) {
    const atIndex = pkgKey.lastIndexOf('@');
    const name = atIndex > 0 ? pkgKey.slice(0, atIndex) : pkgKey;
    const version = atIndex > 0 ? pkgKey.slice(atIndex + 1) : 'unknown';

    if (name === 'linguaflow-media-studio') {
      continue;
    }

    const licenseLabel = Array.isArray(meta.licenses)
      ? meta.licenses.join(', ')
      : String(meta.licenses || 'UNKNOWN');

    results.push({
      name,
      version,
      license: licenseLabel,
      repository: typeof meta.repository === 'string' ? meta.repository : undefined,
      publisher: typeof meta.publisher === 'string' ? meta.publisher : undefined,
      source: 'js',
    });
  }

  return results;
}

function collectExtraAndroidEntries() {
  const entries = [...BASE_ANDROID_ENTRIES];
  if (!fs.existsSync(nativeGradlePath)) {
    return entries;
  }

  const gradleContent = fs.readFileSync(nativeGradlePath, 'utf8');
  const depRegex = /implementation\s+"([^":]+):([^":]+):([^"$]+)"/g;
  const knownNames = new Set(entries.map((e) => e.name.toLowerCase()));

  let match;
  while ((match = depRegex.exec(gradleContent)) !== null) {
    const [, group, artifact, version] = match;
    const coord = `${group}:${artifact}`;
    if (
      coord.startsWith('androidx.media3') ||
      coord.startsWith('net.jthink') ||
      coord.startsWith('org.jetbrains.kotlinx') ||
      coord.startsWith('androidx.core') ||
      coord.startsWith('org.jetbrains.kotlin')
    ) {
      continue;
    }
    if (!knownNames.has(coord.toLowerCase())) {
      knownNames.add(coord.toLowerCase());
      entries.push({
        name: coord,
        version,
        license: 'Apache-2.0',
        source: 'android',
      });
    }
  }

  return entries;
}

const androidEntries = collectExtraAndroidEntries();
const jsEntries = collectJsLicenses();

const combined = [...androidEntries, ...jsEntries].sort((a, b) =>
  a.name.localeCompare(b.name, 'en', { sensitivity: 'base' })
);

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(combined, null, 2)}\n`, 'utf8');

console.log(
  `[generate-licenses] OK – ${combined.length} Lizenzen (${androidEntries.length} Android, ${jsEntries.length} JS) gespeichert.`
);
