import {isValidPackageId} from './psRunner';

export function parseWingetTableIds(
  output: string,
  skipUnknownVersion = false
): { ids: string[]; names: string[]; installedVersions: Record<string,string>; availableVersions: Record<string, string> } {
  const ids = new Set<string>();
  const names = new Set<string>();
  const installedVersions: Record<string,string> = {};
  const availableVersions: Record<string, string> = {};
  const lines = output.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  let headerIdx = -1;
  let idStart = -1;
  let versionStart = -1;
  let availableStart = -1;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/\b(?:Id|Kimlik)\b/i.test(line) && (/\bVersion\b/.test(line) || /\bSürüm\b/.test(line) || /\bAvailable\b/.test(line))) {
      headerIdx = i;
      idStart = line.search(/\b(?:Id|Kimlik)\b/i);
      const vIdx = line.search(/\b(Version|Sürüm)\b/);
      versionStart = vIdx > idStart ? vIdx : -1;
      const aIdx = line.search(/\b(Available|Mevcut|Kullanılabilir)\b/);
      availableStart = aIdx > versionStart && versionStart !== -1 ? aIdx : -1;
      break;
    }
  }

  if (headerIdx === -1) return { ids: [], names: [], installedVersions, availableVersions: {} };

  for (let i = headerIdx + 2; i < lines.length; i++) {
    const line = lines[i];
    if (!line || line.length < idStart + 2) continue;
    if (/^\d+\s+(upgrades?|package)/i.test(line.trim())) break;
    if (/^-+$/.test(line.trim())) continue;

    const namePart = line.slice(0, idStart).trim();
    const rest = versionStart > idStart ? line.slice(idStart, versionStart).trim() : line.slice(idStart).trim().split(/\s+/)[0];
    const idToken = rest.split(/\s+/)[0]?.trim();

    if (skipUnknownVersion && versionStart !== -1 && line.length > versionStart) {
      const verSlice =
        availableStart > versionStart
          ? line.slice(versionStart, availableStart).trim()
          : line.slice(versionStart).trim().split(/\s+/)[0] || '';
      if (/^(unknown|bilinmiyor)$/i.test(verSlice) || /^<\s*/.test(verSlice)) {
        continue;
      }
      // Epic Games Launcher modern client reports 0.x while WinGet manifest is legacy 1.3.x
      if (idToken && idToken.toLowerCase() === 'epicgames.epicgameslauncher' && /^0\./.test(verSlice)) {
        continue;
      }
      // Logitech G HUB stub installer leaves the same major.minor with a stale build number in registry.
      if (idToken && idToken.toLowerCase() === 'logitech.ghub' && availableStart !== -1 && line.length > availableStart) {
        const availToken = line.slice(availableStart).trim().split(/\s+/)[0]?.trim() || '';
        const verMajorMinor = verSlice.match(/^(\d+\.\d+)\./)?.[1];
        const availMajorMinor = availToken.match(/^(\d+\.\d+)\./)?.[1];
        if (verMajorMinor && availMajorMinor && verMajorMinor === availMajorMinor) {
          continue;
        }
      }
    }

    if (idToken && isValidPackageId(idToken) && !idToken.startsWith('---')) {
      ids.add(idToken);
      const current=versionStart<0 ? '' : line.slice(versionStart,availableStart<0?undefined:availableStart).trim().split(/\s+/)[0];
      if(current && !/^(unknown|bilinmiyor|-|<|>)$/i.test(current)) installedVersions[idToken.toLowerCase()]=current;
      if (availableStart !== -1 && line.length > availableStart) {
        const availToken = line.slice(availableStart).trim().split(/\s+/)[0]?.trim();
        if (availToken && !/^(winget|msstore|unknown|bilinmiyor|-)$/i.test(availToken)) {
          availableVersions[idToken.toLowerCase()] = availToken;
        }
      }
    }
    if (namePart && namePart.length > 1) {
      names.add(namePart);
    }
  }

  return { ids: Array.from(ids), names: Array.from(names), installedVersions, availableVersions };
}
