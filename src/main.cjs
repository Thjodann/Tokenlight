const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Tray, nativeImage, safeStorage, nativeTheme, powerMonitor, autoUpdater, session, Notification } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { MODES, normalizeColorMode, backgroundColor, applyColorMode } = require('./appearance.cjs');
const { LAYOUTS, MINIMUM, normalizeLayout, initialSize, LayoutController } = require('./layout.cjs');
const { cacheAllowed, reconcileCredentials } = require('./credential-cache.cjs');
const { DashboardWindows, VIEWS, DASHBOARD_COLOR_MODES, validProvider } = require('./dashboard-windows.cjs');
const dashboards = new DashboardWindows();
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const normalizeInterfaceColors = value => {
  if (value == null) return null;
  if (!value || typeof value !== 'object' || !HEX_COLOR.test(value.surface) || !HEX_COLOR.test(value.accent)) throw new Error('Choose two valid interface colors.');
  return { surface: value.surface.toLowerCase(), accent: value.accent.toLowerCase() };
};
const normalizeDashboardWindows = value => Array.isArray(value) ? value.slice(0, 12).flatMap(record => {
  if (!record || typeof record !== 'object' || !validProvider(record.provider)) return [];
  let interfaceColors = null;
  try { interfaceColors = normalizeInterfaceColors(record.interfaceColors); } catch {}
  return [{ id: typeof record.id === 'string' && record.id.length <= 100 ? record.id : randomUUID(), provider: record.provider,
    view: VIEWS.includes(record.view) ? record.view : 'overview', month: /^20\d\d-(0[1-9]|1[0-2])$/.test(record.month) ? record.month : null,
    followCurrent: record.followCurrent !== false, colorMode: DASHBOARD_COLOR_MODES.includes(record.colorMode) ? record.colorMode : 'inherit', interfaceColors, open: record.open !== false,
    width: Number.isFinite(record.width) ? Math.min(4000, Math.max(MINIMUM.width, Math.round(record.width))) : null,
    height: Number.isFinite(record.height) ? Math.min(3000, Math.max(MINIMUM.height, Math.round(record.height))) : null }];
}) : [];
const darkForMode = mode => mode === 'dark' ? true : mode === 'light' ? false : nativeTheme.shouldUseDarkColors;
const darkForEntry = entry => darkForMode(entry?.dashboard ? entry.colorMode : 'inherit');
const updateWindowBackgrounds = () => {
  for (const entry of dashboards.entries.values()) if (!entry.window.isDestroyed()) entry.window.setBackgroundColor(entry.interfaceColors?.surface || service?.settings?.interfaceColors?.surface || backgroundColor(darkForEntry(entry)));
};
const { createClaudeLogin } = require('./claude-login.cjs');
const { mainDashboardOpener, createStatusBar } = require('./status-bar.cjs');
const { Updates, updateMenuItems, RELEASES } = require('./updater.cjs');
const { cursorName, renameCard, normalizeCursorRename } = require('./cursor-name.cjs');
const { ALERT_CHOICES: USAGE_ALERT_CHOICES, normalizeThresholds: normalizeAlertThresholds } = require('./usage-alert-levels.cjs');

if (process.env.TOKENLIGHT_PROFILE && path.isAbsolute(process.env.TOKENLIGHT_PROFILE)) app.setPath('userData', process.env.TOKENLIGHT_PROFILE);
const single = app.requestSingleInstanceLock();
if (!single) app.quit();
let window, model, providers, service, layoutController, insights, demoData, statusBar, updates, quitting = false;
const ownChildren = new Set();
app.on('second-instance', () => { if (window && !window.isDestroyed()) { if (window.isMinimized()) window.restore(); window.show(); window.focus(); } else if (service) app.emit('activate'); });
app.on('before-quit', () => { quitting = true; for (const child of ownChildren) child.kill('SIGTERM'); });
const safeError = e => e instanceof providers.ProviderError ? e.message : 'Something interrupted this reading. Try again.';

