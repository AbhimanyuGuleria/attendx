param(
    [string]$AvdName = 'AttendX_API_36',
    [string]$SystemImage = 'system-images;android-36;google_apis;x86_64',
    [string]$Device = 'pixel_4a'
)

$ErrorActionPreference = 'Stop'

$sdk = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'User')
if (-not $sdk) { $sdk = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'Machine') }
if (-not $sdk -and (Test-Path 'I:\Android\Sdk')) { $sdk = 'I:\Android\Sdk' }
if (-not $sdk) { throw 'ANDROID_HOME is not set and I:\Android\Sdk does not exist.' }

$cmdlineTools = Join-Path $sdk 'cmdline-tools\latest\bin'
$avdmanager = Join-Path $cmdlineTools 'avdmanager.bat'
$emulator = Join-Path $sdk 'emulator\emulator.exe'
$avdHome = [Environment]::GetEnvironmentVariable('ANDROID_AVD_HOME', 'User')
if (-not $avdHome) { $avdHome = 'I:\Android\avd' }

if (-not (Test-Path $avdmanager)) { throw "avdmanager not found at $avdmanager" }
if (-not (Test-Path $emulator)) { throw "emulator not found at $emulator" }

$imagePath = Join-Path $sdk ($SystemImage -replace ';', '\')
if (-not (Test-Path $imagePath)) {
    throw "System image not installed: $SystemImage`nInstall it with:`n  sdkmanager --sdk_root=$sdk `"$SystemImage`""
}

$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:ANDROID_AVD_HOME = $avdHome
New-Item -ItemType Directory -Force -Path $avdHome | Out-Null

if ((& $emulator -list-avds) -contains $AvdName) {
    Write-Host "AVD '$AvdName' already exists in $avdHome."
    exit 0
}

Write-Host "Creating AVD '$AvdName' from $SystemImage ..."
'no' | & $avdmanager create avd -n $AvdName -k $SystemImage -d $Device --force
if ($LASTEXITCODE -ne 0) { throw "avdmanager exited with code $LASTEXITCODE." }

if (-not ((& $emulator -list-avds) -contains $AvdName)) {
    throw "AVD '$AvdName' was created but the emulator cannot see it. Check ANDROID_AVD_HOME=$avdHome"
}

Write-Host "AVD '$AvdName' created successfully in $avdHome."
