import fs from 'fs';
import os from 'os';
import path from 'path';
import { parsePsJson, runCommand } from './psRunner';

export interface SmartAttribute {
  id: string;
  name: string;
  status: 'good' | 'caution' | 'bad' | 'unknown';
  current?: number;
  worst?: number;
  threshold?: number;
  rawHex: string;
  rawDec: string;
  humanValue?: string;
}

export interface DiskHealthInfo {
  diskNumber: number;
  model: string;
  sizeBytes: number;
  sizeGbFormatted: string;
  driveLetters: string;
  healthStatus: 'good' | 'caution' | 'bad' | 'unknown';
  healthLabel: string;
  healthPercent: number | null;
  temperatureC: number | null;
  firmware: string;
  serialNumber: string;
  interfaceType: string;
  transferMode: string;
  standard: string;
  features: string;
  totalHostReadsGb: number | null;
  totalHostWritesGb: number | null;
  rotationRate: string;
  powerOnCount: number | null;
  powerOnHours: number | null;
  smartProtocol: 'nvme' | 'ata' | 'none';
  attributes: SmartAttribute[];
  note?: string;
}

const ATA_ATTR_NAMES: Record<string, string> = {
  '01': 'Okuma Hata Oranı',
  '03': 'Dönme Başlama Süresi',
  '04': 'Başlatma / Durdurma Sayısı',
  '05': 'Yeniden Ayrılan Sektör Sayısı',
  '07': 'Arama Hata Oranı',
  '09': 'Enerjilendirilmiş Saat Sayısı',
  '0A': 'Yeniden Dönme Deneme Sayısı',
  '0C': 'Enerji Döngüsü Sayısı',
  'B8': 'Uçtan Uca Hata',
  'BB': 'Raporlanan Düzeltilemez Hatalar',
  'BC': 'Komut Zaman Aşımı',
  'BD': 'Yüksek Uçuş Yazmaları',
  'BE': 'Hava Akışı Sıcaklığı',
  'BF': 'G-Sense Hata Oranı',
  'C0': 'Kapanışta Geri Çekme Sayısı',
  'C1': 'Yükleme / Boşaltma Döngü Sayısı',
  'C2': 'Sıcaklık',
  'C3': 'Donanım ECC Kurtarma',
  'C4': 'Yeniden Tahsis Olay Sayısı',
  'C5': 'Bekleyen Sektör Sayısı',
  'C6': 'Düzeltilemeyen Sektör Sayısı',
  'C7': 'UltraDMA CRC Hata Sayısı',
  'E7': 'Kalan SSD Ömrü',
  'F1': 'Toplam Yazılan LBA (Host)',
  'F2': 'Toplam Okunan LBA (Host)',
};

