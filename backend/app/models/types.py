from __future__ import annotations

from enum import Enum as PyEnum

from geoalchemy2 import Geography
from sqlalchemy import BIGINT, JSON, Enum, Integer, String
from sqlalchemy.dialects import postgresql


# PostgreSQL native enum. SQLite stores the same string values with a CHECK constraint.
def enum_type(enum_cls: type[PyEnum], name: str) -> Enum:
    return Enum(
        enum_cls,
        name=name,
        values_callable=lambda members: [member.value for member in members],
        native_enum=True,
        validate_strings=True,
    )


# SQLite needs INTEGER (not BIGINT) for an autoincrementing primary key.
BigIntegerPK = BIGINT().with_variant(Integer(), "sqlite")

# SQLite cannot parse "geography(POINT,4326)"; tests that do not use geography use TEXT.
GeographyPoint = Geography(
    geometry_type="POINT",
    srid=4326,
    spatial_index=False,
).with_variant(String(), "sqlite")

JSONType = JSON().with_variant(postgresql.JSONB(astext_type=String()), "postgresql")
IPAddressType = postgresql.INET().with_variant(String(45), "sqlite")
