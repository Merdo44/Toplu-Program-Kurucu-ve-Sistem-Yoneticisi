import { app, shell } from 'electron';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { escapePsString, parsePsJson, runCommand, runPowerShell } from './psRunner';

export interface HardwareProfile {
  formFactor: 'desktop' | 'laptop';
  hasBattery: boolean;
  onAcPower: boolean;
  batteryPercent: number | null;
  cpuModel: string;
  cpuCores: number;
  gpuName: string;
  ramTotalGb: number;
  recommendedPlan: 'ultimate' | 'high' | 'balanced' | 'saver';
  recommendationText: string;
}

export interface PowerPlanInfo {
  guid: string;
  name: string;
  active: boolean;
  mode: 'ultimate' | 'high' | 'balanced' | 'saver' | 'custom';
}

export interface WindowsTweakItem {
  id: string;
  title: string;
  description: string;
  category: 'gaming' | 'privacy' | 'ui';
  enabled: boolean;
  requiresAdmin: boolean;
  requiresReboot?: boolean;
}

export interface DetectedGame {
  id: string;
  name: string;
  launcher: 'Steam' | 'Epic Games' | 'EA / Ubisoft / Rockstar' | 'Xbox / GOG' | 'Özel (.exe)' | 'Xbox / Other';
  installDir: string;
  exePath: string;
  gpuProfile: 'default' | 'eco' | 'high';
  isCustom?: boolean;
}

interface CustomGameRecord {
  id: string;
  name: string;
  exePath: string;
}

function getCustomGamesPath(): string | null {
  try {
    if (app && typeof app.getPath === 'function') {
      return path.join(app.getPath('userData'), 'custom-games.json');
    }
  } catch {}
  return null;
}

function loadCustomGames(): CustomGameRecord[] {
  const p = getCustomGamesPath();
  if (!p || !fs.existsSync(p)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCustomGames(list: CustomGameRecord[]): void {
  const p = getCustomGamesPath();
  if (!p) return;
  try {
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(list, null, 2), 'utf8');
  } catch {}
}

export function addCustomGame(exePath: string, name?: string): { success: boolean; error?: string } {
  if (!exePath || !fs.existsSync(exePath)) {
    return { success: false, error: 'Seçilen .exe dosyası bulunamadı.' };
  }
  const cleanName = (name || path.basename(exePath, path.extname(exePath))).trim() || 'Oyun';
  const list = loadCustomGames();
  if (list.some((g) => g.exePath.toLowerCase() === exePath.toLowerCase())) {
    return { success: false, error: 'Bu oyun zaten listede mevcut.' };
  }
  list.push({
    id: `custom-${Date.now()}`,
    name: cleanName,
    exePath,
  });
  saveCustomGames(list);
  return { success: true };
}

export function removeCustomGame(id: string): { success: boolean } {
  const list = loadCustomGames();
  const next = list.filter((g) => g.id !== id);
  if (next.length !== list.length) {
    saveCustomGames(next);
  }
  return { success: true };
}

export interface PowerCustomSettings {
  screenTimeoutMin: number;
  sleepTimeoutMin: number;
  minCpuPercent: number;
  usbSelectiveSuspend: boolean;
}

export interface Nvidia3DSettings {
  powerMode: 'normal' | 'maxPerf' | 'optimal';
  textureQuality: 'highPerf' | 'perf' | 'quality' | 'highQuality';
  lowLatency: 'off' | 'on' | 'ultra';
  vsync: 'app' | 'off' | 'on' | 'fast';
  maxFps: number;
}

export interface NvidiaGpuInfo {
  detected: boolean;
  name: string;
  driverVersion: string;
  tempC: number;
  fanPercent: number;
  vramUsedMb: number;
  vramTotalMb: number;
  powerWatts: number;
  pState: string;
  shaderCacheMb: number;
  settings3d?: Nvidia3DSettings;
}

const NVDRS_CSHARP = `
using System;
using System.Runtime.InteropServices;

public class SmpNvDrs {
    [DllImport("nvapi64.dll", EntryPoint = "nvapi_QueryInterface", CallingConvention = CallingConvention.Cdecl)]
    static extern IntPtr QueryInterface(uint id);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int InitDel();
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int CreateSessionDel(out IntPtr hSession);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int LoadSettingsDel(IntPtr hSession);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int SaveSettingsDel(IntPtr hSession);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int GetBaseProfileDel(IntPtr hSession, out IntPtr hProfile);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int GetSettingDel(IntPtr hSession, IntPtr hProfile, uint settingId, IntPtr pSetting);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int SetSettingDel(IntPtr hSession, IntPtr hProfile, IntPtr pSetting);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)] delegate int DestroySessionDel(IntPtr hSession);

    const int SZ = 12320; // NVDRS_SETTING_VER1
    const int CUR_OFFSET = 8220; // version(4) + name(4096) + id/type/loc/isPredef/isValid(20) + predef(4100)

    static T GetFn<T>(uint id) where T : class {
        IntPtr p = QueryInterface(id);
        return p == IntPtr.Zero ? null : Marshal.GetDelegateForFunctionPointer(p, typeof(T)) as T;
    }

    static uint ReadOne(GetSettingDel getSet, IntPtr sess, IntPtr prof, uint id, uint fallback) {
        IntPtr buf = Marshal.AllocHGlobal(SZ);
        try {
            for (int b = 0; b < SZ; b++) Marshal.WriteByte(buf, b, 0);
            Marshal.WriteInt32(buf, 0, (1 << 16) | SZ);
            int st = getSet(sess, prof, id, buf);
            if (st != 0) return fallback;
            return (uint)Marshal.ReadInt32(buf, CUR_OFFSET);
        } finally { Marshal.FreeHGlobal(buf); }
    }

    static int WriteOne(SetSettingDel setSet, IntPtr sess, IntPtr prof, uint id, uint value) {
        IntPtr buf = Marshal.AllocHGlobal(SZ);
        try {
            for (int b = 0; b < SZ; b++) Marshal.WriteByte(buf, b, 0);
            Marshal.WriteInt32(buf, 0, (1 << 16) | SZ);
            Marshal.WriteInt32(buf, 4 + 4096, unchecked((int)id)); // settingId
            Marshal.WriteInt32(buf, 4 + 4096 + 4, 0); // NVDRS_DWORD_TYPE
            Marshal.WriteInt32(buf, 4 + 4096 + 8, 0); // NVDRS_CURRENT_PROFILE_LOCATION
            Marshal.WriteInt32(buf, CUR_OFFSET, unchecked((int)value));
            return setSet(sess, prof, buf);
        } finally { Marshal.FreeHGlobal(buf); }
    }

    public static string ReadJson() {
        var init = GetFn<InitDel>(0x0150E828);
        if (init == null || init() != 0) return "{}";
        IntPtr sess;
        if (GetFn<CreateSessionDel>(0x0694D52E)(out sess) != 0) return "{}";
        try {
            if (GetFn<LoadSettingsDel>(0x375DBD6B)(sess) != 0) return "{}";
            IntPtr prof;
            if (GetFn<GetBaseProfileDel>(0xDA8466A0)(sess, out prof) != 0) return "{}";
            var getSet = GetFn<GetSettingDel>(0x73BF8338);
            uint power = ReadOne(getSet, sess, prof, 0x1057EB71, 0);
            uint tex = ReadOne(getSet, sess, prof, 0x00CE2691, 0);
            uint vsync = ReadOne(getSet, sess, prof, 0x00A879CF, 0x96861077);
            uint prer = ReadOne(getSet, sess, prof, 0x007BA09E, 0);
            uint ullEn = ReadOne(getSet, sess, prof, 0x10835000, 0);
            uint ull = ReadOne(getSet, sess, prof, 0x0005F543, 0);
            uint fps = ReadOne(getSet, sess, prof, 0x10835002, 0);
            return String.Format("{{\\"power\\":{0},\\"tex\\":{1},\\"vsync\\":{2},\\"prer\\":{3},\\"ullEn\\":{4},\\"ull\\":{5},\\"fps\\":{6}}}", power, tex, vsync, prer, ullEn, ull, fps);
        } finally { GetFn<DestroySessionDel>(0xDAD9CFF8)(sess); }
    }

    public static string WriteValues(int hasPower, uint power, int hasTex, uint tex, int hasVsync, uint vsync, int hasPrer, uint prer, int hasUll, uint ullEn, uint ull, int hasFps, uint fps) {
        var init = GetFn<InitDel>(0x0150E828);
        if (init == null || init() != 0) return "ERR:INIT";
        IntPtr sess;
        if (GetFn<CreateSessionDel>(0x0694D52E)(out sess) != 0) return "ERR:SESSION";
        try {
            if (GetFn<LoadSettingsDel>(0x375DBD6B)(sess) != 0) return "ERR:LOAD";
            IntPtr prof;
            if (GetFn<GetBaseProfileDel>(0xDA8466A0)(sess, out prof) != 0) return "ERR:PROFILE";
            var setSet = GetFn<SetSettingDel>(0x577DD202);
            if (hasPower != 0) WriteOne(setSet, sess, prof, 0x1057EB71, power);
            if (hasTex != 0) WriteOne(setSet, sess, prof, 0x00CE2691, tex);
            if (hasVsync != 0) WriteOne(setSet, sess, prof, 0x00A879CF, vsync);
            if (hasPrer != 0) WriteOne(setSet, sess, prof, 0x007BA09E, prer);
            int ullEnSt = 0;
            int ullSt = 0;
            if (hasUll != 0) {
                ullEnSt = WriteOne(setSet, sess, prof, 0x10835000, ullEn);
                ullSt = WriteOne(setSet, sess, prof, 0x0005F543, ull);
            }
            if (hasFps != 0) WriteOne(setSet, sess, prof, 0x10835002, fps);
            int sv = GetFn<SaveSettingsDel>(0xFCBC7E14)(sess);
            if (sv != 0) return "ERR:SAVE:" + sv;
            if (hasUll != 0 && ull == 2 && ullEnSt == -160 && ullSt == -160) return "OK:ULL_UNSUPPORTED";
            return "OK";
        } finally { GetFn<DestroySessionDel>(0xDAD9CFF8)(sess); }
    }
}
`;

async function runNvDrsScript(body: string): Promise<string> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smp-nvdrs-'));
  const tmpFile = path.join(tmpDir, 'nvdrs.ps1');
  const script = `\uFEFF$ErrorActionPreference = 'SilentlyContinue'\ntry {\nAdd-Type -TypeDefinition @'\n${NVDRS_CSHARP}\n'@ -ErrorAction Stop\n${body}\n} catch { Write-Output ('ERR:' + $_.Exception.Message) }\n`;
  try {
    fs.writeFileSync(tmpFile, script, 'utf8');
    const res = await runCommand(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpFile],
      { timeoutMs: 12000 }
    );
    return res.stdout.trim();
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}

