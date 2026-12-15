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

public sealed class CourseSectionImportPreviewTests
{
    private sealed class FixedScope(UserScope scope) : IUserScopeResolver
    {
        public Task<UserScope> ResolveAsync(CancellationToken cancellationToken = default) => Task.FromResult(scope);
    }

    private sealed class WriteGuard : SaveChangesInterceptor
    {
        public bool RejectWrites { get; set; }
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (RejectWrites) throw new InvalidOperationException("Validation must never save changes.");
            return ValueTask.FromResult(result);
        }
    }

    private static async Task<(AppDbContext Db, EfCatalogService Service, WriteGuard Guard)> SetupAsync()
    {
        var guard = new WriteGuard();
        var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(warnings => warnings.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .AddInterceptors(guard).Options);
        db.Faculties.AddRange(new Faculty { FacultyId = 1, FacultyName = "Faculty A" }, new Faculty { FacultyId = 2, FacultyName = "Faculty B" });
        db.Departments.Add(new Department { DepartmentId = 111, DepartmentName = "Department A", FacultyId = 1 });
        db.Positions.Add(new Position { PositionId = 1, PositionName = "Giảng viên" });
        db.AcademicYears.Add(new AcademicYear { AcademicYearId = 1, AcademicYearName = "2026-2027" });
        db.Semesters.Add(new Semester { SemesterId = 1, SemesterName = "Semester 1", AcademicYearId = 1 });
        db.Courses.Add(new Course { CourseId = 1, CourseCode = "11101", CourseName = "Existing course", Credits = 3, DepartmentId = 111, FacultyId = 1 });
        db.Lecturers.AddRange(
            new Lecturer { LecturerId = 1, FullName = "Existing lecturer", Email = "existing@example.com", DepartmentId = 111, PositionId = 1 },
            new Lecturer { LecturerId = 2, FullName = "Archived lecturer", Email = "restore@example.com", DepartmentId = 111, PositionId = 1, IsDeleted = true });
        db.Users.Add(new User { Id = Guid.NewGuid(), Email = "restore@example.com", LecturerId = 2, IsActive = false });
        db.CourseSections.AddRange(
            new CourseSection { CourseSectionId = 1, CourseId = 1, SemesterId = 1, SectionName = "N01", LecturerId = 1 },
            new CourseSection { CourseSectionId = 2, CourseId = 1, SemesterId = 1, SectionName = "N02", UnidentifiedLecturerName = "Unassigned lecturer" });
        await db.SaveChangesAsync();
        guard.RejectWrites = true;
        return (db, new EfCatalogService(db, new FixedScope(UserScope.Unrestricted(RoleCodes.Admin))), guard);
    }

    private static ImportCourseSectionRowCommand Row(int number, string code, string section, string? email) =>
        new(number, code, "New course", section, "3", "40", null, "111", null, "Lecturer", email);

    private static List<ImportCourseSectionRowCommand> MixedRows() =>
    [
        Row(1, "11190", "N01", "new@example.com"),
        Row(2, "11190", "N02", null),
        Row(3, "11190", "N02", "rejected@example.com"),
        Row(4, "11191", "N01", null) with { DepartmentCode = "999" },
        Row(5, "11101", "N99", "restore@example.com"),
        Row(6, "11101", "N01", "existing@example.com") with { DepartmentCode = null },
        Row(7, "11101", "N02", "new@example.com"),
        Row(8, "11192", "N01", null) with { FacultyName = "2" },
        Row(9, "11193", "N01", "bad-email"),
    ];

    [Fact]
    public async Task FirstImportSavesTheFilesDepartmentForThatSemesterOnly()
    {
        var (db, service, guard) = await SetupAsync();
        await using var lifetime = db;
        guard.RejectWrites = false;
        db.Departments.Add(new Department { DepartmentId = 122, DepartmentName = "Department B", FacultyId = 2 });
        db.Semesters.Add(new Semester { SemesterId = 2, SemesterName = "Semester 2", AcademicYearId = 1 });
        await db.SaveChangesAsync();

        var firstSemesterRows = new[]
        {
            Row(1, "11101", "N03", null) with { DepartmentCode = "122" },
            Row(2, "11101", "N04", null) with { DepartmentCode = null },
        };
        guard.RejectWrites = true;
        var conflict = await service.PreviewCourseSectionsAsync(1,
            [firstSemesterRows[0], firstSemesterRows[1] with { DepartmentCode = "111" }]);
        conflict.Value!.Result.Items.Should().OnlyContain(item =>
            item.ErrorCode == CatalogErrorCodes.CourseSectionDepartmentConflictInFile);

        var preview = (await service.PreviewCourseSectionsAsync(1, firstSemesterRows)).Value!;
        preview.Result.CreatedCount.Should().Be(2);
        preview.Result.DepartmentAssignments.Should().ContainSingle().Which.DepartmentId.Should().Be(122);
        (await db.CourseSemesterDepartments.CountAsync()).Should().Be(0);

        guard.RejectWrites = false;
        var commit = await service.CommitCourseSectionsAsync(1, firstSemesterRows, preview.PreviewToken);
        commit.Succeeded.Should().BeTrue(commit.ErrorCode);
        (await db.CourseSemesterDepartments.SingleAsync()).DepartmentId.Should().Be(122);
        var mismatch = await service.PreviewCourseSectionsAsync(1, [Row(1, "11101", "N05", null)]);
        mismatch.Value!.Result.Items.Single().ErrorCode.Should().Be(CatalogErrorCodes.CourseSectionDepartmentMismatch);

        var secondSemesterRows = new[] { Row(1, "11101", "N03", null) };
        var secondPreview = (await service.PreviewCourseSectionsAsync(2, secondSemesterRows)).Value!;
        (await service.CommitCourseSectionsAsync(2, secondSemesterRows, secondPreview.PreviewToken))
            .Succeeded.Should().BeTrue();
        (await db.CourseSemesterDepartments.OrderBy(x => x.SemesterId).Select(x => x.DepartmentId).ToListAsync())
            .Should().Equal(122, 111);
        (await db.Courses.SingleAsync()).DepartmentId.Should().Be(111);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("bad-email")]
    [InlineData("0")]
    [InlineData("lecturer@.example.com")]
    [InlineData("12345")]
    [InlineData("#N/A")]
    [InlineData("Lecturer <existing@example.com>")]
    [InlineData("a@example.com, b@example.com")]
    public async Task BlankAndMalformedEmailsUseTheSamePreviewAndPersistTheLecturerName(string? email)
    {
        var (db, service, guard) = await SetupAsync();
        await using var lifetime = db;
        var blank = Row(1, "11101", "N03", null);
        var submitted = blank with { LecturerEmail = email };

        var blankPreview = await service.PreviewCourseSectionsAsync(1, [blank]);
        var submittedPreview = await service.PreviewCourseSectionsAsync(1, [submitted]);
        blankPreview.Succeeded.Should().BeTrue(blankPreview.ErrorCode);
        submittedPreview.Value.Should().BeEquivalentTo(blankPreview.Value);
        submittedPreview.Value!.Result.UnidentifiedLecturers.Should().ContainSingle()
            .Which.RowNumber.Should().Be(submitted.RowNumber);

        guard.RejectWrites = false;
        var commit = await service.CommitCourseSectionsAsync(1, [submitted], blankPreview.Value!.PreviewToken);
        commit.Succeeded.Should().BeTrue(commit.ErrorCode);
        commit.Value.Should().BeEquivalentTo(blankPreview.Value.Result);
        var section = await db.CourseSections.AsNoTracking().SingleAsync(item => item.SectionName == "N03");
        section.LecturerId.Should().BeNull();
        section.UnidentifiedLecturerName.Should().Be(submitted.LecturerFullName);
        (await db.Lecturers.CountAsync()).Should().Be(1);
        (await db.Users.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task ReimportCanSaveOwnershipForExistingSectionsWithoutReplacingThem()
    {
        var (db, service, guard) = await SetupAsync();
        await using var lifetime = db;
        guard.RejectWrites = false;
        db.Departments.Add(new Department { DepartmentId = 122, DepartmentName = "Department B", FacultyId = 2 });
        await db.SaveChangesAsync();

        var rows = new[]
        {
            Row(1, "11101", "N01", "ignored@example.com") with { DepartmentCode = "122" },
            Row(2, "11101", "N02", null) with { DepartmentCode = "122" },
        };
        guard.RejectWrites = true;
        var preview = (await service.PreviewCourseSectionsAsync(1, rows)).Value!;
        preview.Result.AssignmentOnlyRowNumbers.Should().Equal(1, 2);
        preview.Result.CreatedCount.Should().Be(2);
        preview.Result.UpdatedSectionCount.Should().Be(0);
        preview.Result.UnidentifiedLecturers.Should().BeEmpty();
        (await db.CourseSemesterDepartments.CountAsync()).Should().Be(0);

        guard.RejectWrites = false;
        var commit = await service.CommitCourseSectionsAsync(1, rows, preview.PreviewToken);
        commit.Value.Should().BeEquivalentTo(preview.Result);
        var assignment = await db.CourseSemesterDepartments.SingleAsync();
        assignment.DepartmentId.Should().Be(122);
        assignment.FacultyId.Should().Be(2);
        (await db.CourseSections.Where(x => x.CourseId == 1).CountAsync()).Should().Be(2);
        (await db.CourseSections.SingleAsync(x => x.SectionName == "N01")).LecturerId.Should().Be(1);
        (await db.CourseSections.SingleAsync(x => x.SectionName == "N02")).UnidentifiedLecturerName.Should().Be("Unassigned lecturer");
        (await db.Lecturers.AnyAsync(x => x.Email == "ignored@example.com")).Should().BeFalse();
        (await service.PreviewCourseSectionsAsync(1, rows)).Value!.Result.CreatedCount.Should().Be(0);
    }

    [Fact]
    public async Task InvalidEmailDoesNotReplaceAnExistingLecturerOrBypassRequiredCatalogValidation()
    {
        var (db, service, guard) = await SetupAsync();
        await using var lifetime = db;
        var rows = new[]
        {
            Row(1, "11101", "N01", "bad-email") with { DepartmentCode = null },
            Row(2, "11194", "N01", "bad-email") with { DepartmentCode = "999" },
        };
        var preview = await service.PreviewCourseSectionsAsync(1, rows);
        preview.Succeeded.Should().BeTrue(preview.ErrorCode);
        preview.Value!.Result.Items.Select(item => item.ErrorCode).Should().Equal(
            CatalogErrorCodes.CourseSectionExists, CatalogErrorCodes.DepartmentNotFound);

        guard.RejectWrites = false;
        var commit = await service.CommitCourseSectionsAsync(1, rows, preview.Value.PreviewToken);
        commit.Value.Should().BeEquivalentTo(preview.Value.Result);
        (await db.CourseSections.AsNoTracking().SingleAsync(section => section.SectionName == "N01"))
            .LecturerId.Should().Be(1);
        (await db.Courses.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task PreviewReportsRejectedAndUnidentifiedRowsWithoutCreatingOrRestoringAnything()
    {
        var (db, service, _) = await SetupAsync();
        await using var lifetime = db;
        var first = await service.PreviewCourseSectionsAsync(1, MixedRows());
        first.Succeeded.Should().BeTrue(first.ErrorCode);
        var report = first.Value!.Result;
        report.TotalCount.Should().Be(9);
        report.CreatedCount.Should().Be(5);
        report.SkippedCount.Should().Be(4);
        report.UpdatedSectionCount.Should().Be(1);
        report.CreatedCourseCount.Should().Be(2);
        report.CreatedLecturerCount.Should().Be(2);
        report.UnidentifiedLecturers.Select(lecturer => lecturer.RowNumber).Should().Equal(2, 9);
        report.Items.Single(item => item.RowNumber == 9).Succeeded.Should().BeTrue();
        report.Items.Single(item => item.RowNumber == 3).ErrorCode.Should().Be(CatalogErrorCodes.CourseSectionDuplicateInFile);
        report.Items.Single(item => item.RowNumber == 4).ErrorCode.Should().Be(CatalogErrorCodes.DepartmentNotFound);
        report.Items.Single(item => item.RowNumber == 8).ErrorCode.Should().Be(CatalogErrorCodes.CourseSectionFacultyMismatch);
        (await service.PreviewCourseSectionsAsync(1, MixedRows())).Value!.PreviewToken.Should().Be(first.Value.PreviewToken);
        (await db.Courses.CountAsync()).Should().Be(1);
        (await db.CourseSections.CountAsync()).Should().Be(2);
        (await db.Lecturers.IgnoreQueryFilters().CountAsync()).Should().Be(2);
        (await db.Lecturers.IgnoreQueryFilters().SingleAsync(lecturer => lecturer.LecturerId == 2)).IsDeleted.Should().BeTrue();
        (await db.Users.SingleAsync()).IsActive.Should().BeFalse();
        (await db.UserProfiles.CountAsync()).Should().Be(0);
        (await db.CourseSections.SingleAsync(section => section.CourseSectionId == 2)).LecturerId.Should().BeNull();
        db.ChangeTracker.DetectChanges();
        db.ChangeTracker.Entries().Should().OnlyContain(entry => entry.State == EntityState.Unchanged);
    }

    [Fact]
    public async Task ConfirmedImportMatchesTheReportAndOnlyThenCreatesAndRestoresData()
    {
        var (db, service, guard) = await SetupAsync();
        await using var lifetime = db;
        var rows = MixedRows();
        var preview = (await service.PreviewCourseSectionsAsync(1, rows)).Value!;
        guard.RejectWrites = false;
        var commit = await service.CommitCourseSectionsAsync(1, rows, preview.PreviewToken);
        commit.Succeeded.Should().BeTrue(commit.ErrorCode);
        commit.Value.Should().BeEquivalentTo(preview.Result);
        (await db.Courses.CountAsync()).Should().Be(3);
        (await db.CourseSections.CountAsync()).Should().Be(6);
        (await db.Lecturers.CountAsync()).Should().Be(3);
        (await db.Users.SingleAsync(user => user.Email == "restore@example.com")).IsActive.Should().BeTrue();
        (await db.Users.AnyAsync(user => user.Email == "new@example.com")).Should().BeTrue();
        (await db.Users.AnyAsync(user => user.Email == "rejected@example.com")).Should().BeFalse();
        (await db.Users.AnyAsync(user => user.Email == "bad-email")).Should().BeFalse();
        var importedSection = await (from section in db.CourseSections
                                     join course in db.Courses on section.CourseId equals course.CourseId
                                     where course.CourseCode == "11193" && section.SectionName == "N01"
                                     select section).SingleAsync();
        importedSection.LecturerId.Should().BeNull();
        importedSection.UnidentifiedLecturerName.Should().Be("Lecturer");
    }

    [Fact]
    public async Task FacultyColumnAcceptsNamesWithoutPrefixesAndCodesInPreviewAndCommit()
    {
        var (db, service, guard) = await SetupAsync();
        await using var lifetime = db;
        guard.RejectWrites = false;
        db.Faculties.AddRange(
            new Faculty { FacultyId = 3, FacultyName = "Khoa Công nghệ thông tin" },
            new Faculty { FacultyId = 4, FacultyName = "Viện Đào tạo chất lượng cao" },
            new Faculty { FacultyId = 5, FacultyName = "Viện Công nghệ thông tin", IsDeleted = true },
            new Faculty { FacultyId = 6, FacultyName = "Khoa Ngoại ngữ" },
            new Faculty { FacultyId = 7, FacultyName = "Viện Ngoại ngữ" });
        await db.SaveChangesAsync();
        guard.RejectWrites = true;

        var rows = new[]
        {
            Row(1, "11190", "N01", null) with { DepartmentCode = null, FacultyName = "Công nghệ thông tin" },
            Row(2, "11191", "N01", null) with { DepartmentCode = null, FacultyName = "Dao tao chat luong cao" },
            Row(3, "11192", "N01", null) with { DepartmentCode = null, FacultyName = "3" },
            Row(4, "11193", "N01", null) with { DepartmentCode = null, FacultyName = "Ngoại ngữ" },
            Row(5, "11194", "N01", null) with { DepartmentCode = null, FacultyName = "7" },
            Row(6, "11195", "N01", null) with { DepartmentCode = null, FacultyName = "5" },
            Row(7, "11196", "N01", null) with { DepartmentCode = null, FacultyName = "999" },
            Row(8, "11197", "N01", null) with { FacultyName = "3" },
        };

        var preview = (await service.PreviewCourseSectionsAsync(1, rows)).Value!;
        preview.Result.Items.Where(item => item.Succeeded).Select(item => item.RowNumber)
            .Should().Equal(1, 2, 3, 5);
        foreach (var rowNumber in new[] { 4, 6, 7 })
            preview.Result.Items.Single(item => item.RowNumber == rowNumber).ErrorCode.Should().Be(CatalogErrorCodes.FacultyNotFound);
        preview.Result.Items.Single(item => item.RowNumber == 8).ErrorCode.Should().Be(CatalogErrorCodes.CourseSectionFacultyMismatch);
        preview.Result.UnidentifiedLecturers.Single(item => item.RowNumber == 3).FacultyName.Should().Be("Khoa Công nghệ thông tin");

        guard.RejectWrites = false;
        var commit = await service.CommitCourseSectionsAsync(1, rows, preview.PreviewToken);
        commit.Value.Should().BeEquivalentTo(preview.Result);
        var facultyIds = await db.Courses.Where(course => course.CourseId != 1)
            .OrderBy(course => course.CourseCode).Select(course => course.FacultyId).ToListAsync();
        facultyIds.Should().Equal(3, 4, 3, 7);
    }

    [Fact]
    public async Task DepartmentCodeDeterminesFacultyWithoutDependingOnItsNameInTheFile()
    {
        var (db, service, guard) = await SetupAsync();
        await using var lifetime = db;
        guard.RejectWrites = false;
        db.Departments.Add(new Department { DepartmentId = 112, DepartmentName = "Unassigned department" });
        db.Courses.Add(new Course
        {
            CourseCode = "11199", CourseName = "Inconsistent course", DepartmentId = 111, FacultyId = 2,
        });
        await db.SaveChangesAsync();
        guard.RejectWrites = true;

        var rows = new[]
        {
            Row(1, "11190", "N01", null) with { FacultyName = "Tên khoa cũ" },
            Row(2, "11191", "N01", "new@example.com") with { FacultyName = "Faculty B" },
            Row(3, "11192", "N01", null),
            Row(4, "11193", "N01", null) with { FacultyName = "2" },
            Row(5, "11194", "N01", null) with { DepartmentCode = "112", FacultyName = "Faculty B" },
            Row(6, "11199", "N01", null),
            Row(7, "11195", "N01", null) with { DepartmentCode = "#N/A", DepartmentName = "Department A", FacultyName = "Tên khoa cũ" },
        };

        var preview = (await service.PreviewCourseSectionsAsync(1, rows)).Value!;
        preview.Result.Items.Where(item => item.Succeeded).Select(item => item.RowNumber)
            .Should().Equal(1, 2, 3, 5, 6);
        preview.Result.Items.Single(item => item.RowNumber == 4).ErrorCode.Should().Be(CatalogErrorCodes.CourseSectionFacultyMismatch);
        preview.Result.Items.Single(item => item.RowNumber == 7).ErrorCode.Should().Be(CatalogErrorCodes.FacultyNotFound);
        preview.Result.DepartmentAssignments!.Single(item => item.CourseCode == "11199").FacultyId.Should().Be(1);
        preview.Result.UnidentifiedLecturers.Single(item => item.RowNumber == 1).FacultyName.Should().Be("Faculty A");

        guard.RejectWrites = false;
        var commit = await service.CommitCourseSectionsAsync(1, rows, preview.PreviewToken);
        commit.Value.Should().BeEquivalentTo(preview.Result);
        var facultyIds = await db.Courses.Where(course => course.CourseCode != "11101" && course.CourseCode != "11199")
            .OrderBy(course => course.CourseCode).Select(course => course.FacultyId).ToListAsync();
        facultyIds.Should().Equal(1, 1, 1, 2);
        (await db.Lecturers.SingleAsync(lecturer => lecturer.Email == "new@example.com")).FacultyId.Should().Be(1);
    }

    [Fact]
    public async Task ChangedRowsAreRejectedBeforeAnyWrite()
    {
        var (db, service, _) = await SetupAsync();
        await using var lifetime = db;
        var rows = MixedRows();
        var preview = (await service.PreviewCourseSectionsAsync(1, rows)).Value!;
        rows[0] = rows[0] with { ClassSize = "99" };
        var commit = await service.CommitCourseSectionsAsync(1, rows, preview.PreviewToken);
        commit.Succeeded.Should().BeFalse();
        commit.ErrorCode.Should().Be(CatalogErrorCodes.CourseSectionPreviewChanged);
        db.ChangeTracker.DetectChanges();
        db.ChangeTracker.Entries().Should().OnlyContain(entry => entry.State == EntityState.Unchanged);
    }

    [Fact]
    public async Task ChangedCatalogRequiresAnotherPreviewBeforeAnyWrite()
    {
        var (db, service, guard) = await SetupAsync();
        await using var lifetime = db;
        var rows = MixedRows();
        var preview = (await service.PreviewCourseSectionsAsync(1, rows)).Value!;
        guard.RejectWrites = false;
        db.CourseSections.Add(new CourseSection { CourseId = 1, SemesterId = 1, SectionName = "N99", LecturerId = 1 });
        await db.SaveChangesAsync();
        guard.RejectWrites = true;
        var commit = await service.CommitCourseSectionsAsync(1, rows, preview.PreviewToken);
        commit.ErrorCode.Should().Be(CatalogErrorCodes.CourseSectionPreviewChanged);
        (await db.Users.SingleAsync()).IsActive.Should().BeFalse();
        (await db.Courses.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task MissingTokenAndUnauthorizedPreviewCannotWrite()
    {
        var (db, service, _) = await SetupAsync();
        await using var lifetime = db;
        (await service.CommitCourseSectionsAsync(1, MixedRows(), "")).ErrorCode.Should().Be(CatalogErrorCodes.CourseSectionPreviewChanged);
        var restricted = new EfCatalogService(db, new FixedScope(new UserScope(RoleCodes.Lecturer, 1, 111, 1, SeesEverything: false)));
        (await restricted.PreviewCourseSectionsAsync(1, MixedRows())).ErrorCode.Should().Be(CatalogErrorCodes.OutOfScope);
    }

    [CatalogDatabaseFact]
    public async Task PostgreSqlPreviewIsReadOnlyAndCommitTreatsInvalidLecturerEmailAsBlank()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(Environment.GetEnvironmentVariable("ConnectionStrings__DefaultConnection")).Options);
        var semesterId = await db.Semesters.Select(semester => semester.SemesterId).FirstAsync();
        var course = await (from item in db.Courses
                            join department in db.Departments on item.DepartmentId equals department.DepartmentId
                            select item).FirstAsync();
        var unique = Guid.NewGuid().ToString("N")[..8];
        var rows = new[]
        {
            Row(1, course.CourseCode, $"PREVIEW-{unique}", $"preview-{unique}@example.com") with { DepartmentCode = course.DepartmentId!.Value.ToString() },
            Row(2, course.CourseCode, $"MISSING-{unique}", null) with { DepartmentCode = course.DepartmentId.Value.ToString() },
            Row(3, course.CourseCode, $"INVALID-{unique}", "bad-email") with { DepartmentCode = course.DepartmentId.Value.ToString() },
            Row(4, course.CourseCode, $"LONG-{unique}", $"{new string('a', 321)}@example.com") with { DepartmentCode = course.DepartmentId.Value.ToString() },
        };
        var service = new EfCatalogService(db, new FixedScope(UserScope.Unrestricted(RoleCodes.Admin)));
        CourseSectionImportPreviewDto preview;
        await using (var readOnly = await db.Database.BeginTransactionAsync())
        {
            await db.Database.ExecuteSqlRawAsync("SET TRANSACTION READ ONLY");
            var report = await service.PreviewCourseSectionsAsync(semesterId, rows);
            report.Succeeded.Should().BeTrue(report.ErrorCode);
            preview = report.Value!;
            preview.Result.CreatedCount.Should().Be(4);
            preview.Result.SkippedCount.Should().Be(0);
            preview.Result.UnidentifiedLecturers.Select(lecturer => lecturer.RowNumber).Should().Equal(2, 3, 4);
            (await db.Users.AnyAsync(user => user.Email == rows[0].LecturerEmail)).Should().BeFalse();
            (await db.CourseSections.AnyAsync(section => section.SectionName == rows[0].SectionName)).Should().BeFalse();
            db.ChangeTracker.DetectChanges();
            db.ChangeTracker.Entries().Should().OnlyContain(entry => entry.State == EntityState.Unchanged);
        }

        await using var rollback = await db.Database.BeginTransactionAsync();
        var commit = await service.CommitCourseSectionsAsync(semesterId, rows, preview.PreviewToken);
        commit.Succeeded.Should().BeTrue(commit.ErrorCode);
        commit.Value.Should().BeEquivalentTo(preview.Result);
        var unidentifiedSectionNames = rows.Skip(1).Select(row => row.SectionName).ToArray();
        var unidentifiedSections = await db.CourseSections.AsNoTracking()
            .Where(section => section.CourseId == course.CourseId && section.SemesterId == semesterId
                && unidentifiedSectionNames.Contains(section.SectionName))
            .ToListAsync();
        unidentifiedSections.Select(section => section.SectionName).Should().BeEquivalentTo(unidentifiedSectionNames);
        unidentifiedSections.Should().OnlyContain(section =>
            section.LecturerId == null && section.UnidentifiedLecturerName == "Lecturer");
    }
}
