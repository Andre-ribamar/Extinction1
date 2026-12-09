CREATE TABLE users (
    id text PRIMARY KEY,
    name text NOT NULL,
    email text NOT NULL UNIQUE,
    birth text NOT NULL,
    password text NOT NULL,
    bio text NOT NULL DEFAULT '',
    avatar text NOT NULL DEFAULT '',
    role text NOT NULL DEFAULT 'COMUM',
    active integer NOT NULL DEFAULT 1,
    session_version integer NOT NULL DEFAULT 0,
    is_demo integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL
);

CREATE TABLE species (
    id text PRIMARY KEY,
    data text NOT NULL
);

CREATE TABLE settings (
    key text PRIMARY KEY,
    value text NOT NULL
);

CREATE TABLE posts (
    id text PRIMARY KEY,
    author_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title text NOT NULL,
    description text NOT NULL DEFAULT '',
    image text NOT NULL,
    meeting_location text CHECK (char_length(btrim(meeting_location)) BETWEEN 1 AND 200),
    observed_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL,
    validated_by text REFERENCES users(id) ON DELETE SET NULL,
    is_demo integer NOT NULL DEFAULT 0,
    client_id text NOT NULL,
    -- Dados cartográficos de exemplos iniciais e registros importados.
    map_point point,
    state text,
    geo_status text CHECK (geo_status IN ('ok', 'needs_review')),
    CONSTRAINT posts_author_client_key UNIQUE (author_id, client_id),
    CHECK ((map_point IS NULL) = (geo_status IS NULL))
);
CREATE INDEX idx_posts_created_at ON posts (created_at DESC, id DESC);

CREATE TABLE auth_attempts (
    email text PRIMARY KEY,
    count integer NOT NULL DEFAULT 0,
    blocked_until bigint NOT NULL DEFAULT 0
);

CREATE TABLE comments (
    id text PRIMARY KEY,
    post_id text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    author_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body text NOT NULL,
    created_at timestamptz NOT NULL
);
CREATE INDEX idx_comments_post ON comments (post_id);

CREATE TABLE likes (
    post_id text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, user_id)
);

CREATE TABLE saves (
    post_id text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, user_id)
);

CREATE TABLE notifications (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id text REFERENCES posts(id) ON DELETE CASCADE,
    message text NOT NULL,
    is_read integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL
);
CREATE INDEX idx_notifications_user ON notifications (user_id);

CREATE TABLE post_species (
    post_id text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    species_id text NOT NULL REFERENCES species(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, species_id)
);
CREATE INDEX idx_post_species_species ON post_species (species_id);

CREATE TABLE recovery (
    token_hash text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires bigint NOT NULL
);

CREATE TABLE reports (
    id text PRIMARY KEY,
    post_id text NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason text NOT NULL,
    created_at timestamptz NOT NULL
);

CREATE TABLE expert_requests (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    proof text NOT NULL,
    status text NOT NULL DEFAULT 'pending',
    created_at timestamptz NOT NULL
);

CREATE TABLE expedition_cards (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    species_id text NOT NULL REFERENCES species(id) ON DELETE CASCADE,
    discovered_at timestamptz NOT NULL,
    PRIMARY KEY (user_id, species_id)
);

CREATE TABLE expedition_claims (
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    mission_id text NOT NULL,
    claimed_at timestamptz NOT NULL,
    PRIMARY KEY (user_id, mission_id)
);
