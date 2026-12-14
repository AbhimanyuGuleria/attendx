from __future__ import annotations

import sys

from sqlalchemy import select

from app.core.config import settings
from app.core.security import hash_password, validate_password_strength
from app.db.session import get_sessionmaker
from app.models.auth import User
from app.models.enums import UserRole
from app.services.audit import write_audit


def main() -> int:
    email = (settings.seed_admin_email or "").strip().lower()
    password = settings.seed_admin_password or ""
    full_name = settings.seed_admin_name.strip() or "AttendX Administrator"

    if not email or not password:
        print(
            "SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be set in backend/.env.",
            file=sys.stderr,
        )
        return 2

    try:
        validate_password_strength(password)
    except ValueError as exc:
        print(f"Seed admin password does not meet policy: {exc}", file=sys.stderr)
        return 2

    session_factory = get_sessionmaker()
    with session_factory() as db:
        existing = db.scalar(select(User).where(User.email == email))
        if existing is not None:
            if existing.role is UserRole.ADMIN:
                print(f"Admin already exists: {existing.id} {existing.email}")
                return 0
            print(
                f"Email {email} already belongs to a {existing.role.value} account.",
                file=sys.stderr,
            )
            return 1

        user = User(
            email=email,
            password_hash=hash_password(password),
            full_name=full_name,
            role=UserRole.ADMIN,
            roll_number=None,
            employee_id=None,
            is_active=True,
            token_version=0,
        )
        db.add(user)
        db.flush()
        write_audit(
            db,
            actor_id=None,
            action="USER_CREATED",
            entity_type="user",
            entity_id=user.id,
            details={"role": UserRole.ADMIN.value, "source": "seed_command"},
        )
        db.commit()
        print(f"Created admin: {user.id} {user.email}")
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
