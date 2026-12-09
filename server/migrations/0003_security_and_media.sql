CREATE TABLE account_events (
    event_date date NOT NULL,
    event_kind text NOT NULL CHECK (event_kind IN ('created', 'deleted')),
    event_count bigint NOT NULL CHECK (event_count > 0),
    PRIMARY KEY (event_date, event_kind)
);

INSERT INTO account_events (event_date, event_kind, event_count)
SELECT (created_at AT TIME ZONE 'UTC')::date, 'created', count(*)
FROM users WHERE is_demo = 0 GROUP BY 1;

CREATE FUNCTION record_account_event() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
    event_date date;
    event_kind text;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.is_demo <> 0 THEN RETURN NULL; END IF;
        event_date := (NEW.created_at AT TIME ZONE 'UTC')::date;
        event_kind := 'created';
    ELSE
        IF OLD.is_demo <> 0 THEN RETURN NULL; END IF;
        event_date := (statement_timestamp() AT TIME ZONE 'UTC')::date;
        event_kind := 'deleted';
    END IF;

    INSERT INTO account_events (event_date, event_kind, event_count)
    VALUES (event_date, event_kind, 1)
    ON CONFLICT ON CONSTRAINT account_events_pkey DO UPDATE
        SET event_count = account_events.event_count + 1;
    RETURN NULL;
END;
$$;

CREATE TRIGGER users_account_event AFTER INSERT OR DELETE ON users
FOR EACH ROW EXECUTE FUNCTION record_account_event();

CREATE TABLE media_deletion_queue (
    object_key text PRIMARY KEY CHECK (
        object_key ~ '^(photos|avatars|temporary)/[A-Za-z0-9-]+/[A-Za-z0-9][A-Za-z0-9.-]*\.(jpeg|jpg|png)$'
    ),
    queued_at timestamptz NOT NULL DEFAULT now(),
    retry_at timestamptz NOT NULL DEFAULT now(),
    attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0)
);

CREATE INDEX idx_media_deletion_queue_retry ON media_deletion_queue (retry_at, queued_at);

CREATE FUNCTION queue_unlinked_media() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
    old_url text := to_jsonb(OLD) ->> TG_ARGV[0];
BEGIN
    IF old_url !~ '^/api/media/(photos|avatars)/[A-Za-z0-9-]+/[A-Za-z0-9][A-Za-z0-9.-]*\.(jpeg|jpg|png)$' THEN
        RETURN NULL;
    END IF;
    IF TG_OP = 'UPDATE' AND old_url IS NOT DISTINCT FROM (to_jsonb(NEW) ->> TG_ARGV[0]) THEN
        RETURN NULL;
    END IF;

    INSERT INTO media_deletion_queue (object_key) VALUES (substr(old_url, 12))
    ON CONFLICT (object_key) DO UPDATE SET retry_at = LEAST(media_deletion_queue.retry_at, now());
    RETURN NULL;
END;
$$;

CREATE TRIGGER users_unlink_avatar AFTER UPDATE OF avatar OR DELETE ON users
FOR EACH ROW EXECUTE FUNCTION queue_unlinked_media('avatar');

CREATE TRIGGER posts_unlink_photo AFTER UPDATE OF image OR DELETE ON posts
FOR EACH ROW EXECUTE FUNCTION queue_unlinked_media('image');

CREATE INDEX idx_posts_author_date ON posts (author_id, created_at DESC);
CREATE INDEX idx_posts_validator ON posts (validated_by) WHERE validated_by IS NOT NULL;
CREATE INDEX idx_posts_image ON posts (image) WHERE image LIKE '/api/media/%';
CREATE INDEX idx_users_avatar ON users (avatar) WHERE avatar LIKE '/api/media/%';
CREATE INDEX idx_comments_author ON comments (author_id);
CREATE INDEX idx_likes_user ON likes (user_id);
CREATE INDEX idx_saves_user ON saves (user_id);
CREATE INDEX idx_notifications_post ON notifications (post_id);
CREATE INDEX idx_recovery_user ON recovery (user_id);
CREATE INDEX idx_reports_user ON reports (user_id);
CREATE INDEX idx_reports_post ON reports (post_id);
CREATE INDEX idx_expert_requests_user ON expert_requests (user_id);
CREATE INDEX idx_expedition_cards_species ON expedition_cards (species_id);

REVOKE EXECUTE ON FUNCTION record_account_event(), queue_unlinked_media() FROM PUBLIC;

DO $$
DECLARE
    app_schema name := current_schema();
    relation_name name;
    api_role name;
BEGIN
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM PUBLIC', app_schema);
    FOR api_role IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'service_role') LOOP
        EXECUTE format('REVOKE ALL ON SCHEMA %I FROM %I', app_schema, api_role);
        EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA %I FROM %I', app_schema, api_role);
        EXECUTE format('REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA %I FROM %I', app_schema, api_role);
    END LOOP;

    FOR relation_name IN SELECT tablename FROM pg_tables WHERE schemaname = app_schema LOOP
        EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', app_schema, relation_name);
    END LOOP;
END;
$$;
