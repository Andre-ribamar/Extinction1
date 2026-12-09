CREATE TABLE operation_events (
    event_date date NOT NULL,
    event_kind text NOT NULL,
    event_count bigint NOT NULL CHECK (event_count > 0),
    PRIMARY KEY (event_date, event_kind)
);

ALTER TABLE operation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON operation_events FROM PUBLIC;

CREATE FUNCTION record_operation_event() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
BEGIN
    INSERT INTO operation_events (event_date, event_kind, event_count)
    VALUES ((statement_timestamp() AT TIME ZONE 'UTC')::date, TG_TABLE_NAME || '.' || lower(TG_OP), 1)
    ON CONFLICT ON CONSTRAINT operation_events_pkey DO UPDATE
        SET event_count = operation_events.event_count + 1;
    RETURN NULL;
END;
$$;

REVOKE EXECUTE ON FUNCTION record_operation_event() FROM PUBLIC;

CREATE TRIGGER posts_operation_event AFTER INSERT OR UPDATE OR DELETE ON posts
FOR EACH ROW EXECUTE FUNCTION record_operation_event();

CREATE TRIGGER comments_operation_event AFTER INSERT OR DELETE ON comments
FOR EACH ROW EXECUTE FUNCTION record_operation_event();

CREATE TRIGGER reports_operation_event AFTER INSERT OR DELETE ON reports
FOR EACH ROW EXECUTE FUNCTION record_operation_event();

CREATE TRIGGER expert_requests_operation_event AFTER INSERT OR UPDATE OR DELETE ON expert_requests
FOR EACH ROW EXECUTE FUNCTION record_operation_event();
