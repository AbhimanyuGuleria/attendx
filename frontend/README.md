# AttendX frontend

Next.js 16 + TypeScript + Tailwind CSS. The same codebase will become the web dashboards and,
through Capacitor, the Android app.

## Local setup

```powershell
cd I:\GPS_Attendance\frontend
npm install
Copy-Item .env.example .env.local
```

## Run

```powershell
npm run dev
```

Open <http://localhost:3000>. The “System status” card calls
`http://127.0.0.1:8000/api/v1/health`, so start the backend too:

```powershell
cd ..\backend
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --reload --port 8000
```

## Lint and production build

```powershell
npm run lint
npm run build
```

`next.config.ts` sets `output: "export"`, so the build writes a fully static site to `out/`.
It can be served by any static host:

```powershell
python -m http.server 3000 --directory out
```

## Notes

- `NEXT_PUBLIC_*` values are embedded in the static bundle at build time. Never put secrets there.
- `images.unoptimized` is required because static export has no Next.js image optimiser.
- Capacitor will use `out/` as its `webDir` in Phase 4.
- The default API URL is `http://127.0.0.1:8000`. For a real phone, use the PC's LAN IP (for
  example `http://192.168.1.20:8000`) and allow that origin in the backend CORS settings.
