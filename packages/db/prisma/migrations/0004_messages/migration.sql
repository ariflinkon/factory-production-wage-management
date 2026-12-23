-- অ্যাডমিন রিপোর্ট: চ্যানেলভিত্তিক গণনা ও খরচ, কোনো নম্বর বা লেখা নয়
CREATE FUNCTION message_usage(p_month text) RETURNS TABLE ("factoryId" uuid, "channel" text, "sent" bigint, "failed" bigint, "cost" bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT "factoryId", "channel", count(*) FILTER (WHERE "status" = 'sent'), count(*) FILTER (WHERE "status" <> 'sent'), COALESCE(sum("cost"), 0)::bigint FROM "MessageLog" WHERE to_char("createdAt" + interval '6 hours', 'YYYY-MM') = p_month GROUP BY 1, 2 $$;
REVOKE ALL ON FUNCTION message_usage(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION message_usage(text) TO karkhana_platform;
