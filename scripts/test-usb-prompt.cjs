const fs=require("fs"),cp=require("child_process"),assert=require("assert/strict")
const usb=fs.readFileSync('electron/services/usbService.ts','utf8').split('const usbDialogScript = String.raw`')[1].split('`;')[0]
const ps=(s)=>cp.spawn("powershell.exe",["-NoProfile","-NonInteractive","-Command",s],{windowsHide:!s.includes("MessageBox"),stdio:['ignore','pipe','pipe']})
const dialog=ps(`Add-Type -AssemblyName System.Windows.Forms
[Console]::WriteLine('ready')
Start-Sleep -Milliseconds 1800
$result=[Windows.Forms.MessageBox]::Show('Z: sürücüsündeki diski kullanabilmek için önce biçimlendirmeniz gerekli. Biçimlendirmek istiyor musunuz?', 'Microsoft Windows', 'OKCancel')
[Console]::WriteLine($result.ToString())`)
assert(usb.includes('if ($owner.Path -ne')); const watch=ps(usb.replace('__DRIVE__','Z:').replace('__PARENT__',process.pid).replace(/if \(\$owner.Path -ne .*?\{ continue \}/,'if ($owner.Id -ne '+dialog.pid+') { continue }'))
let out=""
watch.stderr.on('data',d=>console.log(d.toString().slice(0,150)))
watch.stdout.on('data',d=>console.log(d.toString()))
dialog.stdout.on('data',d=>out+=d.toString())
let killed=false;const t=setTimeout(()=>{killed=true;dialog.kill()},6000)
dialog.on('exit',()=>{clearTimeout(t);watch.kill();console.log(out);assert(!killed && out.includes('Cancel'))})