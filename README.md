# DataPulse

**Enterprise Data Integration, Data Quality, and Supply Chain Intelligence Platform**

DataPulse is an enterprise-grade platform engineered to streamline high-throughput data integration, automated data quality scoring, and real-time supply chain telemetry.

---

## Current Status vs. Planned Platform Capabilities

To maintain interview-defensible clarity and transparency, the project strictly distinguishes what has been implemented from future roadmap deliverables:

### Implemented Functionality (Milestones 1–7 & Angular Frontend)

#### Foundation & Architecture (Milestone 1)
- **Modular Architecture**: Layered backend directory layout separating routing, configuration, database infrastructure, data models, schemas, services, and repositories.
- **Centralized Configuration**: Environment variable and `.env` parsing via `pydantic-settings` with type safety, sensible development defaults, and cached access (`get_settings()`).
- **Application Entry Point & Lifecycle**: FastAPI application factory configuring CORS middleware, OpenAPI documentation endpoints, and lifespan disposal of connection pools.
- **Configurable Versioned Routing**: Dynamic routing anchored to `API_V1_PREFIX` (defaulting to `/api/v1`).
- **Stateless Liveness Probes**: `GET /health` and `GET /api/v1/health` reporting application operational status, runtime environment, semantic version, and ISO 8601 UTC server timestamps. Kept strictly independent of database connectivity to prevent orchestrator probe cascading failures.

#### PostgreSQL Database Foundation (Milestone 2)
- **SQLAlchemy 2.x Synchronous ORM & Psycopg 3**: Engine factory with connection pooling (`pool_size`, `max_overflow`, `pool_pre_ping=True`) and lazy instantiation (zero connections at module import time).
- **Session & Transaction Lifecycle**: `get_db()` FastAPI dependency with reliable cleanup using `try/finally` (`session.close()`). Transactions are not auto-committed, keeping commit/rollback boundaries explicit in caller layers.
- **Foundational ORM Entity**: `DataSource` model (`app/models/data_source.py`) using SQLAlchemy 2.0 typed mappings (`Mapped`, `mapped_column`), constraints, and database-level creation timestamps.
- **Alembic Database Migrations**: Centralized migration environment dynamically reading `DATABASE_URL` from settings, configured with `Base.metadata` autogenerate support and initial migration script (`5104853c9ceb_create_data_sources_table.py`).
- **Database Readiness Probe**: `GET /api/v1/health/database` executing a lightweight `SELECT 1` query. Returns HTTP 200 when connected, or HTTP 503 when unconfigured or unreachable. All client errors are sanitized to never leak connection URLs, credentials, or internal tracebacks.

#### Data Source Management API (Milestone 3)
- **Layered Architecture**: Strict separation of concerns across Schemas, Repositories, Services, and Controllers.
- **Pydantic v2 Validation**: Comprehensive schemas with whitespace stripping, string length constraints, explicit null rejection, and model validators rejecting empty update payloads with HTTP 422.
- **Transaction Boundaries**: Repository handles persistence operations (`add`, `flush`, queries) without committing. Service layer orchestrates business logic and manages explicit `commit()` / `rollback()` cycles.
- **Data Source Endpoints**:
  - `POST /api/v1/sources`: Register new data sources (defaults `is_active=True`).
  - `GET /api/v1/sources`: List data sources with pagination (`skip`, `limit`) and optional `is_active` filtering.
  - `GET /api/v1/sources/{source_id}`: Retrieve source by primary key ID (HTTP 404 if missing).
  - `PATCH /api/v1/sources/{source_id}`: Partially update source details (rejects empty payloads and explicit nulls with HTTP 422).
  - `PATCH /api/v1/sources/{source_id}/activate`: Mark source as active (idempotent, HTTP 200).
  - `PATCH /api/v1/sources/{source_id}/deactivate`: Mark source as inactive (HTTP 200).
- **Error Sanitization**: Database commit failures are caught in the service layer, triggering immediate rollback and returning sanitized HTTP 500 responses without leaking internal SQL or tracebacks.

