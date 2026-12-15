import { API_BASE_URL } from "@/lib/config";
import type {
  ActiveSessionItem,
  AttendanceHistoryItem,
  AuditLogItem,
  AttendanceReviewResponse,
  BulkEnrollmentResponse,
  CheckInResponse,
  ClassItem,
  Device,
  EnrolledStudentItem,
  Geofence,
  LoginResponse,
  ManualAttendanceResponse,
  ManualReasonCode,
  Page,
  RegisterResponse,
  ReviewDecision,
  SessionAttemptItem,
  SessionAttendanceResponse,
  SessionItem,
  SessionStatus,
  TemporaryPasswordResponse,
  UserProfile,
  UserRow,
  Role,
} from "@/lib/types";

export const SESSION_EXPIRED_EVENT = "attendx:session-expired";

const SESSION_KEY = "attendx.session.v1";
const INSTALLATION_KEY = "attendx.installation.v1";

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return "Something went wrong. Please try again.";
}

export function readStoredSession(): StoredSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.accessToken !== "string" ||
      typeof parsed.refreshToken !== "string"
    ) {
      return null;
    }
    return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken };
  } catch {
    return null;
  }
}

export function writeStoredSession(session: StoredSession): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearStoredSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(SESSION_KEY);
}

function expireSession(): void {
  clearStoredSession();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
}

type CapacitorWindow = Window & {
  Capacitor?: { isNativePlatform?: () => boolean };
};

export function isNativeRuntime(): boolean {
  if (typeof window === "undefined") return false;
  if (process.env.NEXT_PUBLIC_FORCE_NATIVE_DEVICE === "true") return true;
  const capacitor = (window as CapacitorWindow).Capacitor;
  return capacitor?.isNativePlatform?.() === true;
}

function createInstallationId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = (Math.random() * 16) | 0;
    const value = character === "x" ? random : (random & 0x3) | 0x8;
    return value.toString(16);
  });
}

export function getInstallationId(): string | null {
  if (!isNativeRuntime() || typeof window === "undefined") return null;
  const existing = window.localStorage.getItem(INSTALLATION_KEY);
  if (existing) return existing;
  const created = createInstallationId();
  window.localStorage.setItem(INSTALLATION_KEY, created);
  return created;
}

interface DevicePayload {
  installation_id: string;
  platform: "ANDROID";
  manufacturer?: string | null;
  model?: string | null;
  os_version?: string | null;
  app_version?: string | null;
}

export function getDevicePayload(): DevicePayload | undefined {
  const installationId = getInstallationId();
  if (!installationId) return undefined;
  return {
    installation_id: installationId,
    platform: "ANDROID",
    manufacturer: "AttendX",
    model: "Capacitor Android",
    os_version: null,
    app_version: "0.1.0",
  };
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  auth?: boolean;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

interface ErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    details?: Record<string, unknown>;
  };
}

let refreshInFlight: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const stored = readStoredSession();
    if (!stored) return false;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const installationId = getInstallationId();
    if (installationId) headers["X-Installation-Id"] = installationId;

    try {
      const response = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: "POST",
        headers,
        body: JSON.stringify({ refresh_token: stored.refreshToken }),
        cache: "no-store",
      });
      if (!response.ok) {
        expireSession();
        return false;
      }
      const payload = (await response.json()) as {
        access_token: string;
        refresh_token: string;
      };
      writeStoredSession({
        accessToken: payload.access_token,
        refreshToken: payload.refresh_token,
      });
      return true;
    } catch {
      expireSession();
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

async function parseResponse<T>(response: Response): Promise<T> {
  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const envelope = payload as ErrorEnvelope | null;
    throw new ApiError(
      response.status,
      envelope?.error?.code ?? "REQUEST_FAILED",
      envelope?.error?.message ?? `Request failed (HTTP ${response.status}).`,
      envelope?.error?.details,
    );
  }

  return payload as T;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const auth = options.auth ?? true;

  const execute = async (): Promise<Response> => {
    const headers = new Headers(options.headers);
    if (auth) {
      const stored = readStoredSession();
      if (stored) headers.set("Authorization", `Bearer ${stored.accessToken}`);
      const installationId = getInstallationId();
      if (installationId) headers.set("X-Installation-Id", installationId);
    }

    let body: BodyInit | undefined;
    if (options.body !== undefined) {
      headers.set("Content-Type", "application/json");
      body = JSON.stringify(options.body);
    }

    return fetch(`${API_BASE_URL}/api/v1${path}`, {
      method: options.method ?? "GET",
      headers,
      body,
      signal: options.signal,
      cache: "no-store",
    });
  };

  let response = await execute();
  if (response.status === 401 && auth) {
    const refreshed = await refreshAccessToken();
    if (refreshed) response = await execute();
  }
  return parseResponse<T>(response);
}