const DISK_HEALTH_CSHARP = `
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;

public class SmpDiskSmartHelper {
    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Auto)]
    static extern IntPtr CreateFile(
        string lpFileName,
        uint dwDesiredAccess,
        uint dwShareMode,
        IntPtr lpSecurityAttributes,
        uint dwCreationDisposition,
        uint dwFlagsAndAttributes,
        IntPtr hTemplateFile
    );

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool DeviceIoControl(
        IntPtr hDevice,
        uint dwIoControlCode,
        IntPtr lpInBuffer,
        uint nInBufferSize,
        IntPtr lpOutBuffer,
        uint nOutBufferSize,
        out uint lpBytesReturned,
        IntPtr lpOverlapped
    );

    [DllImport("kernel32.dll", SetLastError = true)]
    static extern bool CloseHandle(IntPtr hObject);

    const uint IOCTL_STORAGE_QUERY_PROPERTY = 0x002D1400;
    const uint FILE_SHARE_READ = 1;
    const uint FILE_SHARE_WRITE = 2;
    const uint OPEN_EXISTING = 3;

    public class NvmeResult {
        public bool ok;
        public int errorCode;
        public byte criticalWarning;
        public int temperatureC;
        public byte availableSpare;
        public byte spareThreshold;
        public byte percentUsed;
        public ulong dataUnitsRead;
        public ulong dataUnitsWritten;
        public ulong hostReadCommands;
        public ulong hostWriteCommands;
        public ulong controllerBusyTime;
        public ulong powerCycles;
        public ulong powerOnHours;
        public ulong unsafeShutdowns;
        public ulong mediaErrors;
        public ulong errorLogEntries;
        public uint warningCompTempTime;
        public uint criticalCompTempTime;
        public int[] tempSensors;
        public bool hasIdentify;
        public string serialNumber;
        public string modelNumber;
        public string firmware;
        public int verMajor;
        public int verMinor;
        public bool hasTrim;
        public bool hasVwc;
    }

    static ulong ReadU64(byte[] buf, int offset) {
        if (buf == null || offset + 8 > buf.Length) return 0UL;
        return BitConverter.ToUInt64(buf, offset);
    }

    static bool QueryNvme(IntPtr h, int dataType, int requestValue, int payloadLen, out byte[] payload, out int err) {
        payload = null;
        err = 0;
        int bufSize = 8 + 40 + payloadLen;
        IntPtr buf = Marshal.AllocHGlobal(bufSize);
        try {
            for (int i = 0; i < bufSize; i++) Marshal.WriteByte(buf, i, 0);
            // STORAGE_PROPERTY_QUERY: PropertyId=49 (StorageAdapterProtocolSpecificProperty), QueryType=0
            Marshal.WriteInt32(buf, 0, 49);
            Marshal.WriteInt32(buf, 4, 0);
            // STORAGE_PROTOCOL_SPECIFIC_DATA starts at offset 8
            Marshal.WriteInt32(buf, 8, 3);              // ProtocolTypeNvme
            Marshal.WriteInt32(buf, 12, dataType);      // 1=Identify, 2=LogPage
            Marshal.WriteInt32(buf, 16, requestValue);  // 1=Controller, 2=HealthInfo
            Marshal.WriteInt32(buf, 20, 0);             // SubValue
            Marshal.WriteInt32(buf, 24, 40);            // ProtocolDataOffset
            Marshal.WriteInt32(buf, 28, payloadLen);    // ProtocolDataLength

            uint returned;
            bool ok = DeviceIoControl(h, IOCTL_STORAGE_QUERY_PROPERTY, buf, (uint)bufSize, buf, (uint)bufSize, out returned, IntPtr.Zero);
            if (!ok) {
                err = Marshal.GetLastWin32Error();
                return false;
            }
            int dataOff = 8 + Marshal.ReadInt32(buf, 24);
            int avail = (int)returned - dataOff;
            if (avail < 64) {
                err = -1;
                return false;
            }
            int copyLen = Math.Min(payloadLen, avail);
            payload = new byte[payloadLen];
            Marshal.Copy(IntPtr.Add(buf, dataOff), payload, 0, copyLen);
            return true;
        } finally {
            Marshal.FreeHGlobal(buf);
        }
    }

    public static NvmeResult ReadNvme(int diskNum) {
        NvmeResult res = new NvmeResult();
        res.ok = false;
        res.tempSensors = new int[8];
        IntPtr h = CreateFile(@"\\\\.\\PhysicalDrive" + diskNum, 0, FILE_SHARE_READ | FILE_SHARE_WRITE, IntPtr.Zero, OPEN_EXISTING, 0, IntPtr.Zero);
        if (h == new IntPtr(-1)) {
            res.errorCode = Marshal.GetLastWin32Error();
            return res;
        }
        try {
            byte[] logBuf;
            int err;
            if (!QueryNvme(h, 2, 2, 512, out logBuf, out err)) {
                res.errorCode = err;
                return res;
            }
            res.ok = true;
            res.criticalWarning = logBuf[0];
            ushort tempK = BitConverter.ToUInt16(logBuf, 1);
            res.temperatureC = tempK > 0 ? ((int)tempK - 273) : -999;
            res.availableSpare = logBuf[3];
            res.spareThreshold = logBuf[4];
            res.percentUsed = logBuf[5];
            res.dataUnitsRead = ReadU64(logBuf, 32);
            res.dataUnitsWritten = ReadU64(logBuf, 48);
            res.hostReadCommands = ReadU64(logBuf, 64);
            res.hostWriteCommands = ReadU64(logBuf, 80);
            res.controllerBusyTime = ReadU64(logBuf, 96);
            res.powerCycles = ReadU64(logBuf, 112);
            res.powerOnHours = ReadU64(logBuf, 128);
            res.unsafeShutdowns = ReadU64(logBuf, 144);
            res.mediaErrors = ReadU64(logBuf, 160);
            res.errorLogEntries = ReadU64(logBuf, 176);
            res.warningCompTempTime = BitConverter.ToUInt32(logBuf, 192);
            res.criticalCompTempTime = BitConverter.ToUInt32(logBuf, 196);
            for (int i = 0; i < 8; i++) {
                ushort sk = BitConverter.ToUInt16(logBuf, 200 + (i * 2));
                res.tempSensors[i] = sk > 0 ? ((int)sk - 273) : 0;
            }

            byte[] idBuf;
            int idErr;
            if (QueryNvme(h, 1, 1, 4096, out idBuf, out idErr)) {
                res.hasIdentify = true;
                res.serialNumber = Encoding.ASCII.GetString(idBuf, 4, 20).Trim();
                res.modelNumber = Encoding.ASCII.GetString(idBuf, 24, 40).Trim();
                res.firmware = Encoding.ASCII.GetString(idBuf, 64, 8).Trim();
                res.verMajor = BitConverter.ToUInt16(idBuf, 82);
                res.verMinor = idBuf[81];
                ushort oncs = BitConverter.ToUInt16(idBuf, 520);
                byte vwc = idBuf[525];
                res.hasTrim = (oncs & 4) != 0;
                res.hasVwc = (vwc & 1) != 0;
            }
            return res;
        } finally {
            CloseHandle(h);
        }
    }
}
`;

