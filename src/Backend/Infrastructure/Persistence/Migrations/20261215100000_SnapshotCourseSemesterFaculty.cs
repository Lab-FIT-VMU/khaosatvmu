using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Infrastructure.Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261215100000_SnapshotCourseSemesterFaculty")]
public sealed class SnapshotCourseSemesterFaculty : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>("FacultyId", "CourseSemesterDepartments", nullable: true);
        migrationBuilder.CreateIndex("IX_CourseSemesterDepartments_FacultyId", "CourseSemesterDepartments", "FacultyId");
        migrationBuilder.AddForeignKey("FK_CourseSemesterDepartments_Faculties_FacultyId",
            "CourseSemesterDepartments", "FacultyId", "Faculties", principalColumn: "FacultyId",
            onDelete: ReferentialAction.Restrict);

        // Legacy assignments have no recorded faculty. Use an agreed catalog pair as the baseline.
        migrationBuilder.Sql(
            """
            UPDATE "CourseSemesterDepartments" assignment
            SET "FacultyId" = course."FacultyId"
            FROM "Courses" course, "Departments" department, "Faculties" faculty
            WHERE assignment."CourseId" = course."CourseId"
              AND assignment."DepartmentId" = department."DepartmentId"
              AND course."FacultyId" = department."FacultyId"
              AND faculty."FacultyId" = course."FacultyId"
              AND NOT course."IsDeleted" AND NOT department."IsDeleted" AND NOT faculty."IsDeleted";
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey("FK_CourseSemesterDepartments_Faculties_FacultyId", "CourseSemesterDepartments");
        migrationBuilder.DropIndex("IX_CourseSemesterDepartments_FacultyId", "CourseSemesterDepartments");
        migrationBuilder.DropColumn("FacultyId", "CourseSemesterDepartments");
    }
}
