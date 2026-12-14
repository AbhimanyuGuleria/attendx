<#
.SYNOPSIS
    Checks the AttendX development environment on Windows.

.DESCRIPTION
    Verifies the core tools needed for the backend, web frontend and Android build.
    Missing Android tools are warnings until the command-line SDK setup is complete.
    Missing core tools are failures.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\scripts\check-environment.ps1
#>

$ErrorActionPreference = 'Continue'

function Get-FirstLine {
    param([string]$Text)
    if (-not $Text) { return '' }
    return (($Text -split "`r?`n") | Where-Object { $_.Trim() } | Select-Object -First 1).Trim()
}

$rows = @()
$failures = 0
$warnings = 0

# A newly opened terminal sees the merged User/Machine environment. The current
# OpenCode shell may still hold the environment from before the JDK installation.
$effectiveJavaHome = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'User')
if (-not $effectiveJavaHome) {
    $effectiveJavaHome = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'Machine')
}
if (-not $effectiveJavaHome) {
    $effectiveJavaHome = $env:JAVA_HOME
}

$effectiveAndroidHome = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'User')
if (-not $effectiveAndroidHome) {
    $effectiveAndroidHome = [Environment]::GetEnvironmentVariable('ANDROID_HOME', 'Machine')
}
if (-not $effectiveAndroidHome) {
    $effectiveAndroidHome = $env:ANDROID_HOME
}

$effectiveAndroidSdkRoot = [Environment]::GetEnvironmentVariable('ANDROID_SDK_ROOT', 'User')
if (-not $effectiveAndroidSdkRoot) {
    $effectiveAndroidSdkRoot = [Environment]::GetEnvironmentVariable('ANDROID_SDK_ROOT', 'Machine')
}
if (-not $effectiveAndroidSdkRoot) {
    $effectiveAndroidSdkRoot = $env:ANDROID_SDK_ROOT
}

$effectiveAvdHome = [Environment]::GetEnvironmentVariable('ANDROID_AVD_HOME', 'User')
if (-not $effectiveAvdHome) {
    $effectiveAvdHome = [Environment]::GetEnvironmentVariable('ANDROID_AVD_HOME', 'Machine')
}
if (-not $effectiveAvdHome) {
    $effectiveAvdHome = $env:ANDROID_AVD_HOME
}
if (-not $effectiveAvdHome) {
    $effectiveAvdHome = Join-Path $env:USERPROFILE '.android\avd'
}

# Make the resolved JDK and SDK visible to this process, even when it was started
# before those User variables existed. A newly opened terminal inherits them anyway.
if ($effectiveJavaHome) {
    $env:JAVA_HOME = $effectiveJavaHome
}
$pathPrefix = @()
if ($effectiveJavaHome) {
    $pathPrefix += (Join-Path $effectiveJavaHome 'bin')
}
if ($effectiveAndroidHome) {
    $pathPrefix += (Join-Path $effectiveAndroidHome 'platform-tools')
    $pathPrefix += (Join-Path $effectiveAndroidHome 'emulator')
    $pathPrefix += (Join-Path $effectiveAndroidHome 'cmdline-tools\latest\bin')
}
$env:Path = (@($pathPrefix) + @($env:Path)) -join ';'

$checks = @(
    @{ Name = 'Node.js';       Command = 'node';    Required = $true;  Hint = 'Install Node.js LTS.' },
    @{ Name = 'npm';           Command = 'npm';     Required = $true;  Hint = 'Comes with Node.js.' },
    @{ Name = 'Python';        Command = 'python';  Required = $true;  Hint = 'Install Python 3.12+.' },
    @{ Name = 'pip';           Command = 'pip';     Required = $true;  Hint = 'Repair the Python installation.' },
    @{ Name = 'Git';           Command = 'git';     Required = $true;  Hint = 'Install Git for Windows.' },
    @{ Name = 'Java';          Command = 'java';    Required = $true;  Hint = 'Install JDK 21 and set JAVA_HOME to the JDK root.' },
    @{ Name = 'javac';         Command = 'javac';   Required = $true;  Hint = 'Install a JDK, not only a JRE.' },
    @{ Name = 'adb';           Command = 'adb';     Required = $false; Hint = 'Install Android SDK Platform-Tools and add them to PATH.' },
    @{ Name = 'sdkmanager';    Command = 'sdkmanager'; Required = $false; Hint = 'Install Android SDK Command-line Tools (latest).' },
    @{ Name = 'emulator';      Command = 'emulator'; Required = $false; Hint = 'Install the Android Emulator from the SDK Manager.' },
    @{ Name = 'Docker';        Command = 'docker';  Required = $false; Hint = 'Optional. Not required with Supabase.' }
)

