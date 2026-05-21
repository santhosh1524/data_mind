# 📊 DataMind Finance Platform - Technical Documentation & Guide

DataMind is a high-precision, production-grade financial statement management platform designed for modern **Finance Operations (FinOps)**. It enables organizations to ingest, validate, audit, and track financial statements (such as Trial Balances and Income Statements) through a secure, multi-state workflow with mathematical correctness verification, idempotency protection, and a detailed audit trail.

---

## 🏗️ System Architecture Overview

```mermaid
graph TD
    A[React/Vite Frontend] -->|REST API & Real-time Subscriptions| B[Supabase Database]
    A -->|Edge function trigger| C[run-finance-checks Edge Function]
    A -->|Workflow action| D[statement-workflow Edge Function]
    C -->|Bypasses RLS via Service Role| B
    D -->|Bypasses RLS via Service Role| B
```

The system is built on a modern serverless architecture:
1. **Frontend**: React (v19) + TypeScript + TailwindCSS + Vite, styled using Radix UI primitives and Lucide icon systems for maximum clarity and responsive user experience.
2. **Backend**: Supabase serverless database (PostgreSQL) with Row-Level Security (RLS) enabled on all core tables.
3. **Business Logic (Serverless API)**: Deno-powered Supabase Edge Functions which safely handle intensive file parsing, floating-point rounding precision, state transitions, and audit logs.

---

## 🛠️ Key Architectural Components

### 1. Finance Correctness Engine
At the core of the validation engine is a Deno-based parser designed to read standard CSV financial statements. The engine performs mathematical verification:
* **Balance Check**: Compares total debits and credits. In keeping with accounting standards, it implements an exact precision threshold of `$0.01` tolerance.
* **Precision Protection**: Floating-point additions are rounded to `4` decimal places at every intermediate step, with the final discrepancy difference rounded cleanly to `4` decimal places to eliminate floating-point representation bugs (`0.09999999999990905` is rounded to `0.1`).
* **Audit Warn Rules**:
  * **Negative Amounts**: Flagged for manual audit since trial balances typically utilize standard positive offsets (debit/credit categories).
  * **Dual Sign Entries**: Triggers warnings if an account line contains both non-zero debits and credits.
  * **Missing Metadata**: Flagged if account identifiers or labels are empty.

### 2. State-Machine Workflow
Financial statements flow through a secure state machine that governs operations based on the current state:

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> ChecksPending : Run Finance Checks
    ChecksPending --> ChecksFailed : Validation Fails
    ChecksPending --> ChecksPassed : Validation Succeeds
    ChecksFailed --> Draft : Reopen
    ChecksPassed --> PendingReview : Send to Review
    ChecksPassed --> Rejected : Reject
    PendingReview --> Reviewed : Approve
    PendingReview --> Rejected : Reject
    Rejected --> Draft : Reopen
    Reviewed --> Draft : Reopen