function decodeNv3DSettings(raw: {
  power?: number;
  tex?: number;
  vsync?: number;
  prer?: number;
  ullEn?: number;
  ull?: number;
  fps?: number;
}): Nvidia3DSettings {
  const powerMode: Nvidia3DSettings['powerMode'] =
    raw.power === 1 ? 'maxPerf' : raw.power === 5 ? 'optimal' : 'normal';
  const texVal = (raw.tex ?? 0) >>> 0;
  const textureQuality: Nvidia3DSettings['textureQuality'] =
    texVal === 0x0a
      ? 'highPerf'
      : texVal === 0x14
      ? 'perf'
      : texVal === 0xfffffff6
      ? 'highQuality'
      : 'quality';
  const lowLatency: Nvidia3DSettings['lowLatency'] =
    raw.ull === 2 || raw.ullEn === 1 ? 'ultra' : raw.ull === 1 || raw.prer === 1 ? 'on' : 'off';
  const vsVal = (raw.vsync ?? 0) >>> 0;
  const vsync: Nvidia3DSettings['vsync'] =
    vsVal === 0x08416747
      ? 'off'
      : vsVal === 0x47814940
      ? 'on'
      : vsVal === 0x1888f560
      ? 'fast'
      : 'app';
  const maxFps = typeof raw.fps === 'number' && raw.fps >= 20 && raw.fps <= 1000 ? raw.fps : 0;
  return { powerMode, textureQuality, lowLatency, vsync, maxFps };
}

export async function readNvidia3DSettings(): Promise<Nvidia3DSettings | undefined> {
  if (!fs.existsSync('C:\\Windows\\System32\\nvapi64.dll')) return undefined;
  const out = await runNvDrsScript(`Write-Output ([SmpNvDrs]::ReadJson())`);
  if (!out || out.startsWith('ERR:') || out === '{}') return undefined;
  const parsed = parsePsJson<{
    power?: number;
    tex?: number;
    vsync?: number;
    prer?: number;
    ullEn?: number;
    ull?: number;
    fps?: number;
  } | null>(out, null);
  return parsed ? decodeNv3DSettings(parsed) : undefined;
}

