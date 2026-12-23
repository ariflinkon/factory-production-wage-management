-- ব্যক্তিগত তথ্য মুছলে audit log-এ থাকা নামও যায়; সারি বা টাকার অঙ্ক থাকে। শুধু চলতি কারখানার।
CREATE FUNCTION erase_worker_audit(p_worker uuid, p_name text, p_blank text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF current_factory() IS NULL OR NOT EXISTS (SELECT 1 FROM "Worker" WHERE "id" = p_worker AND "factoryId" = current_factory()) THEN RAISE EXCEPTION 'no worker'; END IF;
  UPDATE "AuditLog" SET "before" = NULL, "after" = jsonb_build_object('erased', true) WHERE "factoryId" = current_factory() AND "entityId" = p_worker::text AND "entity" IN ('Worker', 'WageStructure');
  UPDATE "AuditLog" SET "before" = replace("before"::text, to_jsonb(p_name)::text, to_jsonb(p_blank)::text)::jsonb, "after" = replace("after"::text, to_jsonb(p_name)::text, to_jsonb(p_blank)::text)::jsonb
    WHERE "factoryId" = current_factory() AND (position(to_jsonb(p_name)::text in COALESCE("before"::text, '')) > 0 OR position(to_jsonb(p_name)::text in COALESCE("after"::text, '')) > 0);
  UPDATE "Notification" SET "body" = replace("body", p_name, p_blank), "title" = replace("title", p_name, p_blank) WHERE "factoryId" = current_factory();
  UPDATE "ImportBatch" SET "errors" = '[]' WHERE "factoryId" = current_factory();
END $$;
REVOKE ALL ON FUNCTION erase_worker_audit(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION erase_worker_audit(uuid, text, text) TO karkhana_app;
