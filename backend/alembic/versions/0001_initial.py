"""Initial AttendX schema.

Revision ID: 0001_initial
Revises:
Create Date: 2026-12-14
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0001_initial"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute("create schema if not exists extensions")
    op.execute("create extension if not exists postgis with schema extensions")
    op.execute("create extension if not exists pgcrypto with schema extensions")
    op.execute("set local search_path to public, extensions")

    # Enumerated types.
    op.execute(
        "create type user_role as enum ('STUDENT', 'FACULTY', 'ADMIN')"
    )
    op.execute(
        "create type enrollment_status as enum ('ACTIVE', 'DROPPED')"
    )
    op.execute(
        "create type session_status as enum ('SCHEDULED', 'OPEN', 'CLOSED', 'CANCELLED')"
    )
    op.execute(
        "create type attempt_decision as enum ('ACCEPTED', 'FLAGGED', 'REJECTED')"
    )
    op.execute(
        "create type attendance_status as enum ("
        "'GPS_VERIFIED', 'MANUAL_VERIFIED', 'FLAGGED_FOR_REVIEW', 'REJECTED')"
    )
    op.execute("create type attendance_method as enum ('GPS', 'MANUAL')")
    op.execute(
        "create type manual_reason_code as enum ("
        "'BATTERY_DEAD', 'GPS_UNAVAILABLE', 'NO_INTERNET', 'DEVICE_PROBLEM', 'OTHER')"
    )

    # Users.
    op.execute(
        """
        create table users (
            id uuid primary key default gen_random_uuid(),
            email varchar(255) not null,
            password_hash text not null,
            full_name varchar(120) not null,
            role user_role not null,
            roll_number varchar(40),
            employee_id varchar(40),
            department varchar(80),
            phone varchar(20),
            is_active boolean not null default true,
            token_version integer not null default 0,
            last_login_at timestamptz,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            constraint uq_users_email unique (email),
            constraint uq_users_roll_number unique (roll_number),
            constraint uq_users_employee_id unique (employee_id),
            constraint ck_users_email_lower check (email = lower(email)),
            constraint ck_users_role_fields check (
                (role = 'STUDENT' and roll_number is not null and employee_id is null)
                or (role = 'FACULTY' and employee_id is not null and roll_number is null)
                or (role = 'ADMIN' and roll_number is null and employee_id is null)
            ),
            constraint ck_users_token_version check (token_version >= 0)
        )
        """
    )
    op.execute("create index ix_users_role on users (role)")
    op.execute("create index ix_users_is_active on users (is_active)")

    # Devices.
    op.execute(
        """
        create table devices (
            id uuid primary key default gen_random_uuid(),
            user_id uuid not null references users(id) on delete cascade,
            installation_id_hash char(64) not null,
            platform varchar(20) not null default 'ANDROID',
            manufacturer varchar(80),
            model varchar(80),
            os_version varchar(40),
            app_version varchar(40),
            public_key text,
            is_active boolean not null default true,
            bound_at timestamptz not null default now(),
            last_seen_at timestamptz,
            revoked_at timestamptz,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            constraint uq_devices_user_installation unique (user_id, installation_id_hash),
            constraint ck_devices_hash_format check (installation_id_hash ~ '^[0-9a-f]{64}$'),
            constraint ck_devices_platform check (platform in ('ANDROID', 'IOS')),
            constraint ck_devices_revocation_state check (
                (is_active and revoked_at is null)
                or (not is_active and revoked_at is not null)
            )
        )
        """
    )
    op.execute(
        "create unique index uq_devices_active_installation "
        "on devices (installation_id_hash) where is_active"
    )
    op.execute("create index ix_devices_user_id on devices (user_id)")
    op.execute("create index ix_devices_is_active on devices (is_active)")

    # Refresh-token rotation families.
    op.execute(
        """
        create table refresh_tokens (
            id uuid primary key default gen_random_uuid(),
            user_id uuid not null references users(id) on delete cascade,
            device_id uuid references devices(id) on delete set null,
            family_id uuid not null,
            parent_id uuid references refresh_tokens(id) on delete set null,
            replaced_by_id uuid references refresh_tokens(id) on delete set null,
            token_hash char(64) not null,
            issued_at timestamptz not null default now(),
            expires_at timestamptz not null,
            revoked_at timestamptz,
            revoked_reason varchar(40),
            created_ip inet,
            user_agent text,
            constraint uq_refresh_tokens_token_hash unique (token_hash),
            constraint ck_refresh_tokens_hash_format check (token_hash ~ '^[0-9a-f]{64}$'),
            constraint ck_refresh_tokens_expiry_order check (expires_at > issued_at),
            constraint ck_refresh_tokens_revocation_reason check (
                revoked_at is null or revoked_reason is not null
            ),
            constraint ck_refresh_tokens_revocation_values check (
                revoked_reason is null or revoked_reason in (
                    'LOGOUT', 'ROTATED', 'REUSED', 'PASSWORD_CHANGED',
                    'DEVICE_REVOKED', 'ADMIN_REVOKED', 'EXPIRED'
                )
            )
        )
        """
    )
    op.execute("create index ix_refresh_tokens_user_id on refresh_tokens (user_id)")
    op.execute("create index ix_refresh_tokens_family_id on refresh_tokens (family_id)")
    op.execute("create index ix_refresh_tokens_expires_at on refresh_tokens (expires_at)")
    op.execute(
        "create index ix_refresh_tokens_active_user on refresh_tokens (user_id) "
        "where revoked_at is null"
    )

    # Geofences.
    op.execute(
        """
        create table geofences (
            id uuid primary key default gen_random_uuid(),
            name varchar(120) not null,
            address text,
            center geography(point, 4326) not null,
            radius_m integer not null,
            is_active boolean not null default true,
            created_by uuid references users(id) on delete set null,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            constraint ck_geofences_radius_range check (radius_m between 5 and 500),
            constraint ck_geofences_name_not_blank check (length(trim(name)) > 0)
        )
        """
    )
    op.execute("create index ix_geofences_center on geofences using gist (center)")
    op.execute("create index ix_geofences_is_active on geofences (is_active)")

    # Classes.
    op.execute(
        """
        create table classes (
            id uuid primary key default gen_random_uuid(),
            code varchar(30) not null,
            name varchar(120) not null,
            subject varchar(120) not null,
            department varchar(80),
            semester varchar(20),
            faculty_id uuid not null references users(id) on delete restrict,
            geofence_id uuid not null references geofences(id) on delete restrict,
            is_active boolean not null default true,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            constraint uq_classes_code unique (code),
            constraint ck_classes_code_uppercase check (code = upper(code)),
            constraint ck_classes_code_not_blank check (length(trim(code)) > 0),
            constraint ck_classes_name_not_blank check (length(trim(name)) > 0),
            constraint ck_classes_subject_not_blank check (length(trim(subject)) > 0)
        )
        """
    )
    op.execute("create index ix_classes_faculty_id on classes (faculty_id)")
    op.execute("create index ix_classes_geofence_id on classes (geofence_id)")
    op.execute("create index ix_classes_is_active on classes (is_active)")

    # Enrolments.
    op.execute(
        """
        create table enrollments (
            id uuid primary key default gen_random_uuid(),
            class_id uuid not null references classes(id) on delete cascade,
            student_id uuid not null references users(id) on delete cascade,
            status enrollment_status not null default 'ACTIVE',
            enrolled_at timestamptz not null default now(),
            dropped_at timestamptz,
            updated_at timestamptz not null default now(),
            constraint uq_enrollments_class_student unique (class_id, student_id),
            constraint ck_enrollments_status_timestamp check (
                (status = 'ACTIVE' and dropped_at is null)
                or (status = 'DROPPED' and dropped_at is not null)
            )
        )
        """
    )
    op.execute("create index ix_enrollments_student_id on enrollments (student_id)")
    op.execute(
        "create index ix_enrollments_class_status on enrollments (class_id, status)"
    )

    # Sessions with an immutable geofence snapshot.
    op.execute(
        """
        create table sessions (
            id uuid primary key default gen_random_uuid(),
            class_id uuid not null references classes(id) on delete restrict,
            faculty_id uuid not null references users(id) on delete restrict,
            geofence_id uuid not null references geofences(id) on delete restrict,
            title varchar(120),
            center_snapshot geography(point, 4326) not null,
            radius_m_snapshot integer not null,
            starts_at timestamptz not null,
            ends_at timestamptz not null,
            status session_status not null default 'SCHEDULED',
            opened_at timestamptz,
            closed_at timestamptz,
            cancelled_at timestamptz,
            created_by uuid not null references users(id) on delete restrict,
            created_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            constraint ck_sessions_time_order check (ends_at > starts_at),
            constraint ck_sessions_max_duration check (
                ends_at <= starts_at + interval '4 hours'
            ),
            constraint ck_sessions_radius_range check (
                radius_m_snapshot between 5 and 500
            ),
            constraint ck_sessions_open_timestamp check (
                status <> 'OPEN' or opened_at is not null
            ),
            constraint ck_sessions_closed_timestamps check (
                status <> 'CLOSED'
                or (opened_at is not null and closed_at is not null)
            ),
            constraint ck_sessions_cancelled_timestamp check (
                status <> 'CANCELLED' or cancelled_at is not null
            ),
            constraint ck_sessions_scheduled_timestamps check (
                status <> 'SCHEDULED'
                or (opened_at is null and closed_at is null and cancelled_at is null)
            )
        )
        """
    )
    op.execute(
        "create index ix_sessions_class_starts on sessions (class_id, starts_at desc)"
    )
    op.execute(
        "create index ix_sessions_faculty_starts on sessions (faculty_id, starts_at desc)"
    )
    op.execute(
        "create index ix_sessions_status_window on sessions (status, starts_at, ends_at)"
    )
    op.execute(
        "create unique index uq_sessions_open_class on sessions (class_id) "
        "where status = 'OPEN'"
    )

    # Append-only check-in evidence.
    op.execute(
        """
        create table attendance_attempts (
            id uuid primary key default gen_random_uuid(),
            request_id uuid not null,
            payload_hash char(64) not null,
            session_id uuid not null references sessions(id) on delete restrict,
            student_id uuid not null references users(id) on delete restrict,
            device_id uuid not null references devices(id) on delete restrict,
            latitude double precision not null,
            longitude double precision not null,
            location_point geography(point, 4326) not null,
            accuracy_m real not null,
            location_timestamp timestamptz not null,
            submitted_at timestamptz not null default now(),
            distance_m double precision,
            decision attempt_decision not null,
            risk_score smallint,
            reasons jsonb not null default '[]'::jsonb,
            signals jsonb not null default '{}'::jsonb,
            ip_address inet,
            user_agent text,
            constraint uq_attendance_attempts_request_id unique (request_id),
            constraint ck_attendance_attempts_payload_hash check (
                payload_hash ~ '^[0-9a-f]{64}$'
            ),
            constraint ck_attendance_attempts_latitude check (latitude between -90 and 90),
            constraint ck_attendance_attempts_longitude check (
                longitude between -180 and 180
            ),
            constraint ck_attendance_attempts_accuracy check (
                accuracy_m > 0 and accuracy_m <= 10000
            ),
            constraint ck_attendance_attempts_distance check (
                distance_m is null or distance_m >= 0
            ),
            constraint ck_attendance_attempts_risk_score check (
                risk_score is null or risk_score between 0 and 100
            ),
            constraint ck_attendance_attempts_reasons_type check (
                jsonb_typeof(reasons) = 'array'
            ),
            constraint ck_attendance_attempts_signals_type check (
                jsonb_typeof(signals) = 'object'
            ),
            constraint ck_attendance_attempts_decision_reasons check (
                (decision = 'ACCEPTED' and jsonb_array_length(reasons) = 0)
                or (decision in ('FLAGGED', 'REJECTED')
                    and jsonb_array_length(reasons) > 0)
            )
        )
        """
    )
    op.execute(
        "create index ix_attempts_session_student "
        "on attendance_attempts (session_id, student_id)"
    )
    op.execute(
        "create index ix_attempts_student_submitted "
        "on attendance_attempts (student_id, submitted_at desc)"
    )
    op.execute(
        "create index ix_attempts_decision_submitted "
        "on attendance_attempts (decision, submitted_at desc)"
    )
    op.execute(
        "create index ix_attempts_session_decision "
        "on attendance_attempts (session_id, decision)"
    )

    # Final attendance record.
    op.execute(
        """
        create table attendance (
            id uuid primary key default gen_random_uuid(),
            session_id uuid not null references sessions(id) on delete restrict,
            student_id uuid not null references users(id) on delete restrict,
            attempt_id uuid references attendance_attempts(id) on delete restrict,
            status attendance_status not null,
            method attendance_method not null,
            verified_by uuid references users(id) on delete set null,
            manual_reason_code manual_reason_code,
            manual_reason_note text,
            review_note text,
            recorded_at timestamptz not null default now(),
            updated_at timestamptz not null default now(),
            constraint uq_attendance_session_student unique (session_id, student_id),
            constraint ck_attendance_gps_attempt check (
                method <> 'GPS' or attempt_id is not null
            ),
            constraint ck_attendance_manual_attempt check (
                method <> 'MANUAL' or attempt_id is null
            ),
            constraint ck_attendance_manual_reason check (
                method <> 'MANUAL' or manual_reason_code is not null
            ),
            constraint ck_attendance_manual_reason_method check (
                manual_reason_code is null or method = 'MANUAL'
            ),
            constraint ck_attendance_manual_note_method check (
                manual_reason_note is null or method = 'MANUAL'
            ),
            constraint ck_attendance_gps_verified_shape check (
                status <> 'GPS_VERIFIED'
                or (method = 'GPS' and verified_by is null)
            ),
            constraint ck_attendance_flagged_shape check (
                status <> 'FLAGGED_FOR_REVIEW'
                or (method = 'GPS' and attempt_id is not null and verified_by is null)
            ),
            constraint ck_attendance_manual_verified_by check (
                status <> 'MANUAL_VERIFIED' or verified_by is not null
            ),
            constraint ck_attendance_manual_verified_reason check (
                status <> 'MANUAL_VERIFIED'
                or method <> 'MANUAL'
                or manual_reason_code is not null
            ),
            constraint ck_attendance_gps_override_note check (
                status <> 'MANUAL_VERIFIED'
                or method <> 'GPS'
                or review_note is not null
            ),
            constraint ck_attendance_rejected_shape check (
                status <> 'REJECTED'
                or (verified_by is not null and review_note is not null)
            ),
            constraint ck_attendance_other_reason_note check (
                manual_reason_code is null
                or manual_reason_code <> 'OTHER'
                or (manual_reason_note is not null
                    and length(trim(manual_reason_note)) > 0)
            ),
            constraint ck_attendance_review_note_not_blank check (
                review_note is null or length(trim(review_note)) > 0
            )
        )
        """
    )
    op.execute(
        "create index ix_attendance_session_status on attendance (session_id, status)"
    )
    op.execute(
        "create index ix_attendance_student_recorded "
        "on attendance (student_id, recorded_at desc)"
    )
    op.execute("create index ix_attendance_status on attendance (status)")

    # Append-only audit log.
    op.execute(
        """
        create table audit_logs (
            id bigserial primary key,
            actor_id uuid references users(id) on delete set null,
            action varchar(80) not null,
            entity_type varchar(40) not null,
            entity_id uuid,
            request_id uuid,
            details jsonb not null default '{}'::jsonb,
            ip_address inet,
            user_agent text,
            created_at timestamptz not null default now(),
            constraint ck_audit_logs_details_type check (jsonb_typeof(details) = 'object')
        )
        """
    )
    op.execute(
        "create index ix_audit_logs_actor_created "
        "on audit_logs (actor_id, created_at desc)"
    )
    op.execute(
        "create index ix_audit_logs_action_created "
        "on audit_logs (action, created_at desc)"
    )
    op.execute(
        "create index ix_audit_logs_entity on audit_logs (entity_type, entity_id)"
    )
    op.execute("create index ix_audit_logs_created on audit_logs (created_at desc)")

    # Keep updated_at correct even when rows are changed outside the ORM.
    op.execute(
        """
        create or replace function attendx_set_updated_at()
        returns trigger
        language plpgsql
        as $$
        begin
            new.updated_at = now();
            return new;
        end;
        $$
        """
    )
    for table in (
        "users",
        "devices",
        "geofences",
        "classes",
        "enrollments",
        "sessions",
        "attendance",
    ):
        op.execute(
            f"create trigger {table}_set_updated_at "
            f"before update on {table} "
            "for each row execute function attendx_set_updated_at()"
        )

    # Append-only protection.
    op.execute(
        """
        create or replace function attendx_prevent_mutation()
        returns trigger
        language plpgsql
        as $$
        begin
            raise exception 'Table % is append-only', tg_table_name;
        end;
        $$
        """
    )
    for table in ("attendance_attempts", "audit_logs"):
        op.execute(
            f"create trigger {table}_append_only "
            f"before update or delete on {table} "
            "for each row execute function attendx_prevent_mutation()"
        )

    # Defense-in-depth: no public client role may read or write directly.
    for table in (
        "users",
        "devices",
        "refresh_tokens",
        "geofences",
        "classes",
        "enrollments",
        "sessions",
        "attendance_attempts",
        "attendance",
        "audit_logs",
    ):
        op.execute(f"alter table {table} enable row level security")


def downgrade() -> None:
    op.execute("set local search_path to public, extensions")
    for table in (
        "audit_logs",
        "attendance",
        "attendance_attempts",
        "sessions",
        "enrollments",
        "classes",
        "geofences",
        "refresh_tokens",
        "devices",
        "users",
    ):
        op.execute(f"drop table if exists {table} cascade")

    op.execute("drop function if exists attendx_prevent_mutation()")
    op.execute("drop function if exists attendx_set_updated_at()")

    for enum_name in (
        "manual_reason_code",
        "attendance_method",
        "attendance_status",
        "attempt_decision",
        "session_status",
        "enrollment_status",
        "user_role",
    ):
        op.execute(f"drop type if exists {enum_name}")