export async function setNvidia3DSettings(
  patch: Partial<Nvidia3DSettings>
): Promise<{ success: boolean; settings3d?: Nvidia3DSettings; error?: string }> {
  if (!fs.existsSync('C:\\Windows\\System32\\nvapi64.dll')) {
    return { success: false, error: 'nvapi64.dll bulunamadı.' };
  }
  const hasPower = patch.powerMode !== undefined ? 1 : 0;
  const power = patch.powerMode === 'maxPerf' ? 1 : patch.powerMode === 'optimal' ? 5 : 0;
  const hasTex = patch.textureQuality !== undefined ? 1 : 0;
  const tex =
    patch.textureQuality === 'highPerf'
      ? 0x0a
      : patch.textureQuality === 'perf'
      ? 0x14
      : patch.textureQuality === 'highQuality'
      ? 0xfffffff6
      : 0x00;
  const hasVsync = patch.vsync !== undefined ? 1 : 0;
  const vsync =
    patch.vsync === 'off'
      ? 0x08416747
      : patch.vsync === 'on'
      ? 0x47814940
      : patch.vsync === 'fast'
      ? 0x1888f560
      : 0x96861077;
  const hasPrer = patch.lowLatency !== undefined ? 1 : 0;
  const prer = patch.lowLatency === 'off' ? 0 : 1;
  const hasUll = patch.lowLatency !== undefined ? 1 : 0;
  const ullEn = patch.lowLatency === 'ultra' ? 1 : 0;
  const ull = patch.lowLatency === 'ultra' ? 2 : patch.lowLatency === 'on' ? 1 : 0;
  const hasFps = patch.maxFps !== undefined ? 1 : 0;
  const fps = Math.max(0, Math.min(1000, Math.round(patch.maxFps ?? 0)));

  const out = await runNvDrsScript(
    `Write-Output ([SmpNvDrs]::WriteValues(${hasPower}, [uint32]${power}, ${hasTex}, [uint32]${tex}, ${hasVsync}, [uint32]${vsync}, ${hasPrer}, [uint32]${prer}, ${hasUll}, [uint32]${ullEn}, [uint32]${ull}, ${hasFps}, [uint32]${fps}))`
  );
  if (out.includes('OK:ULL_UNSUPPORTED')) {
    const fresh = await readNvidia3DSettings();
    return {
      success: true,
      settings3d: fresh,
      error:
        'Bu NVIDIA sürücüsü Ultra (Boost) NVAPI anahtarını desteklemiyor; Açık (1 Kare) uygulandı. Ultra için NVIDIA App veya Denetim Masası kullanın.',
    };
  }
  if (out.includes('OK')) {
    const fresh = await readNvidia3DSettings();
    return { success: true, settings3d: fresh };
  }
  return {
    success: false,
    error: out || 'NVIDIA 3D ayarı kaydedilemedi.',
  };
}

export interface OptimizerState {
  profile: HardwareProfile;
  powerPlans: PowerPlanInfo[];
  powerCustom: PowerCustomSettings;
  nvidia: NvidiaGpuInfo | null;
  tweaks: WindowsTweakItem[];
  games: DetectedGame[];
}

const ULTIMATE_GUID = 'e9a42b02-d5df-448d-aa00-03f14749eb61';
const HIGH_GUID = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c';
const BALANCED_GUID = '381b4222-f694-41f0-9685-ff5bb260df2e';
const SAVER_GUID = 'a1841308-3541-4fab-bc81-f71556f20b4a';

const TWEAK_DEFS: Array<Omit<WindowsTweakItem, 'enabled'>> = [
  {
    id: 'gameMode',
    title: 'Windows Oyun Modu',
    description: 'Oyun sırasında arka plan güncellemelerini ve bildirimleri sınırlar.',
    category: 'gaming',
    requiresAdmin: false,
  },
  {
    id: 'hags',
    title: 'Donanım Hızlandırmalı GPU Zamanlaması (HAGS)',
    description: 'GPU bellek yönetimini ekran kartına devrederek gecikmeyi azaltır.',
    category: 'gaming',
    requiresAdmin: true,
    requiresReboot: true,
  },
  {
    id: 'classicContextMenu',
    title: 'Windows 11 Klasik Sağ Tık Menüsü',
    description: 'Modern "Daha fazla seçenek göster" katmanını kaldırıp eski hızlı menüyü açar.',
    category: 'ui',
    requiresAdmin: false,
  },
  {
    id: 'disableTelemetry',
    title: 'Telemetri & Tanılama Kısıtlama',
    description: 'Windows kullanım verilerinin Microsoft sunucularına gönderimini en aza indirir.',
    category: 'privacy',
    requiresAdmin: true,
  },
  {
    id: 'disableBingSearch',
    title: 'Başlat Menüsünde Bing Web Aramalarını Kapat',
    description: 'Arama kutusunu yalnızca yerel dosya ve uygulamalar için hızlandırır.',
    category: 'ui',
    requiresAdmin: false,
  },
  {
    id: 'disableBgApps',
    title: 'Arka Plan UWP Uygulamalarını Durdur',
    description: 'Microsoft Store uygulamalarının arka planda CPU/RAM tüketmesini engeller.',
    category: 'gaming',
    requiresAdmin: false,
  },
  {
    id: 'disableMouseAccel',
    title: 'Fare İvmesini (Enhance Pointer Precision) Kapat',
    description: 'FPS oyunlarında 1:1 tutarlı nişan alma için Windows fare ivmesini sıfırlar.',
    category: 'gaming',
    requiresAdmin: false,
  },
  {
    id: 'disableGameDvr',
    title: 'Xbox Game DVR / Arka Plan Kaydını Kapat',
    description: 'Oyun sırasında arka plan video kaydını kapatarak FPS düşüşünü önler.',
    category: 'gaming',
    requiresAdmin: false,
  },
  {
    id: 'fastShutdown',
    title: 'Hızlı Kapanma & Yanıt Vermeyen Uygulama Kapatma',
    description: 'Kapanışta asılı kalan uygulamaları otomatik ve hızlı şekilde sonlandırır.',
    category: 'gaming',
    requiresAdmin: false,
  },
  {
    id: 'disableAdvertisingId',
    title: 'Windows Reklam Kimliğini Kapat',
    description: 'Uygulamaların kişiselleştirilmiş reklam için kimlik izlemesini engeller.',
    category: 'privacy',
    requiresAdmin: false,
  },
  {
    id: 'showFileExtensions',
    title: 'Dosya Uzantılarını Her Zaman Göster',
    description: 'Sahte .exe dosyalarını fark etmek için tüm dosya uzantılarını görünür yapar.',
    category: 'ui',
    requiresAdmin: false,
  },
  {
    id: 'disableWidgets',
    title: 'Görev Çubuğu Widget\'larını Kapat',
    description: 'Görev çubuğu haber/hava durumu widget\'ını gizleyip RAM kullanımını azaltır.',
    category: 'ui',
    requiresAdmin: false,
  },
];

function classifyPowerPlan(guid: string, name: string): PowerPlanInfo['mode'] {
  const g = guid.toLowerCase();
  const n = name.toLowerCase();
  if (g === ULTIMATE_GUID || n.includes('ultimate') || n.includes('nihai')) return 'ultimate';
  if (g === HIGH_GUID || n.includes('high') || n.includes('yüksek')) return 'high';
  if (g === BALANCED_GUID || n.includes('balanced') || n.includes('dengeli')) return 'balanced';
  if (g === SAVER_GUID || n.includes('power saver') || n.includes('güç tasarrufu')) return 'saver';
  return 'custom';
}

