using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace Infrastructure.Persistence.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261214100000_AddCourseSemesterDepartments")]
public sealed class AddCourseSemesterDepartments : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "CourseSemesterDepartments",
            columns: table => new
            {
                CourseId = table.Column<int>(nullable: false),
                SemesterId = table.Column<int>(nullable: false),
                DepartmentId = table.Column<int>(nullable: false),
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_CourseSemesterDepartments", x => new { x.CourseId, x.SemesterId });
                table.ForeignKey("FK_CourseSemesterDepartments_Courses_CourseId", x => x.CourseId,
                    "Courses", "CourseId", onDelete: ReferentialAction.Cascade);
                table.ForeignKey("FK_CourseSemesterDepartments_Semesters_SemesterId", x => x.SemesterId,
                    "Semesters", "SemesterId", onDelete: ReferentialAction.Cascade);
                table.ForeignKey("FK_CourseSemesterDepartments_Departments_DepartmentId", x => x.DepartmentId,
                    "Departments", "DepartmentId", onDelete: ReferentialAction.Restrict);
            });

        migrationBuilder.CreateIndex("IX_CourseSemesterDepartments_DepartmentId",
            "CourseSemesterDepartments", "DepartmentId");
        migrationBuilder.CreateIndex("IX_CourseSemesterDepartments_SemesterId",
            "CourseSemesterDepartments", "SemesterId");
    }

    protected override void Down(MigrationBuilder migrationBuilder) =>
        migrationBuilder.DropTable("CourseSemesterDepartments");
}
