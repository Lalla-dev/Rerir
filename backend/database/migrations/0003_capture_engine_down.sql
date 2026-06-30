-- Migration: 0003_capture_engine_down.sql
-- Description: Revert the Universal Capture Engine tables and types.

DROP POLICY IF EXISTS "Users can manage capture_proposals in own tenant" ON capture_proposals;
DROP POLICY IF EXISTS "Users can manage capture_events in own tenant" ON capture_events;

ALTER TABLE interactions DROP COLUMN IF EXISTS capture_event_id;
ALTER TABLE followups DROP COLUMN IF EXISTS capture_event_id;

DROP TABLE IF EXISTS capture_proposals;
DROP TABLE IF EXISTS capture_events;

DROP TYPE IF EXISTS proposal_status;
DROP TYPE IF EXISTS proposal_type;
DROP TYPE IF EXISTS capture_source;
DROP TYPE IF EXISTS capture_input_type;
