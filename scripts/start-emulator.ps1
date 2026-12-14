param(
    [string]$AvdName = 'AttendX_API_36',
    [int]$MemoryMb = 2048,
    [int]$TimeoutSeconds = 420,
    [switch]$Headless
)

$ErrorActionPreference = 'Continue'

$sdk = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'User')
if (-not $sdk) { $sdk = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'Machine') }
if (-not $sdk -and (Test-Path 'I:\Android\Sdk')) { $sdk = 'I:\Android\Sdk' }
if (-not $sdk) { throw 'ANDROID_HOME is not set and I:\Android\Sdk does not exist.' }

$adb = Join-Path $sdk 'platform-tools\adb.exe'
$emulator = Join-Path $sdk 'emulator\emulator.exe'
$avdHome = [Environment]::GetEnvironmentVariable('ANDROID_AVD_HOME', 'User')
if (-not $avdHome) { $avdHome = 'I:\Android\avd' }

if (-not (Test-Path $adb)) { throw "adb not found at $adb" }
if (-not (Test-Path $emulator)) { throw "emulator not found at $emulator" }

$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:ANDROID_AVD_HOME = $avdHome

& $adb start-server | Out-Null
$connected = (& $adb devices) | Select-String -Pattern '^emulator-\d+\s+device$'
if ($connected) {
    Write-Host 'An Android emulator is already running.'
    & $adb devices
    exit 0
}

$logDir = Join-Path $avdHome 'logs'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir 'emulator.log'
$errLog = Join-Path $logDir 'emulator.err.log'

$runningQemu = Get-Process qemu-system-x86_64 -ErrorAction SilentlyContinue
$process = $null
if ($runningQemu) {
    Write-Host 'An Android emulator process is already running. Waiting for it to finish booting ...'
} else {
    $arguments = @(
        '-avd', $AvdName,
        '-no-snapshot',
        '-no-audio',
        '-no-boot-anim',
        '-gpu', 'host',
        '-memory', "$MemoryMb"
    )
    if ($Headless) { $arguments += '-no-window' }

    $process = Start-Process -FilePath $emulator -ArgumentList $arguments -PassThru `
        -RedirectStandardOutput $log -RedirectStandardError $errLog
    Write-Host "Started $AvdName (PID $($process.Id)). Waiting for boot ..."
}

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$booted = $false
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 5
    if ($process -and $process.HasExited) {
        throw "The emulator exited with code $($process.ExitCode). See $errLog"
    }
    $boot = (& $adb shell getprop sys.boot_completed 2>$null | Out-String).Trim()
    if ($boot -eq '1') { $booted = $true; break }
}

if (-not $booted) {
    Write-Warning "The emulator did not finish booting within $TimeoutSeconds seconds. See $errLog"
    exit 1
}

Write-Host 'Emulator boot completed.'
& $adb devices
