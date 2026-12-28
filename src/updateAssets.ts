import type { ReleaseAssetInfo, ReleasesReport } from './types/smp';

type Target = Pick<ReleasesReport, 'platform' | 'currentArch'>;

export function compatible(asset: ReleaseAssetInfo, target?: Target | null): boolean {
  if (!target || asset.arch !== target.currentArch) return false;
  const macZip = asset.kind === 'zip' && /-mac-/i.test(asset.name);
  if (target.platform === 'darwin') return asset.kind === 'dmg' || macZip;
  return target.platform === 'win32' && (
    asset.kind === 'setup' || asset.kind === 'portable' || (asset.kind === 'zip' && !macZip)
  );
}

export function pickUpdate(assets: ReleaseAssetInfo[] = [], target?: Target | null) {
  const matches = assets.filter(asset => compatible(asset, target));
  return matches.find(a => a.kind === 'setup' || a.kind === 'dmg')
    ?? matches.find(a => a.kind === 'portable');
}
