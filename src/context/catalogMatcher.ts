import type { CatalogApp, InstalledStatusResult } from '../types/smp';

const normalize = (text:string) => text.trim().replace(/\s+/g,' ').toLowerCase();

export function createCatalogMatcher(status: InstalledStatusResult | null) {
  const ids = new Set((status?.installedIds ?? []).map(normalize));
  const names = (status?.installedNames ?? []).map(normalize);
  const upgrades = new Set((status?.upgradableIds ?? []).map(normalize));

  return (app:CatalogApp) => {
    const keys = [app.wingetId, app.normalId, app.storeId].filter(Boolean).map(normalize);
    if (keys.some(k=>ids.has(k) || upgrades.has(k))) return 'Yüklü';
    if (app.id==='Microsoft.PowerToys') {
      return names.some(n=>/^(?:microsoft )?powertoys(?: \(preview\))?(?: (?:x64|arm64|x86))?(?: v?\d+(?:\.\d+)+)?$/.test(n)) ? 'Yüklü' : null;
    }
    // A plain Node.js entry identifies the runtime, not its release channel.
    if (app.id==='OpenJS.NodeJS.LTS' &&
      (ids.has('openjs.nodejs') || names.some(n=>/^node\.js(?: v?\d+(?:\.\d+)+)?(?: \(?(?:x64|x86|arm64)\)?)?$/.test(n)))) return 'Node.js yüklü';
    if (app.id==='krisgfx9.WirelessDeviceBatteryMonitor') {
      if (names.some(n=>/^(?:batteryhub|wireless device battery monitor(?: \(batteryhub\))?)(?: v?\d+(?:\.\d+)+)?$/.test(n))) return 'Yüklü';
      if (status?.batteryHubPortable) return 'Yüklü · Taşınabilir';
      return null;
    }
    if ([app.registryName,app.name].filter(Boolean).map(normalize).some(n=>
      n.length>=3 && names.some(name=>name===n || name.startsWith(n+' ')))) return 'Yüklü';

    return null;
  };
}
