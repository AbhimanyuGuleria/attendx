from __future__ import annotations

from logging.config import fileConfig

from sqlalchemy import create_engine, pool, text

from alembic import context
from app.core.config import settings
from app.db.base import Base
from app.models import *  # noqa: F403  (registers every table on the metadata)

config = context.config

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata

# PostGIS distributions install reference tables (for example spatial_ref_sys or the
# TIGER geocoder tables) that are owned by an extension, not by this application.
# Never include them in autogenerate comparisons.
EXTENSION_TABLES = {
    "spatial_ref_sys",
    "geography_columns",
    "geometry_columns",
    "raster_columns",
    "raster_overviews",
}
EXTENSION_SCHEMAS = {"extensions", "topology", "tiger", "tiger_data"}
_extension_owned_tables: set[tuple[str, str]] = set()


def _load_extension_owned_tables(connection):  # type: ignore[no-untyped-def]
    rows = connection.execute(
        text(
            """
            select n.nspname, c.relname
            from pg_class c
            join pg_namespace n on n.oid = c.relnamespace
            join pg_depend d
              on d.objid = c.oid
             and d.classid = 'pg_class'::regclass
             and d.refclassid = 'pg_extension'::regclass
             and d.deptype = 'e'
            where c.relkind in ('r', 'p', 'v', 'm', 'f')
            """
        )
    )
    return {(schema, name) for schema, name in rows}


def include_object(object, name, type_, reflected, compare_to):  # type: ignore[no-untyped-def]
    if type_ == "table":
        schema = getattr(object, "schema", None) or "public"
        if name in EXTENSION_TABLES or (schema, name) in _extension_owned_tables:
            return False
    return getattr(object, "schema", None) not in EXTENSION_SCHEMAS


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
    # Use a short-lived separate connection for the extension metadata query. Running it on
    # the migration connection would open an implicit transaction before Alembic starts
    # its own, leaving the migration uncommitted when the connection closes.
    with connectable.connect() as extension_connection:
        _extension_owned_tables.update(
            _load_extension_owned_tables(extension_connection)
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
