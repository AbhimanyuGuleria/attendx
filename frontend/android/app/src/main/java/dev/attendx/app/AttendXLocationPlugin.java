package dev.attendx.app;

import android.Manifest;
import android.app.AppOpsManager;
import android.content.Context;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.provider.Settings;

import androidx.annotation.NonNull;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
        name = "AttendXLocation",
        permissions = {
                @Permission(
                        alias = "location",
                        strings = {
                                Manifest.permission.ACCESS_FINE_LOCATION,
                                Manifest.permission.ACCESS_COARSE_LOCATION
                        }
                )
        }
)
public class AttendXLocationPlugin extends Plugin {
    private static final long LOCATION_TIMEOUT_MS = 15_000L;
    private static final long FRESH_LAST_KNOWN_MS = 30_000L;
    private static final float GOOD_ACCURACY_M = 30.0f;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private LocationManager locationManager;
    private PluginCall pendingCall;
    private Location bestLocation;
    private LocationListener locationListener;

    private final Runnable timeoutRunnable = new Runnable() {
        @Override
        public void run() {
            PluginCall call = pendingCall;
            Location location = bestLocation;
            cleanup();
            if (call == null) {
                return;
            }
            if (location != null) {
                resolve(call, location);
            } else {
                call.reject("Timed out waiting for a location fix. Go outdoors or check GPS settings, then try again.");
            }
        }
    };

    private final LocationListener internalListener = new LocationListener() {
        @Override
        public void onLocationChanged(@NonNull Location location) {
            considerLocation(location);
            if (location.getAccuracy() <= GOOD_ACCURACY_M) {
                PluginCall call = pendingCall;
                Location result = bestLocation != null ? bestLocation : location;
                cleanup();
                if (call != null) {
                    resolve(call, result);
                }
            }
        }

        @Override
        public void onStatusChanged(String provider, int status, Bundle extras) {
            // Status callback retained for older Android versions; fixes arrive via onLocationChanged.
        }

        @Override
        public void onProviderEnabled(@NonNull String provider) {
        }

        @Override
        public void onProviderDisabled(@NonNull String provider) {
        }
    };

    @Override
    public void load() {
        locationManager = (LocationManager) getContext().getSystemService(Context.LOCATION_SERVICE);
    }

    @PluginMethod
    public void getCurrentFix(PluginCall call) {
        if (pendingCall != null) {
            call.reject("A location request is already in progress.");
            return;
        }
        if (locationManager == null) {
            call.reject("Android location service is unavailable.");
            return;
        }

        PermissionState state = getPermissionState("location");
        if (state == PermissionState.GRANTED) {
            startLocationRequest(call);
        } else {
            pendingCall = call;
            requestPermissionForAlias("location", call, "locationPermissionCallback");
        }
    }

    @PermissionCallback
    public void locationPermissionCallback(PluginCall call) {
        if (getPermissionState("location") == PermissionState.GRANTED) {
            startLocationRequest(call);
        } else {
            cleanup();
            call.reject("Location permission was denied. AttendX needs location permission for GPS check-in.");
        }
    }

    private void startLocationRequest(PluginCall call) {
        pendingCall = call;
        bestLocation = null;

        boolean anyProviderEnabled = false;
        for (String provider : candidateProviders()) {
            considerLocation(safeLastKnownLocation(provider));
            if (isProviderEnabled(provider)) {
                anyProviderEnabled = true;
            }
        }

        if (bestLocation != null
                && bestLocation.getAccuracy() <= GOOD_ACCURACY_M
                && System.currentTimeMillis() - bestLocation.getTime() <= FRESH_LAST_KNOWN_MS) {
            Location result = bestLocation;
            cleanup();
            resolve(call, result);
            return;
        }

        if (!anyProviderEnabled) {
            cleanup();
            call.reject("Location is turned off. Enable device location and try again.");
            return;
        }

        locationListener = internalListener;
        try {
            for (String provider : candidateProviders()) {
                if (isProviderEnabled(provider)) {
                    locationManager.requestLocationUpdates(
                            provider,
                            0L,
                            0.0f,
                            locationListener,
                            Looper.getMainLooper()
                    );
                }
            }
        } catch (SecurityException error) {
            cleanup();
            call.reject("Location permission is not available.", error);
            return;
        } catch (IllegalArgumentException error) {
            cleanup();
            call.reject("No usable location provider is available on this device.", error);
            return;
        }

        handler.postDelayed(timeoutRunnable, LOCATION_TIMEOUT_MS);
    }

