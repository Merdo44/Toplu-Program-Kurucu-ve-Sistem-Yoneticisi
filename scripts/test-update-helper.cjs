// Windows handoff smoke test. Only runs a dummy helper, never the installer.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
if (process.platform !== 'win32') process.exit(0);
const src = fs.readFileSync(path.join(__dirname, '../electron/services/updaterService.ts'), 'utf8');
const launch = src.slice(src.indexOf('const system32 = path.join(sysRoot'), src.indexOf('// End helper handshake'));
const ready = src.slice(src.indexOf('$null = $origin.Handle'), src.indexOf("Set-Status 'PREPARE'")).replace("Log 'START apply-update'", '');
assert.match(launch, /child\.unref/);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smp handoff '));
const marker = path.join(dir, 'finished');
const test = `
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const path = require('node:path');
const destDir = process.cwd();
const psFile = path.join(destDir, 'dummy.ps1');
const sysRoot = process.env.SystemRoot;
require('node:fs').writeFileSync(psFile, [
  '$origin = Get-Process -Id ' + process.pid + ' -ErrorAction Stop',
  ${JSON.stringify(ready)},
  "try { $done = $origin.WaitForExit(5000); [IO.File]::WriteAllText((Join-Path $PSScriptRoot 'finished'), $done.ToString()) } catch { [IO.File]::WriteAllText((Join-Path $PSScriptRoot 'finished'), $_.Exception.Message) }"
].join('\\n'));
(async () => { ${launch} })().catch(err => { console.error(err.message); process.exitCode = 1; });
`;
try {
  const code = require('typescript').transpile(test, {target: require('typescript').ScriptTarget.ES2022});
  const result = spawnSync(process.execPath, ['-e', code], {cwd: dir, encoding:'utf8', timeout: 22000});
  assert.equal(result.status, 0, result.stderr);
  for (let i=0; i<60 && !fs.existsSync(marker); i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  assert.equal(fs.readFileSync(marker, 'utf8'), 'True');
  console.log('Update helper ready and survived parent exit');
} finally {
  fs.rmSync(dir, {recursive:true, force:true});
}
