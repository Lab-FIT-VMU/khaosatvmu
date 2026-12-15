using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Infrastructure.Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261215130000_RecoverHistoricalSurveyTargets")]
public sealed class RecoverHistoricalSurveyTargets : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql(
            """
            WITH size_changes AS MATERIALIZED (
                SELECT "RecordId", "ChangedAt",
                       ("OldValues"::jsonb ->> 'ClassSize')::integer AS old_size,
                       ("NewValues"::jsonb ->> 'ClassSize')::integer AS new_size
                FROM "ChangeAuditLogs"
                WHERE "TableName" = 'CourseSection'
                  AND "Action" IN ('UPDATE', 'RESTORE')
                  AND jsonb_typeof("OldValues"::jsonb -> 'ClassSize') = 'number'
                  AND jsonb_typeof("NewValues"::jsonb -> 'ClassSize') = 'number'
                  AND "OldValues"::jsonb ->> 'ClassSize' <> "NewValues"::jsonb ->> 'ClassSize'
            ),
            linked_changes AS (
                SELECT link."CourseSectionSurveyId", section."ClassSize", change."ChangedAt", change.old_size, change.new_size,
                       rank() OVER (PARTITION BY link."CourseSectionSurveyId" ORDER BY change."ChangedAt") AS first_change,
                       rank() OVER (PARTITION BY link."CourseSectionSurveyId" ORDER BY change."ChangedAt" DESC) AS last_change,
                       lag(change.new_size) OVER (PARTITION BY link."CourseSectionSurveyId" ORDER BY change."ChangedAt") AS previous_size
                FROM "CourseSectionSurveys" link
                JOIN "CourseSections" section ON section."CourseSectionId" = link."CourseSectionId"
                JOIN size_changes change
                  ON change."RecordId" = section."CourseSectionId"::text
                 AND change."ChangedAt" >= GREATEST(link."TargetCountLockTime", link."CreatedAt")
                WHERE link."TargetCount" = section."ClassSize"
                  AND link."TargetCountLockTime" <= CURRENT_TIMESTAMP
            ),
            recovered AS (
                SELECT "CourseSectionSurveyId", min(old_size) FILTER (WHERE first_change = 1) AS target
                FROM linked_changes
                GROUP BY "CourseSectionSurveyId"
                HAVING count(*) FILTER (WHERE first_change = 1) = 1
                   AND count(*) FILTER (WHERE last_change = 1 AND new_size = "ClassSize") = 1
                   AND count(*) = count(DISTINCT "ChangedAt")
                   AND bool_and(old_size >= 0 AND new_size >= 0 AND (previous_size IS NULL OR previous_size = old_size))
            )
            UPDATE "CourseSectionSurveys" link
            SET "TargetCount" = recovered.target
            FROM recovered
            WHERE recovered."CourseSectionSurveyId" = link."CourseSectionSurveyId"
              AND link."TargetCount" IS DISTINCT FROM recovered.target;
            """);
}