interface RawNvmeData {
  ok: boolean;
  errorCode: number;
  criticalWarning: number;
  temperatureC: number;
  availableSpare: number;
  spareThreshold: number;
  percentUsed: number;
  dataUnitsRead: number;
  dataUnitsWritten: number;
  hostReadCommands: number;
  hostWriteCommands: number;
  controllerBusyTime: number;
  powerCycles: number;
  powerOnHours: number;
  unsafeShutdowns: number;
  mediaErrors: number;
  errorLogEntries: number;
  warningCompTempTime: number;
  criticalCompTempTime: number;
  tempSensors: number[];
  hasIdentify: boolean;
  serialNumber?: string;
  modelNumber?: string;
  firmware?: string;
  verMajor?: number;
  verMinor?: number;
  hasTrim?: boolean;
  hasVwc?: boolean;
}

interface RawAtaAttr {
  id: number;
  current: number;
  worst: number;
  threshold: number;
  rawValue: number;
  rawHex: string;
}

interface RawReliabilityData {
  temperature?: number | null;
  temperatureMax?: number | null;
  wear?: number | null;
  powerOnHours?: number | null;
  startStopCycleCount?: number | null;
  readErrorsTotal?: number | null;
  writeErrorsTotal?: number | null;
}

interface RawDiskRecord {
  diskNumber: number;
  friendlyName: string;
  serialNumber: string;
  firmwareVersion: string;
  mediaType: string;
  busType: string;
  sizeBytes: number;
  healthStatus: string;
  spindleSpeed: number;
  driveLetters: string;
  pcieCurrentSpeed?: number | null;
  pcieCurrentWidth?: number | null;
  pcieMaxSpeed?: number | null;
  pcieMaxWidth?: number | null;
  nvme?: RawNvmeData | null;
  ataAttrs?: RawAtaAttr[] | null;
  reliability?: RawReliabilityData | null;
}

function toHex14(value: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  return safe.toString(16).toUpperCase().padStart(14, '0');
}

function formatTrNum(value: number): string {
  return Math.round(value).toLocaleString('tr-TR');
}

function formatDecimalGb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0,0 GB';
  return `${(bytes / 1e9).toFixed(1).replace('.', ',')} GB`;
}

function pcieGenLabel(speed?: number | null): string {
  switch (speed) {
    case 1:
      return '1.0';
    case 2:
      return '2.0';
    case 3:
      return '3.0';
    case 4:
      return '4.0';
    case 5:
      return '5.0';
    case 6:
      return '6.0';
    default:
      return '';
  }
}

function formatTransferMode(d: RawDiskRecord): string {
  if (d.busType?.toUpperCase() === 'NVME') {
    const curGen = pcieGenLabel(d.pcieCurrentSpeed);
    const maxGen = pcieGenLabel(d.pcieMaxSpeed);
    const curW = d.pcieCurrentWidth && d.pcieCurrentWidth > 0 ? `x${d.pcieCurrentWidth}` : '';
    const maxW = d.pcieMaxWidth && d.pcieMaxWidth > 0 ? `x${d.pcieMaxWidth}` : '';
    const cur = curGen && curW ? `PCIe ${curGen} ${curW}` : '';
    const max = maxGen && maxW ? `PCIe ${maxGen} ${maxW}` : '';
    if (cur && max) return `${cur} | ${max}`;
    if (cur) return cur;
    if (max) return max;
    return 'NVM Express';
  }
  if (d.busType?.toUpperCase() === 'SATA') return 'SATA/600 | SATA/600';
  if (d.busType?.toUpperCase() === 'USB') return 'USB 3.x';
  return d.busType || '----';
}

