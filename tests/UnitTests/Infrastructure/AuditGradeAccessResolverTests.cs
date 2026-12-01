namespace UnitTests.InfrastructureTests;

using System.Security.Claims;
using Application.AuditGrades;
using Application.Auth;
using Domain;
using FluentAssertions;
using global::Infrastructure.AuditGrades;
using global::Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

/// <summary>
/// Phạm vi gửi sang module audit theo cùng quy tắc với module phân tích điểm trong hệ thống:
/// toàn trường / khoa (mọi bộ môn của khoa) / bộ môn / lớp mình dạy; chỉ vai trò toàn trường
/// được ghi mới nạp kỳ, sửa tham số, và còn cần đúng quyền.
/// </summary>
public class AuditGradeAccessResolverTests
{
    private sealed class FixedScope(UserScope scope) : IUserScopeResolver
    {
        public Task<UserScope> ResolveAsync(CancellationToken cancellationToken = default) => Task.FromResult(scope);
    }

    private static async Task<AuditGradeAccess?> ResolveAsync(UserScope scope, params string[] granted)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"audit-access-{Guid.NewGuid()}")
            .Options;
        await using var db = new AppDbContext(options);
        db.Faculties.AddRange(
            new Faculty { FacultyId = 6, FacultyName = "Khoa Hàng hải" },
            new Faculty { FacultyId = 5, FacultyName = "Khoa Máy tàu biển" });
        db.Departments.AddRange(
            new Department { DepartmentId = 111, DepartmentName = "Cơ sở hàng hải", FacultyId = 6 },
            new Department { DepartmentId = 112, DepartmentName = "Hàng hải", FacultyId = 6 },
            new Department { DepartmentId = 113, DepartmentName = "Đã xóa", FacultyId = 6, IsDeleted = true },
            new Department { DepartmentId = 122, DepartmentName = "Khai thác tàu biển", FacultyId = 5 });
        db.Lecturers.Add(new Lecturer
        {
            LecturerId = 7, FullName = "Nguyễn Văn A", Email = " GV.A@Vimaru.edu.vn ", DepartmentId = 111, FacultyId = 6,
        });
        await db.SaveChangesAsync();

        var auth = new Mock<IAuthService>();
        auth.Setup(x => x.HasPermissionAsync(It.IsAny<ClaimsPrincipal?>(), It.IsAny<string>(), It.IsAny<string?>()))
            .ReturnsAsync((ClaimsPrincipal? _, string code, string? _) => granted.Contains(code));
        return await new EfAuditGradeAccessResolver(db, new FixedScope(scope), auth.Object)
            .ResolveAsync(new ClaimsPrincipal());
    }

    private static readonly string[] AllRights = [AuditGradePermissionCodes.Upload, AuditGradePermissionCodes.Thresholds];

    [Fact]
    public async Task Admin_SeesEverything_AndWritesWithPermissions()
    {
        var access = await ResolveAsync(UserScope.Unrestricted(RoleCodes.Admin, canWrite: true), AllRights);

        access.Should().Be(new AuditGradeAccess("ALL", CanUpload: true, CanEditThresholds: true));
    }

    [Fact]
    public async Task WritableWholeSchoolRole_WithoutPermissions_CannotWrite()
    {
        var access = await ResolveAsync(UserScope.Unrestricted(RoleCodes.SurveyAdmin, canWrite: true),
            AuditGradePermissionCodes.Upload);

        access.Should().Be(new AuditGradeAccess("ALL", CanUpload: true, CanEditThresholds: false));
    }

    [Fact]
    public async Task BoardOfDirectors_SeesEverything_ReadOnly_EvenWithPermissions()
    {
        var access = await ResolveAsync(UserScope.Unrestricted(RoleCodes.BoardOfDirectors, canWrite: false), AllRights);

        access.Should().Be(new AuditGradeAccess("ALL", CanUpload: false, CanEditThresholds: false));
    }

    [Fact]
    public async Task FacultyManager_SeesLiveDepartmentsOfOwnFaculty_ReadOnlyForAuditWrites()
    {
        var scope = new UserScope(RoleCodes.FacultyManager, 7, 111, 6, SeesEverything: false,
            RoleDataScopes.Faculty, CanWrite: true);

        var access = await ResolveAsync(scope, AllRights);

        access.Should().Be(new AuditGradeAccess("KHOA:111,112", CanUpload: false, CanEditThresholds: false));
    }

    [Fact]
    public async Task DepartmentManager_SeesOwnDepartment()
    {
        var scope = new UserScope(RoleCodes.DepartmentManager, 7, 111, 6, SeesEverything: false,
            RoleDataScopes.Department, CanWrite: true);

        var access = await ResolveAsync(scope, AllRights);

        access.Should().Be(new AuditGradeAccess("BM:111", CanUpload: false, CanEditThresholds: false));
    }

    [Fact]
    public async Task Lecturer_SeesOwnClasses_ByNormalizedEmail()
    {
        var scope = new UserScope(RoleCodes.Lecturer, 7, 111, 6, SeesEverything: false,
            RoleDataScopes.Own, CanWrite: false);

        var access = await ResolveAsync(scope);

        access.Should().Be(new AuditGradeAccess("GV:gv.a%40vimaru.edu.vn", CanUpload: false, CanEditThresholds: false));
    }

    [Fact]
    public async Task ScopeWithoutUnit_SeesNothing()
    {
        var scope = new UserScope(RoleCodes.DepartmentManager, null, null, null, SeesEverything: false,
            RoleDataScopes.Department, CanWrite: true);

        (await ResolveAsync(scope, AllRights)).Should().BeNull();
    }
}
