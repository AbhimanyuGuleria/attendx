from __future__ import annotations

from logging.config import fileConfig

from sqlalchemy import create_engine, pool

from alembic import context
from app.core.config import settings
from app.db.base import Base
from app.models import *  # noqa: F403  (registers every table on the metadata)

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata

# PostGIS distributions may install reference tables (for example spatial_ref_sys or the
# TIGER geocoder tables) in the default schema. They are owned by an extension, not by
# this application, so never compare them against the model metadata.
EXTENSION_TABLES = {
    "spatial_ref_sys",
    "geography_columns",
    "geometry_columns",
    "raster_columns",
    "raster_overviews",
}
EXTENSION_SCHEMAS = {"extensions", "topology", "tiger", "tiger_data"}


def include_object(object, name, type_, reflected, compare_to):  # type: ignore[no-untyped-def]
    schema = getattr(object, "schema", None)
    if type_ == "table":
        if name in EXTENSION_TABLES:
            return False
        if reflected:
            # Ignore tables that the application does not define. Some PostGIS images
            # pre-install the TIGER/Topology extensions in the public schema, and those
            # tables are not application drift. Missing application tables, columns,
            # types, indexes and constraints are still detected.
            key = f"{schema}.{name}" if schema else name
            if key not in target_metadata.tables:
                return False
    return schema not in EXTENSION_SCHEMAS


def _database_url() -> str:
    if not settings.database_url:
        raise RuntimeError(
            "DATABASE_URL is not configured. Copy backend/.env.example to backend/.env."
        )
    return settings.database_url


def run_migrations_offline() -> None:
    context.configure(
        url=_database_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        compare_type=True,
        include_object=include_object,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    connectable = create_engine(
        _database_url(),
        poolclass=pool.NullPool,
        connect_args={"connect_timeout": 15},
    )
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            compare_type=True,
            # Server defaults such as gen_random_uuid() are owned by the migration.
            # Alembic compares them textually and reports false positives for
            # extension functions, so schema verification covers them instead.
            compare_server_default=False,
            include_object=include_object,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
