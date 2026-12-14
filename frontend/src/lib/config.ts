const configuredApiUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

export const API_BASE_URL =
  configuredApiUrl && configuredApiUrl.trim()
    ? configuredApiUrl.replace(/\/+$/, "")
    : "http://127.0.0.1:8000";
