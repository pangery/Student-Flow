const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const ts = require('typescript');

function loadTs(fileName, mocks = {}) {
  const source = fs.readFileSync(path.join(__dirname, '../src/services', fileName), 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', output)((name) => {
    if (Object.hasOwn(mocks, name)) return mocks[name];
    if (name === './schoolDisplay') return loadTs('schoolDisplay.ts');
    throw new Error(`Unexpected dependency ${name}`);
  }, mod, mod.exports);
  return mod.exports;
}

test('generateScheduleIcs outputs valid RFC 5545 calendar with subjects, exams, and alarms', () => {
  const { generateScheduleIcs } = loadTs('icsExport.ts', {
    'react-native': { Alert: { alert() {} }, Platform: { OS: 'web' }, Share: { share: async () => ({}) } },
  });

  const ics = generateScheduleIcs(
    [
      {
        id: 'sub-1',
        name: 'Backendové systémy - přednáška',
        weekday: 2,
        date: '2026-12-21T09:00:00Z',
        startMinutes: 540,
        endMinutes: 630,
        location: 'KCD4 1.01',
        teacher: 'Ing. Jan Novák',
        code: 'UU.BSD',
      },
    ],
    [
      {
        id: 'ex-1',
        title: 'Závěrečná zkouška',
        subjectName: 'Backendové systémy',
        date: '2027-01-12T09:00:00Z',
        location: 'P301',
      },
    ],
    new Date('2026-12-19T10:00:00Z')
  );

  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /END:VCALENDAR\r\n$/);
  assert.match(ics, /SUMMARY:Backendové systémy/);
  assert.match(ics, /LOCATION:KCD4 1\.01/);
  assert.match(ics, /TRIGGER:-PT15M/);
  assert.match(ics, /SUMMARY:Zkouška: Backendové systémy – Závěrečná zkouška/);
  assert.match(ics, /TRIGGER:-P1D/);
});

test('preferences service persists notification settings, subject notes, and clears cache safely', async () => {
  const store = new Map();
  const asyncStorageMock = {
    getItem: async (k) => store.get(k) ?? null,
    setItem: async (k, v) => store.set(k, String(v)),
    removeItem: async (k) => store.delete(k),
    getAllKeys: async () => Array.from(store.keys()),
    multiGet: async (keys) => keys.map((k) => [k, store.get(k) ?? null]),
    multiRemove: async (keys) => keys.forEach((k) => store.delete(k)),
  };

  const prefsMod = loadTs('preferences.ts', {
    '@react-native-async-storage/async-storage': asyncStorageMock,
  });

  const defaults = await prefsMod.loadPreferences();
  assert.equal(defaults.notifyBeforeClass, true);

  await prefsMod.savePreferences({ ...defaults, morningDigestEnabled: false });
  const updated = await prefsMod.loadPreferences();
  assert.equal(updated.morningDigestEnabled, false);

  await prefsMod.saveSubjectNote('Backendové systémy', 'Naučit se REST + OIDC');
  assert.equal(await prefsMod.loadSubjectNote('backendové systémy'), 'Naučit se REST + OIDC');

  store.set('studentflow.textbooks.cache.1', 'dummy-book-data');
  const summary = await prefsMod.getOfflineCacheSummary();
  assert.ok(summary.keyCount >= 2);
  const removed = await prefsMod.clearTextbookAndBookingCache();
  assert.equal(removed, 1);
  // Personal subject note must remain intact after clearing cache
  assert.equal(await prefsMod.loadSubjectNote('backendové systémy'), 'Naučit se REST + OIDC');
});
