/*
  # DataMind Finance Platform - Core Tables

  ## New Tables

  ### 1. statements
  - `id` (uuid, primary key)
  - `filename` (text) - original uploaded filename
  - `statement_type` (text) - e.g. 'trial_balance', 'income_statement'
  - `status` (text) - workflow state: draft | checks_pending | checks_failed | checks_passed | pending_review | reviewed | rejected
  - `file_content` (text) - raw CSV content
  - `created_by` (text) - user identifier
  - `created_at` (timestamptz)
  - `updated_at` (timestamptz)
  - `currency` (text)
  - `period` (text) - e.g. '2024-Q1'

  ### 2. validation_results
  - `id` (uuid, primary key)
  - `statement_id` (uuid, FK to statements)
  - `validation_passed` (boolean)
  - `validation_errors` (jsonb) - array of error objects
  - `validation_warnings` (jsonb) - array of warning objects
  - `debit_total` (numeric)
  - `credit_total` (numeric)
  - `difference` (numeric)
  - `checked_at` (timestamptz)
  - `checked_by` (text)
  - `check_run_id` (uuid) - idempotency key
  - `summary` (text)
  - `row_count` (integer)

  ### 3. audit_events
  - `id` (uuid, primary key)
  - `statement_id` (uuid, FK to statements)
  - `event_type` (text) - e.g. 'finance_check_run', 'send_to_review', 'upload'
  - `triggered_by` (text)
  - `result` (text) - 'pass' | 'fail' | 'blocked' | 'success'
  - `summary` (text)
  - `metadata` (jsonb) - extra context
  - `created_at` (timestamptz)

  ## Security
  - RLS enabled on all tables
  - Authenticated users can read/write all data (single-tenant demo)
  - Anonymous users have read access for demo purposes
*/

-- Statements table
CREATE TABLE IF NOT EXISTS statements (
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

-- Validation results table
CREATE TABLE IF NOT EXISTS validation_results (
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

-- Audit events table
CREATE TABLE IF NOT EXISTS audit_events (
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

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_statements_status ON statements(status);
CREATE INDEX IF NOT EXISTS idx_statements_type ON statements(statement_type);
CREATE INDEX IF NOT EXISTS idx_statements_created_at ON statements(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_validation_results_statement_id ON validation_results(statement_id);
CREATE INDEX IF NOT EXISTS idx_validation_results_checked_at ON validation_results(checked_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_statement_id ON audit_events(statement_id);
CREATE INDEX IF NOT EXISTS idx_audit_events_created_at ON audit_events(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_events_event_type ON audit_events(event_type);

-- Updated_at trigger for statements
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_statements_updated_at ON statements;
CREATE TRIGGER update_statements_updated_at
  BEFORE UPDATE ON statements
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Enable RLS
ALTER TABLE statements ENABLE ROW LEVEL SECURITY;
ALTER TABLE validation_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;

-- RLS Policies: allow anon and authenticated for demo (single-tenant finance platform)
CREATE POLICY "Public read statements"
  ON statements FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public insert statements"
  ON statements FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Public update statements"
  ON statements FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Public read validation_results"
  ON validation_results FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public insert validation_results"
  ON validation_results FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

CREATE POLICY "Public read audit_events"
  ON audit_events FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE POLICY "Public insert audit_events"
  ON audit_events FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- Seed sample data: balanced trial balance
INSERT INTO statements (id, filename, statement_type, status, created_by, currency, period, file_content, created_at)
VALUES (
  '11111111-1111-1111-1111-111111111111',
  'trial_balance_Q1_2024_balanced.csv',
  'trial_balance',
  'draft',
  'alice@datamind.io',
  'USD',
  '2024-Q1',
  'account_number,account_name,debit,credit,currency
1000,Cash and Cash Equivalents,150000.00,0.00,USD
1100,Accounts Receivable,85000.00,0.00,USD
1200,Inventory,45000.00,0.00,USD
1500,Property Plant Equipment,200000.00,0.00,USD
2000,Accounts Payable,0.00,95000.00,USD
2100,Short-term Loans,0.00,50000.00,USD
2500,Long-term Debt,0.00,180000.00,USD
3000,Common Stock,0.00,100000.00,USD
3100,Retained Earnings,0.00,55000.00,USD
4000,Revenue,0.00,125000.00,USD
5000,Cost of Goods Sold,75000.00,0.00,USD
6000,Operating Expenses,50000.00,0.00,USD',
  now() - interval '2 days'
),
(
  '22222222-2222-2222-2222-222222222222',
  'trial_balance_Q1_2024_unbalanced.csv',
  'trial_balance',
  'draft',
  'bob@datamind.io',
  'USD',
  '2024-Q1',
  'account_number,account_name,debit,credit,currency
1000,Cash and Cash Equivalents,150000.00,0.00,USD
1100,Accounts Receivable,85000.00,0.00,USD
1200,Inventory,45000.00,0.00,USD
1500,Property Plant Equipment,200000.00,0.00,USD
2000,Accounts Payable,0.00,95000.00,USD
2100,Short-term Loans,0.00,50000.00,USD
2500,Long-term Debt,0.00,180000.00,USD
3000,Common Stock,0.00,100000.00,USD
3100,Retained Earnings,0.00,55000.00,USD
4000,Revenue,0.00,125000.00,USD
5000,Cost of Goods Sold,75000.00,0.00,USD
6000,Operating Expenses,55000.00,0.00,USD',
  now() - interval '1 day'
),
(
  '33333333-3333-3333-3333-333333333333',
  'income_statement_2024.csv',
  'income_statement',
  'checks_passed',
  'carol@datamind.io',
  'USD',
  '2024-FY',
  'account_number,account_name,debit,credit,currency
4000,Revenue,0.00,500000.00,USD
5000,Cost of Goods Sold,300000.00,0.00,USD
6000,Operating Expenses,200000.00,0.00,USD',
  now() - interval '3 hours'
);