    private String[] candidateProviders() {
        return new String[]{
                LocationManager.GPS_PROVIDER,
                LocationManager.NETWORK_PROVIDER,
                LocationManager.PASSIVE_PROVIDER
        };
    }

    private boolean isProviderEnabled(String provider) {
        try {
            return locationManager.isProviderEnabled(provider);
        } catch (IllegalArgumentException | NullPointerException error) {
            return false;
        }
    }

    private Location safeLastKnownLocation(String provider) {
        try {
            return locationManager.getLastKnownLocation(provider);
        } catch (SecurityException | IllegalArgumentException error) {
            return null;
        }
    }

    private void considerLocation(Location location) {
        if (location == null) {
            return;
        }
        if (bestLocation == null || location.getAccuracy() < bestLocation.getAccuracy()) {
            bestLocation = location;
        }
    }

    private void cleanup() {
        handler.removeCallbacks(timeoutRunnable);
        if (locationManager != null && locationListener != null) {
            try {
                locationManager.removeUpdates(locationListener);
            } catch (RuntimeException ignored) {
                // The activity may already be destroyed; clearing state is enough.
            }
        }
        locationListener = null;
        pendingCall = null;
        bestLocation = null;
    }

    private void resolve(PluginCall call, Location location) {
        Context context = getContext();
        JSObject result = new JSObject();
        result.put("latitude", location.getLatitude());
        result.put("longitude", location.getLongitude());
        result.put("accuracy", location.getAccuracy());
        result.put("timestamp", location.getTime() > 0L ? location.getTime() : System.currentTimeMillis());
        result.put("provider", location.getProvider() == null ? "unknown" : location.getProvider());
        result.put("mockLocation", isMockLocation(context, location));
        result.put("mockAppOpEnabled", isMockAppOpEnabled(context));
        result.put("developerOptionsEnabled", isDeveloperOptionsEnabled(context));
        call.resolve(result);
    }

    private boolean isMockLocation(Context context, Location location) {
        boolean fromMockProvider;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            fromMockProvider = location.isMock();
        } else {
            fromMockProvider = location.isFromMockProvider();
        }
        boolean legacyMockSetting = false;
        try {
            legacyMockSetting = Settings.Secure.getInt(
                    context.getContentResolver(),
                    Settings.Secure.ALLOW_MOCK_LOCATION,
                    0
            ) != 0;
        } catch (RuntimeException ignored) {
            legacyMockSetting = false;
        }
        return fromMockProvider || legacyMockSetting;
    }

    private boolean isMockAppOpEnabled(Context context) {
        try {
            AppOpsManager appOps = (AppOpsManager) context.getSystemService(Context.APP_OPS_SERVICE);
            if (appOps == null) {
                return false;
            }
            int mode = appOps.checkOpNoThrow(
                    AppOpsManager.OPSTR_MOCK_LOCATION,
                    Process.myUid(),
                    context.getPackageName()
            );
            return mode == AppOpsManager.MODE_ALLOWED;
        } catch (RuntimeException error) {
            return false;
        }
    }

    private boolean isDeveloperOptionsEnabled(Context context) {
        try {
            return Settings.Global.getInt(
                    context.getContentResolver(),
                    Settings.Global.DEVELOPMENT_SETTINGS_ENABLED,
                    0
            ) != 0;
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    @Override
    protected void handleOnDestroy() {
        PluginCall call = pendingCall;
        cleanup();
        if (call != null) {
            call.reject("The location request was cancelled because the app closed.");
        }
        super.handleOnDestroy();
    }
}
