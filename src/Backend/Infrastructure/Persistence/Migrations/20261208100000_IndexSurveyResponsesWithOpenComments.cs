using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Infrastructure.Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261208100000_IndexSurveyResponsesWithOpenComments")]
public sealed class IndexSurveyResponsesWithOpenComments : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Match the global soft-delete filter and the Npgsql translation of Trim() in the worker.
        migrationBuilder.Sql(
            """
            CREATE INDEX "IX_SurveyResponses_OpenCommentScan"
            ON "SurveyResponses" ("ResponseId")
            WHERE NOT "IsDeleted"
              AND "AdditionalComments" IS NOT NULL
              AND btrim("AdditionalComments", E' \t\n\r') <> '';
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""DROP INDEX "IX_SurveyResponses_OpenCommentScan";""");
    }
}
