"""Database triggers enforcing cross-table integrity invariants."""

import sqlalchemy as sa

from app.db.base import Base

sqlite_trg_silver_no_rejected = sa.DDL("""
CREATE TRIGGER IF NOT EXISTS trg_silver_no_rejected
BEFORE INSERT ON silver_records
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'Bronze record already exists in rejected_records')
    WHERE EXISTS (
        SELECT 1 FROM rejected_records
        WHERE bronze_record_id = NEW.bronze_record_id
    );
END;
""")

sqlite_trg_rejected_no_silver = sa.DDL("""
CREATE TRIGGER IF NOT EXISTS trg_rejected_no_silver
BEFORE INSERT ON rejected_records
FOR EACH ROW
BEGIN
    SELECT RAISE(ABORT, 'Bronze record already exists in silver_records')
    WHERE EXISTS (
        SELECT 1 FROM silver_records
        WHERE bronze_record_id = NEW.bronze_record_id
    );
END;
""")

pg_func_silver_rejected_exclusivity = sa.DDL("""
CREATE OR REPLACE FUNCTION check_silver_rejected_exclusivity()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_TABLE_NAME = 'silver_records' THEN
        IF EXISTS (
            SELECT 1 FROM rejected_records
            WHERE bronze_record_id = NEW.bronze_record_id
        ) THEN
            RAISE EXCEPTION 'Bronze record % already exists in rejected_records',
                NEW.bronze_record_id;
        END IF;
    ELSIF TG_TABLE_NAME = 'rejected_records' THEN
        IF EXISTS (
            SELECT 1 FROM silver_records
            WHERE bronze_record_id = NEW.bronze_record_id
        ) THEN
            RAISE EXCEPTION 'Bronze record % already exists in silver_records',
                NEW.bronze_record_id;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
""")

pg_trg_silver = sa.DDL("""
CREATE OR REPLACE TRIGGER trg_silver_no_rejected
BEFORE INSERT ON silver_records
FOR EACH ROW
EXECUTE FUNCTION check_silver_rejected_exclusivity();
""")

pg_trg_rejected = sa.DDL("""
CREATE OR REPLACE TRIGGER trg_rejected_no_silver
BEFORE INSERT ON rejected_records
FOR EACH ROW
EXECUTE FUNCTION check_silver_rejected_exclusivity();
""")

# Register event listeners for DDL execution on schema creation
sa.event.listen(
    Base.metadata,
    "after_create",
    sqlite_trg_silver_no_rejected.execute_if(dialect="sqlite"),
)
sa.event.listen(
    Base.metadata,
    "after_create",
    sqlite_trg_rejected_no_silver.execute_if(dialect="sqlite"),
)
sa.event.listen(
    Base.metadata,
    "after_create",
    pg_func_silver_rejected_exclusivity.execute_if(dialect="postgresql"),
)
sa.event.listen(
    Base.metadata,
    "after_create",
    pg_trg_silver.execute_if(dialect="postgresql"),
)
sa.event.listen(
    Base.metadata,
    "after_create",
    pg_trg_rejected.execute_if(dialect="postgresql"),
)
