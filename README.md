# 🚀 System Manager Pro v2.0.0

<p align="center">
  <img src="https://img.shields.io/badge/sürüm-v2.0.0-3b82f6?style=for-the-badge" alt="Version" />
  <img src="https://img.shields.io/badge/Electron-33-47848F?style=for-the-badge&logo=electron&logoColor=white" alt="Electron" />
  <img src="https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Platform-Windows%20x64%2Fx86%20%7C%20macOS-10b981?style=for-the-badge" alt="Platforms" />
</p>

Modern **Fluent 2 / Glassmorphism** arayüzlü toplu yazılım kurucu, **Revo tarzı 4 adımlı derin kaldırıcı**, **win-forge tarzı disk temizleyici**, sürücü güncelleyici, başlangıç yöneticisi ve Windows Defender paneli.

> Eski PowerShell + WPF sürümü (`v1`) referans amaçlı `legacy/` klasöründe korunmaktadır.

---

## 📦 İndirme (Releases)

En güncel sürüm paketlerini [GitHub Releases](https://github.com/Merdo44/Toplu-Program-Kurucu-ve-Sistem-Yoneticisi/releases/latest) sayfasından indirebilirsiniz:

| Platform | Mimari | Kurulumlu | Taşınabilir (Kurulumsuz) | Arşiv |
| :--- | :--- | :--- | :--- | :--- |
| **Windows** | 64-bit (`x64`) | `SystemManagerPro-2.0.0-win-x64-Setup.exe` | `SystemManagerPro-2.0.0-win-x64-Portable.exe` | `SystemManagerPro-2.0.0-win-x64.zip` |
| **Windows** | 32-bit (`ia32`) | `SystemManagerPro-2.0.0-win-ia32-Setup.exe` | `SystemManagerPro-2.0.0-win-ia32-Portable.exe` | `SystemManagerPro-2.0.0-win-ia32.zip` |
| **macOS** | Apple Silicon (`arm64`) | `SystemManagerPro-2.0.0-mac-arm64.dmg` | — | `SystemManagerPro-2.0.0-mac-arm64.zip` |
| **macOS** | Intel (`x64`) | `SystemManagerPro-2.0.0-mac-x64.dmg` | — | `SystemManagerPro-2.0.0-mac-x64.zip` |

> **Not:** WinGet, PowerShell, Kayıt Defteri, Sürücü ve Windows Defender modülleri Windows'a özeldir. macOS paketleri arayüz ve genel görünüm için derlenir. GitHub Actions (`.github/workflows/release.yml`) yeni bir `v*` etiketi push edildiğinde tüm paketleri otomatik derleyip yayınlar.

---

## ✨ Özellikler (v2.0.0)

- **📊 Canlı Sistem Özeti (Dashboard):** Gerçek zamanlı CPU, RAM ve disk kullanım göstergeleri, donanım bilgileri, Defender durumu ve hızlı işlem kartları.
- **📦 Program Kurucu (156 Uygulama):**
  - WinGet / Microsoft Store çift kaynak desteği ve sürüm seçimi
  - **Tümünü Seç**, **Tümünü Kaldır**, **Tümünü Güncelle** kontrolleri
  - Hazır paket ön ayarları (*Temel Kurulum*, *Oyuncu Paketi*, *Geliştirici & AI*, *İçerik Üreticisi*)
  - **JSON Profil İçe / Dışa Aktarma** ile aynı kurulum listesini farklı PC'lere taşıma
  - Node.js LTS, Docker Desktop, Postman, GitHub Desktop, Notepad++, Windows Terminal, Ollama, HWiNFO64, GPU-Z, Fan Control, Proton VPN, KeePassXC, Notion, Obsidian, LibreOffice, NanaZip, RustDesk, WizTree, qBittorrent, Audacity, Stremio, Opera GX, Vivaldi, Slack dahil 156 güncel uygulama!
- **📋 Sürükle-Bırak Kurulum Kuyruğu:** Logolu liste, sıralama, kaynak değiştirme, canlı işlem günlüğü ve iptal.
- **🗑️ Revo Tarzı 4 Adımlı Derin Kaldırıcı:**
  1. Kaldır → 2. Dosya & Klasör Kalıntıları (seçimli) → 3. Kayıt Defteri / Regedit Kalıntıları (seçimli) → 4. Özet
  - Gerçek Windows `.exe` ikonları ve `robocopy` destekli gerçek boyut (MB/GB) hesaplaması.
- **🧹 win-forge Tarzı Disk Temizleyici:**
  - 10 kategori (`Güvenli` / `Koşullu` rozetleri), *Sadece Güvenlileri Seç*, *Tümünü Seç / Kaldır*
  - Aktif Windows Update 2 saatlik uyarı kontrolü
  - `C:\` en büyük klasör analizi (`>= 100 MB`) ve `hiberfil.sys` / `pagefile.sys` raporu.
- **🧩 Sürücü Envanteri & Güncelleme:** Windows Update üzerinden bekleyen sürücü tarama/kurulum, BIOS yaşı & PnP hata cihazları raporu, **Windows İsteğe Bağlı Güncellemeler** kısayolu ve CSV/JSON dışa aktarma.
- **⚡ Başlangıç Yöneticisi:** Gerçek ikonlarla Windows açılış öğelerini kayıtları silmeden güvenle açıp kapatma (`StartupApproved`).
- **🛡️ Windows Defender & Tehdit Koruması:** Gerçek zamanlı koruma durumu, imza güncelleme ve Hızlı / Tam / Özel klasör taraması.
- **🎨 Fluent 2 Arayüz & Performans:** Koyu/Açık tema, akrilik cam efektleri, çerçevesiz pencere, anlık sayfa geçişleri ve hata yakalama (`ErrorBoundary`).

---

## 🛠️ Geliştirme & Derleme

Gereksinimler: **Node.js 20+** ve **Windows 10/11 (WinGet yüklü)**.

```bash
# Bağımlılıkları yükle
npm install

# Geliştirme modunda çalıştır
npm run dev

# Tip kontrolü & üretim derlemesi
npm run typecheck
npm run build

# Paketleme
npm run dist:win     # Windows x64 + ia32 (Setup, Portable, ZIP)
npm run dist:mac     # macOS arm64 + x64 (DMG, ZIP)
```

---

## 📁 Proje Yapısı

```text
├── .github/workflows/ # Otomatik çoklu platform GitHub Release derleme (Win x64/x86 + macOS)
├── electron/          # Electron main process, preload ve PowerShell/WinGet servisleri
├── src/
│   ├── components/    # TitleBar, Sidebar, AppCard, AppIcon, QueueDrawer, ErrorBoundary
│   ├── context/       # Global durum yönetimi (AppContext)
│   ├── data/          # 156 uygulamalık catalog.json ve preset'ler
│   └── pages/         # 8 ana modül sayfası
├── logolar/           # Yerel yüksek çözünürlüklü uygulama ikonları
├── scripts/           # Katalog çıkarıcı ve güncelleme scriptleri
└── legacy/            # Önceki v1 PowerShell/WPF sürümü
```
