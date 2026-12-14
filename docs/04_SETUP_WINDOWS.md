# AttendX — Windows Setup Guide (Phase 0)

**Status:** Updated 14 December 2026 after the toolchain was installed and verified on this
machine. Commands marked **verified** were executed here. The Android path uses Google’s
command-line SDK tools because the Android Studio installer repeatedly stalled; Android Studio
is optional for building with Gradle.

## 1. What this task installs

| Tool | Why it is needed |
|---|---|
| Eclipse Temurin JDK 21 | Android Gradle builds. Verified: 21.0.13.1. |
| Android SDK Platform-Tools | `adb` for the emulator and a real phone. |
| Android SDK Command-line Tools | `sdkmanager` and `avdmanager` for SDK/AVD management. |
| Android SDK Platform 36 | Compile target. Confirmed against the installed SDK. |
| Android SDK Build-Tools 36.0.0 | APK packaging. |
| Android Emulator + Google APIs x86_64 image | Development/testing target. |
| Android Studio | Optional IDE. Not required to build or run AttendX. |

We are **not** installing Docker or a local PostgreSQL server. The database path is a cloud
Supabase project with PostGIS. BlueStacks is **not** a build tool and is not used; it is an app
player, not an Android SDK, and it is unsuitable for meaningful GPS/mock-location testing.

This machine has 7.8 GB RAM and only about 11 GB free on `C:`. The SDK therefore lives on `I:`
at `I:\Android\Sdk`, and emulator data lives at `I:\Android\avd`. Gradle caches should also stay
off `C:` when the Android project is created.

> **Hardware limit:** the emulator is suitable for functional development, not for the UROP
> field evaluation. A physical Android phone is required for genuine indoor/outdoor GPS,
> drift, battery and mock-location measurements. If no phone is available, results must be
> labelled as an emulator-based simulation.

## 2. Before starting

- Use PowerShell with internet access.
- Approve Windows UAC prompts.
- Keep at least 10 GB free on the drive that stores the SDK.
- Close memory-heavy applications before booting the emulator.
- Never paste database passwords, API keys or JWT secrets into chat or Git.

## 3. Install JDK 21 (verified)

```powershell
winget install --id EclipseAdoptium.Temurin.21.JDK --exact --source winget `
  --accept-package-agreements --accept-source-agreements
```

Temurin installed at:

```text
C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot
```

The exact build folder can differ; detect it rather than hardcoding it.

## 4. Configure `JAVA_HOME` correctly (verified)

`JAVA_HOME` must point to the JDK root, **not** its `bin` directory.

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
[Environment]::SetEnvironmentVariable('Path', (@("$jdkPath\bin") + $entries) -join ';', 'User')

$env:JAVA_HOME = $jdkPath
$env:Path = "$jdkPath\bin;$env:Path"
& "$env:JAVA_HOME\bin\java.exe" -version
```

Expected:

```text
openjdk version "21.0.13.1" 2026-11-17 LTS
OpenJDK Runtime Environment Temurin-21.0.13.1 ...
```

Open a new terminal and verify:

```powershell
echo $env:JAVA_HOME
& "$env:JAVA_HOME\bin\java.exe" -version
```

> If bare `java -version` still shows JDK 23, Windows is resolving Oracle’s `javapath` first.
> Gradle uses `JAVA_HOME`, so this is harmless for Android builds. Do not delete system Java
> entries unless you know what else depends on them.

## 5. Install the Android command-line SDK (verified)

### 5.1 Download and unpack

```powershell
New-Item -ItemType Directory -Force -Path 'I:\Android\downloads','I:\Android\Sdk' | Out-Null

$zip = 'I:\Android\downloads\commandlinetools-win-13114758_latest.zip'
curl.exe -L --fail --retry 5 --retry-delay 5 -o $zip `
  'https://dl.google.com/android/repository/commandlinetools-win-13114758_latest.zip'

$temp = 'I:\Android\cmdline-tools-temp'
Expand-Archive -Path $zip -DestinationPath $temp -Force
New-Item -ItemType Directory -Force -Path 'I:\Android\Sdk\cmdline-tools' | Out-Null
Move-Item (Join-Path $temp 'cmdline-tools') 'I:\Android\Sdk\cmdline-tools\latest'
```

The final layout must be:

```text
I:\Android\Sdk\cmdline-tools\latest\bin\sdkmanager.bat
```

The extra `latest` folder is required. `sdkmanager` warns about inconsistent package locations
if the tools sit directly under `I:\Android\cmdline-tools`.

### 5.2 Set environment variables (verified)

```powershell
$sdk = 'I:\Android\Sdk'
$avdHome = 'I:\Android\avd'
$cmdlineBin = Join-Path $sdk 'cmdline-tools\latest\bin'