foreach ($check in $checks) {
    $commandPath = $null

    if ($check.Name -in @('Java', 'javac')) {
        $exeName = if ($check.Name -eq 'Java') { 'java.exe' } else { 'javac.exe' }
        if ($effectiveJavaHome) {
            $candidate = Join-Path $effectiveJavaHome "bin\$exeName"
            if (Test-Path $candidate) { $commandPath = $candidate }
        }
    }

    if (-not $commandPath) {
        $commandInfo = Get-Command $check.Command -ErrorAction SilentlyContinue
        if ($commandInfo) { $commandPath = $commandInfo.Source }
    }

    if (-not $commandPath) {
        $status = if ($check.Required) { $failures++; 'FAIL' } else { $warnings++; 'WARN' }
        $rows += [PSCustomObject]@{
            Tool = $check.Name
            Status = $status
            Version = 'not found'
            Path = ''
            Action = $check.Hint
        }
        continue
    }

    $versionArgs = @('--version')
    if ($check.Name -in @('Java', 'javac')) {
        $versionArgs = @('-version')
    } elseif ($check.Name -eq 'adb') {
        $versionArgs = @('version')
    } elseif ($check.Name -eq 'emulator') {
        $versionArgs = @('-version')
    }
    $output = & $commandPath @versionArgs 2>&1
    $version = Get-FirstLine (($output | Out-String).Trim())

    $rows += [PSCustomObject]@{
        Tool = $check.Name
        Status = 'PASS'
        Version = $version
        Path = $commandPath
        Action = ''
    }
}

# Environment variables (use the merged values a new terminal will inherit)
$javaHome = $effectiveJavaHome
$androidHome = $effectiveAndroidHome
$androidSdkRoot = $effectiveAndroidSdkRoot

$javaHomeExists = $javaHome -and (Test-Path (Join-Path $javaHome 'bin\java.exe'))
$javaHomeLooksWrong = $javaHome -and ($javaHome -match '\\bin\\?$')
$avdIni = if ($effectiveAvdHome) { Join-Path $effectiveAvdHome 'AttendX_API_36.ini' } else { $null }

$envRows = @(
    [PSCustomObject]@{
        Name = 'JAVA_HOME'
        Status = if ($javaHomeExists -and -not $javaHomeLooksWrong) { 'PASS' } else { 'FAIL' }
        Value = if ($javaHome) { $javaHome } else { 'not set' }
        Action = if ($javaHomeLooksWrong) { 'Point to the JDK root, not the bin directory.' } elseif (-not $javaHomeExists) { 'Set JAVA_HOME to the JDK 21 root.' } else { '' }
    },
    [PSCustomObject]@{
        Name = 'ANDROID_HOME'
        Status = if ($androidHome -and (Test-Path $androidHome)) { 'PASS' } else { 'WARN' }
        Value = if ($androidHome) { $androidHome } else { 'not set' }
        Action = if (-not ($androidHome -and (Test-Path $androidHome))) { 'Complete the Android Studio SDK setup and set ANDROID_HOME.' } else { '' }
    },
    [PSCustomObject]@{
        Name = 'ANDROID_SDK_ROOT'
        Status = if ($androidSdkRoot -and (Test-Path $androidSdkRoot)) { 'PASS' } else { 'WARN' }
        Value = if ($androidSdkRoot) { $androidSdkRoot } else { 'not set' }
        Action = if (-not ($androidSdkRoot -and (Test-Path $androidSdkRoot))) { 'Set ANDROID_SDK_ROOT to the same SDK path.' } else { '' }
    },
    [PSCustomObject]@{
        Name = 'AVD AttendX_API_36'
        Status = if ($avdIni -and (Test-Path $avdIni)) { 'PASS' } else { 'WARN' }
        Value = if ($avdIni) { $avdIni } else { 'not found' }
        Action = if (-not ($avdIni -and (Test-Path $avdIni))) { 'Create the AVD with scripts/create-avd.ps1.' } else { '' }
    }
)

if (($envRows | Where-Object Status -eq 'FAIL').Count -gt 0) { $failures++ }
if (($envRows | Where-Object Status -eq 'WARN').Count -gt 0) { $warnings++ }

Write-Host ''
Write-Host 'AttendX environment check' -ForegroundColor Cyan
Write-Host '==========================' -ForegroundColor Cyan
$rows | Format-Table -AutoSize -Wrap
Write-Host 'Environment variables' -ForegroundColor Cyan
$envRows | Format-Table -AutoSize -Wrap

# Optional: list attached Android devices
$adbPath = if ($effectiveAndroidHome) { Join-Path $effectiveAndroidHome 'platform-tools\adb.exe' } else { $null }
if (-not ($adbPath -and (Test-Path $adbPath))) {
    $adbCommand = Get-Command adb -ErrorAction SilentlyContinue
    if ($adbCommand) { $adbPath = $adbCommand.Source }
}
if ($adbPath) {
    Write-Host 'Attached Android devices' -ForegroundColor Cyan
    $adbProcess = Start-Process -FilePath $adbPath -ArgumentList 'devices' -NoNewWindow -PassThru
    if (-not $adbProcess.WaitForExit(10000)) {
        try { $adbProcess.Kill() } catch { }
        Write-Host 'adb did not respond within 10 seconds. Restart it with: adb kill-server; adb start-server' -ForegroundColor Yellow
    }
}

Write-Host ''
if ($failures -gt 0) {
    Write-Host "Result: $failures required check(s) failed. Fix the FAIL rows above." -ForegroundColor Red
    exit 1
}

if ($warnings -gt 0) {
    Write-Host "Result: core tools are present; $warnings optional/Android setup item(s) still need attention." -ForegroundColor Yellow
    exit 0
}

Write-Host 'Result: all checked tools are present.' -ForegroundColor Green
exit 0
