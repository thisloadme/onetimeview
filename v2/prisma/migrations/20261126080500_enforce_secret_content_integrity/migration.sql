CREATE FUNCTION "check_secret_content_integrity_for_row"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
DECLARE
  target_content_id TEXT;
  previous_content_id TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF TG_TABLE_NAME = 'Content' THEN
      target_content_id := OLD."id";
    ELSE
      target_content_id := OLD."contentId";
    END IF;
  ELSE
    IF TG_TABLE_NAME = 'Content' THEN
      target_content_id := NEW."id";
    ELSE
      target_content_id := NEW."contentId";
    END IF;
  END IF;

  PERFORM "assert_secret_content_integrity"(target_content_id);

  IF TG_OP = 'UPDATE' THEN
    IF TG_TABLE_NAME = 'Content' THEN
      previous_content_id := OLD."id";
    ELSE
      previous_content_id := OLD."contentId";
    END IF;
    IF previous_content_id IS DISTINCT FROM target_content_id THEN
      PERFORM "assert_secret_content_integrity"(previous_content_id);
    END IF;
  END IF;

  RETURN NULL;
END;
$function$;

CREATE FUNCTION "assert_secret_content_integrity"(target_content_id TEXT)
RETURNS VOID
LANGUAGE plpgsql
AS $function$
DECLARE
  target_kind "ContentKind";
  target_purged_at TIMESTAMP(3);
  payload_exists BOOLEAN;
  share_count BIGINT;
  linked_secret_count BIGINT;
BEGIN
  SELECT "kind", "purgedAt"
  INTO target_kind, target_purged_at
  FROM "Content"
  WHERE "id" = target_content_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM "SecretPayload" WHERE "contentId" = target_content_id
  ) INTO payload_exists;

  IF target_kind = 'SECRET'::"ContentKind" AND target_purged_at IS NULL THEN
    SELECT COUNT(*) INTO share_count
    FROM "ShareLink"
    WHERE "contentId" = target_content_id;

    SELECT COUNT(*) INTO linked_secret_count
    FROM "ShareLink"
    WHERE "contentId" = target_content_id
      AND "secretContentId" = target_content_id;

    IF NOT payload_exists OR share_count <> 1 OR linked_secret_count <> 1 THEN
      RAISE EXCEPTION 'Secret content integrity constraint failed'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF target_kind = 'SECRET'::"ContentKind" THEN
    IF payload_exists OR EXISTS (
      SELECT 1 FROM "ShareLink"
      WHERE "contentId" = target_content_id
        AND ("state" <> 'DESTROYED'::"ShareState" OR "secretContentId" IS NOT NULL)
    ) THEN
      RAISE EXCEPTION 'Purged Secret content integrity constraint failed'
        USING ERRCODE = 'check_violation';
    END IF;
  ELSIF payload_exists OR EXISTS (
    SELECT 1 FROM "ShareLink"
    WHERE "contentId" = target_content_id
      AND "secretContentId" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Note content cannot reference a Secret payload'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN;
END;
$function$;

CREATE CONSTRAINT TRIGGER "Content_secret_integrity_trigger"
AFTER INSERT OR UPDATE OR DELETE ON "Content"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "check_secret_content_integrity_for_row"();

CREATE CONSTRAINT TRIGGER "SecretPayload_secret_integrity_trigger"
AFTER INSERT OR UPDATE OR DELETE ON "SecretPayload"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "check_secret_content_integrity_for_row"();

CREATE CONSTRAINT TRIGGER "ShareLink_secret_integrity_trigger"
AFTER INSERT OR UPDATE OR DELETE ON "ShareLink"
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION "check_secret_content_integrity_for_row"();