function formatInterfaceName(busType: string): string {
  const b = (busType || '').toUpperCase();
  if (b === 'NVME') return 'NVM Express';
  if (b === 'SATA') return 'Serial ATA';
  if (b === 'SAS') return 'SAS';
  if (b === 'USB') return 'USB (UASP)';
  return busType || 'Bilinmiyor';
}

function buildNvmeInfo(d: RawDiskRecord, nvme: RawNvmeData): DiskHealthInfo {
  const tempC = nvme.temperatureC > -100 && nvme.temperatureC < 200 ? nvme.temperatureC : null;
  const tempK = tempC !== null ? tempC + 273 : 0;
  const healthPercent = Math.max(0, Math.min(100, 100 - (nvme.percentUsed || 0)));
  const totalHostReadsGb = Math.round(((nvme.dataUnitsRead || 0) * 512000) / 1073741824);
  const totalHostWritesGb = Math.round(((nvme.dataUnitsWritten || 0) * 512000) / 1073741824);

  let healthStatus: DiskHealthInfo['healthStatus'] = 'good';
  if (nvme.criticalWarning > 0 || healthPercent <= 10 || nvme.availableSpare < nvme.spareThreshold) {
    healthStatus = 'bad';
  } else if (healthPercent <= 25 || (nvme.mediaErrors || 0) > 0) {
    healthStatus = 'caution';
  }
  const healthLabel =
    healthStatus === 'good'
      ? 'İyi'
      : healthStatus === 'caution'
      ? 'Dikkat'
      : healthStatus === 'bad'
      ? 'Kötü'
      : 'Bilinmiyor';

  const featuresList = ['S.M.A.R.T.'];
  if (nvme.hasIdentify) {
    if (nvme.hasTrim) featuresList.push('TRIM');
    if (nvme.hasVwc) featuresList.push('VolatileWriteCache');
  }

  const attributes: SmartAttribute[] = [
    {
      id: '01',
      name: 'Kritik Uyarı',
      status: nvme.criticalWarning > 0 ? 'bad' : 'good',
      rawHex: toHex14(nvme.criticalWarning),
      rawDec: String(nvme.criticalWarning),
      humanValue: nvme.criticalWarning > 0 ? `Uyarı (${nvme.criticalWarning})` : 'Yok',
    },
    {
      id: '02',
      name: 'Birleşik Sıcaklık',
      status: tempC !== null && tempC >= 70 ? 'bad' : tempC !== null && tempC >= 60 ? 'caution' : 'good',
      rawHex: toHex14(tempK),
      rawDec: String(tempK),
      humanValue: tempC !== null ? `${tempC} °C` : '—',
    },
    {
      id: '03',
      name: 'Kullanılabilecek Yedek',
      status:
        nvme.availableSpare < nvme.spareThreshold
          ? 'bad'
          : nvme.availableSpare <= nvme.spareThreshold + 10
          ? 'caution'
          : 'good',
      rawHex: toHex14(nvme.availableSpare),
      rawDec: String(nvme.availableSpare),
      humanValue: `${nvme.availableSpare} %`,
    },
    {
      id: '04',
      name: 'Kullanılabilecek Yedek Eşiği',
      status: 'good',
      rawHex: toHex14(nvme.spareThreshold),
      rawDec: String(nvme.spareThreshold),
      humanValue: `${nvme.spareThreshold} %`,
    },
    {
      id: '05',
      name: 'Kullanma Yüzdesi',
      status: nvme.percentUsed >= 90 ? 'bad' : nvme.percentUsed >= 75 ? 'caution' : 'good',
      rawHex: toHex14(nvme.percentUsed),
      rawDec: String(nvme.percentUsed),
      humanValue: `${nvme.percentUsed} %`,
    },
    {
      id: '06',
      name: 'Okunan Veri Birimi',
      status: 'good',
      rawHex: toHex14(nvme.dataUnitsRead),
      rawDec: String(nvme.dataUnitsRead),
      humanValue: `${formatTrNum(totalHostReadsGb)} GB`,
    },
    {
      id: '07',
      name: 'Yazılan Veri Birimi',
      status: 'good',
      rawHex: toHex14(nvme.dataUnitsWritten),
      rawDec: String(nvme.dataUnitsWritten),
      humanValue: `${formatTrNum(totalHostWritesGb)} GB`,
    },
    {
      id: '08',
      name: 'Okuma Komutu Sayısı',
      status: 'good',
      rawHex: toHex14(nvme.hostReadCommands),
      rawDec: String(nvme.hostReadCommands),
      humanValue: formatTrNum(nvme.hostReadCommands),
    },
    {
      id: '09',
      name: 'Yazma Komutu Sayısı',
      status: 'good',
      rawHex: toHex14(nvme.hostWriteCommands),
      rawDec: String(nvme.hostWriteCommands),
      humanValue: formatTrNum(nvme.hostWriteCommands),
    },
    {
      id: '0A',
      name: 'Denetçi Meşgul Süresi',
      status: 'good',
      rawHex: toHex14(nvme.controllerBusyTime),
      rawDec: String(nvme.controllerBusyTime),
      humanValue: `${formatTrNum(nvme.controllerBusyTime)} dk`,
    },
    {
      id: '0B',
      name: 'Enerji Döngüsü Sayısı',
      status: 'good',
      rawHex: toHex14(nvme.powerCycles),
      rawDec: String(nvme.powerCycles),
      humanValue: `${formatTrNum(nvme.powerCycles)} kez`,
    },
    {
      id: '0C',
      name: 'Enerjilendirilmiş Saat Sayısı',
      status: 'good',
      rawHex: toHex14(nvme.powerOnHours),
      rawDec: String(nvme.powerOnHours),
      humanValue: `${formatTrNum(nvme.powerOnHours)} saat`,
    },
    {
      id: '0D',
      name: 'Güvenli Olmayan Kapatma Sayısı',
      status: 'good',
      rawHex: toHex14(nvme.unsafeShutdowns),
      rawDec: String(nvme.unsafeShutdowns),
      humanValue: `${formatTrNum(nvme.unsafeShutdowns)} kez`,
    },
    {
      id: '0E',
      name: 'Ortam ve Veri Bütünlüğü Hata Sayısı',
      status: nvme.mediaErrors > 0 ? 'caution' : 'good',
      rawHex: toHex14(nvme.mediaErrors),
      rawDec: String(nvme.mediaErrors),
      humanValue: `${formatTrNum(nvme.mediaErrors)} hata`,
    },
    {
      id: '0F',
      name: 'Hata Bilgileri Günlüğü Kayıtlarının Sayısı',
      status: 'good',
      rawHex: toHex14(nvme.errorLogEntries),
      rawDec: String(nvme.errorLogEntries),
      humanValue: `${formatTrNum(nvme.errorLogEntries)} kayıt`,
    },
    {
      id: '10',
      name: 'Warning Composite Temperature Time',
      status: nvme.warningCompTempTime > 0 ? 'caution' : 'good',
      rawHex: toHex14(nvme.warningCompTempTime),
      rawDec: String(nvme.warningCompTempTime),
      humanValue: `${formatTrNum(nvme.warningCompTempTime)} dk`,
    },
    {
      id: '11',
      name: 'Critical Composite Temperature Time',
      status: nvme.criticalCompTempTime > 0 ? 'bad' : 'good',
      rawHex: toHex14(nvme.criticalCompTempTime),
      rawDec: String(nvme.criticalCompTempTime),
      humanValue: `${formatTrNum(nvme.criticalCompTempTime)} dk`,
    },
  ];

  const sensors = Array.isArray(nvme.tempSensors) ? nvme.tempSensors : [];
  for (let i = 0; i < sensors.length; i++) {
    const sc = sensors[i];
    if (i === 0 ? sc > -100 && sc !== 0 && sc < 200 : sc > 0 && sc < 200) {
      const sk = sc + 273;
      const hexId = (0x12 + i).toString(16).toUpperCase();
      attributes.push({
        id: hexId,
        name: `Temperature Sensor ${i + 1}`,
        status: sc >= 70 ? 'bad' : sc >= 60 ? 'caution' : 'good',
        rawHex: toHex14(sk),
        rawDec: String(sk),
        humanValue: `${sc} °C`,
      });
    }
  }

  return {
    diskNumber: d.diskNumber,
    model: (nvme.hasIdentify && nvme.modelNumber) || d.friendlyName || `Disk ${d.diskNumber}`,
    sizeBytes: d.sizeBytes,
    sizeGbFormatted: formatDecimalGb(d.sizeBytes),
    driveLetters: d.driveLetters || '—',
    healthStatus,
    healthLabel,
    healthPercent,
    temperatureC: tempC,
    firmware: (nvme.hasIdentify && nvme.firmware) || d.firmwareVersion || '—',
    serialNumber: (nvme.hasIdentify && nvme.serialNumber) || d.serialNumber || '—',
    interfaceType: formatInterfaceName(d.busType),
    transferMode: formatTransferMode(d),
    standard:
      nvme.hasIdentify && nvme.verMajor
        ? `NVM Express ${nvme.verMajor}.${nvme.verMinor ?? 0}`
        : 'NVM Express',
    features: featuresList.join(', '),
    totalHostReadsGb,
    totalHostWritesGb,
    rotationRate: '---- (SSD)',
    powerOnCount: nvme.powerCycles ?? null,
    powerOnHours: nvme.powerOnHours ?? null,
    smartProtocol: 'nvme',
    attributes,
  };
}

