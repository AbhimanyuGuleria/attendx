# AttendX — Windows Setup Guide (Phase 0)

**Status:** Phase 0, Task 0.1. Commands below were checked against the winget package metadata
on 14 December 2026. They have not been executed on this machine yet. Run them only after the
project owner confirms.

## 1. What this task installs

| Tool | Why it is needed |
|---|---|
| Eclipse Temurin JDK 21 | Android Gradle builds. Capacitor’s Android toolchain expects a supported LTS JDK; the existing JDK 23 is not the safe choice. |
| Android Studio | Android SDK manager, platform tools, build tools and APK deployment. |
| Android SDK Platform-Tools | `adb` for connecting a real phone. |
| Android SDK Command-line Tools | `sdkmanager` for checking/installing SDK components. |

We are **not** installing Docker or a local PostgreSQL server in this task. The recommended
database path is a cloud Supabase project. The Android emulator will be created after Android
Studio is installed. This machine has 7.8 GB RAM; Hyper-V/WSL2 is active, so the emulator can
use hardware acceleration, but it will be memory-tight. A physical Android phone is still
strongly preferred for the UROP field experiments.

## 2. Before starting

- Use a terminal with internet access.
- Expect UAC prompts from the Windows installers.
- Allow roughly 10 GB of free disk space. `I:` currently has more than 200 GB free.
- Close memory-heavy applications during the Android Studio installation.
- Do not paste database passwords or API keys into chat or Git.

## 3. Install JDK 21

Open **Windows PowerShell** and run:

```powershell
winget install --id EclipseAdoptium.Temurin.21.JDK --exact --source winget --accept-package-agreements --accept-source-agreements
```

Expected result: the installer reports success. Temurin is normally installed under:

```text
C:\Program Files\Eclipse Adoptium\jdk-21.0.13.102-hotspot
```

The exact build folder can differ. Do not hardcode it; detect it with PowerShell.

## 4. Configure `JAVA_HOME` correctly

The current machine has:

```text
JAVA_HOME = C:\Program Files\Java\jdk-23\bin
```

That is wrong: `JAVA_HOME` must point to the JDK root, not its `bin` directory. The current
`PATH` also contains a malformed `...\jdk-23\bin\bin` entry.

Run this in PowerShell **after** JDK 21 is installed:

```powershell
$jdk = Get-ChildItem 'C:\Program Files\Eclipse Adoptium' -Directory |
    Where-Object { $_.Name -like 'jdk-21*' } |
    Sort-Object Name -Descending |
    Select-Object -First 1

if (-not $jdk) {
    throw 'JDK 21 was not found under C:\Program Files\Eclipse Adoptium.'
}

$jdkPath = $jdk.FullName

[Environment]::SetEnvironmentVariable('JAVA_HOME', $jdkPath, 'User')

$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$entries = $userPath -split ';' | Where-Object { $_ -and $_ -ne "$jdkPath\bin" }
$newUserPath = (@("$jdkPath\bin") + $entries) -join ';'
[Environment]::SetEnvironmentVariable('Path', $newUserPath, 'User')

$env:JAVA_HOME = $jdkPath
$env:Path = "$jdkPath\bin;$env:Path"

Write-Host "JAVA_HOME = $env:JAVA_HOME"
& "$env:JAVA_HOME\bin\java.exe" -version
```

Expected output contains:

```text
openjdk version "21.0.13" ...
OpenJDK Runtime Environment Temurin-21.0.13 ...
```

> **Why the Oracle `javapath` entry may still win:** Windows may resolve `java` from
> `C:\Program Files\Common Files\Oracle\Java\javapath` before the user PATH. Android Studio and
> Gradle use `JAVA_HOME`, and `& "$env:JAVA_HOME\bin\java.exe" -version` is the reliable check.
> Do not delete system Java entries unless you understand what else uses them. We will verify
> Gradle’s JVM later with `gradlew -version`.

Open a **new** PowerShell window and verify:

```powershell
echo $env:JAVA_HOME
& "$env:JAVA_HOME\bin\java.exe" -version
```

## 5. Install Android Studio

```powershell
winget install --id Google.AndroidStudio --exact --source winget --accept-package-agreements --accept-source-agreements
```

This downloads the Android Studio installer (approximately 1.2 GB). Wait for it to finish.

Launch Android Studio from the Start menu, or with:

```powershell
& 'C:\Program Files\Android\Android Studio\bin\studio64.exe'
```

The installer location can differ; use the Start menu if this path is not present.

### First-launch setup wizard

1. Choose **Standard** installation.
2. Accept the SDK licence agreements.
3. Keep the default SDK location unless you have a reason to change it. The usual path is:

   ```text
   C:\Users\DELL\AppData\Local\Android\Sdk
   ```

4. Let the wizard download the recommended SDK, platform tools and build tools.
5. In **More Actions → SDK Manager → SDK Tools**, ensure these are installed:
   - Android SDK Build-Tools
   - Android SDK Platform-Tools
   - Android SDK Command-line Tools (latest)
   - Android SDK Platform (the latest stable platform offered by the wizard)
   - Emulator (optional; not required for a physical phone)
6. Do not create a new project yet. The AttendX project will be created from the command line.

### Version note

