using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Infrastructure.Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261215120000_FreezeCourseSurveyTargets")]
public sealed class FreezeCourseSurveyTargets : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<DateTime>("TargetCountLockTime", "CourseSectionSurveys",
            type: "timestamp with time zone", nullable: true);

        // Existing links did not store the original class size. Record the current size as the baseline.
        migrationBuilder.Sql(
            """
            WITH first_responses AS (
                SELECT "CourseSectionSurveyId", min("SubmittedAt") AS first_response
                FROM "SurveyResponses"
                GROUP BY "CourseSectionSurveyId"
            )
            UPDATE "CourseSectionSurveys" AS link
            SET "TargetCount" = COALESCE(link."TargetCount", section."ClassSize"),
                "TargetCountLockTime" = LEAST(GREATEST(link."StartTime", survey."StartTime"), response.first_response)
            FROM "CourseSections" AS section, "SemesterSurveys" AS survey,
                 "CourseSectionSurveys" AS original
                 LEFT JOIN first_responses AS response
                    ON response."CourseSectionSurveyId" = original."CourseSectionSurveyId"
            WHERE link."CourseSectionSurveyId" = original."CourseSectionSurveyId"
              AND section."CourseSectionId" = original."CourseSectionId"
              AND survey."SemesterSurveyId" = original."SemesterSurveyId";
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""UPDATE "CourseSectionSurveys" SET "TargetCount" = NULL WHERE "TargetCountLockTime" IS NOT NULL;""");
        migrationBuilder.DropColumn("TargetCountLockTime", "CourseSectionSurveys");
    }
}