```

* **Transition Blockers**: Trial balance statements are strictly blocked from transitioning to `Pending Review` if they have not successfully passed the validation check (i.e. `validation_passed` must be `true`).

### 3. Idempotency Protection
To prevent duplicate execution and network racing, the backend validation implements an idempotency guard:
* Transactions are accompanied by a client-generated UUID (`idempotency_key`).
* Before performing file calculations or creating new database records, the database is queried for the key. If found, the server bypasses computation and returns the cached result, returning a `status: "duplicate"` response.

### 4. Continuous Audit Logging
Every state mutation, whether failed, blocked, or succeeded, is recorded in the immutable `audit_events` ledger:
* **Captured Details**: Action type, username of initiator, success state, exact time, description of transition, and snapshot metadata of the previous/new states.

---

## 🗄️ Database Schema Design

The PostgreSQL database is organized into three highly-indexed core tables:

### 1. `statements` Table
Stores details of the uploaded raw financial files.
```sql
CREATE TABLE statements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filename text NOT NULL,
  statement_type text NOT NULL DEFAULT 'trial_balance',
  status text NOT NULL DEFAULT 'draft',
  file_content text,
  created_by text NOT NULL DEFAULT 'system',
  currency text NOT NULL DEFAULT 'USD',
  period text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT statements_status_check CHECK (
    status IN ('draft', 'checks_pending', 'checks_failed', 'checks_passed', 'pending_review', 'reviewed', 'rejected')
  ),
  CONSTRAINT statements_type_check CHECK (
    statement_type IN ('trial_balance', 'income_statement', 'balance_sheet', 'cash_flow')
  )
);
```

### 2. `validation_results` Table
Keeps record of every validation check run.
```sql
CREATE TABLE validation_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id uuid NOT NULL REFERENCES statements(id) ON DELETE CASCADE,
  validation_passed boolean NOT NULL DEFAULT false,
  validation_errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  validation_warnings jsonb NOT NULL DEFAULT '[]'::jsonb,
  debit_total numeric(20, 4) DEFAULT 0,
  credit_total numeric(20, 4) DEFAULT 0,
  difference numeric(20, 4) DEFAULT 0,
  row_count integer DEFAULT 0,
  checked_at timestamptz DEFAULT now(),
  checked_by text NOT NULL DEFAULT 'system',
  check_run_id uuid DEFAULT gen_random_uuid(),
  summary text,
  created_at timestamptz DEFAULT now()
);
```

### 3. `audit_events` Table
An immutable historical registry.
```sql
CREATE TABLE audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  statement_id uuid REFERENCES statements(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  triggered_by text NOT NULL DEFAULT 'system',
  result text,
  summary text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT audit_events_result_check CHECK (
    result IS NULL OR result IN ('pass', 'fail', 'blocked', 'success', 'error')
  )
);
```

* **Performance Optimization**: Fast-search performance indexes are built on `statements(status)`, `statements(statement_type)`, `validation_results(statement_id)`, and `audit_events(statement_id)`.
* **Triggers**: A PL/pgSQL trigger is hooked to `statements` to auto-bump the `updated_at` column upon updating fields.

---

## 🧪 Testing Suite Architecture

The system features a rigorous suite of **7 automated unit tests** written using the native Deno testing framework under `supabase/functions/run-finance-checks/index.test.ts`.

### Tested Scenarios
1. **Empty File check**: Asserts validation failure with error code `TB_EMPTY` when file contains header but no rows.
2. **Balanced Trial Balance check**: Confirms mathematical balance matching, debit/credit aggregation, and `passed: true` state.
3. **Out-of-balance Trial Balance check**: Confirms it identifies discrepancy errors exceeding `$0.01` tolerance (`TB_IMBALANCE`).
4. **Non-Numeric Amount check**: Ensures text in amount fields triggers correct data formatting errors (`TB_INVALID_AMOUNTS`).
5. **Negative Amount check**: Asserts adjusted balance entries raise `TB_NEGATIVE_AMOUNTS` warnings.
6. **Both Debit and Credit Non-Zero check**: Flags double non-zero entries correctly (`TB_BOTH_DR_CR`).
7. **Missing Account Information check**: Asserts blank account values generate audit warnings.

### How to Run Tests Locally
Open your command line, navigate to the function directory, and run the Deno test runner:
```bash
cd supabase/functions/run-finance-checks
deno test --no-check index.test.ts
```

---

## 🚀 Setup & Execution Guide

### Prerequisite installations
- Node.js (v18 or higher)
- Deno (required if running local unit tests)
- Supabase CLI (if configuring using local development CLI)

---

### Step-by-Step Installation:

#### 1. Clone the repository
```bash
git clone https://github.com/santhosh1524/data_mind.git
cd data_mind
```

#### 2. Install Frontend Dependencies
```bash
npm install
```

#### 3. Configure Environment Variables
Create a file named `.env` in the root of the project:
```env
VITE_SUPABASE_URL=https://dhlvzgqnlxenbzyfwlsm.supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key_here
```

#### 4. Deploy Database Migrations
Go to your **Supabase Dashboard** -> **SQL Editor**:
1. Copy the contents of the migration file located at: `supabase/migrations/20260520112354_create_datamind_finance_tables.sql`
2. Paste the SQL query into the Editor.
3. Click **Run**. This will build the tables, RLS policies, indexes, and seed sample financial records instantly.

#### 5. Launch the Local Development Server
Spin up the Vite server to run the frontend locally:
```bash
npm run dev
```
Open your browser and navigate to the address shown in your terminal (typically **`http://localhost:5173/`** or **`http://localhost:5174/`**).

---

## 🛡️ Production Deployment

### 1. Pushing updates to GitHub
To push any future local code modifications to GitHub:
```bash
git add .
git commit -m "feat: your-feature-name"
git push origin main
```

### 2. Deploying Supabase Edge Functions via CLI
If you make changes to Edge Functions and want to deploy them live to your production Supabase instance:
```bash
# Login to Supabase CLI
supabase login

# Deploy the validation function
supabase functions deploy run-finance-checks --project-ref dhlvzgqnlxenbzyfwlsm

# Deploy the workflow state function
supabase functions deploy statement-workflow --project-ref dhlvzgqnlxenbzyfwlsm
```