The exact Android SDK platform required by Capacitor must be confirmed in Phase 4 against the
installed Capacitor version’s documentation. Do not guess `compileSdk` or `targetSdk` now.
Android Studio’s recommended stable SDK is sufficient for the initial setup.

## 6. Configure Android environment variables

PowerShell:

```powershell
$sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk'

if (-not (Test-Path $sdk)) {
    throw "Android SDK not found at $sdk. Complete the Android Studio setup wizard first."
}

[Environment]::SetEnvironmentVariable('ANDROID_HOME', $sdk, 'User')
[Environment]::SetEnvironmentVariable('ANDROID_SDK_ROOT', $sdk, 'User')

$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$entries = $userPath -split ';' | Where-Object {
    $_ -and $_ -notin @("$sdk\platform-tools", "$sdk\cmdline-tools\latest\bin")
}
$newUserPath = (@("$sdk\platform-tools", "$sdk\cmdline-tools\latest\bin") + $entries) -join ';'
[Environment]::SetEnvironmentVariable('Path', $newUserPath, 'User')

$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:Path = "$sdk\platform-tools;$sdk\cmdline-tools\latest\bin;$env:Path"

Write-Host "ANDROID_HOME = $env:ANDROID_HOME"
```

Open a new PowerShell window and verify:

```powershell
echo $env:ANDROID_HOME
adb version
sdkmanager --version
```

Expected:

- `adb` prints `Android Debug Bridge version ...`
- `sdkmanager` prints a version such as `...`
- `$env:ANDROID_HOME` ends with `Android\Sdk`

If `sdkmanager` is not found, open Android Studio’s SDK Manager and install
**Android SDK Command-line Tools (latest)**.

## 7. Connect a physical Android phone (recommended)

On the phone:

1. Open **Settings → About phone**.
2. Tap **Build number** seven times to enable Developer options.
3. Open **Settings → System → Developer options**.
4. Enable **USB debugging**.
5. Connect the phone by USB.
6. On the phone, allow the USB debugging authorization prompt.

On the PC:

```powershell
adb devices
```

Expected:

```text
List of devices attached
XXXXXXXX    device
```

If it says `unauthorized`, unlock the phone and accept the RSA fingerprint prompt. If it says
`offline`, revoke USB debugging authorizations and reconnect.

> A physical phone is strongly recommended for the UROP work because indoor GPS, mock-location
> behaviour and battery scenarios cannot be evaluated realistically in an emulator.

## 8. GitHub and Supabase (manual, later)

These are Phase 0 tasks but do not require installing more software:

1. Create a Supabase account and a free project in the region closest to you.
2. Save the database password in a password manager.
3. Enable PostGIS from the SQL editor:

   ```sql
   create extension if not exists postgis;
   ```

4. Do not share the database password, connection string or service-role key in chat or Git.
5. Decide whether to push the local Git repository to a new GitHub repository named `attendx`.
   The local repository already has two commits on `main`.

We will create the dedicated Supabase development database and connection settings in the
next task, after the toolchain is confirmed.

## 9. Verification checklist

- [ ] JDK 21 installed.
- [ ] `JAVA_HOME` points to the JDK 21 root, not `bin`.
- [ ] `& "$env:JAVA_HOME\bin\java.exe" -version` reports 21.
- [ ] Android Studio installed and launched at least once.
- [ ] Android SDK, platform tools, build tools and command-line tools installed.
- [ ] `ANDROID_HOME` and `ANDROID_SDK_ROOT` set.
- [ ] `adb version` works.
- [ ] `sdkmanager --version` works.
- [ ] Physical phone visible in `adb devices` (if available).
- [ ] Supabase account/project created (or scheduled).
- [ ] GitHub remote decision made.

## 10. Common errors and fixes

| Error | Cause | Fix |
|---|---|---|
| `winget` cannot find the package | Stale source metadata | `winget source update`, then retry |
| Installer exits with UAC error | Standard user without elevation | Approve the UAC prompt or run PowerShell as Administrator |
| `java -version` still shows 23 | Oracle `javapath` appears earlier in PATH | Use `JAVA_HOME` for Gradle; do not rely on the bare `java` command |
| `JAVA_HOME` has `\bin` | Incorrect manual configuration | Set it to the JDK root and reopen the terminal |
| `adb` is not recognized | Platform-Tools missing or PATH not refreshed | Install Platform-Tools; open a new terminal |
| `sdkmanager` is not recognized | Command-line Tools missing | Install via Android Studio SDK Manager |
| `adb devices` shows `unauthorized` | Phone has not trusted the PC | Accept the prompt on the phone; revoke/re-authorize if needed |
| Android Studio is slow or the emulator will not start | 7.8 GB RAM; emulator memory pressure | Use a lightweight AVD; close other apps; increase AVD RAM only if the host has headroom |
| JDK 21 installer succeeds but Gradle uses 23 | `JAVA_HOME` not refreshed | Reopen the terminal; verify `$env:JAVA_HOME`; set `org.gradle.java.home` if necessary |

## 11. What to send after running

Send me the output of these commands (redact usernames if you prefer):

```powershell
echo $env:JAVA_HOME
& "$env:JAVA_HOME\bin\java.exe" -version
echo $env:ANDROID_HOME
adb version
sdkmanager --version
adb devices
```

Then we will complete Task 0.2 (Supabase project and database connection) and Task 0.3
(repository scaffold).