#### Data Ingestion & Source Adapters (Milestone 4)
- **Modular Adapter Architecture**: Abstract `BaseSourceAdapter` and dynamic `AdapterFactory` resolving registered source types (`csv`, `rest`, `rest_api`, `api`).
- **CSV Ingestion Adapter**:
  - Streaming size check enforcing 10 MB ceiling (HTTP 413).
  - Strict UTF-8 decoding rejection (HTTP 422).
  - Configurable single-character field delimiter (default `,`).
  - Strict header validation: non-emptiness, whitespace trimming, and duplicate column rejection (HTTP 422).
  - Ragged row detection and 10,000 record count ceiling enforcement (HTTP 422).
  - Blank row skipping with tallying in metadata.
- **REST API Ingestion Adapter**:
  - Outbound SSRF defense: enforces globally routable public IPs (`ip.is_global`), unmaps IPv4-mapped IPv6, and blocks loopback, private RFC 1918, link-local, carrier-grade NAT, multicast, reserved, and broadcast addresses (HTTP 400).
  - Pre-request DNS resolution with multi-IP address validation (`socket.getaddrinfo`), rejecting if any resolved IP is non-global.
  - Safe URL parsing rejecting malformed URLs, out-of-range ports (0-65535), and embedded credentials with controlled HTTP 400.
  - HTTPS enforcement by default (`allow_insecure_http=False`) and optional outbound domain allowlist.
  - Disabled redirects (`follow_redirects=False`) to prevent open redirect SSRF bypasses (HTTP 502).
  - Streaming response byte ceiling enforcement (HTTP 502) and 10,000 record ceiling (HTTP 502).
  - 15.0s best-effort cooperative execution deadline (HTTP 504) enforced at post-DNS, chunk streaming, and parsing checkpoints.
  - Flexible envelope precedence: explicit `data_key` strict extraction (HTTP 502 on mismatch), root arrays, or standard candidate envelopes (`data`, `items`, `records`, `results`) selecting the first valid list of dicts.
  - Sensitive header and URL query secret redaction (`Authorization`, `token`, `key`, `secret`, `password`, etc.) with URL fragments stripped in output metadata.
- **Standardized Ingestion Result**: `IngestionResult` schema returning extraction statistics and persistent batch identity.
- **Ingestion Endpoints**:
  - `POST /api/v1/sources/{source_id}/ingest/csv`: Multipart CSV upload for registered active CSV sources.
  - `POST /api/v1/sources/{source_id}/ingest/rest`: JSON parameter query for registered active REST sources.

#### Bronze Raw-Data Storage & Batch Management (Milestone 5)
- **Two-Phase Transaction Lifecycle**:
  - Phase 1: Registers `IngestionBatch` entity in `running` state with start timestamp and commits before external extraction.
  - Phase 2: Executes source adapter, bulk inserts raw records into `bronze_records`, updates batch to `succeeded` with row counts and byte metrics, and commits atomically.
  - Failure Resilience: Adapter exceptions or persistence errors trigger immediate rollback of uncommitted Bronze rows, reload the batch, and record a permanent `failed` state with sanitized error diagnostics.
- **Medallion Bronze Storage**:
  - `ingestion_batches`: Tracks operational lifecycle (`running`, `succeeded`, `failed`), public UUID, timestamps, record counts, byte counts, and metadata.
  - `bronze_records`: Stores parsed raw extracted record structures in `JSONB` with zero-based `record_index` positions and unique `(batch_id, record_index)` constraints. Source identity is resolved relationally through the batch.
- **Referential Integrity & Retention**:
  - Non-destructive `ON DELETE RESTRICT` with SQLAlchemy `passive_deletes=True` prevents accidental or cascading deletion of historical data. Data sources must be deactivated rather than deleted.
