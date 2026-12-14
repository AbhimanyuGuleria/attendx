from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.api.deps import (
    AuthContext,
    PaginationParams,
    get_auth_context,
    page_count,
    require_roles,
)
from app.db.session import get_db
from app.models.academic import Enrollment
from app.models.enums import EnrollmentStatus, UserRole
from app.schemas.classes import (
    BulkEnrollmentRequest,
    BulkEnrollmentResponse,
    ClassCreateRequest,
    ClassItem,
    ClassUpdateRequest,
    EnrolledStudentItem,
    EnrollmentItem,
    FacultyBrief,
    GeofenceBrief,
)
from app.schemas.common import Page
from app.services.classes import (
    ClassRecord,
    create_class,
    drop_enrollment,
    enroll_students,
    get_class,
    get_class_with_access,
    list_class_students,
    list_classes,
    update_class,
)

router = APIRouter(prefix="/classes", tags=["classes"])


def _item(record: ClassRecord) -> ClassItem:
    course = record.course
    return ClassItem(
        id=course.id,
        code=course.code,
        name=course.name,
        subject=course.subject,
        department=course.department,
        semester=course.semester,
        faculty=FacultyBrief(
            id=record.faculty.id,
            full_name=record.faculty.full_name,
            email=record.faculty.email,
        ),
        geofence=GeofenceBrief(
            id=record.geofence.id,
            name=record.geofence.name,
            radius_m=record.geofence.radius_m,
            is_active=record.geofence.is_active,
        ),
        is_active=course.is_active,
        created_at=course.created_at,
        updated_at=course.updated_at,
    )


def _enrollment_item(enrollment: Enrollment) -> EnrollmentItem:
    return EnrollmentItem(
        class_id=enrollment.class_id,
        student_id=enrollment.student_id,
        status=enrollment.status,
        enrolled_at=enrollment.enrolled_at,
        dropped_at=enrollment.dropped_at,
    )


@router.post(
    "",
    response_model=ClassItem,
    status_code=status.HTTP_201_CREATED,
    summary="Create a class and assign faculty and geofence",
)
def create_class_endpoint(
    payload: ClassCreateRequest,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ClassItem:
    record = create_class(db, payload, actor=context.user, request=request)
    item = _item(record)
    db.commit()
    return item


@router.get(
    "",
    response_model=Page[ClassItem],
    summary="List classes visible to the current user",
)
def list_classes_endpoint(
    include_inactive: bool = Query(default=False),
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> Page[ClassItem]:
    records, total = list_classes(
        db,
        actor=context.user,
        include_inactive=include_inactive,
        offset=(pagination.page - 1) * pagination.page_size,
        limit=pagination.page_size,
    )
    return Page[ClassItem](
        items=[_item(record) for record in records],
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )


@router.get(
    "/{class_id}",
    response_model=ClassItem,
    summary="Get class details",
)
def get_class_endpoint(
    class_id: uuid.UUID,
    context: AuthContext = Depends(get_auth_context),
    db: Session = Depends(get_db),
) -> ClassItem:
    record = get_class_with_access(db, class_id, actor=context.user)
    return _item(record)


@router.patch(
    "/{class_id}",
    response_model=ClassItem,
    summary="Update a class",
)
def update_class_endpoint(
    class_id: uuid.UUID,
    payload: ClassUpdateRequest,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> ClassItem:
    record = get_class_with_access(db, class_id, actor=context.user)
    record = update_class(
        db, record, payload, actor=context.user, request=request
    )
    item = _item(record)
    db.commit()
    return item


@router.post(
    "/{class_id}/enrollments",
    response_model=BulkEnrollmentResponse,
    summary="Bulk enrol or re-enrol students",
)
def enroll_students_endpoint(
    class_id: uuid.UUID,
    payload: BulkEnrollmentRequest,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> BulkEnrollmentResponse:
    course = get_class(db, class_id)
    response = enroll_students(
        db, course, payload, actor=context.user, request=request
    )
    db.commit()
    return response


@router.delete(
    "/{class_id}/enrollments/{student_id}",
    response_model=EnrollmentItem,
    summary="Drop a student enrolment",
)
def drop_enrollment_endpoint(
    class_id: uuid.UUID,
    student_id: uuid.UUID,
    request: Request,
    context: AuthContext = Depends(require_roles(UserRole.ADMIN)),
    db: Session = Depends(get_db),
) -> EnrollmentItem:
    course = get_class(db, class_id)
    enrollment, _ = drop_enrollment(
        db,
        course,
        student_id,
        actor=context.user,
        request=request,
    )
    item = _enrollment_item(enrollment)
    db.commit()
    return item


@router.get(
    "/{class_id}/students",
    response_model=Page[EnrolledStudentItem],
    summary="List enrolled students with an optional attendance summary",
)
def list_class_students_endpoint(
    class_id: uuid.UUID,
    enrollment_status: EnrollmentStatus = Query(
        default=EnrollmentStatus.ACTIVE, alias="status"
    ),
    session_id: uuid.UUID | None = Query(default=None),
    pagination: PaginationParams = Depends(),
    context: AuthContext = Depends(
        require_roles(UserRole.ADMIN, UserRole.FACULTY)
    ),
    db: Session = Depends(get_db),
) -> Page[EnrolledStudentItem]:
    record = get_class_with_access(db, class_id, actor=context.user)
    items, total = list_class_students(
        db,
        record,
        status=enrollment_status,
        session_id=session_id,
        actor=context.user,
        offset=(pagination.page - 1) * pagination.page_size,
        limit=pagination.page_size,
    )
    return Page[EnrolledStudentItem](
        items=items,
        page=pagination.page,
        page_size=pagination.page_size,
        total=total,
        total_pages=page_count(total, pagination.page_size),
    )