class Service {
  constructor() { this.demo = process.argv.includes('--demo') || process.env.TOKENLIGHT_DEMO === '1'; this.demoAt = Date.now(); this.demoSeed = randomUUID(); this.modeEpoch = 0; this.month = model.currentMonth(); this.followCurrent = true; this.cache = {}; this.errors = {}; this.credentialScopes = {}; this.credentialEpochs = {}; this.busy = new Set(); this.inflight = new Map(); this.claudeReconnects = new Map(); this.fileError = null; this.vault = {}; this.devinFileLinks = { api: false, account: false }; this.writeQueue = Promise.resolve(); }
  async init() {
    this.dir = app.getPath('userData'); await fs.mkdir(this.dir, { recursive: true });
    const candidate = path.join(os.homedir(), 'secrets.env');
    let defaultPath = null; try { await fs.access(candidate); defaultPath = candidate; } catch {}
    this.settings = { secretsPath: defaultPath, targets: {}, refreshMinutes: 5, automaticUpdates: true, keychainAllowed: {}, colorMode: 'auto', ...await this.read('settings.json', {}) };
    this.demo ||= this.settings.demoMode === true;
    this.settings.showRemainingAllowance = this.settings.showRemainingAllowance === true;
    this.settings.automaticUpdates = this.settings.automaticUpdates !== false;
    this.settings.colorMode = normalizeColorMode(this.settings.colorMode);
    try { this.settings.interfaceColors = normalizeInterfaceColors(this.settings.interfaceColors); } catch { this.settings.interfaceColors = null; }
    this.settings.dashboardWindows = normalizeDashboardWindows(this.settings.dashboardWindows);
    this.settings.layoutMode = normalizeLayout(this.settings.layoutMode);
    this.settings.reliefNotes = this.settings.reliefNotes !== false;
    if (!this.settings.reliefWalls || typeof this.settings.reliefWalls !== 'object' || Array.isArray(this.settings.reliefWalls)) this.settings.reliefWalls = {};
    this.settings.usageAlerts = this.settings.usageAlerts !== false;
    this.settings.cursorAsGrokBuild = normalizeCursorRename(this.settings.cursorAsGrokBuild);
    this.settings.usageAlertThresholds = normalizeAlertThresholds(this.settings.usageAlertThresholds);
    if (!this.settings.usageAlertMemory || typeof this.settings.usageAlertMemory !== 'object' || Array.isArray(this.settings.usageAlertMemory)) this.settings.usageAlertMemory = {};
    this.cache = await this.read('usage-cache.json', {});
    const encrypted = await this.read('credentials.json', null);
    if (encrypted) {
      try { const { result } = await safeStorage.decryptStringAsync(Buffer.from(encrypted.payload, 'base64')); this.vault = JSON.parse(result); }
      catch { this.vaultError = 'Saved keys are locked. Unlock your macOS Keychain or save the keys again.'; }
    }
  }
  async read(name, fallback) { try { return JSON.parse(await fs.readFile(path.join(this.dir, name), 'utf8')); } catch { return fallback; } }
  async persist(name, data) {
    this.writeQueue = this.writeQueue.catch(() => {}).then(async () => { const file = path.join(this.dir, name); await fs.writeFile(file + '.tmp', JSON.stringify(data), { mode: 0o600 }); await fs.rename(file + '.tmp', file); });
    return this.writeQueue;
  }
  snapshot(month = this.month) {
    const sample = this.demo ? demoData.createDemoData(month, this.demoAt, this.demoSeed) : null;
    const cards = sample ? sample.cards : model.SOURCES.map(source => {
      const key = `${month}:${source.id}`, cached = this.cache[key], error = this.errors[key];
      const showCache = cached && cacheAllowed(source.id, cached, this.credentialScopes) && !['setup', 'auth', 'file'].includes(error?.code);
      return { ...source, ...(showCache ? cached : {}), status: this.busy.has(key) ? 'refreshing' : error ? showCache ? 'stale' : 'setup' : showCache ? 'ready' : 'unconnected', error: error?.message || null, errorCode: error?.code, retryAt: error?.retryAt,
        monthlyTarget: this.settings.targets[source.id] || null };
    });
    const cursorTitle = cursorName(this.settings);
    const namedCards = cards.map(card => renameCard(card, cursorTitle));
    const devinLinks = this.demo ? { api: true, account: true } : { api: Boolean(this.vault.devin) || this.devinFileLinks.api === true, account: Boolean(this.vault.devinQuota) || this.devinFileLinks.account === true };
    return { updates: updates?.snapshot() || null, month, demo: this.demo, cards: namedCards, cursorName: cursorTitle, version: app.getVersion(), updatedAt: Date.now(), fileError: this.demo ? null : this.fileError, vaultError: this.demo ? null : this.vaultError, devinLinks,
      claudeSignIn: this.demo ? null : this.claudeSignIn || null, devinQuotaSignIn: this.demo ? null : this.devinQuotaSignIn || null, appearance: { dark: nativeTheme.shouldUseDarkColors },
      settings: sample ? demoData.demoSettings(this.settings, sample) : { secretsPath: this.settings.secretsPath, refreshMinutes: this.settings.refreshMinutes, showRemainingAllowance: this.settings.showRemainingAllowance, colorMode: this.settings.colorMode, interfaceColors: this.settings.interfaceColors || null, layoutMode: this.settings.layoutMode, accountProfiles: this.settings.accountProfiles || {}, targets: this.settings.targets, savedKeys: Object.keys(this.vault) } };
  }
  async setAccountProfile(id, value) {
    this.requireLive();
    if (!model.SOURCES.some(s => s.id === id)) throw new Error('Unknown source.');
    this.profileWrites = (this.profileWrites || Promise.resolve()).catch(() => {}).then(async () => {
      const previous = this.settings.accountProfiles;
      const next = insights.applyProfileChange(this.settings, id, value);
      // Keep the shared settings object so appearance and layout edits also survive.
      this.settings.accountProfiles = next;
      try { await this.persist('settings.json', this.settings); }
      catch (error) { if (previous === undefined) delete this.settings.accountProfiles; else this.settings.accountProfiles = previous; this.emit(); throw error; }
      this.emit(); return this.snapshot();
    });
    return this.profileWrites;
  }
  requireLive() { if (this.demo) throw new Error('Turn off Demo mode before changing a live connection or account setting.'); }
  randomizeDemo() { this.demoAt = Date.now(); this.demoSeed = randomUUID(); }
  async setDemoMode(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Choose whether Demo mode is on or off.');
    this.demoWrites = (this.demoWrites || Promise.resolve()).catch(() => {}).then(async () => {
      const previous = this.demo;
      if (enabled) { this.demo = true; this.randomizeDemo(); this.modeEpoch++; this.inflight.clear(); this.busy.clear(); this.emit(); }
      this.settings.demoMode = enabled;
      try { await this.persist('settings.json', this.settings); }
      catch (error) {
        if (!enabled) this.settings.demoMode = previous;
        this.emit();
        throw new Error(enabled ? 'Demo mode is active for this session, but could not be saved for next launch.' : 'Demo mode is still on because the change could not be saved.');
      }
      if (!enabled) { this.demo = false; this.modeEpoch++; this.inflight.clear(); this.busy.clear(); }
      this.emit();
      if (!enabled) void this.refresh(null, true).catch(() => {});
      return this.snapshot();
    });
    return this.demoWrites;
  }
  async setAutomaticUpdates(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Choose whether automatic updates are on or off.');
    this.updateWrites = (this.updateWrites || Promise.resolve()).catch(() => {}).then(async () => {
      const previous = this.settings.automaticUpdates; this.settings.automaticUpdates = enabled;
      try { await this.persist('settings.json', this.settings); }
      catch (error) { this.settings.automaticUpdates = previous; throw error; }
      updates.setAutomatic(enabled); this.emit(); return this.snapshot();
    });
    return this.updateWrites;
  }
  async setShowRemainingAllowance(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Choose whether to show remaining allowance.');
    this.allowanceWrites = (this.allowanceWrites || Promise.resolve()).catch(() => {}).then(async () => {
      const previous = this.settings.showRemainingAllowance;
      this.settings.showRemainingAllowance = enabled;
      this.emit();
      try { await this.persist('settings.json', this.settings); }
      catch (error) { this.settings.showRemainingAllowance = previous; this.emit(); throw error; }
      this.emit(); return this.snapshot();
    });
    return this.allowanceWrites;
  }
  async setLayoutMode(mode) {
    if (!LAYOUTS.includes(mode)) throw new Error('Choose Dashboard or Mini.');
    this.settings.layoutMode = mode;
    await this.persist('settings.json', this.settings);
    layoutController?.apply(mode);
    const item = Menu.getApplicationMenu?.()?.getMenuItemById('mini-layout');
    if (item) item.checked = mode === 'mini';
    this.emit(); return this.snapshot();
  }
  async setReliefNotes(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Choose whether relief notes are on or off.');
    const previous = this.settings.reliefNotes;
    this.settings.reliefNotes = enabled;
    try { await this.persist('settings.json', this.settings); }
    catch (error) { this.settings.reliefNotes = previous; throw error; }
    const item = Menu.getApplicationMenu?.()?.getMenuItemById('relief-notes');
    if (item) item.checked = enabled;
    this.emit();
    return this.snapshot();
  }
  async setCursorAsGrokBuild(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Choose whether Cursor is shown as Grok Build.');
    const previous = this.settings.cursorAsGrokBuild;
    this.settings.cursorAsGrokBuild = enabled;
    try { await this.persist('settings.json', this.settings); }
    catch (error) { this.settings.cursorAsGrokBuild = previous; throw error; }
    const item = Menu.getApplicationMenu?.()?.getMenuItemById('cursor-grok-build');
    if (item) item.checked = enabled;
    this.emit();
    return this.snapshot();
  }
  async setUsageAlerts(enabled) {
    if (typeof enabled !== 'boolean') throw new Error('Choose whether usage alerts are on or off.');
    const previous = this.settings.usageAlerts;
    this.settings.usageAlerts = enabled;
    try { await this.persist('settings.json', this.settings); }
    catch (error) { this.settings.usageAlerts = previous; throw error; }
    const item = Menu.getApplicationMenu?.()?.getMenuItemById('usage-alerts');
    if (item) item.checked = enabled;
    this.emit();
    return this.snapshot();
  }
  async setUsageAlertThreshold(threshold, enabled) {
    if (!USAGE_ALERT_CHOICES.includes(threshold) || typeof enabled !== 'boolean') throw new Error('Choose a usage alert threshold.');
    const previous = this.settings.usageAlertThresholds;
    const others = (previous || []).filter(t => t !== threshold);
    this.settings.usageAlertThresholds = normalizeAlertThresholds(enabled ? [...others, threshold] : others);
    try { await this.persist('settings.json', this.settings); }
    catch (error) { this.settings.usageAlertThresholds = previous; throw error; }
    const item = Menu.getApplicationMenu?.()?.getMenuItemById(`usage-alert-${threshold}`);
    if (item) item.checked = this.settings.usageAlertThresholds.includes(threshold);
    this.emit();
    return this.snapshot();
  }
  async noteRelief(sourceId, result) {
    if (this.demo || !result) return;
    // One chain so overlapping source refreshes cannot drop each other's remembered walls or alert levels.
    const run = (this.reliefChain || Promise.resolve()).catch(() => {})
      .then(() => this.applyRelief(sourceId, result)).catch(() => {})
      .then(() => this.applyUsageAlerts(sourceId, result));
    this.reliefChain = run;
    return run;
  }
  async applyRelief(sourceId, result) {
    if (this.demo || !result) return;
    let update = this.reliefUpdate;
    if (!update) {
      // main.cjs cannot statically import this module, and test sandboxes have no dynamic-import callback.
      try { ({ reliefUpdate: update } = await import('./relief-notes.mjs')); this.reliefUpdate = update; }
      catch { return; }
    }
    const source = model.SOURCES.find(s => s.id === sourceId);
    const prior = this.settings.reliefWalls?.[sourceId];
    const { memory, note } = update({ id: sourceId, title: renameCard(source, cursorName(this.settings))?.title || sourceId, windows: result.windows, paidUsage: result.paidUsage }, prior);
    this.settings.reliefWalls = { ...(this.settings.reliefWalls || {}), [sourceId]: memory };
    try { await this.persist('settings.json', this.settings); }
    catch {
      if (prior === undefined) delete this.settings.reliefWalls[sourceId];
      else this.settings.reliefWalls[sourceId] = prior;
      return;
    }
    if (note && this.settings.reliefNotes !== false) this.showReliefNote?.(note);
  }
  async applyUsageAlerts(sourceId, result) {
    if (this.demo || !result) return;
    let update = this.usageAlertUpdate;
    if (!update) {
      try { ({ usageAlertUpdate: update } = await import('./usage-alerts.mjs')); this.usageAlertUpdate = update; }
      catch { return; }
    }
    const source = model.SOURCES.find(s => s.id === sourceId);
    const prior = this.settings.usageAlertMemory?.[sourceId];
    // Levels are tracked even while alerts are off, so turning them back on does not replay old crossings.
    const { memory, note } = update({ id: sourceId, title: renameCard(source, cursorName(this.settings))?.title || sourceId, windows: result.windows }, prior, this.settings.usageAlertThresholds);
    this.settings.usageAlertMemory = { ...(this.settings.usageAlertMemory || {}), [sourceId]: memory };
    try { await this.persist('settings.json', this.settings); }
    catch {
      if (prior === undefined) delete this.settings.usageAlertMemory[sourceId];
      else this.settings.usageAlertMemory[sourceId] = prior;
      return;
    }
    if (note && this.settings.usageAlerts !== false) this.showUsageAlert?.(note);
  }
  async setColorMode(mode) {
    if (!MODES.includes(mode)) throw new Error('Choose Auto, Dark, or Light.');
    this.settings.colorMode = mode;
    await this.persist('settings.json', this.settings);
    applyColorMode(mode, nativeTheme);
    updateWindowBackgrounds();
    for (const value of MODES) {
      const item = Menu.getApplicationMenu()?.getMenuItemById(`appearance-${value}`);
      if (item) item.checked = value === mode;
    }
    this.emit();
    return this.snapshot();
  }
  async setInterfaceColors(value) {
    const next = normalizeInterfaceColors(value);
    this.interfaceColorWrites = (this.interfaceColorWrites || Promise.resolve()).catch(() => {}).then(async () => {
      const previous = this.settings.interfaceColors || null;
      this.settings.interfaceColors = next;
      updateWindowBackgrounds();
      this.emit();
      try { await this.persist('settings.json', this.settings); }
      catch (error) { this.settings.interfaceColors = previous; updateWindowBackgrounds(); this.emit(); throw error; }
      this.emit();
      return this.snapshot();
    });
    return this.interfaceColorWrites;
  }
  emit() { dashboards.broadcast(month => this.snapshot(month)); }
  async refresh(id = null, manual = false, allowKeychain = false, month = this.month, afterInflight = false) {
    if (this.demo) { if (manual) this.randomizeDemo(); this.emit(); return this.snapshot(month); }
    const modeEpoch = this.modeEpoch, live = () => !this.demo && this.modeEpoch === modeEpoch;
    const ids = id ? [id] : model.SOURCES.map(s => s.id);
    if (allowKeychain && id === 'claude' && !this.settings.keychainAllowed.claude) {
      this.settings.keychainAllowed.claude = true;
      await this.persist('settings.json', this.settings);
      if (!live()) return this.snapshot(month);
    }
    let credentials;
    try { credentials = await providers.loadCredentials(this.settings.secretsPath, this.vault); if (!live()) return this.snapshot(month); this.fileError = null; this.devinFileLinks = { api: Boolean(credentials.devin), account: Boolean(credentials.devinQuota) }; }
    catch (e) { if (!live()) return this.snapshot(month); this.fileError = safeError(e); credentials = { ...this.vault }; this.devinFileLinks = { api: Boolean(credentials.devin), account: Boolean(credentials.devinQuota) }; }
    const reconciliation = reconcileCredentials(this.cache, this.errors, this.credentialScopes, credentials);
    for (const changedId of reconciliation.changed) {
      this.credentialEpochs[changedId] = (this.credentialEpochs[changedId] || 0) + 1;
      for (const key of this.inflight.keys()) if (key.endsWith(':' + changedId)) { this.inflight.delete(key); this.busy.delete(key); }
    }
    if (reconciliation.removed) await this.persist('usage-cache.json', this.cache);
    this.emit();
    await Promise.allSettled(ids.map(async sourceId => {
      if (!live() || !model.SOURCES.some(s => s.id === sourceId)) return;
      const key = `${month}:${sourceId}`;
      if (this.inflight.has(key)) {
        const previous = this.inflight.get(key);
        if (sourceId !== 'claude' || !manual || afterInflight) return previous;
        if (this.claudeReconnects.has(key)) return this.claudeReconnects.get(key);
        // A Connect click must survive an older read that was already failing.
        const retry = (async () => {
          await previous;
          if (!live() || !this.errors[key]) return;
          if (this.errors[key].code === 'rate_limit' && this.errors[key].retryAt > Date.now()) return;
          await this.refresh(sourceId, true, allowKeychain, month, true);
        })();
        this.claudeReconnects.set(key, retry);
        try { return await retry; } finally { if (this.claudeReconnects.get(key) === retry) this.claudeReconnects.delete(key); }
      }
      if (!manual && this.errors[key]?.retryAt > Date.now()) return;
      const recoveringClaude = sourceId === 'claude' && ['setup', 'auth', 'session_refresh', 'credentials'].includes(this.errors[key]?.code);
      if (!manual && !recoveringClaude && !(sourceId === 'claude' && this.cache[key]?.sessionExpiresAt && this.cache[key].sessionExpiresAt <= Date.now() + 120000) && this.cache[key] && Date.now() - this.cache[key].lastUpdatedAt < (sourceId === 'cursor' ? 900000 : this.settings.refreshMinutes * 60000)) return;
      const epoch = this.credentialEpochs[sourceId];
      const current = () => live() && this.credentialEpochs[sourceId] === epoch;
      const task = (async () => {
        this.busy.add(key); this.emit();
        try {
          const result = await providers.readProvider(sourceId, month, { credentials, previousReading: this.cache[key], statePath: this.dir, ownChildren, claudeLoginPending: !!this.claudeSignIn?.pending, resourcePath: app.isPackaged ? process.resourcesPath : path.join(__dirname, '..'), allowKeychain: allowKeychain || !!this.settings.keychainAllowed[sourceId] });
          if (!current()) return;
          this.cache[key] = { ...result, lastUpdatedAt: Date.now() }; delete this.errors[key];
          if (allowKeychain) { this.settings.keychainAllowed[sourceId] = true; await this.persist('settings.json', this.settings); }
          await this.persist('usage-cache.json', this.cache);
          try { await this.noteRelief(sourceId, result); } catch { /* A relief note must not turn a good reading into an error. */ }
        } catch (e) {
          if (!current()) return;
          this.errors[key] = { message: safeError(e), code: e.code || 'unavailable', retryAt: e.retryAt || (['setup', 'auth', 'file'].includes(e.code) ? Date.now() + (sourceId === 'claude' ? 60000 : 300000) : null) };
        } finally { if (this.inflight.get(key) === task) { this.busy.delete(key); this.inflight.delete(key); } this.emit(); }
      })();
      this.inflight.set(key, task); return task;
    }));
    return this.snapshot();
  }
  async recheckClaude() {
    if (this.demo || !this.settings.keychainAllowed.claude || this.claudeSignIn?.pending) return;
    const error = this.errors[`${this.month}:claude`];
    if (error?.code === 'rate_limit' && error.retryAt > Date.now()) return;
    if (this.lastClaudeRecheck && Date.now() - this.lastClaudeRecheck < 60000) return;
    this.lastClaudeRecheck = Date.now();
    return this.refresh('claude', true);
  }
  async saveKey(id, key) {
    this.requireLive();
    if (!['openai', 'anthropic', 'elevenlabs', 'ollama', 'devin', 'devinQuota'].includes(id)) throw new Error('Unknown provider.');
    if (typeof key !== 'string' || key.length < 12 || key.length > 10000 || /\s/.test(key)) throw new Error('Enter a valid API key without spaces.');
    if (!await safeStorage.isAsyncEncryptionAvailable()) throw new Error('macOS secure storage is unavailable. Your key was not saved.');
    const next = { ...this.vault, [id]: key };
    const encrypted = await safeStorage.encryptStringAsync(JSON.stringify(next));
    await this.persist('credentials.json', { payload: encrypted.toString('base64') });
    this.vault = next; this.vaultError = null;
    await this.refresh(id === 'devinQuota' ? 'devin' : id, true); return this.snapshot();
  }
}

