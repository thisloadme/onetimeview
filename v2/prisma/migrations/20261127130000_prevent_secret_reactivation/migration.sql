CREATE FUNCTION "prevent_terminal_secret_reactivation"()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
  IF OLD."kind" = 'SECRET'::"ContentKind"
    AND OLD."purgedAt" IS NOT NULL
    AND (
      NEW."kind" IS DISTINCT FROM OLD."kind"
      OR NEW."purgedAt" IS DISTINCT FROM OLD."purgedAt"
    )
  THEN
    RAISE EXCEPTION 'Purged Secret content is terminal'
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER "Content_terminal_secret_trigger"
BEFORE UPDATE OF "kind", "purgedAt" ON "Content"
FOR EACH ROW
EXECUTE FUNCTION "prevent_terminal_secret_reactivation"();
