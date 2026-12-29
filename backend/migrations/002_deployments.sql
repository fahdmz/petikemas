BEGIN;

CREATE TABLE deployments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    app VARCHAR(50) NOT NULL,
    price BIGINT NOT NULL CHECK (price > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'creating'
        CHECK (status IN ('creating', 'running', 'failed', 'deleted')),
    address TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '30 days'
);

ALTER TABLE ledger_entries ADD COLUMN deployment_id UUID REFERENCES deployments(id);

ALTER TABLE ledger_entries DROP CONSTRAINT ledger_entries_kind_check;
ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_kind_check
    CHECK (kind IN ('topup', 'deploy', 'refund', 'ai'));

ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_deployment_check
    CHECK ((kind IN ('deploy', 'refund')) = (deployment_id IS NOT NULL));

ALTER TABLE ledger_entries ADD CONSTRAINT ledger_entries_deployment_kind_key
    UNIQUE (deployment_id, kind);

COMMIT;