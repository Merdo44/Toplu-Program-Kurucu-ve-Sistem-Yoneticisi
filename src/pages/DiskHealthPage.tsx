import {diskLevel,diskAdvice,useDiskReports} from '../context/DiskReports';
import { version as APP_VERSION } from '../../package.json';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileJson,
  HardDrive,
  Info,
  Loader2,
  RefreshCw,
  Timer,
} from 'lucide-react';
import { DiskHealthInfo, SmartAttribute } from '../types/smp';
import { useApp } from '../context/AppContext';
import { SkeletonLoader } from '../components/SkeletonLoader';

const AUTO_REFRESH_OPTIONS: Array<{ ms: number; label: string }> = [
  { ms: 0, label: 'Kapalı' },
  { ms: 30000, label: '30 sn' },
  { ms: 60000, label: '1 dk' },
  { ms: 300000, label: '5 dk' },
];

const StatusOrb: React.FC<{
  status: SmartAttribute['status'];
  size?: 'sm' | 'md';
}> = ({ status, size = 'sm' }) => {
  const dim = size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';
  const styleMap: Record<SmartAttribute['status'], string> = {
    good: 'bg-gradient-to-br from-sky-200 via-sky-400 to-blue-600 shadow-[0_0_8px_rgba(56,189,248,0.65)] ring-1 ring-sky-200/70',
    caution:
      'bg-gradient-to-br from-amber-100 via-amber-400 to-orange-600 shadow-[0_0_8px_rgba(251,191,36,0.65)] ring-1 ring-amber-200/70',
    bad: 'bg-gradient-to-br from-rose-200 via-rose-500 to-red-700 shadow-[0_0_8px_rgba(244,63,94,0.7)] ring-1 ring-rose-200/70',
    unknown:
      'bg-gradient-to-br from-slate-200 via-slate-400 to-slate-600 shadow-[0_0_4px_rgba(148,163,184,0.35)] ring-1 ring-slate-300/50',
  };
  return (
    <span
      className={`inline-block rounded-full shrink-0 relative ${dim} ${styleMap[status]}`}
      aria-hidden="true"
    >
      <span className="absolute top-[18%] left-[20%] w-[34%] h-[28%] rounded-full bg-white/75 blur-[0.3px]" />
    </span>
  );
};

function formatTemp(tempC: number | null, unit: 'C' | 'F'): string {
  if (tempC === null || !Number.isFinite(tempC)) return '—';
  if (unit === 'F') {
    return `${Math.round((tempC * 9) / 5 + 32)} °F`;
  }
  return `${Math.round(tempC)} °C`;
}

function maskSerial(serial: string, hidden: boolean): string {
  if (!hidden || !serial || serial === '—') return serial || '—';
  if (serial.length <= 4) return '••••';
  return `${serial.slice(0, 2)}${'•'.repeat(Math.max(4, serial.length - 4))}${serial.slice(-2)}`;
}

function buildTextReport(
  disks: DiskHealthInfo[],
  unit: 'C' | 'F',
  rawMode: 'hex' | 'dec',
  hideSerial: boolean,
  appVersion = APP_VERSION
): string {
  const lines: string[] = [];
  lines.push('----------------------------------------------------------------------------');
  lines.push(`System Manager Pro v${appVersion} - Disk Sağlığı & S.M.A.R.T. Raporu`);
  lines.push(`Oluşturulma: ${new Date().toLocaleString('tr-TR')}`);
  lines.push('----------------------------------------------------------------------------');
  for (const d of disks) {
    lines.push('');
    lines.push(`(${String(d.diskNumber + 1).padStart(2, '0')}) ${d.model} : ${d.sizeGbFormatted}`);
    lines.push('----------------------------------------------------------------------------');
    lines.push(`   Sağlık Durumu : ${d.healthLabel}${d.healthPercent !== null ? ` (${d.healthPercent} %)` : ''}`);
    lines.push(`        Sıcaklık : ${formatTemp(d.temperatureC, unit)}`);
    lines.push(`  Aygıt Yazılımı : ${d.firmware}`);
    lines.push(`   Seri Numarası : ${maskSerial(d.serialNumber, hideSerial)}`);
    lines.push(`        Arabirim : ${d.interfaceType}`);
    lines.push(`    Aktarım Kipi : ${d.transferMode}`);
    lines.push(`    Sürücü Harfi : ${d.driveLetters}`);
    lines.push(`        Standart : ${d.standard}`);
    lines.push(`      Özellikler : ${d.features}`);
    lines.push(
      `  Okunan Toplamı : ${d.totalHostReadsGb !== null ? `${d.totalHostReadsGb} GB` : '—'}`
    );
    lines.push(
      ` Yazılan Toplamı : ${d.totalHostWritesGb !== null ? `${d.totalHostWritesGb} GB` : '—'}`
    );
    lines.push(`   Çevirme Oranı : ${d.rotationRate}`);
    lines.push(
      `Çalıştırılma S.  : ${d.powerOnCount !== null ? `${d.powerOnCount} kez` : '—'}`
    );
    lines.push(
      `  Çalışma Süresi : ${d.powerOnHours !== null ? `${d.powerOnHours} saat` : '—'}`
    );
    if (d.attributes.length > 0) {
      lines.push('');
      lines.push('-- S.M.A.R.T. --------------------------------------------------------------');
      lines.push('Kod  Öznitelik Adı                                      Ham Değer');
      for (const a of d.attributes) {
        const val = rawMode === 'hex' ? a.rawHex : a.rawDec;
        const namePad = a.name.padEnd(46, ' ');
        lines.push(`${a.id.padEnd(4, ' ')} ${namePad} ${val}${a.humanValue ? ` (${a.humanValue})` : ''}`);
      }
    }
  }
  return lines.join('\n');
}

