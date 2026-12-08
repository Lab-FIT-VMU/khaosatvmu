namespace UnitTests.InfrastructureTests;

using Application;
using Application.Auth;
using Application.Catalog;
using Domain;
using FluentAssertions;
using global::Infrastructure.Catalog;
using global::Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Xunit;

public sealed class CatalogImportReferenceTests
{
    private sealed class AdminScope : IUserScopeResolver
    {
        public Task<UserScope> ResolveAsync(CancellationToken cancellationToken = default) =>
            Task.FromResult(UserScope.Unrestricted(RoleCodes.Admin));
    }

    private static async Task<AppDbContext> CreateCatalogAsync()
    {
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(warnings => warnings.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);
        db.Faculties.AddRange(
            new Faculty { FacultyId = 1, FacultyName = "Khoa Công nghệ thông tin" },
            new Faculty { FacultyId = 2, FacultyName = "Viện Cơ khí" },
            new Faculty { FacultyId = 3, FacultyName = "Khoa Ngoại ngữ" },
            new Faculty { FacultyId = 4, FacultyName = "Viện Ngoại ngữ" },
            new Faculty { FacultyId = 5, FacultyName = "Khoa đã xóa", IsDeleted = true });
        db.FacultyImportAliases.AddRange(
            new FacultyImportAlias { FacultyId = 1, Alias = "CNTT", NormalizedAlias = "cntt" },
            new FacultyImportAlias { FacultyId = 5, Alias = "Đơn vị cũ", NormalizedAlias = "donvicu" });
        db.Departments.AddRange(
            new Department { DepartmentId = 111, DepartmentName = "Bộ môn chung", FacultyId = 1 },
            new Department { DepartmentId = 112, DepartmentName = "Bộ môn chung", FacultyId = 2 },
            new Department { DepartmentId = 113, DepartmentName = "Truyền thông dữ liệu", FacultyId = 1 },
            new Department { DepartmentId = 114, DepartmentName = "Bộ môn chưa gắn khoa" },
            new Department { DepartmentId = 115, DepartmentName = "Bộ môn đã xóa", FacultyId = 1, IsDeleted = true });
        db.Positions.Add(new Position { PositionId = 1, PositionName = "Giảng viên" });
        await db.SaveChangesAsync();
        return db;
    }

    [Fact]
    public async Task DepartmentAndMajorImportsResolveFacultyCodesShortNamesAndAliases()
    {
        await using var db = await CreateCatalogAsync();
        var service = new EfCatalogService(db, new AdminScope());

        var departments = await service.ImportDepartmentsAsync([
            new(1, 201, "Bộ môn A", "1"),
            new(2, 202, "Bộ môn B", "Cơ khí"),
            new(3, 203, "Bộ môn C", "CNTT"),
            new(4, 204, "Bộ môn D", "Ngoại ngữ"),
            new(5, 205, "Bộ môn E", "Đơn vị cũ"),
        ]);
        departments.Value!.Items.Select(item => item.ErrorCode).Should().Equal(
            null, null, null, CatalogErrorCodes.FacultyNotFound, CatalogErrorCodes.FacultyNotFound);
        (await db.Departments.Where(row => row.DepartmentId >= 201).OrderBy(row => row.DepartmentId)
            .Select(row => row.FacultyId).ToListAsync()).Should().Equal(1, 2, 1);

        var majors = await service.ImportMajorsAsync([
            new(1, "MA", "Ngành A", "CNTT"),
            new(2, "MB", "Ngành B", "2"),
            new(3, "MC", "Ngành C", "Công nghệ thông tin"),
            new(4, "MD", "Ngành D", "Ngoại ngữ"),
            new(5, "ME", "Ngành E", "5"),
        ]);
        majors.Value!.Items.Select(item => item.ErrorCode).Should().Equal(
            null, null, null, CatalogErrorCodes.FacultyNotFound, CatalogErrorCodes.FacultyNotFound);
        (await db.Majors.OrderBy(row => row.MajorCode).Select(row => row.FacultyId).ToListAsync())
            .Should().Equal(1, 2, 1);
    }

    [Fact]
    public async Task LecturerAndCourseImportsUseDepartmentCodesAndRejectAmbiguousOrConflictingReferences()
    {
        await using var db = await CreateCatalogAsync();
        var service = new EfCatalogService(db, new AdminScope());

        var lecturers = await service.ImportLecturersAsync([
            new(1, "Giảng viên A", "a@example.com", null, "Tên khoa cũ", "111", null),
            new(2, "Giảng viên B", "b@example.com", null, null, "Bộ môn chung", null),
            new(3, "Giảng viên C", "c@example.com", null, "2", "111", null),
            new(4, "Giảng viên D", "d@example.com", null, "CNTT", "115", null),
        ]);
        lecturers.Value!.Items.Select(item => item.ErrorCode).Should().Equal(
            null, CatalogErrorCodes.DepartmentNotFound, CatalogErrorCodes.DepartmentFacultyMismatch, CatalogErrorCodes.DepartmentNotFound);
        var lecturer = await db.Lecturers.SingleAsync();
        lecturer.DepartmentId.Should().Be(111);
        lecturer.FacultyId.Should().Be(1);

        var courses = await service.ImportCoursesAsync([
            new(1, "HP1", "Học phần A", "3", null, "Tên khoa cũ", "112", null),
            new(2, "HP2", "Học phần B", "3", null, null, "Truyen thong   du lieu", null),
            new(3, "HP3", "Học phần C", "3", null, "Co khi", "114", null),
            new(4, "HP4", "Học phần D", "3", null, "Cơ khí", "Truyền thông dữ liệu", null),
            new(5, "HP5", "Học phần E", "3", null, "CNTT", "Bộ môn chung", null),
        ]);
        courses.Value!.Items.Select(item => item.ErrorCode).Should().Equal(
            null, null, null, CatalogErrorCodes.DepartmentFacultyMismatch, CatalogErrorCodes.DepartmentNotFound);
        var imported = await db.Courses.OrderBy(row => row.CourseCode).ToListAsync();
        imported.Select(row => row.DepartmentId).Should().Equal(112, 113, 114);
        imported.Select(row => row.FacultyId).Should().Equal(2, 1, 2);
    }
}
