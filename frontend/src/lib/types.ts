export type Role = "STUDENT" | "FACULTY" | "ADMIN";

export type SessionStatus = "SCHEDULED" | "OPEN" | "CLOSED" | "CANCELLED";

export type AttendanceStatus =
  | "GPS_VERIFIED"
  | "MANUAL_VERIFIED"
  | "FLAGGED_FOR_REVIEW"
  | "REJECTED";

export type AttendanceMethod = "GPS" | "MANUAL";

export type AttemptDecision = "ACCEPTED" | "FLAGGED" | "REJECTED";

export type EnrollmentStatus = "ACTIVE" | "DROPPED";

export type ManualReasonCode =
  | "BATTERY_DEAD"
  | "GPS_UNAVAILABLE"
  | "NO_INTERNET"
  | "DEVICE_PROBLEM"
  | "OTHER";

export type ReviewDecision = "APPROVE" | "REJECT";

export interface Page<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  roll_number: string | null;
  employee_id: string | null;
  department: string | null;
  phone: string | null;
  is_active: boolean;
  last_login_at: string | null;
}

export interface UserRow extends UserProfile {
  created_at: string;
}

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  token_type: "bearer";
  expires_in: number;
  user: {
    id: string;
    full_name: string;
    role: Role;
  };
  device: { id: string; is_new: boolean } | null;
}

export interface RegisterResponse {
  user: UserProfile;
  access_token: string;
  refresh_token: string;
  token_type: "bearer";
  expires_in: number;
}

export interface Device {
  id: string;
  user_id: string;
  platform: string;
  manufacturer: string | null;
  model: string | null;
  os_version: string | null;
  app_version: string | null;
  is_active: boolean;
  bound_at: string;
  last_seen_at: string | null;
  revoked_at: string | null;
}

export interface Geofence {
  id: string;
  name: string;
  address: string | null;
  latitude: number;
  longitude: number;
  radius_m: number;
  is_active: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface FacultyBrief {
  id: string;
  full_name: string;
  email: string;
}

export interface GeofenceBrief {
  id: string;
  name: string;
  radius_m: number;
  is_active: boolean;
}

export interface ClassItem {
  id: string;
  code: string;
  name: string;
  subject: string;
  department: string | null;
  semester: string | null;
  faculty: FacultyBrief;
  geofence: GeofenceBrief;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface SessionClassBrief {
  id: string;
  code: string;
  name: string;
}

export interface SessionFacultyBrief {
  id: string;
  full_name: string;
}

export interface SessionItem {
  id: string;
  class: SessionClassBrief;
  faculty: SessionFacultyBrief;
  title: string | null;
  starts_at: string;
  ends_at: string;
  status: SessionStatus;
  latitude: number;
  longitude: number;
  radius_m: number;
  opened_at: string | null;
  closed_at: string | null;
  cancelled_at: string | null;
}

export interface ActiveSessionItem extends SessionItem {
  my_attendance_status: AttendanceStatus | null;
  server_time: string;
}

export interface SessionAttendanceSession {
  id: string;
  class_id: string;
  status: SessionStatus;
}

export interface SessionAttendanceCounts {
  enrolled: number;
  gps_verified: number;
  manual_verified: number;
  flagged: number;
  absent: number;
}

export interface SessionAttendanceStudent {
  student_id: string;
  roll_number: string | null;
  full_name: string;
  attendance_id: string | null;
  attendance_status: AttendanceStatus | null;
  method: AttendanceMethod | null;
  recorded_at: string | null;
}

export interface SessionAttendanceResponse {
  session: SessionAttendanceSession;
  counts: SessionAttendanceCounts;
  students: SessionAttendanceStudent[];
}

export interface AttemptStudent {
  id: string;
  roll_number: string | null;
  full_name: string;
}

export interface SessionAttemptItem {
  attempt_id: string;
  student: AttemptStudent;
  device_id: string;
  decision: AttemptDecision;
  reasons: string[];
  risk_score: number | null;
  distance_m: number | null;
  accuracy_m: number;
  latitude: number;
  longitude: number;
  location_timestamp: string;
  submitted_at: string;
  signals: Record<string, unknown>;
}

export interface EnrolledStudentItem {
  student_id: string;
  full_name: string;
  roll_number: string | null;
  enrollment_status: EnrollmentStatus;
  enrolled_at: string;
  dropped_at: string | null;
  attendance_status: AttendanceStatus | null;
}

export interface BulkEnrollmentResponse {
  added: string[];
  reactivated: string[];
  skipped: string[];
  errors: { student_id: string; code: string; message: string }[];
}

export interface CheckInResponse {
  attempt_id: string;
  attendance_id: string;
  status: AttendanceStatus;
  method: AttendanceMethod;
  distance_m: number;
  accuracy_m: number;
  message: string;
  reasons: string[];
  idempotent_replay: boolean;
}

export interface AttendanceHistoryClass {
  id: string;
  code: string;
  name: string;
}

export interface AttendanceHistoryStudent {
  id: string;
  roll_number: string | null;
  full_name: string;
}

export interface AttendanceHistoryItem {
  attendance_id: string;
  session_id: string;
  class: AttendanceHistoryClass;
  student: AttendanceHistoryStudent;
  status: AttendanceStatus;
  method: AttendanceMethod;
  recorded_at: string;
}

export interface ManualAttendanceResponse {
  attendance_id: string;
  status: AttendanceStatus;
  method: AttendanceMethod;
  verified_by: string;
  manual_reason_code: ManualReasonCode;
  manual_reason_note: string | null;
  recorded_at: string;
}

export interface AttendanceReviewResponse {
  attendance_id: string;
  status: AttendanceStatus;
  method: AttendanceMethod;
  verified_by: string;
  review_note: string;
  updated_at: string;
}

export interface AuditActorBrief {
  id: string;
  full_name: string;
  email: string;
}

export interface AuditLogItem {
  id: number;
  actor: AuditActorBrief | null;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  request_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface TemporaryPasswordResponse {
  temporary_password: string;
  message: string;
}