[Environment]::SetEnvironmentVariable('ANDROID_HOME', $sdk, 'User')
[Environment]::SetEnvironmentVariable('ANDROID_SDK_ROOT', $sdk, 'User')
[Environment]::SetEnvironmentVariable('ANDROID_AVD_HOME', $avdHome, 'User')

$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
$entries = $userPath -split ';' | Where-Object {
    $_ -and $_ -notmatch 'Android\\Sdk\\(platform-tools|emulator)|cmdline-tools\\latest\\bin'
}
[Environment]::SetEnvironmentVariable(
    'Path',
    (@("$sdk\platform-tools", "$sdk\emulator", $cmdlineBin) + $entries) -join ';',
    'User'
)

$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
$env:ANDROID_AVD_HOME = $avdHome
$env:Path = "$sdk\platform-tools;$sdk\emulator;$cmdlineBin;$env:Path"

New-Item -ItemType Directory -Force -Path $avdHome | Out-Null
```

### 5.3 Accept licences and install packages (verified)

`sdkmanager` needs `JAVA_HOME`; the current shell may need it refreshed.

```powershell
$env:JAVA_HOME = [Environment]::GetEnvironmentVariable('JAVA_HOME', 'User')
$sdk = 'I:\Android\Sdk'
$sdkmanager = 'I:\Android\Sdk\cmdline-tools\latest\bin\sdkmanager.bat'

$yes = (1..100 | ForEach-Object { 'y' }) -join "`n"
$yes | & $sdkmanager --sdk_root=$sdk --licenses

& $sdkmanager --sdk_root=$sdk `
  'platform-tools' `
  'platforms;android-36' `
  'build-tools;36.0.0' `
  'emulator' `
  'system-images;android-36;google_apis;x86_64'
```

The system image is roughly 1.3 GB compressed and 4.5 GB installed. Keep `I:` free space in
mind.

### 5.4 Verify the tools (verified)

```powershell
$sdk = 'I:\Android\Sdk'
$env:Path = "$sdk\platform-tools;$sdk\emulator;$sdk\cmdline-tools\latest\bin;$env:Path"

adb version
sdkmanager --version
emulator -version
emulator -accel-check
```

Expected results on this machine:

```text
Android Debug Bridge version 1.0.41 (37.0.3)
sdkmanager 19.0
Android emulator 37.3.10.0
WHPX(10.0.26200) is installed and usable.
```

**Android Studio is not required.** If it is installed later, use it only as an editor/AVD GUI;
the Gradle build uses the same SDK.

## 6. Create and boot the emulator (verified)

The repository includes two scripts:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\create-avd.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\start-emulator.ps1
```

The scripts create/start an AVD named `AttendX_API_36` in `I:\Android\avd`.

Manual equivalents:

```powershell
$sdk = 'I:\Android\Sdk'
$env:ANDROID_AVD_HOME = 'I:\Android\avd'
& "$sdk\cmdline-tools\latest\bin\avdmanager.bat" create avd `
  -n AttendX_API_36 `
  -k 'system-images;android-36;google_apis;x86_64' `
  -d pixel_4a --force

& "$sdk\emulator\emulator.exe" -avd AttendX_API_36 -no-snapshot -no-audio `
  -no-boot-anim -gpu host -memory 2048