- **Batch Inspection APIs**:
  - `GET /api/v1/batches`: Paginated batch history with `source_id` and `status` filtering in `created_at DESC` order.
  - `GET /api/v1/batches/{batch_id}`: Detailed batch diagnostics and sanitized metadata by public UUID.
  - `GET /api/v1/batches/{batch_id}/records`: Paginated raw Bronze records in deterministic `record_index ASC` order.

#### Data Quality, Silver Layer & Rejection Handling (Milestone 6)
- **Source-Specific Validation Configuration**:
  - Defined per `DataSource` via versioned JSON/JSONB `validation_config` attribute.
  - Validates field constraints: `required`, `nullable`, `type` (`string`, `integer`, `number`, `boolean`, `date`, `datetime`), `min`, `max`, `min_length`, `max_length`, `allowed_values`, and `trim`.
  - Sources without explicit configuration safely pass through all fields to Silver without rejections.
- **Pure Data Quality Engine (`DataQualityEngine`)**:
  - Evaluates each Bronze record independently; failures on one record do not halt batch evaluation.
  - Converts and standardises valid types (string trimming, numeric casting, ISO-8601 formatting).
  - Collects structured `rejection_reasons` (`field`, `error_code`, `message`, `original_value`).
  - Redacts sensitive original values matching security keywords (`token`, `key`, `secret`, `password`, `auth`).
- **Medallion Silver Storage (`silver_records`)**:
  - Stores standardised, validated record structures with preserved `(batch_id, record_index)` and `bronze_record_id` lineage.
  - Unique constraint on `bronze_record_id` guarantees each Bronze record is persisted in Silver at most once.
  - Bronze records remain completely immutable source evidence.
- **Dead-Letter Rejection Store (`rejected_records`)**:
  - Stores structured validation failure diagnostics for failed records with `bronze_record_id` and `record_index`.
  - Mutual Exclusivity: Each Bronze record is partitioned into either Silver or Rejection, never both.
- **Quality Run Tracking (`data_quality_runs`)**:
  - Tracks operational processing status (`running`, `succeeded`, `failed`), `records_examined`, `records_valid`, `records_rejected`, timestamps, and summary breakdown.
  - Enforces invariant: `records_examined = records_valid + records_rejected`.
  - Two-Phase Transaction: Registers run in `running` state (Phase 1), bulk inserts Silver/Rejected records and marks `succeeded` atomically (Phase 2), with immediate rollback and failure diagnostics on error.
  - Prevents duplicate processing of already succeeded batches (returns HTTP 409 Conflict).
- **Data Quality & Silver APIs**:
  - `POST /api/v1/batches/{batch_id}/process`: Triggers quality processing for a succeeded batch.
  - `GET /api/v1/quality-runs/{run_id}`: Detailed quality run metrics and violation summary.
  - `GET /api/v1/batches/{batch_id}/silver-records`: Paginated Silver records ordered by `record_index ASC`.
  - `GET /api/v1/batches/{batch_id}/rejected-records`: Paginated Rejected records with structured failure reasons.
  - `GET /api/v1/rejected-records/{record_id}`: Single rejected record detail.

#### Incremental Processing, Gold Layer & Curated Intelligence (Milestone 7)
- **Persistent High Watermarks (`gold_watermarks`)**:
  - Durable per-source tracking of `last_processed_silver_id`, `last_event_time`, and `records_processed_total`.
  - Row-level locking (`SELECT ... FOR UPDATE`) prevents concurrent incremental execution race conditions.
  - Monotonically advancing watermark semantics with configurable `lookback_window` for late-arriving records.
- **Incremental Processing Engine (`GoldService` & `GoldRepository`)**:
  - Two-Phase Transactional execution: Run created in `running` state (Phase 1), records processed and watermark advanced in `succeeded` state atomically (Phase 2), with immediate rollback and failure diagnostics on error.
  - Source-level incremental execution (`POST /api/v1/sources/{source_id}/gold/process`) querying Silver records strictly above high watermark.
  - Batch-level curated ingestion (`POST /api/v1/batches/{batch_id}/gold/process`) allowing direct batch promotion.
  - Strict Idempotency: Duplicate executions over the same data window yield 0 newly considered records without altering aggregated state.
