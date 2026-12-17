-- psql -v survey_id=123 -f survey-response-origins.sql
-- Compare accepted submissions for one survey link, excluding soft-deleted rows.
SELECT signal.kind, count(*) AS submissions,
       array_agg(r."ResponseId" ORDER BY r."SubmittedAt", r."ResponseId") AS response_ids
FROM "SurveyResponses" r
JOIN "SurveyResponseOrigin" o USING ("ResponseId")
CROSS JOIN LATERAL (VALUES
    ('network', o."NetworkHash"),
    ('browser', o."BrowserHash")
) AS signal(kind, digest)
WHERE r."CourseSectionSurveyId" = :'survey_id'::integer
  AND NOT r."IsDeleted" AND signal.digest IS NOT NULL
GROUP BY signal.kind, signal.digest
HAVING count(*) > 1
ORDER BY submissions DESC, signal.kind, response_ids;