const SMART_DESCRIPTIONS: Record<string, string> = {
  '01': 'Disk denetleyicisinden gelen kritik donanım, yedek alan veya sıcaklık uyarı bayrağı. 0 olması sağlıklıdır.',
  '02': 'Tüm sıcaklık sensörlerinden hesaplanan birleşik sürücü sıcaklığı.',
  '03': 'Kalan kullanılabilir yedek NAND blok oranı (%). Eşiğin altına inmesi kritik kabul edilir.',
  '04': 'Üreticinin belirlediği minimum yedek alan eşiği (%).',
  '05': 'Tahmini NAND ömrü kullanım yüzdesi. 100 - Kullanma Yüzdesi = Sağlık %.',
  '06': 'Ana bilgisayardan okunan toplam veri birimi (1 birim = 512.000 bayt).',
  '07': 'Ana bilgisayardan yazılan toplam veri birimi (1 birim = 512.000 bayt).',
  '08': 'Sürücüye gönderilen toplam okuma komutu sayısı.',
  '09': 'Sürücüye gönderilen toplam yazma komutu sayısı.',
  '0A': 'Denetleyicinin G/Ç komutlarını işlemekle meşgul olduğu toplam süre (dakika).',
  '0B': 'Sürücünün toplam güç açma/kapama döngüsü sayısı.',
  '0C': 'Sürücünün toplam enerjilendirilmiş (çalışır) süresi (saat).',
  '0D': 'Düzenli kapatma komutu gelmeden gerçekleşen ani güç kesintisi sayısı.',
  '0E': 'Okunan/yazılan veride kurtarılamayan medya ve veri bütünlüğü hatası sayısı.',
  '0F': 'Sürücü yaşamı boyunca hata günlüğüne kaydedilen toplam kayıt sayısı.',
  '10': 'Uyarı sıcaklık eşiğinin üzerinde geçirilen toplam süre (dakika).',
  '11': 'Kritik sıcaklık eşiğinin üzerinde geçirilen toplam süre (dakika).',
  '12': 'NVMe denetleyici veya birincil bölge sıcaklık sensörü (Sensör 1).',
  '13': 'NVMe NAND bellek / ikincil bölge sıcaklık sensörü (Sensör 2).',
  '05_ATA': 'Bozulduğu için yedek alana taşınan sektör sayısı.',
  C5: 'Kararsız ve yeniden eşlenmeyi bekleyen sektör sayısı.',
  C6: 'Donanım tarafından düzeltilemeyen okuma/yazma sektör sayısı.',
  C7: 'Kablo veya SATA arayüzü kaynaklı CRC iletişim hatası sayısı.',
  E7: 'Üretici tarafından raporlanan kalan tahmini SSD ömrü (%).',
};