- **Curated Analytical Gold Layer**:
  - `gold_inventory_items`: Deterministic upsert and deduplication on `(source_id, warehouse, sku)`. Retains latest pricing and cumulative quantities.
  - `gold_supplier_performance`: Recalculates supplier conformance rates, valid units promoted, and quarantined quantities directly from Silver/Rejected telemetry.
  - `gold_sales_summary`: Aggregates transactional volume, total revenue, unit prices, and transaction timestamps per SKU.
- **Gold Processing Telemetry (`gold_processing_runs`)**:
  - Tracks UUID `run_id`, processing scope, timestamps, watermark progression (`watermark_before`, `watermark_after`), and classified records (`considered`, `inserted`, `updated`, `skipped`, `failed`).
- **REST API Endpoints**:
  - `POST /api/v1/sources/{source_id}/gold/process`: Trigger incremental processing for a source with optional `lookback_window`.
  - `POST /api/v1/batches/{batch_id}/gold/process`: Trigger Gold curation for a specific Ingestion Batch.
  - `GET /api/v1/gold/runs`: Paginated execution history with source/status filtering.
  - `GET /api/v1/gold/runs/{run_id}`: Single processing run inspection.
  - `GET /api/v1/gold/watermarks`: List all active persistent watermarks.
  - `GET /api/v1/gold/watermarks/{source_id}`: High watermark status for a specific data source.
  - `GET /api/v1/gold/inventory`: Paginated, searchable, warehouse-filterable curated inventory datasets.
  - `GET /api/v1/gold/supplier-performance`: Supplier quality benchmarks and pass rates.
  - `GET /api/v1/gold/sales-analytics`: Aggregated sales revenue and velocity summaries.
- **Full Frontend Integration (Angular 21)**:
  - Curated Analytics Workspace & Incremental Engine views (`/gold`).
  - Active Stage 5 Gold Curated node in Pipeline DAG Monitor with live data flow telemetry.
  - Strict Live Mode / Demo Mode isolation.

#### Authentication & Security (RBAC + JWT)
- **Password Hashing**: PBKDF2-HMAC-SHA256 salted password hashing (600,000 iterations) in `app/core/security.py`.
- **Stateless Bearer JWT**: RFC 7519 HS256 JWT issuance and verification requiring `SECRET_KEY` at startup.
- **User Account Storage**: `User` model (`app/models/user.py`) with unique lowercase email index and role support (`operator`, `analyst`, `admin`).
- **Authentication Endpoints**:
  - `POST /api/v1/auth/register`: Register a new user account and return an access token (201 Created / 409 Conflict).
  - `POST /api/v1/auth/login`: Authenticate with email and password to obtain a Bearer JWT (200 OK / 401 Unauthorized).
  - `GET /api/v1/auth/me`: Retrieve the authenticated user profile using a Bearer token (200 OK / 401 Unauthorized).
  - `POST /api/v1/auth/logout`: Stateless session logout acknowledgement (200 OK).
- **Known Auth Limitation**: The frontend `/forgot-password` route is a UI-only acknowledgement flow; no backend SMTP or automated password-reset endpoint is implemented.