```

Check boot state from another terminal:

```powershell
adb devices
adb shell getprop sys.boot_completed
```

Expected:

```text
List of devices attached
emulator-5554    device
1
```

### First-boot warning

The first boot performs dex optimisation and can take several minutes on this CPU. In the
initial verification, Android reported “Process system isn’t responding” during that load.
The boot still completed (`sys.boot_completed=1`). A later cold boot, after the data partition
was initialised, completed without an ANR and reached a responsive home screen. If the ANR
returns:

1. Wait for load to settle, or choose **Wait** in the dialog.
2. Use a lighter AOSP system image (`system-images;android-36;default;x86_64`) if available.
3. Keep the emulator at 2048 MB and close other applications.

The scripts tolerate a slow boot: `start-emulator.ps1` polls for up to seven minutes and does
not abort when `adb` briefly reports no devices.

The emulator’s window can be closed with `adb emu kill`.

## 7. Test on a real Android phone (recommended)

The project owner has no Android phone; a collaborator can test release/debug APKs on a real
device. On the phone:

1. Open **Settings → About phone**.
2. Tap **Build number** seven times to enable Developer options.
3. Open **Settings → System → Developer options**.
4. Enable **USB debugging**.
5. Connect by USB and accept the RSA authorization prompt.

On the PC:

```powershell
adb devices
```

Expected: the phone serial followed by `device`. If it shows `unauthorized`, unlock the phone
and accept the prompt. If it shows `offline`, revoke USB debugging authorisations and reconnect.

For a collaborator without USB access, publish a signed APK as a GitHub Release asset (Phase 4+).
Do not commit APKs to Git.

## 8. Supabase and database migrations

The development project is already created. To reproduce the setup elsewhere:

1. Create a free Supabase project in the nearest region.
2. Save the database password in a password manager.
3. Enable PostGIS and pgcrypto in the `extensions` schema from the SQL editor:

   ```sql
   create extension if not exists postgis with schema "extensions";
   create extension if not exists pgcrypto with schema "extensions";
   select postgis_version();
   ```

4. Send only the project reference and pooler host to the developer. Never send the database
   password, connection string, `service_role` key or JWT secret.
5. Follow `docs/05_SUPABASE_SETUP.md` for the session-pooler connection used by FastAPI.

After `backend/.env` is configured:

```powershell
cd I:\GPS_Attendance\backend
.\.venv\Scripts\Activate.ps1
alembic upgrade head
alembic check
python -m app.cli.seed_admin
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

`alembic check` must print `No new upgrade operations detected.` The migration also creates the
`extensions` schema and enables PostGIS/pgcrypto when they are missing, so it can run against a
fresh PostGIS container in CI.

## 9. Verification checklist

- [x] JDK 21 installed.
- [x] `JAVA_HOME` points to the JDK 21 root, not `bin`.
- [x] `& "$env:JAVA_HOME\bin\java.exe" -version` reports 21.
- [x] Android command-line tools installed under `I:\Android\Sdk`.
- [x] Platform-Tools, Platform 36, Build-Tools 36.0.0 and Emulator installed.
- [x] `ANDROID_HOME`, `ANDROID_SDK_ROOT` and `ANDROID_AVD_HOME` set.
- [x] `adb version` works.
- [x] `sdkmanager --version` works.
- [x] Emulator hardware acceleration works (WHPX).
- [x] `AttendX_API_36` AVD created and booted once.
- [x] Supabase project created and PostGIS enabled.
- [x] GitHub remote created.
- [x] Backend and frontend scaffolds verified.
- [x] Database migration applied and `alembic check` clean.

## 10. Common errors and fixes

| Error | Cause | Fix |
|---|---|---|
| `sdkmanager` says `JAVA_HOME is invalid` | Stale shell environment or `JAVA_HOME` points to `bin` | Re-read `JAVA_HOME` from the User scope; point it to the JDK root |
| `sdkmanager` warns about inconsistent package locations | Tools installed outside `Sdk\cmdline-tools\latest` | Move the tools into `I:\Android\Sdk\cmdline-tools\latest` |
| AVD says “Missing system image” | AVD points at a missing/incorrect `image.sysdir.1` | Recreate with `scripts\create-avd.ps1` or fix the image path |
| `adb` not recognised | Platform-Tools not on PATH in this shell | Prepend `I:\Android\Sdk\platform-tools` or open a new terminal |
| Emulator is very slow / system ANR | 7.8 GB RAM, first-boot dex optimisation | Wait, close apps, use a lighter AOSP image |
| Emulator won’t start | WHPX disabled or another hypervisor conflict | Run `emulator -accel-check`; enable Windows Hypervisor Platform |
| `adb devices` shows `unauthorized` | Phone has not trusted the PC | Accept the phone prompt; revoke/re-authorize if needed |
| `winget` download stalls at 0 MB | Winget/Edge CDN issue on this machine | Use the official Google ZIP download shown above |
| JDK 21 installed but Gradle uses 23 | `JAVA_HOME` not refreshed | Reopen the terminal; verify `$env:JAVA_HOME` |
| `alembic` says `DATABASE_URL is not configured` | `.env` missing or command run from the wrong directory | Run from `backend/`; copy `.env.example` to `.env` and set the pooler URL |
| `permission denied for schema extensions` | The connecting role cannot create extensions | Use the Supabase owner/postgres role for migrations, not a restricted runtime role |

## 11. Health check

Run the repository’s repeatable checker:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\check-environment.ps1
```

It verifies Node, npm, Python, pip, Git, Java, javac, `adb`, `sdkmanager`, the emulator and the
AVD, and lists attached Android devices.