app.whenReady().then(async () => {
  app.setAccessibilitySupportEnabled(true);
  [model, providers, insights, demoData] = await Promise.all([import('./model.mjs'), import('./providers.mjs'), import('./insights.mjs'), import('./demo-data.mjs')]);
  service = new Service(); await service.init();
  updates = new Updates({ native: autoUpdater, version: app.getVersion(), enabled: app.isPackaged && process.platform === 'darwin' && require('../package.json').tokenlightUpdates === true,
    automatic: service.settings.automaticUpdates, beforeRestart: async () => { await service.writeQueue; for (const child of ownChildren) child.kill('SIGTERM'); } });
  app.on('before-quit', () => updates.stop());
  autoUpdater.on('before-quit-for-update', () => { for (const child of ownChildren) child.kill('SIGTERM'); });
  applyColorMode(service.settings.colorMode, nativeTheme);
  let restoringDashboards = false;
  let closedDashboardRecords = service.settings.dashboardWindows.filter(record => record.open === false);
  const persistDashboardWindows = async () => {
    const openRecords = dashboards.records().map(record => ({ ...record, open: true }));
    const openIds = new Set(openRecords.map(record => record.id));
    const closedRecords = closedDashboardRecords.filter(record => !openIds.has(record.id)).map(record => ({ ...record, open: false }));
    service.settings.dashboardWindows = [...openRecords, ...closedRecords].slice(0, 12);
    await service.persist('settings.json', service.settings);
  };
  const focused = () => dashboards.entries.get(BrowserWindow.getFocusedWindow()?.webContents);
  const updateMenu = () => {
    const entry = focused(), menu = Menu.getApplicationMenu();
    for (const id of ['connections', 'refresh-usage', 'mini-layout', 'appearance-menu']) {
      const item = menu?.getMenuItemById(id); if (item) item.enabled = !!entry && !entry.dashboard;
    }
  };
  const createWindow = async (source = null, selectedProvider = null, restored = null) => {
    const kiosk = !!source;
    let reopenedRecord = null;
    if (kiosk && !restored && closedDashboardRecords.length) {
      reopenedRecord = closedDashboardRecords.shift();
      restored = reopenedRecord;
    }
    const inheritedSize = source?.window && !source.window.isDestroyed() ? source.window.getSize() : initialSize(process.env.TOKENLIGHT_WINDOW_SIZE, service.settings.layoutMode);
    const width = restored?.width || inheritedSize[0], height = restored?.height || inheritedSize[1];
    const restoredColors = restored?.interfaceColors || null, restoredMode = restored?.colorMode || (source?.dashboard ? source.colorMode : 'inherit');
    const browser = new BrowserWindow({ title: kiosk ? 'Tokenlight — Dashboard' : 'Tokenlight', width, height, minWidth: MINIMUM.width, minHeight: MINIMUM.height, show: false, backgroundColor: restoredColors?.surface || service.settings.interfaceColors?.surface || backgroundColor(darkForMode(restoredMode)), titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 14, y: 10 },
      webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false, backgroundThrottling: false } });
    const entry = dashboards.add(browser, { kiosk, id: kiosk ? restored?.id || randomUUID() : null, provider: selectedProvider || restored?.provider || source?.provider || 'openai', view: selectedProvider ? 'providers' : restored?.view || source?.view, month: restored?.month || source?.month || service.month, followCurrent: restored ? restored.followCurrent : source ? source.followCurrent : service.followCurrent, colorMode: restoredMode, colors: restoredColors });
    if (!kiosk) { window = browser; layoutController = new LayoutController(browser, service.settings.layoutMode); }
    browser.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    browser.webContents.on('will-navigate', event => event.preventDefault());
    browser.webContents.session.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));
    browser.on('focus', () => { updateMenu(); void service.recheckClaude().catch(() => {}); });
    let closedRecord = null;
    browser.on('close', () => { if (kiosk && !quitting) closedRecord = dashboards.record(entry); });
    browser.once('closed', () => {
      if (!kiosk) { window = null; layoutController = null; }
      else if (!quitting) {
        const savedRecord = service.settings.dashboardWindows.find(record => record.id === entry.id);
        const retainedRecord = closedRecord || savedRecord;
        if (retainedRecord) closedDashboardRecords = [{ ...retainedRecord, open: false }, ...closedDashboardRecords.filter(record => record.id !== retainedRecord.id)].slice(0, 12);
        void persistDashboardWindows().catch(() => {});
      }
      updateMenu();
    });
    try { await browser.loadFile(path.join(__dirname, 'index.html')); if (!browser.isDestroyed()) browser.show(); }
    catch (error) { if (reopenedRecord) closedDashboardRecords.unshift(reopenedRecord); if (!browser.isDestroyed()) browser.close(); throw error; }
    if (kiosk && !restoringDashboards) await persistDashboardWindows();
    return entry;
  };
  const handle = (channel, fn, readOnly = false) => ipcMain.handle(channel, async (event, ...args) => {
    try {
      const entry = dashboards.authorize(event, readOnly);
      const value = channel === 'get-snapshot' ? service.snapshot(entry.month) : await fn(entry, ...args);
      return { ok: true, value: value?.cards ? dashboards.snapshot(entry, value) : value };
    } catch (e) { return { ok: false, error: e instanceof providers.ProviderError || ['save-key', 'set-target', 'set-account-profile', 'set-interface-colors', 'set-dashboard-interface-colors', 'get-snapshot', 'demo', 'sign-in-devin-quota'].includes(channel) ? e.message : 'The action could not finish. Please try again.' }; }
  });
  handle('get-snapshot', null, true);
  handle('check-updates', () => { updates.check(); return service.snapshot(); });
  handle('set-auto-updates', (_entry, enabled) => service.setAutomaticUpdates(enabled));
  handle('open-release-notes', () => shell.openExternal(RELEASES));
  handle('set-window-view', async (entry, view) => { dashboards.setView(entry, view); if (entry.dashboard) await persistDashboardWindows(); return service.snapshot(entry.month); }, true);
  handle('set-dashboard-provider', async (entry, id) => { dashboards.setProvider(entry, id); await persistDashboardWindows(); return service.snapshot(entry.month); }, true);
  handle('show-provider-dashboard', async (source, id) => {
    if (!validProvider(id)) throw new Error('Choose an available provider.');
    // Keep an existing display's reporting month when opening the provider tab.
    const entry = [...dashboards.entries.values()].find(e => e.dashboard && !e.window.isDestroyed()) || await createWindow(source, id);
    dashboards.setProvider(entry, id); dashboards.setView(entry, 'providers');
    await persistDashboardWindows();
    entry.window.webContents.send('snapshot', dashboards.snapshot(entry, service.snapshot(entry.month)));
    if (entry.window.isMinimized()) entry.window.restore();
    entry.window.show(); entry.window.focus();
    return null;
  });
  handle('new-dashboard-window', async entry => { await createWindow(entry); return null; });
  handle('set-appearance', (_entry, mode) => service.setColorMode(mode));
  handle('set-interface-colors', (_entry, colors) => service.setInterfaceColors(colors));
  handle('set-dashboard-appearance', async (entry, mode) => {
    dashboards.setColorMode(entry, mode);
    entry.window.setBackgroundColor(entry.interfaceColors?.surface || service.settings.interfaceColors?.surface || backgroundColor(darkForEntry(entry)));
    await persistDashboardWindows();
    return service.snapshot(entry.month);
  }, true);
  handle('set-dashboard-interface-colors', async (entry, colors) => {
    dashboards.setInterfaceColors(entry, normalizeInterfaceColors(colors));
    entry.window.setBackgroundColor(entry.interfaceColors?.surface || service.settings.interfaceColors?.surface || backgroundColor(darkForEntry(entry)));
    await persistDashboardWindows();
    return service.snapshot(entry.month);
  }, true);
  handle('set-remaining-allowance', (_entry, enabled) => service.setShowRemainingAllowance(enabled));
  handle('set-layout', (_entry, mode) => service.setLayoutMode(mode));
  handle('set-account-profile', (_entry, id, value) => service.setAccountProfile(id, value));
  nativeTheme.on('updated', () => { updateWindowBackgrounds(); service.emit(); });
  handle('refresh', (_entry, id) => service.refresh(id, true));
  handle('set-month', async (_entry, month) => { model.monthRange(month); if (month > model.currentMonth() || month < '2020-01') throw new providers.ProviderError(`Choose a month from January 2020 through ${new Date(model.currentMonth() + '-01T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })}.`, 'validation'); service.month = month; service.followCurrent = month === model.currentMonth(); _entry.month = month; _entry.followCurrent = service.followCurrent; service.emit(); service.refresh(); return service.snapshot(); });
  handle('save-key', (_entry, id, key) => service.saveKey(id, key));
  handle('set-target', async (_entry, id, target) => { service.requireLive(); if (!model.SOURCES.some(s => s.id === id) || (target !== null && (!model.finite(target) || target <= 0 || target > Number.MAX_SAFE_INTEGER))) throw new Error('Enter a positive monthly token or credit target.'); service.settings.targets[id] = target; await service.persist('settings.json', service.settings); service.emit(); return service.snapshot(); });
  handle('choose-secrets', async (_entry) => {
    service.requireLive();
    const result = await dialog.showOpenDialog(window, { title: 'Choose your secrets file', properties: ['openFile', 'showHiddenFiles'], defaultPath: path.join(os.homedir(), 'secrets.env') });
    if (!result.canceled && result.filePaths[0]) { service.settings.secretsPath = result.filePaths[0]; await service.persist('settings.json', service.settings); await service.refresh(null, true); }
    return service.snapshot();
  });
  handle('open-provider', async (_entry, id, purpose) => { const source = model.SOURCES.find(s => s.id === id); if (!source) return; if (purpose === 'pricing') { if (['openai', 'anthropic'].includes(id)) await shell.openExternal(id === 'openai' ? 'https://developers.openai.com/api/docs/pricing' : 'https://platform.claude.com/docs/en/about-claude/pricing'); return; } await shell.openExternal(purpose === 'credentials' && source.credentialUrl ? source.credentialUrl : source.dashboard); });
  handle('connect', (_entry, id) => service.refresh(id, true, true));
  handle('demo', (_entry, enabled) => service.setDemoMode(enabled));
  const claudeLogin = createClaudeLogin({ spawn, ownChildren, environment: process.env, cwd: service.dir,
    onState: state => { service.claudeSignIn = state; service.emit(); },
    onSuccess: async () => { await service.inflight.get(`${service.month}:claude`); await service.refresh('claude', true, true); if (service.errors[`${service.month}:claude`]) throw new Error('Usage unavailable'); } });
  handle('sign-in-devin-quota', async entry => {
    if (service.demo) throw new providers.ProviderError('Leave sample data to sign in.', 'setup');
    const { openDevinQuotaWindow } = await import('./devin-signin.mjs');
    return openDevinQuotaWindow({ BrowserWindow, session, parent: entry.window, saveSession: token => service.saveKey('devinQuota', token), onState: state => { service.devinQuotaSignIn = state; service.emit(); } });
  });
  handle('sign-in-claude', async (_entry) => {
    if (service.demo) return 'Leave sample data to sign in.';
    const paths = ['/opt/homebrew/bin/claude', path.join(os.homedir(), '.local/bin/claude')]; let binary;
    for (const p of paths) { try { await fs.access(p); binary = p; break; } catch {} }
    if (!binary) throw new providers.ProviderError('Install Claude Code, run claude auth login, then choose Connect.', 'setup');
    return claudeLogin.start(binary);
  });
  powerMonitor.on('resume', () => { void service.recheckClaude().catch(() => {}); });
  handle('export', async (_entry) => {
    const snapshot = service.snapshot();
    const r = await dialog.showSaveDialog(window, { title: 'Export usage snapshot', defaultPath: `Tokenlight-${snapshot.demo ? 'demo-' : ''}${snapshot.month}.json`, filters: [{ name: 'JSON', extensions: ['json'] }] });
    if (!r.canceled && r.filePath) { const { cards, month, demo } = snapshot; await fs.writeFile(r.filePath, JSON.stringify({ month, demo, exportedAt: new Date().toISOString(), insights: insights.monthlyInsights(snapshot), sources: cards.map(({ scope, ...c }) => c) }, null, 2), { mode: 0o600 }); return 'Snapshot exported.'; }
    return null;
  });
  const showUpdates = async () => { await openDashboard(); window.webContents.send('show-updates'); };
  const restartUpdate = async () => {
    if (updates.snapshot().status !== 'ready') return;
    const answer = await dialog.showMessageBox({ type: 'info', title: 'Restart Tokenlight?', message: 'Restart to install the update?', detail: 'This closes all Tokenlight Dashboard windows. Your settings and connections are kept.', buttons: ['Restart to Update', 'Later'], defaultId: 1, cancelId: 1 });
    if (answer.response === 0) await updates.restart();
  };
  // Menus and the renderer use the same explicit restart confirmation.
  handle('restart-update', async () => { await restartUpdate(); return null; });
  const installMenu = () => Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Tokenlight', submenu: [{ role: 'about' }, ...updateMenuItems(updates, showUpdates, restartUpdate), { type: 'separator' }, { id: 'connections', label: 'Connections…', accelerator: 'CmdOrCtrl+,', click: () => { const e = focused(); if (e && !e.dashboard) e.window.webContents.send('show-connections'); } }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'File', submenu: [{ label: 'New Dashboard Window', accelerator: 'CmdOrCtrl+Shift+N', click: () => { const e = focused(); if (e) void createWindow(e).catch(() => {}); } }, { role: 'close' }] },
    { role: 'editMenu' }, { label: 'View', submenu: [
      { id: 'refresh-usage', label: 'Refresh usage', accelerator: 'CmdOrCtrl+R', click: () => { const e = focused(); if (e && !e.dashboard) void service.refresh(null, true); } },
      { id: 'mini-layout', label: 'Mini dashboard', accelerator: 'CmdOrCtrl+Shift+M', type: 'checkbox', checked: service.settings.layoutMode === 'mini', click: item => { const e = focused(); if (e && !e.dashboard) void service.setLayoutMode(item.checked ? 'mini' : 'dashboard'); } },
      { id: 'relief-notes', label: 'Relief notes', type: 'checkbox', checked: service.settings.reliefNotes !== false, click: item => { void service.setReliefNotes(item.checked).catch(() => { item.checked = service.settings.reliefNotes !== false; }); } },
      { id: 'cursor-grok-build', label: 'Show Cursor as Grok Build', type: 'checkbox', checked: service.settings.cursorAsGrokBuild !== false, click: item => { void service.setCursorAsGrokBuild(item.checked).catch(() => { item.checked = service.settings.cursorAsGrokBuild !== false; }); } },
      { id: 'usage-alerts', label: 'Usage alerts', type: 'checkbox', checked: service.settings.usageAlerts !== false, click: item => { void service.setUsageAlerts(item.checked).catch(() => { item.checked = service.settings.usageAlerts !== false; }); } },
      { id: 'usage-alert-thresholds', label: 'Usage alert thresholds', submenu: USAGE_ALERT_CHOICES.map(threshold => ({ id: `usage-alert-${threshold}`, label: `${threshold}% used`, type: 'checkbox', checked: service.settings.usageAlertThresholds.includes(threshold), click: item => { void service.setUsageAlertThreshold(threshold, item.checked).catch(() => { item.checked = service.settings.usageAlertThresholds.includes(threshold); }); } })) },
      { id: 'appearance-menu', label: 'Appearance', submenu: MODES.map(mode => ({ id: `appearance-${mode}`, label: mode === 'auto' ? 'Auto — follow system' : mode === 'dark' ? 'Dark' : 'Light', type: 'radio', checked: service.settings.colorMode === mode, click: () => { const e = focused(); if (e && !e.dashboard) void service.setColorMode(mode); } })) }, { role: 'togglefullscreen' }] }, { role: 'windowMenu' }
  ]));
  const openDashboard = mainDashboardOpener({ getWindow: () => window, createWindow: () => createWindow() });
  installMenu();
  await openDashboard();
  const mainEntry = [...dashboards.entries.values()].find(entry => !entry.dashboard);
  const savedDashboards = service.settings.dashboardWindows.filter(record => record.open !== false);
  if (mainEntry && savedDashboards.length) {
    restoringDashboards = true;
    for (const record of savedDashboards) { try { await createWindow(mainEntry, null, record); } catch {} }
    restoringDashboards = false;
    await persistDashboardWindows();
  }
  service.showReliefNote = note => {
    if (typeof Notification !== 'function' || (typeof Notification.isSupported === 'function' && !Notification.isSupported())) return;
    const popup = new Notification({ title: String(note?.title || 'Tokenlight'), body: String(note?.body || '') });
    popup.on('click', () => {
      const entry = [...dashboards.entries.values()].find(item => !item.dashboard && item.window && !item.window.isDestroyed());
      if (entry) { if (entry.window.isMinimized?.()) entry.window.restore?.(); entry.window.show(); entry.window.focus(); }
      else app.emit('activate');
    });
    popup.show();
  };
  service.showUsageAlert = note => service.showReliefNote(note);
  statusBar = createStatusBar({ app, Tray, Menu, nativeImage, openDashboard, updateItems: () => updateMenuItems(updates, showUpdates, restartUpdate) });
  updates.on('change', () => { installMenu(); updateMenu(); statusBar?.updateMenu(); service.emit(); });
  updates.start();
  updateMenu(); service.emit(); service.refresh();
  app.on('activate', () => { void openDashboard().catch(() => {}); });
  const timer = setInterval(() => {
    const month = model.currentMonth();
    if (service.followCurrent) service.month = month;
    dashboards.rollover(month); service.emit();
    for (const period of new Set([service.month, ...dashboards.months()])) void service.refresh(null, false, false, period);
  }, 60000); timer.unref();
  if (process.env.TOKENLIGHT_SCREENSHOT) {
    setTimeout(async () => { const image = await window.webContents.capturePage(); await fs.writeFile(process.env.TOKENLIGHT_SCREENSHOT, image.toPNG()); if (process.env.TOKENLIGHT_QUIT_AFTER_CAPTURE) app.quit(); }, service.demo ? 1200 : 18000);
  }
});
app.on('window-all-closed', () => { if (!statusBar) app.quit(); });
