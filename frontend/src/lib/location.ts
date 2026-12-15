import { Capacitor, registerPlugin } from "@capacitor/core";

import { isNativeRuntime } from "@/lib/api";

export interface LocationFix {
  latitude: number;
  longitude: number;
  accuracy_m: number;
  timestamp: number;
  provider: string;
  mock_location: boolean;
  mock_app_op_enabled: boolean | null;
  developer_options_enabled: boolean | null;
  platform: "ANDROID" | "WEB";
}

interface NativeFix {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
  provider?: string;
  mockLocation?: boolean;
  mockAppOpEnabled?: boolean | null;
  developerOptionsEnabled?: boolean | null;
}

interface NativeLocationBridge {
  getCurrentFix?: () => Promise<NativeFix>;
}

interface AttendXLocationPlugin {
  getCurrentFix(): Promise<NativeFix>;
}

const AttendXLocation = registerPlugin<AttendXLocationPlugin>("AttendXLocation");

type BridgeWindow = Window & { AttendXLocation?: NativeLocationBridge };

function browserFix(): Promise<LocationFix> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("This browser does not expose a geolocation API."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy_m: position.coords.accuracy,
          timestamp: position.timestamp,
          provider: "browser",
          mock_location: false,
          mock_app_op_enabled: null,
          developer_options_enabled: null,
          platform: "WEB",
        }),
      (error) => {
        const message =
          error.code === error.PERMISSION_DENIED
            ? "Location permission was denied."
            : error.code === error.TIMEOUT
              ? "The location request timed out."
              : "A location fix could not be obtained.";
        reject(new Error(message));
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

export async function captureLocation(): Promise<LocationFix> {
  if (!isNativeRuntime()) {
    throw new Error(
      "GPS check-in requires the AttendX Android app. The web dashboard can review sessions but cannot submit a device-bound check-in.",
    );
  }

  const bridge = (window as BridgeWindow).AttendXLocation;
  const nativeFix =
    bridge?.getCurrentFix?.bind(bridge) ??
    (Capacitor.isNativePlatform()
      ? AttendXLocation.getCurrentFix.bind(AttendXLocation)
      : null);

  if (nativeFix) {
    const fix = await nativeFix();
    return {
      latitude: fix.latitude,
      longitude: fix.longitude,
      accuracy_m: fix.accuracy,
      timestamp: fix.timestamp,
      provider: fix.provider ?? "fused",
      mock_location: fix.mockLocation ?? false,
      mock_app_op_enabled: fix.mockAppOpEnabled ?? null,
      developer_options_enabled: fix.developerOptionsEnabled ?? null,
      platform: "ANDROID",
    };
  }

  if (process.env.NEXT_PUBLIC_FORCE_NATIVE_DEVICE === "true") {
    return browserFix();
  }

  throw new Error(
    "The native location plugin is not installed yet. The Capacitor shell will provide the device fix.",
  );
}
