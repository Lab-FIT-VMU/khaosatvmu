using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Infrastructure.Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261215110000_GrantGradeWorkerSemesterUnits")]
public sealed class GrantGradeWorkerSemesterUnits : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql(
            """
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'grade_worker') THEN
                    GRANT SELECT ("CourseId", "SemesterId", "DepartmentId", "FacultyId")
                        ON "CourseSemesterDepartments" TO grade_worker;
                    GRANT SELECT ("DepartmentId", "FacultyId", "IsDeleted") ON "Lecturers" TO grade_worker;
                END IF;
            END $$;
            """);

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.Sql(
            """
            DO $$
            BEGIN
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'grade_worker') THEN
                    REVOKE SELECT ("CourseId", "SemesterId", "DepartmentId", "FacultyId")
                        ON "CourseSemesterDepartments" FROM grade_worker;
                    REVOKE SELECT ("DepartmentId", "FacultyId", "IsDeleted") ON "Lecturers" FROM grade_worker;
                END IF;
            END $$;
            """);
}
