CREATE TABLE upload_tickets (
    object_key text PRIMARY KEY CHECK (
        object_key ~ '^temporary/[A-Za-z0-9-]+/[a-f0-9-]{36}[.](jpg|png)$'
    ),
    owner_id text REFERENCES users(id) ON DELETE SET NULL,
    purpose text NOT NULL CHECK (purpose IN ('post', 'avatar')),
    expires_at timestamptz NOT NULL
);

CREATE INDEX idx_upload_tickets_owner ON upload_tickets (owner_id, expires_at);
CREATE INDEX idx_upload_tickets_expires ON upload_tickets (expires_at);
ALTER TABLE upload_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON upload_tickets FROM PUBLIC;