function findMainGameExe(dirPath: string): string {
  if (!dirPath || !fs.existsSync(dirPath)) return '';
  const skipRe = /^(unins|crash|vc_redist|dxsetup|unitycrash|ue4prereq|redist|setup|launcher|update|easyanticheat|battleye)/i;
  const candidates: Array<{ full: string; score: number }> = [];

  const scan = (dir: string, depth: number) => {
    if (depth > 2) return;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const e of entries) {
        if (e.isDirectory()) {
          if (depth < 2 && !/^(common|redist|_commonredist|directx|engine|crash|logs|screenshots)$/i.test(e.name)) {
            scan(path.join(dir, e.name), depth + 1);
          }
          continue;
        }
        if (!e.isFile() || !/\.exe$/i.test(e.name) || skipRe.test(e.name)) continue;
        const full = path.join(dir, e.name);
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch {}
        if (size < 250 * 1024) continue;
        let score = size / (1024 * 1024);
        if (depth === 0) score += 20;
        if (/shipping\.exe$/i.test(e.name)) score += 100;
        candidates.push({ full, score });
      }
    } catch {}
  };

  scan(dirPath, 0);
  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.full || '';
}

function scanInstalledGames(gpuPrefs: Record<string, string>): DetectedGame[] {
  const games: DetectedGame[] = [];
  const seenDirs = new Set<string>();

  const profiles = new Map(Object.entries(gpuPrefs).map(([exe,value])=>[exe.toLowerCase(),String(value)]));
  const readProfile = (exePath: string): DetectedGame['gpuProfile'] => {
    const value = profiles.get(exePath.toLowerCase()) || '';
    const mode = /(?:^|;)\s*GpuPreference=([12])\s*(?:;|$)/i.exec(value)?.[1];
    return mode === '2' ? 'high' : mode === '1' ? 'eco' : 'default';
  };

  // 1. Steam libraries
  const steamRoots = [
    'C:\\Program Files (x86)\\Steam',
    'C:\\Program Files\\Steam',
    'D:\\SteamLibrary',
    'E:\\SteamLibrary',
  ];
  const libraryFolders = new Set<string>();
  for (const sr of steamRoots) {
    if (fs.existsSync(path.join(sr, 'steamapps'))) {
      libraryFolders.add(path.join(sr, 'steamapps'));
    }
    const vdf = path.join(sr, 'steamapps', 'libraryfolders.vdf');
    if (fs.existsSync(vdf)) {
      try {
        const raw = fs.readFileSync(vdf, 'utf8');
        const matches = raw.matchAll(/"path"\s+"([^"]+)"/g);
        for (const m of matches) {
          const libPath = m[1].replace(/\\\\/g, '\\');
          const sa = path.join(libPath, 'steamapps');
          if (fs.existsSync(sa)) libraryFolders.add(sa);
        }
      } catch {}
    }
  }

  for (const sa of libraryFolders) {
    try {
      const files = fs.readdirSync(sa);
      for (const f of files) {
        if (!/^appmanifest_\d+\.acf$/i.test(f)) continue;
        try {
          const content = fs.readFileSync(path.join(sa, f), 'utf8');
          const appId = content.match(/"appid"\s+"(\d+)"/)?.[1] || f;
          const name = content.match(/"name"\s+"([^"]+)"/)?.[1] || '';
          const installdir = content.match(/"installdir"\s+"([^"]+)"/)?.[1] || '';
          if (!name || !installdir) continue;
          if (/steamworks|proton|redistributable|wallpaper engine|soundpad|lossless scaling/i.test(name)) {
            continue;
          }
          const fullDir = path.join(sa, 'common', installdir);
          if (!fs.existsSync(fullDir)) continue;
          const norm = fullDir.toLowerCase();
          if (seenDirs.has(norm)) continue;
          seenDirs.add(norm);
          const exePath = findMainGameExe(fullDir);
          if (!exePath) continue;
          games.push({
            id: `steam-${appId}`,
            name,
            launcher: 'Steam',
            installDir: fullDir,
            exePath,
            gpuProfile: readProfile(exePath),
          });
        } catch {}
      }
    } catch {}
  }

  // 2. Epic Games Manifests
  const epicDir = 'C:\\ProgramData\\Epic\\EpicGamesLauncher\\Data\\Manifests';
  if (fs.existsSync(epicDir)) {
    try {
      for (const f of fs.readdirSync(epicDir)) {
        if (!f.endsWith('.item')) continue;
        try {
          const data = JSON.parse(fs.readFileSync(path.join(epicDir, f), 'utf8'));
          const name = String(data.DisplayName || '').trim();
          const loc = String(data.InstallLocation || '').trim();
          const launchExe = String(data.LaunchExecutable || '').trim();
          if (!name || !loc || !fs.existsSync(loc)) continue;
          const norm = loc.toLowerCase();
          if (seenDirs.has(norm)) continue;
          seenDirs.add(norm);
          const candidateExe = launchExe ? path.join(loc, launchExe) : '';
          const exePath = candidateExe && fs.existsSync(candidateExe) ? candidateExe : findMainGameExe(loc);
          if (!exePath) continue;
          games.push({
            id: `epic-${data.AppName || f}`,
            name,
            launcher: 'Epic Games',
            installDir: loc,
            exePath,
            gpuProfile: readProfile(exePath),
          });
        } catch {}
      }
    } catch {}
  }

  // 3. Riot Games, EA, Ubisoft, Rockstar, XboxGames, GOG
  const extraRoots: Array<{ dir: string; launcher: DetectedGame['launcher'] }> = [
    { dir: 'C:\\Riot Games', launcher: 'EA / Ubisoft / Rockstar' },
    { dir: 'C:\\Program Files\\EA Games', launcher: 'EA / Ubisoft / Rockstar' },
    { dir: 'C:\\Program Files (x86)\\Origin Games', launcher: 'EA / Ubisoft / Rockstar' },
    { dir: 'D:\\EA Games', launcher: 'EA / Ubisoft / Rockstar' },
    { dir: 'C:\\Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher\\games', launcher: 'EA / Ubisoft / Rockstar' },
    { dir: 'C:\\Program Files\\Ubisoft\\Ubisoft Game Launcher\\games', launcher: 'EA / Ubisoft / Rockstar' },
    { dir: 'C:\\Program Files\\Rockstar Games', launcher: 'EA / Ubisoft / Rockstar' },
    { dir: 'D:\\Rockstar Games', launcher: 'EA / Ubisoft / Rockstar' },
    { dir: 'C:\\XboxGames', launcher: 'Xbox / GOG' },
    { dir: 'D:\\XboxGames', launcher: 'Xbox / GOG' },
    { dir: 'C:\\GOG Games', launcher: 'Xbox / GOG' },
    { dir: 'D:\\GOG Games', launcher: 'Xbox / GOG' },
  ];
  for (const root of extraRoots) {
    if (!fs.existsSync(root.dir)) continue;
    try {
      for (const d of fs.readdirSync(root.dir, { withFileTypes: true })) {
        if (!d.isDirectory() || /^(riot client|launcher|social club|redist)/i.test(d.name)) continue;
        const fullDir = path.join(root.dir, d.name);
        if (seenDirs.has(fullDir.toLowerCase())) continue;
        const exePath = findMainGameExe(fullDir);
        if (!exePath) continue;
        seenDirs.add(fullDir.toLowerCase());
        games.push({
          id: `ext-${d.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: d.name,
          launcher: root.launcher,
          installDir: fullDir,
          exePath,
          gpuProfile: readProfile(exePath),
        });
      }
    } catch {}
  }

  // 4. Custom user-added games (.exe)
  const customGames = loadCustomGames();
  for (const cg of customGames) {
    if (!cg.exePath || !fs.existsSync(cg.exePath)) continue;
    games.push({
      id: cg.id,
      name: cg.name,
      launcher: 'Özel (.exe)',
      installDir: path.dirname(cg.exePath),
      exePath: cg.exePath,
      gpuProfile: readProfile(cg.exePath),
      isCustom: true,
    });
  }

  return games.sort((a, b) => a.name.localeCompare(b.name, 'tr-TR'));
}

export async function getOptimizerState(): Promise<OptimizerState> {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    $batt = @(Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue)
    $enc = Get-CimInstance Win32_SystemEnclosure -ErrorAction SilentlyContinue | Select-Object -First 1
    $cpu = Get-CimInstance Win32_Processor -ErrorAction SilentlyContinue | Select-Object -First 1
    $gpu = Get-CimInstance Win32_VideoController -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch 'Basic Display' } | Select-Object -First 1
    $cs = Get-CimInstance Win32_ComputerSystem -ErrorAction SilentlyContinue | Select-Object -First 1

    $chassis = @($enc.ChassisTypes)
    $laptopTypes = @(8,9,10,11,14,30,31,32)
    $isLaptopChassis = ($chassis | Where-Object { $laptopTypes -contains [int]$_ }).Count -gt 0
    $hasBatt = $batt.Count -gt 0
    $isLaptop = $hasBatt -or $isLaptopChassis
    $onAc = $true
    $battPct = $null
    if ($hasBatt) {
      $b = $batt[0]
      $battPct = if ($null -ne $b.EstimatedChargeRemaining) { [int]$b.EstimatedChargeRemaining } else { $null }
      $onAc = ([int]$b.BatteryStatus -eq 2 -or [int]$b.BatteryStatus -eq 6 -or [int]$b.BatteryStatus -eq 7 -or [int]$b.BatteryStatus -eq 8)
    }

    $plansRaw = (powercfg /list) -join "\`n"

    # Read custom power scheme values (AC)
    function Get-PowerAcHex([string]$sub, [string]$set) {
      try {
        $q = (powercfg /q SCHEME_CURRENT $sub $set 2>$null) -join "\`n"
        if ($q -match 'Current AC Power Setting Index:\\s*0x([0-9a-fA-F]+)') {
          return [Convert]::ToInt32($matches[1], 16)
        }
      } catch {}
      return $null
    }
    $screenSec = Get-PowerAcHex '7516b95f-f776-4464-8c53-06167f40cc99' '3c0bc021-c8a8-4e07-a973-6b14cbcb2b7e'
    $sleepSec = Get-PowerAcHex '238c9fa8-0aad-41ed-83f4-97be242c8f20' '29f6c1db-86da-48c5-9fdb-f2b67b1f44da'
    $minCpu = Get-PowerAcHex '54533251-82be-4824-96c1-47b60b740d00' '893dee8e-2bef-41e0-89c6-b55d0929964c'
    $usbSus = Get-PowerAcHex '2a737441-1930-4402-8d77-b2bebba308a3' '48e6b7a6-50f5-4782-a5d4-53bb8f07e226'

    # Read tweaks live state
    $gameMode = try { [int](Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\GameBar' -Name 'AutoGameModeEnabled' -ErrorAction Stop).AutoGameModeEnabled -eq 1 } catch { $true }
    $hags = try { [int](Get-ItemProperty -LiteralPath 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers' -Name 'HwSchMode' -ErrorAction Stop).HwSchMode -eq 2 } catch { $false }
    $classicCtx = Test-Path -LiteralPath 'HKCU:\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32'
    $noTelem = try { [int](Get-ItemProperty -LiteralPath 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection' -Name 'AllowTelemetry' -ErrorAction Stop).AllowTelemetry -eq 0 } catch { $false }
    $noBing = try { [int](Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer' -Name 'DisableSearchBoxSuggestions' -ErrorAction Stop).DisableSearchBoxSuggestions -eq 1 } catch { $false }
    $noBg = try { [int](Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications' -Name 'GlobalUserDisabled' -ErrorAction Stop).GlobalUserDisabled -eq 1 } catch { $false }
    $noMouseAccel = try { [string](Get-ItemProperty -LiteralPath 'HKCU:\\Control Panel\\Mouse' -Name 'MouseSpeed' -ErrorAction Stop).MouseSpeed -eq '0' } catch { $false }
    $noGameDvr = try { [int](Get-ItemProperty -LiteralPath 'HKCU:\\System\\GameConfigStore' -Name 'GameDVR_Enabled' -ErrorAction Stop).GameDVR_Enabled -eq 0 } catch { $false }
    $fastShut = try { [string](Get-ItemProperty -LiteralPath 'HKCU:\\Control Panel\\Desktop' -Name 'AutoEndTasks' -ErrorAction Stop).AutoEndTasks -eq '1' } catch { $false }
    $noAdvId = try { [int](Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo' -Name 'Enabled' -ErrorAction Stop).Enabled -eq 0 } catch { $false }
    $showExt = try { [int](Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced' -Name 'HideFileExt' -ErrorAction Stop).HideFileExt -eq 0 } catch { $false }
    $noWidgets = try { [int](Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced' -Name 'TaskbarDa' -ErrorAction Stop).TaskbarDa -eq 0 } catch { $false }

    # Read DirectX UserGpuPreferences
    $gpuPrefs = @{}
    $gpPath = 'HKCU:\\Software\\Microsoft\\DirectX\\UserGpuPreferences'
    if (Test-Path -LiteralPath $gpPath) {
      $props = Get-ItemProperty -LiteralPath $gpPath -ErrorAction SilentlyContinue
      if ($props) {
        foreach ($p in $props.PSObject.Properties) {
          if ($p.Name -in @('PSPath','PSParentPath','PSChildName','PSDrive','PSProvider')) { continue }
          $gpuPrefs[$p.Name] = [string]$p.Value
        }
      }
    }

    [PSCustomObject]@{
      isLaptop = [bool]$isLaptop
      hasBattery = [bool]$hasBatt
      onAcPower = [bool]$onAc
      batteryPercent = $battPct
      cpuModel = if ($cpu) { ([string]$cpu.Name).Trim() } else { 'Bilinmiyor' }
      cpuCores = if ($cpu) { [int]$cpu.NumberOfLogicalProcessors } else { 0 }
      gpuName = if ($gpu) { ([string]$gpu.Name).Trim() } else { 'Standart Ekran Bağdaştırıcısı' }
      ramTotalGb = if ($cs) { [math]::Round([double]$cs.TotalPhysicalMemory / 1GB, 1) } else { 0 }
      plansRaw = $plansRaw
      powerCustom = @{
        screenTimeoutMin = if ($null -ne $screenSec) { [int][math]::Round($screenSec / 60) } else { 15 }
        sleepTimeoutMin = if ($null -ne $sleepSec) { [int][math]::Round($sleepSec / 60) } else { 0 }
        minCpuPercent = if ($null -ne $minCpu) { [int]$minCpu } else { 5 }
        usbSelectiveSuspend = if ($null -ne $usbSus) { [bool]($usbSus -eq 1) } else { $true }
      }
      tweaks = @{
        gameMode = [bool]$gameMode
        hags = [bool]$hags
        classicContextMenu = [bool]$classicCtx
        disableTelemetry = [bool]$noTelem
        disableBingSearch = [bool]$noBing
        disableBgApps = [bool]$noBg
        disableMouseAccel = [bool]$noMouseAccel
        disableGameDvr = [bool]$noGameDvr
        fastShutdown = [bool]$fastShut
        disableAdvertisingId = [bool]$noAdvId
        showFileExtensions = [bool]$showExt
        disableWidgets = [bool]$noWidgets
      }
      gpuPrefs = $gpuPrefs
    } | ConvertTo-Json -Depth 4 -Compress
  `;

  const res = await runPowerShell(script, { timeoutMs: 20000 });
  const raw = parsePsJson<{
    isLaptop: boolean;
    hasBattery: boolean;
    onAcPower: boolean;
    batteryPercent: number | null;
    cpuModel: string;
    cpuCores: number;
    gpuName: string;
    ramTotalGb: number;
    plansRaw: string;
    powerCustom?: PowerCustomSettings;
    tweaks: Record<string, boolean>;
    gpuPrefs: Record<string, string>;
  } | null>(res.stdout, null);

  const isLaptop = Boolean(raw?.isLaptop);
  const onAcPower = raw?.onAcPower ?? true;
  const recommendedPlan: HardwareProfile['recommendedPlan'] = isLaptop
    ? onAcPower
      ? 'balanced'
      : 'saver'
    : 'ultimate';
  const recommendationText = isLaptop
    ? onAcPower
      ? 'Laptop prize bağlı algılandı: Termal ve sessizlik dengesi için Dengeli (oyunlarda Yüksek Performans) önerilir.'
      : 'Laptop pilde çalışıyor: Pil ömrünü uzatmak için Güç Tasarrufu ve arka plan uygulaması kısıtlama önerilir.'
    : 'Masaüstü sistem algılandı: Maksimum FPS ve düşük gecikme için Nihai Performans + Oyun Modu + HAGS önerilir.';

  const powerPlans: PowerPlanInfo[] = [];
  const lines = String(raw?.plansRaw || '').split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\s+\(([^)]+)\)\s*(\*)?/i);
    if (!m) continue;
    powerPlans.push({
      guid: m[1].toLowerCase(),
      name: m[2].trim(),
      active: Boolean(m[3]),
      mode: classifyPowerPlan(m[1], m[2]),
    });
  }

  const tweakState = raw?.tweaks || {};
  const tweaks: WindowsTweakItem[] = TWEAK_DEFS.map((def) => ({
    ...def,
    enabled: Boolean(tweakState[def.id]),
  }));

  const games = scanInstalledGames(raw?.gpuPrefs || {});

  // Read NVIDIA GPU live stats via nvidia-smi + shader cache size
  let nvidia: NvidiaGpuInfo | null = null;
  try {
    const nvRes = await runPowerShell(
      `$s = nvidia-smi --query-gpu=name,driver_version,temperature.gpu,fan.speed,memory.used,memory.total,power.draw,pstate --format=csv,noheader,nounits 2>$null; if ($s) { Write-Output $s }`,
      { timeoutMs: 5000 }
    );
    const firstLine = nvRes.stdout.trim().split(/\r?\n/)[0] || '';
    const parts = firstLine.split(',').map((p) => p.trim());
    if (parts.length >= 8 && parts[0]) {
      let cacheBytes = 0;
      const localApp = process.env.LOCALAPPDATA || '';
      const cacheDirs = [
        path.join(localApp, 'NVIDIA', 'DXCache'),
        path.join(localApp, 'NVIDIA', 'GLCache'),
      ];
      for (const cd of cacheDirs) {
        if (!cd || !fs.existsSync(cd)) continue;
        try {
          for (const e of fs.readdirSync(cd, { withFileTypes: true })) {
            const full = path.join(cd, e.name);
            try {
              if (e.isFile()) cacheBytes += fs.statSync(full).size;
            } catch {}
          }
        } catch {}
      }
      const settings3d = await readNvidia3DSettings();
      nvidia = {
        detected: true,
        name: parts[0],
        driverVersion: parts[1],
        tempC: Math.round(Number(parts[2]) || 0),
        fanPercent: Math.round(Number(parts[3]) || 0),
        vramUsedMb: Math.round(Number(parts[4]) || 0),
        vramTotalMb: Math.round(Number(parts[5]) || 0),
        powerWatts: Number((Number(parts[6]) || 0).toFixed(1)),
        pState: parts[7] || '—',
        shaderCacheMb: Math.round(cacheBytes / (1024 * 1024)),
        settings3d,
      };
    }
  } catch {}

  return {
    profile: {
      formFactor: isLaptop ? 'laptop' : 'desktop',
      hasBattery: Boolean(raw?.hasBattery),
      onAcPower,
      batteryPercent: raw?.batteryPercent ?? null,
      cpuModel: raw?.cpuModel || 'Bilinmiyor',
      cpuCores: raw?.cpuCores || 0,
      gpuName: raw?.gpuName || 'Bilinmiyor',
      ramTotalGb: raw?.ramTotalGb || 0,
      recommendedPlan,
      recommendationText,
    },
    powerPlans,
    powerCustom: raw?.powerCustom || {
      screenTimeoutMin: 15,
      sleepTimeoutMin: 0,
      minCpuPercent: 5,
      usbSelectiveSuspend: true,
    },
    nvidia,
    tweaks,
    games,
  };
}

export async function setPowerPlan(
  mode: 'ultimate' | 'high' | 'balanced' | 'saver'
): Promise<{ success: boolean; message: string }> {
  const script = `
    $mode = '${mode}'
    $list = (powercfg /list) -join "\`n"
    $targetGuid = ''
    if ($mode -eq 'ultimate') {
      if ($list -match '([0-9a-fA-F-]{36})\\s+\\([^)]*(Ultimate|Nihai)[^)]*\\)') {
        $targetGuid = $matches[1]
      } else {
        $dup = (powercfg -duplicatescheme ${ULTIMATE_GUID} 2>&1) -join ' '
        if ($dup -match '([0-9a-fA-F-]{36})') { $targetGuid = $matches[1] } else { $targetGuid = '${HIGH_GUID}' }
      }
    } elseif ($mode -eq 'high') {
      $targetGuid = '${HIGH_GUID}'
    } elseif ($mode -eq 'balanced') {
      $targetGuid = '${BALANCED_GUID}'
    } else {
      $targetGuid = '${SAVER_GUID}'
    }
    powercfg /setactive $targetGuid 2>&1 | Out-Null
    if ($LASTEXITCODE -eq 0) {
      Write-Output "OK:$targetGuid"
    } else {
      Write-Error "Güç planı etkinleştirilemedi ($targetGuid)"
      exit 1
    }
  `;
  const res = await runPowerShell(script, { timeoutMs: 12000 });
  if (res.code === 0 && res.stdout.includes('OK:')) {
    const names: Record<string, string> = {
      ultimate: 'Nihai Performans',
      high: 'Yüksek Performans',
      balanced: 'Dengeli',
      saver: 'Güç Tasarrufu',
    };
    return { success: true, message: `${names[mode]} güç planı etkinleştirildi.` };
  }
  return {
    success: false,
    message: (res.stderr || res.stdout).trim() || 'Güç planı değiştirilemedi (Yönetici izni gerekebilir).',
  };
}

export async function setWindowsTweak(
  id: string,
  enabled: boolean
): Promise<{ success: boolean; error?: string; requiresReboot?: boolean }> {
  let script = '';
  let requiresReboot = false;
  switch (id) {
    case 'gameMode':
      script = `
        $p = 'HKCU:\\Software\\Microsoft\\GameBar'
        if (-not (Test-Path $p)) { New-Item -Path $p -Force | Out-Null }
        Set-ItemProperty -LiteralPath $p -Name 'AutoGameModeEnabled' -Value ${enabled ? 1 : 0} -Type DWord -ErrorAction Stop
        Write-Output 'OK'
      `;
      break;
    case 'hags':
      requiresReboot = true;
      script = `
        $p = 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers'
        Set-ItemProperty -LiteralPath $p -Name 'HwSchMode' -Value ${enabled ? 2 : 1} -Type DWord -ErrorAction Stop
        Write-Output 'OK'
      `;
      break;
    case 'classicContextMenu':
      requiresReboot = false;
      script = enabled
        ? `
          $p = 'HKCU:\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\\InprocServer32'
          New-Item -Path $p -Force | Out-Null
          Set-ItemProperty -LiteralPath $p -Name '(Default)' -Value '' -ErrorAction Stop
          Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
          Write-Output 'OK'
        `
        : `
          $p = 'HKCU:\\Software\\Classes\\CLSID\\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}'
          if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction Stop }
          Stop-Process -Name explorer -Force -ErrorAction SilentlyContinue
          Write-Output 'OK'
        `;
      break;
    case 'disableTelemetry':
      script = `
        $p = 'HKLM:\\SOFTWARE\\Policies\\Microsoft\\Windows\\DataCollection'
        if (-not (Test-Path $p)) { New-Item -Path $p -Force | Out-Null }
        ${
          enabled
            ? `Set-ItemProperty -LiteralPath $p -Name 'AllowTelemetry' -Value 0 -Type DWord -ErrorAction Stop`
            : `Remove-ItemProperty -LiteralPath $p -Name 'AllowTelemetry' -ErrorAction SilentlyContinue`
        }
        Write-Output 'OK'
      `;
      break;
    case 'disableBingSearch':
      script = `
        $p = 'HKCU:\\Software\\Policies\\Microsoft\\Windows\\Explorer'
        if (-not (Test-Path $p)) { New-Item -Path $p -Force | Out-Null }
        Set-ItemProperty -LiteralPath $p -Name 'DisableSearchBoxSuggestions' -Value ${enabled ? 1 : 0} -Type DWord -ErrorAction Stop
        Write-Output 'OK'
      `;
      break;
    case 'disableBgApps':
      script = `
        $p = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\BackgroundAccessApplications'
        if (-not (Test-Path $p)) { New-Item -Path $p -Force | Out-Null }
        Set-ItemProperty -LiteralPath $p -Name 'GlobalUserDisabled' -Value ${enabled ? 1 : 0} -Type DWord -ErrorAction Stop
        Write-Output 'OK'
      `;
      break;
    case 'disableMouseAccel':
      script = `
        $p = 'HKCU:\\Control Panel\\Mouse'
        Set-ItemProperty -LiteralPath $p -Name 'MouseSpeed' -Value '${enabled ? '0' : '1'}' -ErrorAction Stop
        Set-ItemProperty -LiteralPath $p -Name 'MouseThreshold1' -Value '${enabled ? '0' : '6'}' -ErrorAction Stop
        Set-ItemProperty -LiteralPath $p -Name 'MouseThreshold2' -Value '${enabled ? '0' : '10'}' -ErrorAction Stop
        Write-Output 'OK'
      `;
      break;
    case 'disableGameDvr':
      script = `
        $p = 'HKCU:\\System\\GameConfigStore'
        if (-not (Test-Path $p)) { New-Item -Path $p -Force | Out-Null }
        Set-ItemProperty -LiteralPath $p -Name 'GameDVR_Enabled' -Value ${enabled ? 0 : 1} -Type DWord -ErrorAction Stop
        Write-Output 'OK'
      `;
      break;
    case 'fastShutdown':
      script = `
        $p = 'HKCU:\\Control Panel\\Desktop'
        Set-ItemProperty -LiteralPath $p -Name 'AutoEndTasks' -Value '${enabled ? '1' : '0'}' -ErrorAction Stop
        Set-ItemProperty -LiteralPath $p -Name 'WaitToKillAppTimeout' -Value '${enabled ? '2000' : '20000'}' -ErrorAction Stop
        Write-Output 'OK'
      `;
      break;
    case 'disableAdvertisingId':
      script = `
        $p = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\AdvertisingInfo'
        if (-not (Test-Path $p)) { New-Item -Path $p -Force | Out-Null }
        Set-ItemProperty -LiteralPath $p -Name 'Enabled' -Value ${enabled ? 0 : 1} -Type DWord -ErrorAction Stop
        Write-Output 'OK'
      `;
      break;
    case 'showFileExtensions':
      script = `
        $p = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced'
        Set-ItemProperty -LiteralPath $p -Name 'HideFileExt' -Value ${enabled ? 0 : 1} -Type DWord -ErrorAction Stop
        Write-Output 'OK'
      `;
      break;
    case 'disableWidgets':
      script = `
        $p = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\Advanced'
        Set-ItemProperty -LiteralPath $p -Name 'TaskbarDa' -Value ${enabled ? 0 : 1} -Type DWord -ErrorAction Stop
        Write-Output 'OK'
      `;
      break;
    default:
      return { success: false, error: 'Geçersiz optimizasyon ayarı.' };
  }

  const res = await runPowerShell(script, { timeoutMs: 12000 });
  if (res.code === 0 && res.stdout.includes('OK')) {
    return { success: true, requiresReboot };
  }
  return {
    success: false,
    error: (res.stderr || res.stdout).trim() || 'Ayar değiştirilemedi (Yönetici izni gerekebilir).',
  };
}

export async function setGameGpuPreference(
  exePath: string,
  profile: DetectedGame['gpuProfile']
): Promise<{ success: boolean; error?: string }> {
  if (typeof exePath !== 'string' || !path.isAbsolute(exePath) || !/\.exe$/i.test(exePath) || !fs.existsSync(exePath)) {
    return { success: false, error: 'Oyun yürütülebilir dosyası bulunamadı.' };
  }
  if (profile !== 'high' && profile !== 'eco' && profile !== 'default') {
    return { success: false, error: 'Geçersiz GPU profili.' };
  }
  const mode = profile === 'high' ? 2 : profile === 'eco' ? 1 : 0;
  const script = String.raw`
    $ErrorActionPreference = 'Stop'
    $p = 'HKCU:\Software\Microsoft\DirectX\UserGpuPreferences'
    $name = '${escapePsString(exePath)}'
    $mode = ${mode}
    if (!(Test-Path -LiteralPath $p)) {
      if (!$mode) { Write-Output 'OK'; return }
      New-Item -Path $p -Force | Out-Null
    }
    $key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey('Software\Microsoft\DirectX\UserGpuPreferences', $true)
    if (!$key) { throw 'GPU ayarlarına erişilemedi.' }
    try {
      $entry = [string]$key.GetValue($name, '')
      $parts = @($entry -split ';' | Where-Object { $_.Trim() -and $_ -notmatch '^\s*GpuPreference\s*=' })
      if ($mode) { $parts += "GpuPreference=$mode" }
      $next = if ($parts.Count) { ($parts -join ';') + ';' } else { '' }
      if ($next) { $key.SetValue($name, $next, [Microsoft.Win32.RegistryValueKind]::String) }
      else { $key.DeleteValue($name, $false) }
      if ([string]$key.GetValue($name, '') -cne $next) { throw 'GPU tercihi doğrulanamadı.' }
      Write-Output 'OK'
    } finally { $key.Close() }
  `;
  const res = await runPowerShell(script, { timeoutMs: 10000 });
  if (res.code === 0 && res.stdout.includes('OK')) {
    return { success: true };
  }
  return { success: false, error: res.stderr.trim() || 'GPU tercihi kaydedilemedi.' };
}

export async function setPowerCustomSetting(
  key: 'screenTimeoutMin' | 'sleepTimeoutMin' | 'minCpuPercent' | 'usbSelectiveSuspend',
  value: number | boolean
): Promise<{ success: boolean; error?: string }> {
  let script = '';
  if (key === 'screenTimeoutMin') {
    const mins = Math.max(0, Math.min(240, Math.round(Number(value) || 0)));
    script = `powercfg /change monitor-timeout-ac ${mins}; Write-Output 'OK'`;
  } else if (key === 'sleepTimeoutMin') {
    const mins = Math.max(0, Math.min(240, Math.round(Number(value) || 0)));
    script = `powercfg /change standby-timeout-ac ${mins}; Write-Output 'OK'`;
  } else if (key === 'minCpuPercent') {
    const pct = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
    script = `powercfg /setacvalueindex SCHEME_CURRENT 54533251-82be-4824-96c1-47b60b740d00 893dee8e-2bef-41e0-89c6-b55d0929964c ${pct}; powercfg /setactive SCHEME_CURRENT; Write-Output 'OK'`;
  } else if (key === 'usbSelectiveSuspend') {
    const v = value ? 1 : 0;
    script = `powercfg /setacvalueindex SCHEME_CURRENT 2a737441-1930-4402-8d77-b2bebba308a3 48e6b7a6-50f5-4782-a5d4-53bb8f07e226 ${v}; powercfg /setactive SCHEME_CURRENT; Write-Output 'OK'`;
  } else {
    return { success: false, error: 'Geçersiz güç ayarı.' };
  }

  const res = await runPowerShell(script, { timeoutMs: 10000 });
  if (res.code === 0 && res.stdout.includes('OK')) {
    return { success: true };
  }
  return { success: false, error: res.stderr.trim() || 'Güç ince ayarı kaydedilemedi.' };
}

export async function clearNvidiaShaderCache(): Promise<{ success: boolean; freedMb: number; removed: number; skipped: number }> {
  const localApp = process.env.LOCALAPPDATA || '';
  if (!localApp) return {success:false, freedMb:0, removed:0, skipped:0};
  let removed = 0, skipped = 0;
  const dirs = [
    path.join(localApp, 'NVIDIA', 'DXCache'),
    path.join(localApp, 'NVIDIA', 'GLCache'),
  ];
  let freedBytes = 0;
  for (const d of dirs) {
    if (!d || !fs.existsSync(d)) continue;
    try {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const full = path.join(d, e.name);
        if (!e.isFile()) continue;
        try {
          const sz = fs.statSync(full).size;
          fs.unlinkSync(full);
          removed++;
          freedBytes += sz;
        } catch {
          skipped++;
        }
      }
    } catch { skipped++; }
  }
  return { success: removed > 0 || skipped === 0, removed, skipped, freedMb: Math.round(freedBytes / (1024 * 1024)) };
}

export async function openNvidiaControlPanel(): Promise<boolean> {
  const appUri = 'shell:AppsFolder\\NVIDIACorp.NVIDIAControlPanel_56jybvy8sckqj!NVIDIACorp.NVIDIAControlPanel';
  try {
    await shell.openExternal(appUri);
    return true;
  } catch {}
  const res = await runPowerShell(
    `Start-Process 'explorer.exe' '${appUri}'; Write-Output 'OK'`,
    { timeoutMs: 8000 }
  );
  return res.code === 0 && res.stdout.includes('OK');
}

export async function openNvidiaApp(): Promise<boolean> {
  const appUri = 'shell:AppsFolder\\com.nvidia.nvapp';
  try {
    await shell.openExternal(appUri);
    return true;
  } catch {}
  const res = await runPowerShell(
    `Start-Process 'explorer.exe' '${appUri}'; Write-Output 'OK'`,
    { timeoutMs: 8000 }
  );
  return res.code === 0 && res.stdout.includes('OK');
}
