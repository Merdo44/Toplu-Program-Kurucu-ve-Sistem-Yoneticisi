# Test only the classifier. No interactions with desktop windows.
$ErrorActionPreference = 'Stop'
$source = Get-Content "$PSScriptRoot\..\electron\services\usbService.ts" -Raw -Encoding UTF8
$script = ($source.Split([string[]]@('const usbDialogScript = String.raw`'), [StringSplitOptions]::None)[1] -split '`;')[0]
$null = [ScriptBlock]::Create($script)
. ([ScriptBlock]::Create(($script -split 'Add-Type')[0]))
$format = 'D: sürücüsündeki diski kullanabilmek için önce biçimlendirmeniz gerekli. Biçimlendirmek istiyor musunuz?'
$location = 'D:\ erişilemiyor. Parametre hatalı.'
if ((Get-UsbDialogAction 'Microsoft Windows' $format 'D:') -ne 'Cancel') { throw 'Format' }
if ((Get-UsbDialogAction 'Konum kullanılamıyor' $location 'D:') -ne 'OK') { throw 'Location' }
if (Get-UsbDialogAction 'Microsoft Windows' $format 'E:') { throw 'Other disk' }
if (Get-UsbDialogAction 'Konum kullanılamıyor' $location 'E:') { throw 'Other drive' }
if (Get-UsbDialogAction 'Konum kullanılamıyor' 'D:\ erişilemiyor. Erişim reddedildi.' 'D:') { throw 'Other error' }
if (Get-UsbDialogAction 'Microsoft Windows' 'Format drive D:?' 'D:') { throw 'Unexpected dialog' }
if ((Get-UsbDialogAction 'Microsoft Windows' ("[char]" + $format).Replace('[char]', [string][char]0x200e) 'D:') -ne 'Cancel') { throw 'Bidi' }
if ((Get-UsbDialogAction 'Microsoft Windows' "Microsoft Windows $format" 'D:') -ne 'Cancel') { throw 'Nested caption' }
if ($script -notmatch 'USB_READY' -or $script -notmatch 'CabinetWClass') { throw 'Explorer readiness' }
'9 USB dialog checks passed'