### Security Architecture & Known Operational Limitations
- **Cooperative Monotonic Deadline**: Enforces a 15.0s best-effort ceiling using `time.monotonic()` at explicit checkpoints (post-DNS, immediately before requesting each response chunk, immediately after chunk return, and pre/post JSON parsing). Synchronous OS DNS resolution (`socket.getaddrinfo`), blocking socket reads, and C-level `json.loads` cannot be forcibly interrupted mid-call in a synchronous architecture.
- **DNS TOCTOU Rebinding**: Pre-request DNS validation inspects all resolved IPv4/IPv6 addresses. However, because standard HTTP client libraries perform independent socket resolution, a Time-of-Check to Time-of-Use (TOCTOU) gap exists against malicious DNS rebinding without connection socket pinning; production deployments should enforce egress routing through a forward proxy or infrastructure firewall.
- **Multipart Upload Buffering**: In CSV ingestion, endpoint chunk validation enforces the 10 MB payload ceiling. However, Starlette/FastAPI multipart parsers may buffer initial headers and spool chunks to disk before endpoint handler execution; production reverse proxies (e.g. Nginx `client_max_body_size 10m;`) should enforce size limits at the network edge.
- **Synchronous Processing Boundaries**: Milestones 6 and 7 execute quality validation and Gold transformations synchronously within request boundaries; very large batches (> 100k records) should be partitioned or migrated to worker queues in future milestones.

### Implemented Capabilities Summary

- [x] **Milestone 1**: Project foundation, clean modular architecture, centralized settings, health endpoint, test suite, and packaging.
- [x] **Milestone 2**: PostgreSQL database foundation, SQLAlchemy 2.x synchronous ORM, DataSource model, and Alembic migrations.
- [x] **Milestone 3**: Data Source Management REST API (CRUD, pagination, filtering, activation/deactivation).
- [x] **Milestone 4**: Data ingestion and source adapters (CSV + SSRF-hardened REST).
- [x] **Milestone 5**: Bronze raw-data storage and batch metadata.
- [x] **Milestone 6**: Data quality, validation, rejected records, and Silver standardisation.
- [x] **Milestone 7**: Incremental processing, deduplication, persistent watermarks, and Gold analytical datasets.
- [x] **Authentication & Angular 21 Frontend**: JWT authentication, Medallion explorer views, lineage view, and Gold analytics dashboard with Demo/Live mode switching.

---

## Architecture and Directory Structure

### Verified System Architecture & Medallion Data Flow

```mermaid
flowchart LR
    subgraph Client["Angular 21 SPA (:4200)"]
        UI["Overview, Sources, Ingestion, Quality, Lineage, Gold"]
    end

    subgraph Proxy["Proxy / Edge"]
        P["proxy.conf.json / Nginx (/api, /health -> :8000)"]
    end

    subgraph Backend["FastAPI Backend (:8000)"]
        AUTH["/api/v1/auth"]
        SRC["/api/v1/sources"]
        ING["/api/v1/sources/{id}/ingest/*"]
        BAT["/api/v1/batches & /lineage"]
        QUAL["/api/v1/quality-runs & /rejected-records"]
        GOLD["/api/v1/gold/*"]
    end

    subgraph Database["PostgreSQL 16 (:5432)"]
        T_USR[("users")]
        T_SRC[("data_sources")]
        T_BRZ[("ingestion_batches & bronze_records")]
        T_QUAL[("data_quality_runs")]
        T_SLV[("silver_records")]
        T_REJ[("rejected_records")]
        T_GOLD[("gold_watermarks, gold_processing_runs, gold_inventory_items, gold_sales_summary, gold_sales_contributions, gold_supplier_performance")]
    end

    UI --> P --> Backend
    AUTH --> T_USR
    SRC --> T_SRC
    ING --> T_BRZ
    BAT --> T_BRZ & T_SLV & T_REJ & T_GOLD
    QUAL --> T_QUAL & T_SLV & T_REJ
    T_BRZ -->|"Quality Gate (E = V + R)"| T_SLV & T_REJ
    T_SLV -->|"Incremental Watermark Engine"| T_GOLD
    GOLD --> T_GOLD
```

The repository contains a FastAPI + PostgreSQL backend (`app/`, `alembic/`, `tests/`), an Angular 21 frontend (`frontend/`), Docker Compose configuration, and GitHub Actions CI (`.github/workflows/ci.yml`):

