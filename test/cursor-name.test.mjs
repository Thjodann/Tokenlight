import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { providerGroups } from '../src/provider-groups.mjs';
const require = createRequire(import.meta.url);
const { cursorName, renameCard, normalizeCursorRename } = require('../src/cursor-name.cjs');
const { DashboardWindows } = require('../src/dashboard-windows.cjs');

const card = { id: 'cursor', title: 'Cursor', organization: 'Cursor', sourceLabel: 'Cursor desktop account · dashboard data',
  error: 'Your Cursor session has expired. Sign in again in Cursor, then reconnect.', allowanceNote: 'Cursor did not report the other pool.',
  windows: [{ label: 'Grok / Composer', pool: 'cursor' }], dashboard: 'https://cursor.com/dashboard/usage' };

test('Grok Build is the default name and the toggle restores Cursor', () => {
  assert.equal(normalizeCursorRename(undefined), true);
  assert.equal(cursorName({}), 'Grok Build');
  assert.equal(cursorName({ cursorAsGrokBuild: false }), 'Cursor');
});

test('renaming changes display text only, never ids, pools or URLs', () => {
  const named = renameCard(card, 'Grok Build');
  assert.equal(named.id, 'cursor');
  assert.equal(named.title, 'Grok Build');
  assert.equal(named.sourceLabel, 'Grok Build desktop account · dashboard data');
  assert.equal(named.error, 'Your Grok Build session has expired. Sign in again in Grok Build, then reconnect.');
  assert.equal(named.allowanceNote, 'Grok Build did not report the other pool.');
  assert.equal(named.windows[0].pool, 'cursor');
  assert.equal(named.dashboard, card.dashboard);
  assert.equal(renameCard(card, 'Cursor'), card);
  assert.equal(renameCard({ id: 'codex', title: 'Cursor-like' }, 'Grok Build').title, 'Cursor-like');
});

test('provider groups and dashboard choices follow the chosen name', () => {
  assert.equal(providerGroups([renameCard(card, 'Grok Build')])[0].title, 'Grok Build');
  assert.equal(providerGroups([card])[0].title, 'Cursor');
  const windows = new DashboardWindows();
  const fake = { webContents: {}, once() {}, isDestroyed: () => false };
  const entry = windows.add(fake, { kiosk: true, id: 'a', provider: 'cursor' });
  const base = { cards: [], settings: { secretsPath: '', savedKeys: [] }, appearance: {} };
  assert.equal(windows.snapshot(entry, { ...base, cursorName: 'Grok Build' }).presentation.providers.cursor, 'Grok Build');
  assert.equal(windows.snapshot(entry, { ...base, cursorName: 'Cursor' }).presentation.providers.cursor, 'Cursor');
});
