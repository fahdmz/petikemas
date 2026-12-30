BEGIN;

CREATE TABLE ai_usage (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    model VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'done', 'failed')),
    reserved BIGINT NOT NULL CHECK (reserved > 0),
    cost BIGINT NOT NULL DEFAULT 0 CHECK (cost >= 0 AND cost <= reserved),
    input_tokens BIGINT NOT NULL DEFAULT 0,
    output_tokens BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE ledger_entries ADD COLUMN ai_usage_id UUID REFERENCES ai_usage(id);

ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_kind_check;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_kind_check
    CHECK (kind IN ('topup', 'deploy', 'refund', 'ai', 'ai_refund'));

ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_ai_usage_check
    CHECK ((kind IN ('ai', 'ai_refund')) = (ai_usage_id IS NOT NULL));

ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_ai_usage_kind_key
    UNIQUE (ai_usage_id, kind);

COMMIT;