function formatTrDecimal(value: number, digits = 1): string {
  return value.toLocaleString('tr-TR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function formatGbWithTb(gb: number | null): string {
  if (gb === null || !Number.isFinite(gb)) return '----';
  const tb = gb / 1000;
  return `${Math.round(gb).toLocaleString('tr-TR')} GB (${formatTrDecimal(tb, 1)} TB)`;
}

function formatPowerOnDuration(hours: number): string {
  const days = Math.floor(hours / 24);
  const remHours = Math.round(hours % 24);
  const years = Math.floor(days / 365);
  const months = Math.floor((days % 365) / 30);
  const parts: string[] = [];
  if (years > 0) parts.push(`${years} yıl`);
  if (months > 0) parts.push(`${months} ay`);
  const approx = parts.length > 0 ? ` (~${parts.join(' ')})` : '';
  return `${days.toLocaleString('tr-TR')} gün ${remHours} saat${approx}`;
}

const HoverTip: React.FC<{
  content: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  align?: 'left' | 'right' | 'center';
}> = ({ content, children, className = '', align = 'center' }) => {
  const alignCls =
    align === 'right'
      ? 'right-0'
      : align === 'left'
      ? 'left-0'
      : 'left-1/2 -translate-x-1/2';
  return (
    <div className={`relative group ${className}`}>
      {children}
      {content && (
        <div
          role="tooltip"
          className={`pointer-events-none opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all duration-150 absolute z-30 bottom-full mb-2 ${alignCls} w-max max-w-[280px] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-card)] px-3 py-2 text-[11px] leading-relaxed text-[var(--text-primary)] shadow-2xl`}
        >
          {content}
        </div>
      )}
    </div>
  );
};

const SpecRow: React.FC<{
  label: string;
  value: string;
  mono?: boolean;
  tooltip?: React.ReactNode;
}> = ({ label, value, mono = false, tooltip }) => (
  <HoverTip content={tooltip} align="right" className="w-full">
    <div className="flex items-center gap-2 min-w-0">
      <span className="text-[11px] font-medium text-[var(--text-secondary)] w-[112px] shrink-0 text-right truncate">
        {label}
      </span>
      <div
        className={`flex-1 min-w-0 px-2.5 py-1 rounded-md border border-[var(--border-subtle)] bg-black/[0.04] dark:bg-black/30 text-[12px] text-[var(--text-primary)] truncate ${
          mono ? 'font-mono tracking-wide' : ''
        } ${tooltip ? 'cursor-help hover:border-sky-500/45 transition-colors' : ''}`}
        title={typeof tooltip === 'string' ? tooltip : value}
      >
        {value}
      </div>
    </div>
  </HoverTip>
);

type AlertGroup = {
  direction: 'up' | 'down' | 'visible';
  level: 'bad' | 'caution';
  count: number;
  index: number;
};

function SmartAlerts({scroll, attributes}: {
  scroll: React.RefObject<HTMLDivElement>;
  attributes: SmartAttribute[];
}) {
  const { settings } = useApp();
  const en = settings.language === 'en';
  const [groups,setGroups] = useState<AlertGroup[]>([]);

  useEffect(() => {
    const box = scroll.current;
    const table = box?.querySelector('table');
    if (!box || !table || !attributes.some(a=>a.status==='bad' || a.status==='caution')) {
      setGroups([]);
      return;
    }
    const rows = Array.from(table.tBodies[0].rows);
    const alerts = rows.filter(row=>row.dataset.alert);
    const measure = () => {
      const top = table.tHead!.getBoundingClientRect().bottom;
      const bottom = box.getBoundingClientRect().top + box.clientHeight;
      const next: AlertGroup[] = [];
      for (const row of alerts) {
        const rect = row.getBoundingClientRect();
        const direction = rect.top < top-1 ? 'up' : rect.bottom > bottom+1 ? 'down' : 'visible';
        const level = row.dataset.alert === 'bad' ? 'bad' : 'caution';
        const group = next.find(g=>g.direction===direction && g.level===level);
        if (!group) next.push({direction, level, count:1, index:row.sectionRowIndex});
        else {
          group.count++;
          if (direction==='up') group.index=row.sectionRowIndex;
        }
      }
      setGroups(prev => prev.length===next.length && prev.every((g,i)=>
        g.direction===next[i].direction && g.level===next[i].level &&
        g.count===next[i].count && g.index===next[i].index) ? prev : next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(table);
    box.addEventListener('scroll',measure,{passive:true});
    return () => {
      observer.disconnect();
      box.removeEventListener('scroll',measure);
    };
  },[attributes,scroll]);

  if (!groups.length) return null;
  const jump = (index:number) => {
    const box = scroll.current;
    const table = box?.querySelector('table');
    const row = table?.tBodies[0].rows[index];
    if (!box || !table || !row) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth';
    const bounds = box.getBoundingClientRect();
    const header = table.tHead?.getBoundingClientRect().height ?? 0;
    const rect = row.getBoundingClientRect();
    const top = box.scrollTop + rect.top - bounds.top - header - (box.clientHeight-header-rect.height)/2;
    row.focus({preventScroll:true});
    box.scrollTo({top,behavior});

    // Only reveal the panel if it is clipped by main. Never scroll the window.
    const main = box.closest('main');
    if (!main) return;
    const viewport = main.getBoundingClientRect();
    const panelTop = box.parentElement!.getBoundingClientRect().top;
    const shift = bounds.bottom > viewport.bottom ? bounds.bottom-viewport.bottom :
      Math.min(0,panelTop-viewport.top);
    if (shift) main.scrollBy({top:shift,behavior});
  };
  return (
    <div data-smart-alerts="" className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-[var(--border-subtle)]">
      <span className="mr-auto text-xs font-semibold text-[var(--text-secondary)]">
        {en ? 'S.M.A.R.T. alerts' : 'S.M.A.R.T. uyarıları'}
      </span>
      {groups.map(({direction,level,count,index})=>{
        const critical = level==='bad';
        const Arrow = direction==='up' ? ArrowUp : ArrowDown;
        const label = en ? (critical ? 'critical' : count===1 ? 'warning' : 'warnings') : (critical ? 'kritik' : 'uyarı');
        const position = direction==='up' ? (en?'Above':'Yukarıda') :
          direction==='down' ? (en?'Below':'Aşağıda') : (en?'In view':'Ekranda');
        return (
          <button key={level+direction} type="button" data-level={level} data-direction={direction}
            title={attributes[index]?.name} onClick={()=>jump(index)}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
              critical ? 'border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-800 dark:text-rose-300'
                : 'border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-900 dark:text-amber-300'
            }`}>
            <span className={`h-2 w-2 rounded-full ${critical?'bg-rose-500':'bg-amber-400'}`} />
            {position} · {count} {label}
            {direction!=='visible' && <Arrow aria-hidden="true" className="w-3.5 h-3.5" />}
          </button>
        );
      })}
    </div>
  );
}

function alertName(d:DiskHealthInfo,a:SmartAttribute) {
  if (d.smartProtocol==='nvme') {
    if (a.id==='10') return 'Yüksek sıcaklıkta geçen süre';
    if (a.id==='11') return 'Kritik sıcaklıkta geçen süre';
    if (a.name.startsWith('Temperature Sensor')) return a.name.replace('Temperature Sensor','Sıcaklık sensörü');
  }
  return a.name;
}

function DiskInsights({disk,unit}:{disk:DiskHealthInfo;unit:'C'|'F'}) {
  const {samples}=useDiskReports();
  const rows=samples[disk.diskNumber];
  const temps=(rows??[]).flatMap(r=>r.temp===null?[]:[r.temp]);
  const health=(rows??[]).filter(r=>r.health!==null);
  const date=(at:number)=>new Date(at).toLocaleString('tr-TR',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'});
  const alerts=disk.attributes.filter(a=>a.status==='bad'||a.status==='caution')
    .sort((a,b)=>Number(b.status==='bad')-Number(a.status==='bad'));
  const level=diskLevel(disk);
  return (
    <div className="mx-5 mb-4 space-y-3">
      {level && <div data-disk-advice="" className="space-y-2">
        {(alerts.length?alerts:[undefined]).map(a=>{
          const bad=(a?.status??level)==='bad';
          return <div key={a?.id??'disk'} className={`rounded-xl border px-4 py-3 text-xs ${bad?'bg-rose-500/5 border-rose-500/30':'bg-amber-500/5 border-amber-500/30'}`}>
            <strong className={bad?'text-rose-800 dark:text-rose-300':'text-amber-900 dark:text-amber-300'}>
              {bad?'Kritik uyarı':'Uyarı'} · {a ? a.id+' · '+alertName(disk,a) : disk.healthLabel}
            </strong>
            <p className="mt-1 leading-relaxed text-[var(--text-primary)]">{diskAdvice(disk,a)}</p>
          </div>;
        })}
      </div>}
      <details data-disk-history="" className="rounded-xl border border-[var(--border-subtle)] text-xs">
        <summary className="py-3 px-4 cursor-pointer font-semibold">
          Sağlık ve sıcaklık geçmişi
          {rows && <span className="ml-2 font-normal text-[var(--text-secondary)]">{rows.length} ölçüm</span>}
        </summary>
        <div className="px-4 pb-3 space-y-3">
          {!rows ? <p>Disk kimliği ayırt edilemediği için geçmiş kaydedilmiyor.</p> : <>
            <div className="grid grid-cols-3 gap-2">
              {['En düşük','Ortalama','En yüksek'].map((label,i)=>{
                const temp=temps.length?[Math.min(...temps),temps.reduce((a,b)=>a+b,0)/temps.length,Math.max(...temps)][i]:null;
                return <div key={label} className="rounded-lg bg-[var(--bg-panel)] px-3 py-2">
                  <span className="text-[var(--text-secondary)]">{label}</span>
                  <strong className="block mt-1 text-base tabular-nums">{temp===null?'—':formatTemp(temp,unit)}</strong>
                </div>;
              })}
            </div>
            {health.length>=2 ? <>
              <div className="flex justify-between"><strong>Disk sağlığı</strong>
                <span>%{health[0].health} → %{health[health.length-1].health}</span>
              </div>
              <svg role="img" aria-label="Ölçüm sırasına göre disk sağlığı, yüzde 0 ile 100 arası" viewBox="0 0 600 110" preserveAspectRatio="none" className="w-full h-24 text-sky-700 dark:text-sky-400">
                {[5,55,105].map(y=><path key={y} d={`M0 ${y}H600`} stroke="currentColor" opacity=".2" />)}
                <polyline fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" strokeWidth="2.5"
                  points={health.map((r,i)=>`${i*600/(health.length-1)},${105-r.health!}`).join(' ')} />
              </svg>
              <div className="flex justify-between"><span>{date(health[0].at)}</span><span>{date(health[health.length-1].at)}</span></div>
            </> : <p>{health.length?'Grafik ikinci sağlık ölçümünden sonra görünür.':'Disk sağlık yüzdesi bildirmedi.'}</p>}
            <p className="text-[var(--text-secondary)]">Disk okunduğunda kaydedilen son 100 ölçüm. Eksik değerler ortalamaya katılmaz.</p>
          </>}
        </div>
      </details>
    </div>
  );
}

export const DiskHealthPage: React.FC = () => {
  const { pushToast, releasesReport } = useApp();
  const appVersion = releasesReport?.currentVersion || APP_VERSION;
  const smartScroll = React.useRef<HTMLDivElement>(null);
  const {disks,loading,loadError,refresh,selected,setSelected,problem}=useDiskReports();
  const [tempUnit, setTempUnit] = useState<'C' | 'F'>('C');
  const [rawMode, setRawMode] = useState<'hex' | 'dec'>('hex');
  const [hideSerial, setHideSerial] = useState(false);
  const [autoRefreshIdx, setAutoRefreshIdx] = useState(0);

  const loadDisks = useCallback(async (notify=false,force=true)=>{
    try {
      const list=await refresh(force);
      if (notify) pushToast('Disk S.M.A.R.T. verileri yenilendi','success',list.length+' fiziksel disk okundu.');
    } catch (error) {
      if (notify) pushToast('Disk bilgileri alınamadı','error',String(error));
    }
  },[refresh,pushToast]);

  useEffect(()=>{ void loadDisks(false,false); },[loadDisks]);

  // F5 refresh shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'F5') {
        e.preventDefault();
        loadDisks(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [loadDisks]);

  // Auto-refresh interval
  useEffect(() => {
    const ms = AUTO_REFRESH_OPTIONS[autoRefreshIdx]?.ms ?? 0;
    if (ms <= 0) return;
    const t = setInterval(() => loadDisks(false), ms);
    return () => clearInterval(t);
  }, [autoRefreshIdx, loadDisks]);

  const activeDisk = disks.find(d=>d.diskNumber===selected) ?? problem ?? disks[0];

  const handleCopyReport = async () => {
    if (disks.length === 0) return;
    const report = buildTextReport(disks, tempUnit, rawMode, hideSerial, appVersion);
    try {
      await navigator.clipboard.writeText(report);
      pushToast('Rapor panoya kopyalandı', 'success', 'CrystalDiskInfo biçiminde kopyalandı.');
    } catch {
      pushToast('Panoya kopyalanamadı', 'warning');
    }
  };

  const handleExport = async (ext: 'txt' | 'json') => {
    if (!window.smp?.diskHealth || disks.length === 0) return;
    const content =
      ext === 'json'
        ? JSON.stringify(
            disks.map((d) => ({
              ...d,
              serialNumber: hideSerial ? maskSerial(d.serialNumber, true) : d.serialNumber,
            })),
            null,
            2
          )
        : buildTextReport(disks, tempUnit, rawMode, hideSerial, appVersion);
    const res = await window.smp.diskHealth.export(content, ext);
    if (res?.saved) {
      pushToast('Rapor dışa aktarıldı', 'success', res.path);
    }
  };

  const healthCardClasses = (status: DiskHealthInfo['healthStatus']) => {
    switch (status) {
      case 'good':
        return 'from-sky-300 via-sky-400 to-blue-500 border-sky-200/80 text-slate-950 shadow-[0_6px_22px_rgba(14,165,233,0.35)]';
      case 'caution':
        return 'from-amber-200 via-amber-400 to-orange-500 border-amber-200/80 text-slate-950 shadow-[0_6px_22px_rgba(245,158,11,0.35)]';
      case 'bad':
        return 'from-rose-300 via-rose-500 to-red-600 border-rose-200/80 text-white shadow-[0_6px_22px_rgba(244,63,94,0.4)]';
      default:
        return 'from-slate-300 via-slate-400 to-slate-500 border-slate-200/60 text-slate-950 shadow-md';
    }
  };

  const tempPillClasses = (tempC: number | null) => {
    if (tempC === null) {
      return 'from-slate-300 via-slate-400 to-slate-500 border-slate-200/60 text-slate-950';
    }
    if (tempC >= 60) {
      return 'from-rose-300 via-rose-500 to-red-600 border-rose-200/80 text-white shadow-[0_6px_20px_rgba(244,63,94,0.38)]';
    }
    if (tempC >= 50) {
      return 'from-amber-200 via-amber-400 to-orange-500 border-amber-200/80 text-slate-950 shadow-[0_6px_20px_rgba(245,158,11,0.35)]';
    }
    return 'from-sky-200 via-sky-400 to-cyan-500 border-sky-200/80 text-slate-950 shadow-[0_6px_20px_rgba(14,165,233,0.35)]';
  };

  const autoOpt = AUTO_REFRESH_OPTIONS[autoRefreshIdx];

  return (
    <div className="space-y-4">
      {/* Header & CrystalDiskInfo Toolbar */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight flex items-center gap-2.5">
            <HardDrive className="w-6 h-6 text-sky-400" />
            <span>Disk Sağlığı & S.M.A.R.T.</span>
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            CrystalDiskInfo tarzı canlı S.M.A.R.T., sıcaklık, ömür, okuma/yazma ve PCIe bağlantı monitörü
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => loadDisks(true)}
            disabled={loading}
            title="Yenile (F5)"
            className="glass-card px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-sky-500/40 disabled:opacity-50 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-sky-400' : ''}`} />
            Yenile
          </button>

          <button
            onClick={() => setAutoRefreshIdx((i) => (i + 1) % AUTO_REFRESH_OPTIONS.length)}
            title="Otomatik yenileme aralığı"
            className={`glass-card px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition ${
              autoOpt.ms > 0
                ? 'border-sky-500/40 text-sky-600 dark:text-sky-300'
                : 'hover:border-sky-500/30'
            }`}
          >
            <Timer className="w-3.5 h-3.5" />
            <span>Oto: {autoOpt.label}</span>
          </button>

          <button
            onClick={() => setTempUnit((u) => (u === 'C' ? 'F' : 'C'))}
            className="glass-card px-2.5 py-1.5 rounded-xl text-xs font-semibold font-mono hover:border-sky-500/40 transition"
          >
            °{tempUnit}
          </button>

          <button
            onClick={() => setRawMode((m) => (m === 'hex' ? 'dec' : 'hex'))}
            className="glass-card px-2.5 py-1.5 rounded-xl text-xs font-semibold font-mono hover:border-sky-500/40 transition"
          >
            {rawMode.toUpperCase()}
          </button>

          <button
            onClick={() => setHideSerial((h) => !h)}
            title="Seri numarasını gizle / göster"
            className="glass-card px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-sky-500/40 transition"
          >
            {hideSerial ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>{hideSerial ? 'Seri Göster' : 'Seri Gizle'}</span>
          </button>

          <button
            onClick={handleCopyReport}
            disabled={disks.length === 0}
            className="glass-card px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-sky-500/40 disabled:opacity-40 transition"
          >
            <Copy className="w-3.5 h-3.5" />
            Kopyala
          </button>

          <button
            onClick={() => handleExport('txt')}
            disabled={disks.length === 0}
            className="glass-card px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-sky-500/40 disabled:opacity-40 transition"
          >
            <Download className="w-3.5 h-3.5" />
            .txt
          </button>

          <button
            onClick={() => handleExport('json')}
            disabled={disks.length === 0}
            className="glass-card px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 hover:border-sky-500/40 disabled:opacity-40 transition"
          >
            <FileJson className="w-3.5 h-3.5" />
            .json
          </button>
        </div>
      </div>

      {loading && disks.length === 0 ? (
        <SkeletonLoader variant="disk" label="S.M.A.R.T. ve NVMe sensör verileri okunuyor..." />
      ) : loadError ? (
        <div className="glass-card rounded-2xl p-10 text-center text-sm text-rose-400">
          {loadError}
        </div>
      ) : !activeDisk ? (
        <div className="glass-card rounded-2xl p-10 text-center text-sm text-[var(--text-muted)]">
          Fiziksel disk bulunamadı.
        </div>
      ) : (
        <div className="glass-card rounded-2xl overflow-hidden border border-[var(--border-subtle)]">
          {/* Top CrystalDiskInfo Disk Selector Tab Strip */}
          <div className="flex items-stretch overflow-x-auto border-b border-[var(--border-subtle)] bg-black/[0.03] dark:bg-black/25 px-2 pt-2 gap-1.5">
            {disks.map((d) => {
              const selected = d === activeDisk;
              return (
                <button
                  key={`${d.diskNumber}-${d.serialNumber}`}
                  onClick={() => setSelected(d.diskNumber)}
                  className={`relative min-w-[116px] px-3.5 py-2 rounded-t-xl flex flex-col items-center justify-center gap-0.5 transition border border-b-0 ${
                    selected
                      ? 'bg-[var(--bg-card)] border-sky-500/40 text-[var(--text-primary)]'
                      : 'bg-transparent border-transparent text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)]'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <StatusOrb status={diskLevel(d) ?? d.healthStatus} size="sm" />
                    <span className="text-[11px] font-semibold">{diskLevel(d) ? (diskLevel(d)==='bad'?'Kritik uyarı':'Uyarı') : d.healthLabel}</span>
                  </div>
                  <div className="text-xs font-bold tabular-nums">
                    {formatTemp(d.temperatureC, tempUnit)}
                  </div>
                  <div className="text-[10px] font-mono text-[var(--text-muted)] truncate max-w-[130px]">
                    {d.driveLetters !== '—' ? d.driveLetters : `Disk ${d.diskNumber}`}
                  </div>
                  {selected && (
                    <span className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--sel-solid)] rounded-full" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Drive Title Banner */}
          <div className="px-6 pt-5 pb-3 text-center">
            <h2 className="text-2xl sm:text-[26px] font-display font-bold tracking-tight text-[var(--text-primary)]">
              {activeDisk.model}{' '}
              <span className="text-[var(--text-muted)] font-normal">:</span>{' '}
              <span className="tabular-nums">{activeDisk.sizeGbFormatted}</span>
            </h2>
          </div>

          {/* CrystalDiskInfo 3-Column Spec Grid */}
          <div className="px-6 pb-5 grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Left Column: Health & Temperature Glossy Badges */}
            <div className="lg:col-span-2 flex flex-row lg:flex-col items-center justify-center gap-4">
              {(() => {
                const wearAttr = activeDisk.attributes.find((a) => a.id === '05');
                const spareAttr = activeDisk.attributes.find((a) => a.id === '03');
                const threshAttr = activeDisk.attributes.find((a) => a.id === '04');
                const healthTip =
                  activeDisk.smartProtocol === 'nvme'
                    ? `Kullanma Yüzdesi: ${wearAttr?.humanValue || '—'} · Kalan Yedek: ${
                        spareAttr?.humanValue || '—'
                      } (Eşik: ${threshAttr?.humanValue || '—'})`
                    : `Durum: ${activeDisk.healthLabel}${
                        activeDisk.healthPercent !== null ? ` (%${activeDisk.healthPercent})` : ''
                      }`;
                return (
                  <HoverTip content={healthTip} align="left" className="w-full max-w-[164px]">
                    <div className="w-full text-center cursor-help">
                      <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">
                        Genel sağlık durumu
                      </div>
                      <div
                        data-disk-badge={activeDisk.healthStatus}
                        className={`relative overflow-hidden rounded-lg border bg-gradient-to-b py-3.5 px-2.5 ${healthCardClasses(
                          activeDisk.healthStatus
                        )}`}
                      >
                        <div className="absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
                        <div className="relative text-lg font-extrabold leading-tight drop-shadow-sm">
                          {activeDisk.healthLabel}
                        </div>
                        {activeDisk.healthPercent !== null && (
                          <div className="relative text-3xl font-black tracking-tight tabular-nums leading-none mt-1">
                            {activeDisk.healthPercent} %
                          </div>
                        )}
                      </div>
                    </div>
                  </HoverTip>
                );
              })()}

              {(() => {
                const sensorAttrs = activeDisk.attributes.filter(
                  (a) => a.name.startsWith('Temperature Sensor')
                );
                const sensorText =
                  sensorAttrs.length > 0
                    ? sensorAttrs
                        .map(
                          (s, i) =>
                            `Sensör ${i + 1}: ${
                              s.humanValue && s.humanValue.endsWith('°C')
                                ? formatTemp(
                                    Number(s.humanValue.replace(/[^0-9-]/g, '')),
                                    tempUnit
                                  )
                                : s.humanValue || '—'
                            }`
                        )
                        .join(' · ')
                    : '';
                const tempTip =
                  activeDisk.temperatureC !== null
                    ? `${formatTemp(activeDisk.temperatureC, tempUnit === 'C' ? 'F' : 'C')}${
                        sensorText ? ` · ${sensorText}` : ''
                      }`
                    : undefined;
                const tempTone =
                  activeDisk.temperatureC === null
                    ? 'unknown'
                    : activeDisk.temperatureC >= 60
                    ? 'hot'
                    : activeDisk.temperatureC >= 50
                    ? 'warm'
                    : 'cool';
                return (
                  <HoverTip content={tempTip} align="left" className="w-full max-w-[164px]">
                    <div className="w-full text-center cursor-help">
                      <div className="text-[11px] font-medium text-[var(--text-secondary)] mb-1.5">
                        Sıcaklık
                      </div>
                      <div
                        data-disk-temp={tempTone}
                        className={`relative overflow-hidden rounded-full border bg-gradient-to-b py-2 px-3 ${tempPillClasses(
                          activeDisk.temperatureC
                        )}`}
                      >
                        <div className="absolute inset-x-2 top-0 h-1/2 rounded-full bg-gradient-to-b from-white/25 to-transparent pointer-events-none" />
                        <div className="relative text-lg font-extrabold tabular-nums">
                          {formatTemp(activeDisk.temperatureC, tempUnit)}
                        </div>
                      </div>
                    </div>
                  </HoverTip>
                );
              })()}
            </div>

            {/* Center Column: 7 CrystalDiskInfo Spec Rows */}
            <div className="lg:col-span-6 space-y-1.5">
              <SpecRow label="Aygıt Yazılımı" value={activeDisk.firmware} mono />
              <SpecRow
                label="Seri Numarası"
                value={maskSerial(activeDisk.serialNumber, hideSerial)}
                mono
              />
              <SpecRow label="Arabirim" value={activeDisk.interfaceType} />
              <SpecRow label="Aktarım Kipi" value={activeDisk.transferMode} mono />
              <SpecRow label="Sürücü Harfi" value={activeDisk.driveLetters} mono />
              <SpecRow label="Standart" value={activeDisk.standard} />
              <SpecRow label="Özellikler" value={activeDisk.features} />
            </div>

            {/* Right Column: 5 CrystalDiskInfo Counters */}
            <div className="lg:col-span-4 space-y-1.5">
              {(() => {
                const daysActive =
                  activeDisk.powerOnHours && activeDisk.powerOnHours > 0
                    ? activeDisk.powerOnHours / 24
                    : 0;
                const readTip =
                  activeDisk.totalHostReadsGb !== null ? (
                    <div className="space-y-0.5">
                      <div className="font-semibold text-sky-600 dark:text-sky-300">
                        Okunan Toplamı
                      </div>
                      <div>
                        {formatTrDecimal(activeDisk.totalHostReadsGb / 1000, 2)} TB ·{' '}
                        {formatTrDecimal(activeDisk.totalHostReadsGb / 1024, 2)} TiB
                      </div>
                      {daysActive > 0 && (
                        <div className="text-[var(--text-muted)]">
                          Ortalama:{' '}
                          {formatTrDecimal(activeDisk.totalHostReadsGb / daysActive, 1)} GB/gün
                        </div>
                      )}
                    </div>
                  ) : undefined;
                const writeTip =
                  activeDisk.totalHostWritesGb !== null ? (
                    <div className="space-y-0.5">
                      <div className="font-semibold text-sky-600 dark:text-sky-300">
                        Yazılan Toplamı
                      </div>
                      <div>
                        {formatTrDecimal(activeDisk.totalHostWritesGb / 1000, 2)} TB ·{' '}
                        {formatTrDecimal(activeDisk.totalHostWritesGb / 1024, 2)} TiB
                      </div>
                      {daysActive > 0 && (
                        <div className="text-[var(--text-muted)]">
                          Ortalama:{' '}
                          {formatTrDecimal(activeDisk.totalHostWritesGb / daysActive, 1)} GB/gün
                        </div>
                      )}
                    </div>
                  ) : undefined;
                const powerCountTip =
                  activeDisk.powerOnCount !== null &&
                  activeDisk.powerOnCount > 0 &&
                  activeDisk.powerOnHours !== null
                    ? `Ortalama: ~${formatTrDecimal(
                        activeDisk.powerOnHours / activeDisk.powerOnCount,
                        1
                      )} saat / açılış`
                    : undefined;
                const powerHoursTip =
                  activeDisk.powerOnHours !== null
                    ? formatPowerOnDuration(activeDisk.powerOnHours)
                    : undefined;

                return (
                  <>
                    <SpecRow
                      label="Okunan Toplamı"
                      value={formatGbWithTb(activeDisk.totalHostReadsGb)}
                      mono
                      tooltip={readTip}
                    />
                    <SpecRow
                      label="Yazılan Toplamı"
                      value={formatGbWithTb(activeDisk.totalHostWritesGb)}
                      mono
                      tooltip={writeTip}
                    />
                    <SpecRow label="Çevirme Oranı" value={activeDisk.rotationRate} mono />
                    <SpecRow
                      label="Çalıştırılma Sayısı"
                      value={
                        activeDisk.powerOnCount !== null
                          ? `${activeDisk.powerOnCount.toLocaleString('tr-TR')} kez`
                          : '----'
                      }
                      mono
                      tooltip={powerCountTip}
                    />
                    <SpecRow
                      label="Çalışma Süresi"
                      value={
                        activeDisk.powerOnHours !== null
                          ? `${activeDisk.powerOnHours.toLocaleString('tr-TR')} saat`
                          : '----'
                      }
                      mono
                      tooltip={powerHoursTip}
                    />
                  </>
                );
              })()}
            </div>
          </div>

          {activeDisk.note && (
            <div className="mx-6 mb-4 px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center gap-2 text-xs text-amber-700 dark:text-amber-300">
              <Info className="w-4 h-4 shrink-0" />
              <span>{activeDisk.note}</span>
            </div>
          )}

          <DiskInsights disk={activeDisk} unit={tempUnit} />
          {/* S.M.A.R.T. Attributes Table */}
          <div key={activeDisk.diskNumber} className="border-t border-[var(--border-subtle)] bg-black/[0.02] dark:bg-black/20">
            <SmartAlerts scroll={smartScroll} attributes={activeDisk.attributes} />
            <div ref={smartScroll} className="max-h-[calc(100vh-445px)] min-h-[260px] overflow-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-[var(--bg-panel)] backdrop-blur-xl border-b border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--text-secondary)]">
                  <tr>
                    <th className="py-2 pl-4 pr-2 w-10 text-center" aria-label="Durum" />
                    <th className="py-2 px-2 w-14">Kod</th>
                    <th className="py-2 px-3">Öznitelik Adı</th>
                    {activeDisk.smartProtocol === 'ata' && (
                      <>
                        <th className="py-2 px-2 w-20 text-right">Şimdiki</th>
                        <th className="py-2 px-2 w-20 text-right">En Kötü</th>
                        <th className="py-2 px-2 w-16 text-right">Eşik</th>
                      </>
                    )}
                    <th className="py-2 px-3 w-36 text-right">Değer</th>
                    <th className="py-2 pl-3 pr-5 w-44 text-right">Ham Değer</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-[12px]">
                  {activeDisk.attributes.length === 0 ? (
                    <tr>
                      <td
                        colSpan={activeDisk.smartProtocol === 'ata' ? 8 : 5}
                        className="py-10 text-center text-[var(--text-muted)]"
                      >
                        Bu disk için okunabilir S.M.A.R.T. özniteliği bulunamadı.
                      </td>
                    </tr>
                  ) : (
                    activeDisk.attributes.map((attr) => {
                      const alert = attr.status==='bad' || attr.status==='caution' ? attr.status : undefined;
                      const rawDisplay = rawMode === 'hex' ? attr.rawHex : attr.rawDec;
                      const attrDesc =
                        SMART_DESCRIPTIONS[
                          activeDisk.smartProtocol === 'ata' && attr.id === '05'
                            ? '05_ATA'
                            : attr.id
                        ];
                      return (
                        <tr
                          key={attr.id}
                          data-alert={alert}
                          tabIndex={alert ? -1 : undefined}
                          title={attrDesc || attr.name}
                          className={`transition-colors cursor-help outline-offset-[-2px] ${
                            alert==='bad' ? 'bg-rose-500/10 focus:bg-rose-500/20 focus:outline focus:outline-rose-500'
                            : alert==='caution' ? 'bg-amber-500/10 focus:bg-amber-500/20 focus:outline focus:outline-amber-500'
                            : 'hover:bg-sky-500/[0.08]'
                          }`}
                        >
                          <td className="py-1.5 pl-4 pr-2 text-center">
                            {alert && <span className="sr-only">{alert==='bad' ? 'Kritik' : 'Uyarı'}</span>}
                            <StatusOrb status={attr.status} size="sm" />
                          </td>
                          <td className="py-1.5 px-2 font-mono font-semibold text-[var(--text-secondary)]">
                            {attr.id}
                          </td>
                          <td className="py-1.5 px-3 text-[var(--text-primary)] font-medium">
                            {attr.name}
                          </td>
                          {activeDisk.smartProtocol === 'ata' && (
                            <>
                              <td className="py-1.5 px-2 font-mono text-right tabular-nums text-[var(--text-secondary)]">
                                {attr.current ?? '—'}
                              </td>
                              <td className="py-1.5 px-2 font-mono text-right tabular-nums text-[var(--text-secondary)]">
                                {attr.worst ?? '—'}
                              </td>
                              <td className="py-1.5 px-2 font-mono text-right tabular-nums text-[var(--text-secondary)]">
                                {attr.threshold ?? '—'}
                              </td>
                            </>
                          )}
                          <td className="py-1.5 px-3 text-right tabular-nums text-sky-700 dark:text-sky-300 font-medium">
                            {attr.id === '02' || attr.name.startsWith('Temperature Sensor')
                              ? attr.humanValue && attr.humanValue.endsWith('°C')
                                ? formatTemp(
                                    Number(attr.humanValue.replace(/[^0-9-]/g, '')),
                                    tempUnit
                                  )
                                : attr.humanValue || '—'
                              : attr.humanValue || '—'}
                          </td>
                          <td className="py-1.5 pl-3 pr-5 font-mono text-right tabular-nums text-[var(--text-primary)] tracking-wider">
                            {rawDisplay}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