```text
datapulse/
├── alembic/                       # Alembic database migration environment & 6 revisions
├── app/
│   ├── adapters/                  # Ingestion connectors (base, csv_adapter, rest_adapter, factory)
│   ├── api/v1/endpoints/          # auth, batches, gold, health, ingestion, quality, sources
│   ├── core/                      # config.py (Pydantic Settings) & security.py (PBKDF2 + JWT)
│   ├── db/                        # base.py & session.py (SQLAlchemy engine + get_db)
│   ├── models/                    # SQLAlchemy ORM models (DataSource, User, Bronze/Silver/Rejected, Gold)
│   ├── repositories/              # batch, data_source, gold, quality repositories
│   ├── schemas/                   # Pydantic request/response schemas
│   ├── services/                  # auth, data_source, ingestion, quality_engine, quality_service, gold_service
│   └── main.py                    # FastAPI application factory, CORS, and lifespan
├── frontend/                      # Angular 21 SPA
│   ├── src/app/core/              # guards, interceptors, models, services (Auth, Mode, API clients)
│   ├── src/app/features/          # auth, batches, bronze, dashboard, data-quality, gold, ingestion, lineage, pipeline-monitor, rejected, silver, sources
│   ├── angular.json
│   ├── package.json
│   └── proxy.conf.json            # Proxies /api and /health to http://127.0.0.1:8000
├── tests/                         # Pytest suite (233 tests)
├── .env.example                   # Environment variables template
├── .gitignore                     # Git ignore rules
├── alembic.ini                    # Alembic CLI configuration
├── pyproject.toml                 # Project metadata, dependencies, Ruff & Pytest settings
├── requirements.txt               # Production Python dependencies
├── requirements-dev.txt           # Development & testing Python dependencies
└── README.md                      # Project documentation
```

---

## Prerequisites

- **Python**: 3.12+ (tested with Python 3.12.14)
- **PostgreSQL**: 14+ (tested with PostgreSQL 16) with Psycopg 3 driver
- **Node.js & npm**: Node.js 20+ / 22+ (tested with v22.23.1) and npm 10+ for the Angular 21 frontend

---

## Setup and Installation

### 1. Backend Setup (FastAPI + PostgreSQL)

```bash
# From project root (datapulse/)
python3.12 -m venv .venv
source .venv/bin/activate

# Install core and development dependencies
pip install -r requirements.txt
pip install -r requirements-dev.txt
```

### 2. Environment Configuration

Copy the example configuration and set a strong `SECRET_KEY` plus your PostgreSQL `DATABASE_URL`:

```bash
cp .env.example .env
# Generate a random SECRET_KEY:
# openssl rand -hex 32
```

Required environment variables:
- `SECRET_KEY`: Required JWT signing secret (minimum 16 characters; application startup fails if missing).
- `DATABASE_URL`: PostgreSQL connection string (`postgresql+psycopg://<username>:<password>@<host>:<port>/<database_name>`).
- `JWT_ALGORITHM`: Signing algorithm (default `HS256`).
- `ACCESS_TOKEN_EXPIRE_MINUTES`: Token lifetime in minutes (default `1440`).
- `CORS_ORIGINS`: Allowed frontend origins (includes `http://localhost:4200`).

### 3. Database Migrations (Alembic)

```bash
# Apply all database migrations
alembic upgrade head

# Optional: seed an initial admin during fresh migration by setting DATAPULSE_SEED_ADMIN_PASSWORD
# Inspect current revision
alembic current
```

