\set ON_ERROR_STOP on
\getenv api_pw API_DB_PASSWORD
\getenv worker_pw SENTIMENT_DB_PASSWORD
\getenv grade_pw GRADE_DB_PASSWORD
\getenv external_grade EXTERNAL_GRADE_ROLE
\if :{?external_grade}
SELECT :'external_grade' <> 'yes' AS provision_grade \gset
\else
\set provision_grade true
\endif
SELECT length(:'api_pw') >= 32 AND length(:'worker_pw') >= 32
    AND :'api_pw' <> :'worker_pw'
    AND (NOT :'provision_grade'::boolean OR
        (length(:'grade_pw') >= 32 AND :'grade_pw' NOT IN (:'api_pw', :'worker_pw'))) AS valid_credentials \gset
\if :valid_credentials
\else
DO $$ BEGIN RAISE EXCEPTION 'Provision independent credentials with deploy/init-runtime-passwords.py'; END $$;
\endif
BEGIN;
SELECT pg_advisory_xact_lock(1447908657, 79);
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles r WHERE rolname IN ('vmu_api', 'vmu_sentiment', 'grade_worker')
        AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls
             OR EXISTS (SELECT FROM pg_auth_members m WHERE m.member = r.oid)))
    THEN RAISE EXCEPTION 'Runtime role has administrative privileges'; END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='vmu_api') THEN CREATE ROLE vmu_api LOGIN; END IF;
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='vmu_sentiment') THEN CREATE ROLE vmu_sentiment LOGIN; END IF;
END $$;
ALTER ROLE vmu_api LOGIN PASSWORD :'api_pw';
ALTER ROLE vmu_sentiment LOGIN PASSWORD :'worker_pw';
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE :"DBNAME" TO vmu_api, vmu_sentiment;
GRANT USAGE ON SCHEMA public TO vmu_api, vmu_sentiment;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO vmu_api;
REVOKE ALL ON "__EFMigrationsHistory" FROM vmu_api;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO vmu_api;
GRANT SELECT ("ResponseId", "AdditionalComments", "IsDeleted") ON "SurveyResponses" TO vmu_sentiment;
GRANT SELECT, INSERT, UPDATE ON "OpenCommentAnalysisResults" TO vmu_sentiment;
DO $$
BEGIN
    IF has_any_column_privilege('vmu_sentiment', '"SurveyResponseOrigin"', 'SELECT')
    THEN RAISE EXCEPTION 'Unexpected origin access for sentiment worker'; END IF;
END $$;
\if :provision_grade
\ir grade-analysis-worker-role.sql
DO $$
BEGIN
    IF has_any_column_privilege('grade_worker', '"SurveyResponseOrigin"', 'SELECT')
    THEN RAISE EXCEPTION 'Unexpected origin access for grade worker'; END IF;
END $$;
\endif
COMMIT;