function buildFallbackDiskInfo(d: RawDiskRecord): DiskHealthInfo {
  const rel = d.reliability || null;
  const ataAttrs = Array.isArray(d.ataAttrs) ? d.ataAttrs : [];

  let tempC: number | null =
    rel && typeof rel.temperature === 'number' && rel.temperature > 0 && rel.temperature < 150
      ? Math.round(rel.temperature)
      : null;
  let powerOnHours: number | null =
    rel && typeof rel.powerOnHours === 'number' && rel.powerOnHours >= 0
      ? Math.round(rel.powerOnHours)
      : null;
  let powerOnCount: number | null =
    rel && typeof rel.startStopCycleCount === 'number' && rel.startStopCycleCount >= 0
      ? Math.round(rel.startStopCycleCount)
      : null;
  let healthPercent: number | null =
    rel && typeof rel.wear === 'number' && rel.wear >= 0 && rel.wear <= 100
      ? Math.max(0, Math.min(100, 100 - Math.round(rel.wear)))
      : null;

  const attributes: SmartAttribute[] = [];
  let hasBad = false;
  let hasCaution = false;

  for (const a of ataAttrs) {
    const idHex = a.id.toString(16).toUpperCase().padStart(2, '0');
    const name = ATA_ATTR_NAMES[idHex] || `S.M.A.R.T. Özniteliği (${idHex})`;
    let status: SmartAttribute['status'] = 'good';
    if (a.threshold > 0 && a.current <= a.threshold) {
      status = 'bad';
      hasBad = true;
    } else if ((idHex === '05' || idHex === 'C5' || idHex === 'C6') && a.rawValue > 0) {
      status = 'caution';
      hasCaution = true;
    }

    let humanValue: string | undefined;
    if (idHex === 'C2' || idHex === 'BE') {
      const t = a.rawValue & 0xff;
      if (t > 0 && t < 120) {
        humanValue = `${t} °C`;
        if (tempC === null) tempC = t;
      }
    } else if (idHex === '09') {
      humanValue = `${formatTrNum(a.rawValue)} saat`;
      if (powerOnHours === null) powerOnHours = a.rawValue;
    } else if (idHex === '0C') {
      humanValue = `${formatTrNum(a.rawValue)} kez`;
      if (powerOnCount === null) powerOnCount = a.rawValue;
    } else if (idHex === 'E7' && a.current > 0 && a.current <= 100) {
      humanValue = `${a.current} %`;
      if (healthPercent === null) healthPercent = a.current;
    }

    attributes.push({
      id: idHex,
      name,
      status,
      current: a.current,
      worst: a.worst,
      threshold: a.threshold,
      rawHex: (a.rawHex || toHex14(a.rawValue)).toUpperCase().padStart(14, '0'),
      rawDec: String(a.rawValue),
      humanValue,
    });
  }

  let healthStatus: DiskHealthInfo['healthStatus'] = 'unknown';
  const winHealth = (d.healthStatus || '').toLowerCase();
  if (hasBad || winHealth === 'unhealthy') healthStatus = 'bad';
  else if (hasCaution || winHealth === 'warning') healthStatus = 'caution';
  else if (winHealth === 'healthy') healthStatus = 'good';

  const healthLabel =
    healthStatus === 'good'
      ? 'İyi'
      : healthStatus === 'caution'
      ? 'Dikkat'
      : healthStatus === 'bad'
      ? 'Kötü'
      : 'Bilinmiyor';

  const isSsd = (d.mediaType || '').toUpperCase() === 'SSD';
  const rotationRate = isSsd
    ? '---- (SSD)'
    : d.spindleSpeed && d.spindleSpeed > 0
    ? `${d.spindleSpeed} RPM`
    : '----';

  return {
    diskNumber: d.diskNumber,
    model: d.friendlyName || `Disk ${d.diskNumber}`,
    sizeBytes: d.sizeBytes,
    sizeGbFormatted: formatDecimalGb(d.sizeBytes),
    driveLetters: d.driveLetters || '—',
    healthStatus,
    healthLabel,
    healthPercent,
    temperatureC: tempC,
    firmware: d.firmwareVersion || '—',
    serialNumber: d.serialNumber || '—',
    interfaceType: formatInterfaceName(d.busType),
    transferMode: formatTransferMode(d),
    standard: (d.busType || '').toUpperCase() === 'SATA' ? 'ACS-3 | ATA8-ACS' : d.busType || '—',
    features: isSsd ? 'S.M.A.R.T., TRIM' : 'S.M.A.R.T.',
    totalHostReadsGb: null,
    totalHostWritesGb: null,
    rotationRate,
    powerOnCount,
    powerOnHours,
    smartProtocol: ataAttrs.length > 0 ? 'ata' : 'none',
    attributes,
    note:
      ataAttrs.length === 0
        ? 'Bu disk için ayrıntılı S.M.A.R.T. verisi sınırlı. Yönetici yetkisi gerekebilir.'
        : undefined,
  };
}