### 4. Running the Backend

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Interactive API documentation is available at [http://localhost:8000/docs](http://localhost:8000/docs).

### 5. Frontend Setup & Running (Angular 21)

```bash
cd frontend
npm install
npx ng serve --port 4200 --proxy-config proxy.conf.json
```

`frontend/proxy.conf.json` proxies `/api` and `/health` requests from `http://localhost:4200` to `http://127.0.0.1:8000`. Open [http://localhost:4200](http://localhost:4200) in your browser.

---

## Available Endpoints

### 1. Health Probes
- `GET /health` — Root stateless liveness probe (200 OK)
- `GET /api/v1/health` — Versioned stateless liveness probe (200 OK)
- `GET /api/v1/health/database` — Database readiness probe (200 OK / 503 Service Unavailable)

### 2. Data Source Management
- `POST /api/v1/sources` — Register a new data source (201 Created)
- `GET /api/v1/sources?skip=0&limit=100&is_active=true` — Paginated list of sources (200 OK)
- `GET /api/v1/sources/{source_id}` — Retrieve source by ID (200 OK / 404 Not Found)
- `PATCH /api/v1/sources/{source_id}` — Partially update source (200 OK / 404 / 422)
- `PATCH /api/v1/sources/{source_id}/activate` — Activate source (200 OK / 404)
- `PATCH /api/v1/sources/{source_id}/deactivate` — Deactivate source (200 OK / 404)

### 3. Data Ingestion
- `POST /api/v1/sources/{source_id}/ingest/csv` — Multipart upload, validation, batch creation, and Bronze persistence for active CSV source (200 OK / 400 / 404 / 413 / 422)
- `POST /api/v1/sources/{source_id}/ingest/rest` — External REST API query, SSRF defense, envelope extraction, and Bronze persistence for active REST source (200 OK / 400 / 404 / 502 / 504)

### 4. Batch & Bronze Record Inspection
- `GET /api/v1/batches?skip=0&limit=20&source_id=1&status=succeeded` — Paginated ingestion batch history with optional filters (200 OK)
- `GET /api/v1/batches/{batch_id}` — Inspect detailed batch operational metadata and diagnostics by public UUID (200 OK / 404 Not Found)
- `GET /api/v1/batches/{batch_id}/records?skip=0&limit=50` — Paginated raw Bronze records for a batch in record_index ASC order (200 OK / 404 Not Found)
- `GET /api/v1/batches/{batch_id}/lineage?skip=0&limit=50` — Authenticated, paginated end-to-end batch lineage from Source and Batch through Bronze, Data Quality, Silver/Quarantine, and Gold promotion (200 OK / 401 / 404)

### 5. Data Quality, Silver & Rejection Management
- `POST /api/v1/batches/{batch_id}/process` — Execute data quality validation, persist valid records to Silver, persist invalid records to Rejections (200 OK / 400 / 404 / 409 Conflict)
- `GET /api/v1/quality-runs?skip=0&limit=20&batch_id=...&status=succeeded` — Authenticated, paginated list of Data Quality runs (200 OK / 401)
- `GET /api/v1/quality-runs/{run_id}` — Inspect quality run operational diagnostics, counts, and violation breakdown (200 OK / 404 Not Found)
- `GET /api/v1/batches/{batch_id}/silver-records?skip=0&limit=50` — Paginated standardized Silver records in record_index ASC order (200 OK / 404 Not Found)
- `GET /api/v1/batches/{batch_id}/rejected-records?skip=0&limit=50` — Paginated rejected records with detailed reasons in record_index ASC order (200 OK / 404 Not Found)
- `GET /api/v1/rejected-records?skip=0&limit=50&batch_id=...` — Authenticated, paginated quarantined records across batches (200 OK / 401)
- `GET /api/v1/rejected-records/{record_id}` — Single rejected record detail with structured failure reasons (200 OK / 404 Not Found)

---

## Docker Compose Quickstart

Run PostgreSQL 16, FastAPI (with automatic `alembic upgrade head`), and the Angular frontend via Docker Compose:

```bash
cp .env.example .env
# Edit .env and set a strong SECRET_KEY (e.g. `openssl rand -hex 32`)
docker compose up --build
```

Services will be available at:
- **Angular Frontend**: [http://localhost:4200](http://localhost:4200)
- **FastAPI Backend & OpenAPI Docs**: [http://localhost:8000/docs](http://localhost:8000/docs)

---

## Sample End-to-End API Workflow

```bash
# 1. Register a user and capture the Bearer token
TOKEN=$(curl -s -X POST http://localhost:8000/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"engineer@datapulse.io","password":"StrongPassword123!","full_name":"Data Engineer","role":"admin"}' \
  | python3 -c "import sys, json; print(json.load(sys.stdin)['access_token'])")

# 2. Register a CSV data source with validation rules
SOURCE_ID=$(curl -s -X POST http://localhost:8000/api/v1/sources \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Warehouse Stock CSV",
    "source_type": "csv",
    "validation_config": {
      "version": 1,
      "fields": {
        "sku": {"type": "string", "required": true, "min_length": 3},
        "quantity": {"type": "integer", "required": true, "min": 1},
        "unit_price": {"type": "number", "required": true, "min": 0.01},
        "warehouse": {"type": "string", "required": true, "allowed_values": ["WH-NORTH", "WH-SOUTH"]}
      }
    }
  }' | python3 -c "import sys, json; print(json.load(sys.stdin)['id'])")

# 3. Upload a CSV batch (2 valid rows, 1 invalid row)
cat << 'EOF' > /tmp/sample_stock.csv
sku,product_name,quantity,unit_price,warehouse
SKU-101,Precision Bearing,50,42.50,WH-NORTH
SKU-102,Flow Sensor,25,120.00,WH-SOUTH
SKU-ERR,Bad Quantity,-5,10.00,WH-NORTH
EOF

BATCH_ID=$(curl -s -X POST "http://localhost:8000/api/v1/sources/${SOURCE_ID}/ingest/csv" \
  -F "file=@/tmp/sample_stock.csv" \
  -F "delimiter=," | python3 -c "import sys, json; print(json.load(sys.stdin)['batch_id'])")

# 4. Run Data Quality validation (E = V + R -> 3 = 2 + 1)
curl -s -X POST "http://localhost:8000/api/v1/batches/${BATCH_ID}/process" | python3 -m json.tool

# 5. Inspect persisted batch lineage (authenticated)
curl -s -H "Authorization: Bearer ${TOKEN}" \
  "http://localhost:8000/api/v1/batches/${BATCH_ID}/lineage" | python3 -m json.tool

# 6. Trigger incremental Gold processing & query curated inventory
curl -s -X POST "http://localhost:8000/api/v1/sources/${SOURCE_ID}/gold/process" | python3 -m json.tool
curl -s "http://localhost:8000/api/v1/gold/inventory" | python3 -m json.tool
```

---

## UI Screenshots

| Login Gateway | Overview Dashboard |
| :---: | :---: |
| ![Login Gateway](docs/screenshots/01_login.png) | ![Overview Dashboard](docs/screenshots/02_overview_dashboard.png) |

| Data Quality Engine | Record Lineage |
| :---: | :---: |
| ![Data Quality Engine](docs/screenshots/03_data_quality.png) | ![Record Lineage](docs/screenshots/04_record_lineage.png) |

| Gold Analytics |
| :---: |
| ![Gold Analytics](docs/screenshots/05_gold_analytics.png) |

---

## Automated Tests & Code Quality

```bash
# Backend lint & SQLite unit tests (from project root)
ruff check app tests alembic
pytest tests/ -m "not postgres" -v

# Isolated PostgreSQL integration tests (requires a dedicated *_test database)
DATAPULSE_TEST_DATABASE_URL="postgresql+psycopg://datapulse_user:datapulse_pass@localhost:5432/datapulse_test" \
  pytest -m postgres -v

# Frontend unit tests & production build (from frontend/)
cd frontend
npx ng test --watch=false
npx ng build
```

- **Backend SQLite Unit & API Suite (`pytest -m "not postgres"`)**: 234 tests executing against an isolated in-memory SQLite database without requiring an external PostgreSQL instance.
- **Backend PostgreSQL Integration Suite (`pytest -m postgres`)**: 3 end-to-end tests running `alembic upgrade head`, auth, Medallion processing, lineage, and incremental watermarks against an isolated PostgreSQL `*_test` database.
- **Frontend (`ng test` / Vitest)**: 98 tests across 21 test files covering components, services, guards, and pipes.
