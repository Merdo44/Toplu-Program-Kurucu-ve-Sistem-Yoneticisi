import { spawn, ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import { StringDecoder } from 'string_decoder';

export interface RunResult {
  code: number;
  stdout: string;
  stderr: string;
  cancelled?: boolean;
}

export interface RunOptions {
  onStdoutLine?: (line: string) => void;
  onStderrLine?: (line: string) => void;
  onProcess?: (proc: ChildProcess) => void;
  timeoutMs?: number;
}

export function isValidPackageId(id: string): boolean {
  if (!id || id.length > 160) return false;
  return /^[A-Za-z0-9._+\-]+$/.test(id);
}

export function isValidVersion(ver: string): boolean {
  if (!ver || ver.length > 64) return false;
  return /^[A-Za-z0-9._+\-]+$/.test(ver);
}

export function escapePsString(input: string): string {
  return input.replace(/'/g, "''");
}

export function expandEnvVars(input: string): string {
  if (!input) return '';
  return input.replace(/%([^%]+)%/g, (match, name: string) => {
    const upper = name.toUpperCase();
    for (const key of Object.keys(process.env)) {
      if (key.toUpperCase() === upper) {
        return process.env[key] ?? match;
      }
    }
    return match;
  });
}

export function sanitizeIconFilePath(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/,\s*-?\d+\s*$/, '').trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim();
  }
  return expandEnvVars(s);
}

export function extractExePath(command: string): string {
  if (!command || typeof command !== 'string') return '';
  const expanded = expandEnvVars(command.trim());
  if (!expanded) return '';

  // Quoted path first: "C:\path\to\app.exe" --args
  const quoted = expanded.match(/^"([^"]+)"/);
  if (quoted && quoted[1]) {
    const candidate = quoted[1].replace(/,\s*-?\d+\s*$/, '').trim();
    if (candidate) return candidate;
  }

  // Unquoted path ending in .exe (with possible spaces and trailing arguments)
  const exeMatch = expanded.match(/^(.+?\.exe)(?=\s|$|,)/i);
  if (exeMatch && exeMatch[1]) {
    return exeMatch[1].trim();
  }

  // Fallback: first whitespace-separated token stripped of icon index
  const firstToken = expanded.split(/\s+/)[0] || '';
  return firstToken.replace(/,\s*-?\d+\s*$/, '').trim();
}

export function getFolderSizeRobocopy(
  dirPath: string,
  timeoutMs = 3000
): Promise<{ bytes: number; items: number }> {
  return new Promise((resolve) => {
    if (!dirPath || !fs.existsSync(dirPath)) {
      resolve({ bytes: 0, items: 0 });
      return;
    }

    let stdout = '';
    let settled = false;
    let timer: NodeJS.Timeout | undefined;

    const finish = (val: { bytes: number; items: number }) => {
      if (timer) clearTimeout(timer);
      if (!settled) {
        settled = true;
        resolve(val);
      }
    };

    const proc = spawn(
      'robocopy',
      [dirPath, 'NUL', '/L', '/S', '/XJ', '/R:0', '/W:0', '/NFL', '/NDL', '/NJH', '/NC', '/NS', '/NP', '/BYTES'],
      { windowsHide: true, shell: false }
    );

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        try {
          proc.kill();
        } catch {}
        finish({ bytes: 0, items: 0 });
      }, timeoutMs);
    }

    proc.stdout?.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    proc.on('error', () => finish({ bytes: 0, items: 0 }));
    proc.on('close', () => {
      const bytesMatch = stdout.match(/(?:Bytes|Bayt)\s*:\s*(\d+)/i);
      const filesMatch = stdout.match(/(?:Files|Dosya)\s*:\s*(\d+)/i);
      const bytes = bytesMatch ? Number(bytesMatch[1]) || 0 : 0;
      const items = filesMatch ? Number(filesMatch[1]) || 0 : 0;
      finish({ bytes, items });
    });
  });
}

let cachedWingetPath: string | null = null;

export function getWingetPath(): string {
  if (cachedWingetPath && fs.existsSync(cachedWingetPath)) return cachedWingetPath;
  const localAppData = process.env.LOCALAPPDATA || '';
  const candidates = [
    path.join(localAppData, 'Microsoft', 'WindowsApps', 'winget.exe'),
    'winget.exe',
  ];
  for (const c of candidates) {
    if (c === 'winget.exe' || fs.existsSync(c)) {
      cachedWingetPath = c;
      return c;
    }
  }
  return 'winget.exe';
}

export function runCommand(
  executable: string,
  args: string[],
  options: RunOptions = {}
): Promise<RunResult> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let outBuf = '';
    let errBuf = '';
    let settled = false;
    let timer: NodeJS.Timeout | undefined;

    const proc = spawn(executable, args, {
      windowsHide: true,
      shell: false,
      env: { ...process.env, DOTNET_CLI_UI_LANGUAGE: 'en' },
    });

    options.onProcess?.(proc);

    if (options.timeoutMs && options.timeoutMs > 0) {
      timer = setTimeout(() => {
        if (!settled) {
          try {
            proc.kill('SIGTERM');
          } catch {}
        }
      }, options.timeoutMs);
    }

    const flushLines = (chunk: string, isErr: boolean) => {
      const normalized = chunk.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
      if (isErr) {
        errBuf += normalized;
        const lines = errBuf.split('\n');
        errBuf = lines.pop() ?? '';
        for (const l of lines) {
          const trimmed = l.trim();
          if (trimmed) options.onStderrLine?.(trimmed);
        }
      } else {
        outBuf += normalized;
        const lines = outBuf.split('\n');
        outBuf = lines.pop() ?? '';
        for (const l of lines) {
          const trimmed = l.trim();
          if (trimmed) options.onStdoutLine?.(trimmed);
        }
      }
    };

    const outDecoder = new StringDecoder('utf8');
    const errDecoder = new StringDecoder('utf8');

    proc.stdout?.on('data', (data: Buffer) => {
      const text = outDecoder.write(data);
      if (text) {
        stdout += text;
        flushLines(text, false);
      }
    });

    proc.stderr?.on('data', (data: Buffer) => {
      const text = errDecoder.write(data);
      if (text) {
        stderr += text;
        flushLines(text, true);
      }
    });

    proc.on('error', (err) => {
      if (timer) clearTimeout(timer);
      if (!settled) {
        settled = true;
        resolve({ code: -1, stdout, stderr: err.message });
      }
    });

    proc.on('close', (code) => {
      if (timer) clearTimeout(timer);
      const outTail = outDecoder.end();
      if (outTail) {
        stdout += outTail;
        flushLines(outTail, false);
      }
      const errTail = errDecoder.end();
      if (errTail) {
        stderr += errTail;
        flushLines(errTail, true);
      }
      if (outBuf.trim()) options.onStdoutLine?.(outBuf.trim());
      if (errBuf.trim()) options.onStderrLine?.(errBuf.trim());
      if (!settled) {
        settled = true;
        resolve({ code: code ?? 0, stdout, stderr });
      }
    });
  });
}

export function runPowerShell(script: string, options: RunOptions = {}): Promise<RunResult> {
  const wrapped = `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; $ProgressPreference = 'SilentlyContinue'; ${script}`;
  return runCommand(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', wrapped],
    options
  );
}

export function parsePsJson<T>(raw: string, fallback: T): T {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const startObj = trimmed.indexOf('{');
    const startArr = trimmed.indexOf('[');
    const start =
      startObj === -1 ? startArr : startArr === -1 ? startObj : Math.min(startObj, startArr);
    if (start >= 0) {
      try {
        return JSON.parse(trimmed.slice(start)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}
