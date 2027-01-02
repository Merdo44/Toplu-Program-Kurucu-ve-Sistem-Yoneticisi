// Run with node scripts/test-cancellation.cjs. No network, disk writes or processes.
const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../electron/services/wingetService.ts'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
}).outputText;

function harness(phase) {
  const api = {};
  const events = [];
  let commands = 0;
  let installers = 0;
  const cancel = () => api.cancelBatchOperation();
  const modules = {
    electron: {}, path,
    './wingetTable': {}, './startApps': {},
    os: { tmpdir: () => '/virtual' },
    fs: {
      mkdirSync() {}, unlinkSync() {},
      createWriteStream: () => ({ once() {}, end(callback) { callback(); } }),
    },
    './psRunner': {
      getWingetPath: () => 'winget',
      isValidPackageId: () => true,
      runPowerShell: async () => { installers++; return { stdout: 'CODE:0' }; },
      runCommand: async () => {
        commands++;
        if (commands === 2 && phase === 'retry') cancel();
        return { code: -2147012894, stdout: '', stderr: 'timed out' };
      },
    },
  };
  vm.runInNewContext(code, {
    exports: api, URL, AbortController,
    require: name => { assert.ok(Object.hasOwn(modules, name), name); return modules[name]; },
    setTimeout(callback) { if (phase === 'backoff') cancel(); callback(); },
    fetch: async (_, options) => {
      if (phase === 'fetch') cancel();
      if (options.signal?.aborted) throw new Error('aborted');
      return { ok: true, headers: { get: () => null }, body: {
        getReader: () => ({ read: async () => {
          if (phase === 'read') cancel();
          return { done: true };
        } }),
      } };
    },
  });
  return async item => {
    const result = await api.runBatchOperation('install', [item], event => events.push(event.status));
    return { events, result, commands, installers };
  };
}

const battery = { ...require('../src/data/catalog.json').find(item => item.registryName === 'BatteryHub'), source: 'winget' };
const winget = { id: 'Test.App', name: 'Test', wingetId: 'Test.App', source: 'winget' };

for (const [phase, item, expectedCommands] of [
  ['fetch', battery, 0], ['read', battery, 0], ['backoff', winget, 1], ['retry', winget, 2],
]) {
  test('cancel during ' + phase, async () => {
    const { events, result, commands, installers } = await harness(phase)(item);
    assert.equal(installers, 0);
    assert.equal(commands, expectedCommands);
    assert.equal(result.cancelled, true);
    assert.equal(result.succeeded.length + result.failed.length, 0);
    assert.deepEqual(events.filter(e => ['done', 'cancelled', 'item-done', 'item-error'].includes(e)), ['cancelled']);
  });
}

test('uninterrupted direct download still installs once', async () => {
  const { events, result, installers } = await harness('normal')(battery);
  assert.equal(installers, 1);
  assert.equal(result.cancelled, false);
  assert.equal(events.at(-1), 'done');
});

test('WinGet upgrade alone proves installation, unavailable sources fail explicitly', async () => {
  const api = {};
  let unavailable = false;
  const failed = {code:-1,stdout:''};
  const modules = {
    electron:{}, fs:{}, path, os:{},
    './startApps':{readStartApps:async()=>[]},
    './psRunner':{
      getWingetPath:()=> 'mock', parsePsJson:()=>[],
      runCommand:async (_,args)=>args[0]==='upgrade' && !unavailable ? {code:0,stdout:'Microsoft.PowerToys'} : failed,
      runPowerShell:async()=>failed,
    },
    './wingetTable':{parseWingetTableIds: text=>({
      ids:text?[text]:[],names:[],availableVersions:{},installedVersions:{}
    })},
  };
  vm.runInNewContext(code,{exports:api,require:id=>modules[id]});
  const result=await api.getInstalledAndUpgradable();
  assert.ok(result.installedIds.includes('Microsoft.PowerToys'));
  unavailable=true;
  await assert.rejects(api.getInstalledAndUpgradable(),/okunamadı/);
});