function query(
  params: Record<string, string | number | boolean | null | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    search.set(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : "";
}

export interface UserCreatePayload {
  full_name: string;
  email: string;
  password: string;
  role: Role;
  roll_number?: string | null;
  employee_id?: string | null;
  department?: string | null;
  phone?: string | null;
}

export interface ClassCreatePayload {
  code: string;
  name: string;
  subject: string;
  department?: string | null;
  semester?: string | null;
  faculty_id: string;
  geofence_id: string;
}

export interface GeofenceCreatePayload {
  name: string;
  address?: string | null;
  latitude: number;
  longitude: number;
  radius_m: number;
}

export interface SessionCreatePayload {
  class_id: string;
  title?: string | null;
  starts_at: string;
  ends_at: string;
}

export const api = {
  auth: {
    login(email: string, password: string): Promise<LoginResponse> {
      return apiRequest<LoginResponse>("/auth/login", {
        method: "POST",
        auth: false,
        body: { email, password, device: getDevicePayload() },
      });
    },
    register(payload: {
      full_name: string;
      email: string;
      password: string;
      roll_number: string;
      department?: string | null;
      phone?: string | null;
    }): Promise<RegisterResponse> {
      return apiRequest<RegisterResponse>("/auth/register", {
        method: "POST",
        auth: false,
        body: payload,
      });
    },
    me(): Promise<UserProfile> {
      return apiRequest<UserProfile>("/auth/me");
    },
    logout(refreshToken: string): Promise<void> {
      return apiRequest<void>("/auth/logout", {
        method: "POST",
        body: { refresh_token: refreshToken },
      });
    },
    changePassword(
      currentPassword: string,
      newPassword: string,
    ): Promise<void> {
      return apiRequest<void>("/auth/change-password", {
        method: "POST",
        body: {
          current_password: currentPassword,
          new_password: newPassword,
        },
      });
    },
  },

  users: {
    list(params: {
      role?: Role;
      q?: string;
      is_active?: boolean;
      page?: number;
      page_size?: number;
    } = {}): Promise<Page<UserRow>> {
      return apiRequest<Page<UserRow>>(`/users${query(params)}`);
    },
    create(payload: UserCreatePayload): Promise<UserRow> {
      return apiRequest<UserRow>("/users", { method: "POST", body: payload });
    },
    update(
      userId: string,
      payload: Partial<{
        full_name: string;
        phone: string | null;
        department: string | null;
        roll_number: string | null;
        employee_id: string | null;
        role: Role;
      }>,
    ): Promise<UserRow> {
      return apiRequest<UserRow>(`/users/${userId}`, {
        method: "PATCH",
        body: payload,
      });
    },
    setActive(userId: string, active: boolean): Promise<UserRow> {
      return apiRequest<UserRow>(
        `/users/${userId}/${active ? "activate" : "deactivate"}`,
        { method: "POST" },
      );
    },
    resetPassword(userId: string): Promise<TemporaryPasswordResponse> {
      return apiRequest<TemporaryPasswordResponse>(
        `/users/${userId}/reset-password`,
        { method: "POST" },
      );
    },
  },

  devices: {
    list(params: {
      user_id?: string;
      is_active?: boolean;
      page?: number;
      page_size?: number;
    } = {}): Promise<Page<Device>> {
      return apiRequest<Page<Device>>(`/devices${query(params)}`);
    },
    mine(): Promise<Page<Device>> {
      return apiRequest<Page<Device>>("/devices/me");
    },
    setActive(deviceId: string, active: boolean): Promise<Device> {
      return apiRequest<Device>(
        `/devices/${deviceId}/${active ? "activate" : "revoke"}`,
        { method: "POST" },
      );
    },
  },

  geofences: {
    list(params: {
      include_inactive?: boolean;
      page?: number;
      page_size?: number;
    } = {}): Promise<Page<Geofence>> {
      return apiRequest<Page<Geofence>>(`/geofences${query(params)}`);
    },
    create(payload: GeofenceCreatePayload): Promise<Geofence> {
      return apiRequest<Geofence>("/geofences", {
        method: "POST",
        body: payload,
      });
    },
    deactivate(geofenceId: string): Promise<Geofence> {
      return apiRequest<Geofence>(`/geofences/${geofenceId}/deactivate`, {
        method: "POST",
      });
    },
  },

  classes: {
    list(params: {
      include_inactive?: boolean;
      page?: number;
      page_size?: number;
    } = {}): Promise<Page<ClassItem>> {
      return apiRequest<Page<ClassItem>>(`/classes${query(params)}`);
    },
    create(payload: ClassCreatePayload): Promise<ClassItem> {
      return apiRequest<ClassItem>("/classes", { method: "POST", body: payload });
    },
    update(
      classId: string,
      payload: Partial<{ is_active: boolean; name: string }>,
    ): Promise<ClassItem> {
      return apiRequest<ClassItem>(`/classes/${classId}`, {
        method: "PATCH",
        body: payload,
      });
    },
    students(
      classId: string,
      params: {
        status?: "ACTIVE" | "DROPPED";
        page?: number;
        page_size?: number;
      } = {},
    ): Promise<Page<EnrolledStudentItem>> {
      return apiRequest<Page<EnrolledStudentItem>>(
        `/classes/${classId}/students${query(params)}`,
      );
    },
    enroll(
      classId: string,
      studentIds: string[],
    ): Promise<BulkEnrollmentResponse> {
      return apiRequest<BulkEnrollmentResponse>(
        `/classes/${classId}/enrollments`,
        { method: "POST", body: { student_ids: studentIds, status: "ACTIVE" } },
      );
    },
    drop(classId: string, studentId: string): Promise<unknown> {
      return apiRequest<unknown>(
        `/classes/${classId}/enrollments/${studentId}`,
        { method: "DELETE" },
      );
    },
  },

  sessions: {
    list(params: {
      class_id?: string;
      status?: SessionStatus;
      from_date?: string;
      to_date?: string;
      page?: number;
      page_size?: number;
    } = {}): Promise<Page<SessionItem>> {
      return apiRequest<Page<SessionItem>>(`/sessions${query(params)}`);
    },
    active(): Promise<Page<ActiveSessionItem>> {
      return apiRequest<Page<ActiveSessionItem>>("/sessions/active");
    },
    get(sessionId: string): Promise<SessionItem> {
      return apiRequest<SessionItem>(`/sessions/${sessionId}`);
    },
    attendance(sessionId: string): Promise<SessionAttendanceResponse> {
      return apiRequest<SessionAttendanceResponse>(
        `/sessions/${sessionId}/attendance`,
      );
    },
    attempts(sessionId: string): Promise<Page<SessionAttemptItem>> {
      return apiRequest<Page<SessionAttemptItem>>(
        `/sessions/${sessionId}/attempts${query({ page_size: 100 })}`,
      );
    },
    create(payload: SessionCreatePayload): Promise<SessionItem> {
      return apiRequest<SessionItem>("/sessions", {
        method: "POST",
        body: payload,
      });
    },
    open(sessionId: string): Promise<SessionItem> {
      return apiRequest<SessionItem>(`/sessions/${sessionId}/open`, {
        method: "POST",
      });
    },
    close(sessionId: string): Promise<SessionItem> {
      return apiRequest<SessionItem>(`/sessions/${sessionId}/close`, {
        method: "POST",
      });
    },
    cancel(sessionId: string): Promise<SessionItem> {
      return apiRequest<SessionItem>(`/sessions/${sessionId}/cancel`, {
        method: "POST",
      });
    },
  },

  attendance: {
    history(params: {
      class_id?: string;
      session_id?: string;
      student_id?: string;
      status?: string;
      from_date?: string;
      to_date?: string;
      page?: number;
      page_size?: number;
    } = {}): Promise<Page<AttendanceHistoryItem>> {
      return apiRequest<Page<AttendanceHistoryItem>>(
        `/attendance/history${query(params)}`,
      );
    },
    checkIn(payload: {
      request_id: string;
      session_id: string;
      latitude: number;
      longitude: number;
      accuracy_m: number;
      location_timestamp: string;
      location_provider: string;
      mock_location: boolean;
      mock_app_op_enabled: boolean | null;
      developer_options_enabled: boolean | null;
      app_version: string;
      platform: string;
    }): Promise<CheckInResponse> {
      return apiRequest<CheckInResponse>("/attendance/check-in", {
        method: "POST",
        body: payload,
      });
    },
    manual(payload: {
      session_id: string;
      student_id: string;
      reason_code: ManualReasonCode;
      reason_note?: string | null;
    }): Promise<ManualAttendanceResponse> {
      return apiRequest<ManualAttendanceResponse>("/attendance/manual", {
        method: "POST",
        body: payload,
      });
    },
    review(
      attendanceId: string,
      decision: ReviewDecision,
      reason: string,
    ): Promise<AttendanceReviewResponse> {
      return apiRequest<AttendanceReviewResponse>(
        `/attendance/${attendanceId}/review`,
        { method: "POST", body: { decision, reason } },
      );
    },
  },
};

export const auditLogsApi = {
  list(params: {
    action?: string;
    actor_id?: string;
    entity_type?: string;
    entity_id?: string;
    from_date?: string;
    to_date?: string;
    page?: number;
    page_size?: number;
  } = {}): Promise<Page<AuditLogItem>> {
    return apiRequest<Page<AuditLogItem>>(`/audit-logs${query(params)}`);
  },
  get(auditId: number): Promise<AuditLogItem> {
    return apiRequest<AuditLogItem>(`/audit-logs/${auditId}`);
  },
};

export const MANUAL_REASON_LABELS: Record<ManualReasonCode, string> = {
  BATTERY_DEAD: "Battery was dead",
  GPS_UNAVAILABLE: "GPS unavailable",
  NO_INTERNET: "No internet connection",
  DEVICE_PROBLEM: "Device problem",
  OTHER: "Other reason",
};