export async function getDiskHealthList(): Promise<DiskHealthInfo[]> {
  const script = `
    $ErrorActionPreference = 'SilentlyContinue'
    try {
      Add-Type -TypeDefinition @'
${DISK_HEALTH_CSHARP}
'@ -ErrorAction Stop
    } catch {}

    # Read PCIe link properties from NVMe/Storage controllers
    $pcieInfo = @()
    $ctrls = Get-PnpDevice -Class SCSIAdapter -Status OK -ErrorAction SilentlyContinue |
      Where-Object { $_.InstanceId -like 'PCI\\*' -and $_.FriendlyName -match 'NVM|Samsung|Storage|Express|RAID' }
    foreach ($c in $ctrls) {
      $props = Get-PnpDeviceProperty -InstanceId $c.InstanceId -KeyName '{3AB22E31-8264-4B4E-9AF5-A8D2D8E33E62} 9','{3AB22E31-8264-4B4E-9AF5-A8D2D8E33E62} 10','{3AB22E31-8264-4B4E-9AF5-A8D2D8E33E62} 11','{3AB22E31-8264-4B4E-9AF5-A8D2D8E33E62} 12' -ErrorAction SilentlyContinue
      $map = @{}
      foreach ($p in $props) {
        if ($p.KeyName -eq 'DEVPKEY_PciDevice_CurrentLinkSpeed') { $map['cs'] = [int]$p.Data }
        if ($p.KeyName -eq 'DEVPKEY_PciDevice_CurrentLinkWidth') { $map['cw'] = [int]$p.Data }
        if ($p.KeyName -eq 'DEVPKEY_PciDevice_MaxLinkSpeed') { $map['ms'] = [int]$p.Data }
        if ($p.KeyName -eq 'DEVPKEY_PciDevice_MaxLinkWidth') { $map['mw'] = [int]$p.Data }
      }
      if ($map.Count -gt 0) { $pcieInfo += $map }
    }

    # Pre-fetch ATA SMART WMI data (best effort)
    $wmiSmart = @()
    $wmiThresh = @()
    try {
      $wmiSmart = @(Get-CimInstance -Namespace 'root\\wmi' -ClassName MSStorageDriver_FailurePredictData -ErrorAction Stop)
      $wmiThresh = @(Get-CimInstance -Namespace 'root\\wmi' -ClassName MSStorageDriver_FailurePredictThresholds -ErrorAction Stop)
    } catch {}

    $nvmeIdx = 0
    $disks = @(Get-PhysicalDisk | Sort-Object { [int]$_.DeviceId })
    $results = @()
    foreach ($d in $disks) {
      $num = [int]$d.DeviceId
      $letters = @(Get-Partition -DiskNumber $num -ErrorAction SilentlyContinue |
        Where-Object { $_.DriveLetter -and [string]$_.DriveLetter -match '^[A-Za-z]$' } |
        Sort-Object DriveLetter |
        ForEach-Object { "$($_.DriveLetter):" }) -join ', '

      $nvmeData = $null
      $pcie = $null
      $isNvme = ($d.BusType -eq 'NVMe')
      if ($isNvme) {
        try {
          $nvmeData = [SmpDiskSmartHelper]::ReadNvme($num)
        } catch {}
        if ($pcieInfo.Count -gt $nvmeIdx) {
          $pcie = $pcieInfo[$nvmeIdx]
        } elseif ($pcieInfo.Count -gt 0) {
          $pcie = $pcieInfo[0]
        }
        $nvmeIdx++
      }

      $relObj = $null
      $ataList = @()
      if (-not ($nvmeData -and $nvmeData.ok)) {
        try {
          $r = $d | Get-StorageReliabilityCounter -ErrorAction Stop
          if ($r) {
            $relObj = [PSCustomObject]@{
              temperature = $r.Temperature
              temperatureMax = $r.TemperatureMax
              wear = $r.Wear
              powerOnHours = $r.PowerOnHours
              startStopCycleCount = $r.StartStopCycleCount
              readErrorsTotal = $r.ReadErrorsTotal
              writeErrorsTotal = $r.WriteErrorsTotal
            }
          }
        } catch {}

        # Match WMI ATA SMART if available (by index or instance name)
        if ($wmiSmart.Count -gt 0) {
          $entry = $wmiSmart | Where-Object { $_.InstanceName -match [regex]::Escape($d.SerialNumber) -or $_.InstanceName -match [regex]::Escape($d.FriendlyName) } | Select-Object -First 1
          if (-not $entry -and $num -lt $wmiSmart.Count) { $entry = $wmiSmart[$num] }
          if ($entry -and $entry.VendorSpecific) {
            $vs = $entry.VendorSpecific
            $thMap = @{}
            $thEntry = $wmiThresh | Where-Object { $_.InstanceName -eq $entry.InstanceName } | Select-Object -First 1
            if ($thEntry -and $thEntry.VendorSpecific) {
              $tvs = $thEntry.VendorSpecific
              for ($k = 2; $k + 12 -le $tvs.Length; $k += 12) {
                $tid = [int]$tvs[$k]
                if ($tid -gt 0) { $thMap[$tid] = [int]$tvs[$k + 1] }
              }
            }
            for ($k = 2; $k + 12 -le $vs.Length; $k += 12) {
              $aid = [int]$vs[$k]
              if ($aid -eq 0) { continue }
              $cur = [int]$vs[$k + 3]
              $wst = [int]$vs[$k + 4]
              $thr = if ($thMap.ContainsKey($aid)) { $thMap[$aid] } else { 0 }
              [uint64]$raw = 0
              for ($b = 5; $b -ge 0; $b--) {
                $raw = ($raw -shl 8) -bor [uint64]$vs[$k + 5 + $b]
              }
              $ataList += [PSCustomObject]@{
                id = $aid
                current = $cur
                worst = $wst
                threshold = $thr
                rawValue = $raw
                rawHex = $raw.ToString('X14')
              }
            }
          }
        }
      }

      $results += [PSCustomObject]@{
        diskNumber = $num
        friendlyName = [string]$d.FriendlyName
        serialNumber = [string]$d.SerialNumber
        firmwareVersion = [string]$d.FirmwareVersion
        mediaType = [string]$d.MediaType
        busType = [string]$d.BusType
        sizeBytes = [double]$d.Size
        healthStatus = [string]$d.HealthStatus
        spindleSpeed = if ($null -ne $d.SpindleSpeed) { [int]$d.SpindleSpeed } else { 0 }
        driveLetters = $letters
        pcieCurrentSpeed = if ($pcie -and $pcie.ContainsKey('cs')) { $pcie['cs'] } else { $null }
        pcieCurrentWidth = if ($pcie -and $pcie.ContainsKey('cw')) { $pcie['cw'] } else { $null }
        pcieMaxSpeed = if ($pcie -and $pcie.ContainsKey('ms')) { $pcie['ms'] } else { $null }
        pcieMaxWidth = if ($pcie -and $pcie.ContainsKey('mw')) { $pcie['mw'] } else { $null }
        nvme = $nvmeData
        ataAttrs = $ataList
        reliability = $relObj
      }
    }
    @($results) | ConvertTo-Json -Depth 6 -Compress
  `;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smp-diskhealth-'));
  const tmpFile = path.join(tmpDir, 'probe.ps1');
  const fullScript = `\uFEFF[Console]::OutputEncoding = [System.Text.Encoding]::UTF8\n$OutputEncoding = [System.Text.Encoding]::UTF8\n$ProgressPreference = 'SilentlyContinue'\n${script}`;
  let res;
  try {
    fs.writeFileSync(tmpFile, fullScript, 'utf8');
    res = await runCommand(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', tmpFile],
      { timeoutMs: 25000 }
    );
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
  const parsed = parsePsJson<RawDiskRecord[] | RawDiskRecord | null>(res.stdout, []);
  const records = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];

  return records.map((d) => {
    if (d.nvme && d.nvme.ok) {
      return buildNvmeInfo(d, d.nvme);
    }
    return buildFallbackDiskInfo(d);
  });
}
