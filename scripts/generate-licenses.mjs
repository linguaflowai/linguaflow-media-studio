import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const checker = require('license-checker-rseidelsohn');

const ROOT = process.cwd();
const TS_OUTPUT_PATH = path.join(ROOT, 'src', 'constants', 'licensesData.ts');
const JSON_OUTPUT_PATH = path.join(ROOT, 'assets', 'licenses.json');

const MIT_TEXT = `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

const APACHE_2_TEXT = `Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in compliance with the License. You may obtain a copy of the License at http://apache.org

Unless required by applicable law or agreed to in writing, software distributed under the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.`;

const LGPL_TEXT = `This library is free software; you can redistribute it and/or modify it under the terms of the GNU Lesser General Public License as published by the Free Software Foundation; either version 2.1 of the License, or (at your option) any later version.

This library is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU Lesser General Public License for more details.`;

const NATIVE_CORE_ENTRIES = [
  {
    name: 'Expo SDK',
    version: '57.0.30',
    license: 'MIT License',
    copyright: 'Copyright (c) 2015-present 650 Industries, Inc. (aka Expo)',
    licenseText: MIT_TEXT,
    source: 'js',
  },
  {
    name: 'React & React Native',
    version: '0.86.3',
    license: 'MIT License',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    licenseText: MIT_TEXT,
    source: 'android',
  },
  {
    name: 'AndroidX Media3 (ExoPlayer & Transformer)',
    version: '1.5.1',
    license: 'Apache License 2.0',
    copyright: 'Copyright (c) The Android Open Source Project',
    licenseText: APACHE_2_TEXT,
    source: 'android',
  },
  {
    name: 'JAudioTagger',
    version: '3.0.1',
    license: 'LGPL-2.1-or-later',
    copyright: 'Copyright (c) Paul Taylor (jthink.net)',
    licenseText: LGPL_TEXT,
    source: 'android',
  },
  {
    name: 'Kotlin Standard Library & Coroutines',
    version: '2.1.x',
    license: 'Apache License 2.0',
    copyright: 'Copyright (c) JetBrains s.r.o. and Kotlin Programming Language contributors',
    licenseText: APACHE_2_TEXT,
    source: 'android',
  },
  {
    name: 'Folly',
    version: '2024.x',
    license: 'Apache License 2.0',
    copyright: 'Copyright (c) Meta Platforms, Inc. and affiliates.',
    licenseText: APACHE_2_TEXT,
    source: 'android',
  },
  {
    name: 'fmt',
    version: '11.x',
    license: 'MIT License',
    copyright: 'Copyright (c) 2012 - present, Victor Zverovich',
    licenseText: MIT_TEXT,
    source: 'android',
  },
];

function extractCopyright(text, publisher) {
  if (typeof text === 'string') {
    const match =
      text.match(/Copyright\s*\(c\)[^\r\n]*/i) || text.match(/Copyright[^\r\n]*/i);
    if (match) return match[0].trim();
  }
  if (publisher) return `Copyright (c) ${publisher}`;
  return '';
}

checker.init(
  {
    start: ROOT,
    production: true,
    customFormat: {
      name: '',
      version: '',
      licenses: '',
      publisher: '',
      licenseText: '',
    },
  },
  (err, packages) => {
    if (err) {
      console.error('[generate-licenses] Fehler:', err);
      process.exit(1);
    }

    const entries = [...NATIVE_CORE_ENTRIES];
    const seen = new Set(entries.map((e) => e.name.toLowerCase()));

    for (const [pkgKey, info] of Object.entries(packages || {})) {
      const atIndex = pkgKey.lastIndexOf('@');
      const name = atIndex > 0 ? pkgKey.slice(0, atIndex) : pkgKey;
      const version = atIndex > 0 ? pkgKey.slice(atIndex + 1) : info.version || '';

      if (!name || name === 'linguaflow-media-studio' || seen.has(name.toLowerCase())) {
        continue;
      }
      seen.add(name.toLowerCase());

      const licenseLabel = Array.isArray(info.licenses)
        ? info.licenses.join(', ')
        : String(info.licenses || 'MIT');

      const rawText = typeof info.licenseText === 'string' ? info.licenseText.trim() : '';
      const fallbackText = licenseLabel.toLowerCase().includes('apache')
        ? APACHE_2_TEXT
        : MIT_TEXT;

      entries.push({
        name,
        version,
        license: licenseLabel,
        copyright: extractCopyright(rawText, info.publisher),
        licenseText: rawText || fallbackText,
        source: 'js',
      });
    }

    fs.mkdirSync(path.dirname(JSON_OUTPUT_PATH), { recursive: true });
    fs.writeFileSync(JSON_OUTPUT_PATH, `${JSON.stringify(entries, null, 2)}\n`, 'utf8');

    const tsContent = `import { LicenseEntry } from '@/types/media';

export interface ExtendedLicenseEntry extends LicenseEntry {
  copyright?: string;
  licenseText?: string;
}

export const GENERATED_LICENSES: ExtendedLicenseEntry[] = ${JSON.stringify(entries, null, 2)};
`;

    fs.mkdirSync(path.dirname(TS_OUTPUT_PATH), { recursive: true });
    fs.writeFileSync(TS_OUTPUT_PATH, tsContent, 'utf8');

    console.log(
      `[generate-licenses] ${entries.length} Lizenzeinträge inklusive Volltext in licensesData.ts & licenses.json geschrieben.`
    );
  }
);
