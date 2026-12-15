namespace UnitTests.InfrastructureTests;

using System.Text;
using Domain;
using FluentAssertions;
using global::Infrastructure.Persistence;
using global::Infrastructure.Reports;
using global::Infrastructure.UserAdministration;
using Microsoft.EntityFrameworkCore;
using Xunit;

public sealed class VietnameseSearchTests
{
    [Fact]
    public async Task SearchesReportsAndAdminUsersWithVietnameseQueries()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        await VerifySearchesAsync(db);
    }

    [SearchPostgreSqlFact]
    public async Task PostgreSql_SearchesReportsAndAdminUsersWithVietnameseQueries()
    {
        await using var db = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseNpgsql(Environment.GetEnvironmentVariable(SearchPostgreSqlFactAttribute.ConnectionSetting)).Options);
        await db.Database.MigrateAsync();
        await using var transaction = await db.Database.BeginTransactionAsync();
        await VerifySearchesAsync(db);
    }

    private static async Task VerifySearchesAsync(AppDbContext db)
    {
        var now = DateTime.UtcNow;
        var key = Guid.NewGuid().ToString("N");
        var user = new User
        {
            Id = Guid.NewGuid(), DisplayName = "ĐẶNG HÒA".Normalize(NormalizationForm.FormD),
            Email = $"search-{key}@example.invalid", CreatedAt = now, UpdatedAt = now,
        };
        var year = new AcademicYear
        {
            AcademicYearName = key, StartDate = new(2185, 7, 25), EndDate = new(2186, 7, 24),
        };
        var course = new Course { CourseCode = key, CourseName = "Đồ án hàng hải", Credits = 3 };
        var scale = new AnswerScale { AnswerScaleName = "Thang tìm kiếm" };
        db.AddRange(user, year, course, scale);
        await db.SaveChangesAsync();

        var semester = new Semester { AcademicYearId = year.AcademicYearId, SemesterName = "Học kỳ tìm kiếm" };
        var template = new SurveyTemplate
        {
            TemplateName = "Đánh giá kỹ năng", AnswerScaleId = scale.AnswerScaleId, CreatedAt = now,
        };
        db.AddRange(semester, template);
        await db.SaveChangesAsync();

        var section = new CourseSection
        {
            CourseId = course.CourseId, SemesterId = semester.SemesterId, SectionName = "Lớp đi biển",
            ClassSize = 20, UnidentifiedLecturerName = "Đặng Hoà",
        };
        var campaign = new SemesterSurvey
        {
            SemesterId = semester.SemesterId, SurveyTemplateId = template.SurveyTemplateId,
            SurveyName = "Đợt tìm kiếm", StartTime = now.AddHours(-2), EndTime = now.AddHours(-1), CreatedAt = now,
        };
        db.AddRange(section, campaign);
        await db.SaveChangesAsync();

        var link = new CourseSectionSurvey
        {
            CourseSectionId = section.CourseSectionId, SemesterSurveyId = campaign.SemesterSurveyId,
            StartTime = campaign.StartTime, EndTime = campaign.EndTime, CreatedAt = now, LinkToken = key,
        };
        db.Add(link);
        await db.SaveChangesAsync();
        var response = new SurveyResponse
        {
            CourseSectionSurveyId = link.CourseSectionSurveyId,
            AdditionalComments = "ĐỀ NGHỊ bổ sung tài liệu".Normalize(NormalizationForm.FormD),
            Score = 4m, SubmittedAt = now.AddMinutes(-90),
        };
        db.Add(response);
        await db.SaveChangesAsync();

        using var cacheVersion = new SchoolOverviewCacheVersion();
        var reports = new EfReportService(
            db, cacheVersion, new FixedScoringThresholdProvider(),
            new PublishedSurveyPublicationService(), new FixedUserScopeResolver());
        var users = new EfUserAdministrationService(db);

        foreach (var term in new[] { " ĐỒ ÁN ", "do an", "lop di bien", "Đặng Hòa", "danh gia ky nang" })
        {
            var results = await reports.GetSurveyResultsAsync(
                null, null, null, null, campaign.SemesterSurveyId, term);
            results.Should().ContainSingle().Which.CourseSectionSurveyId.Should().Be(link.CourseSectionSurveyId);
        }
        var unrelatedResults = await reports.GetSurveyResultsAsync(
            null, null, null, null, campaign.SemesterSurveyId, "không trùng");
        unrelatedResults.Should().BeEmpty();

        foreach (var term in new[] { "  đề nghị ", "DE NGHI", "đề nghị".Normalize(NormalizationForm.FormD) })
        {
            var report = await reports.GetOpenCommentAnalysisAsync(
                null, campaign.SemesterSurveyId, null, null, null, term, null);
            report.TotalComments.Should().Be(1);
            report.Comments.Should().ContainSingle().Which.ResponseId.Should().Be(response.ResponseId);
        }

        foreach (var term in new[] { "dang hoa", "  Đặng Hoà  ", $"SEARCH-{key}@" })
        {
            var page = await users.GetUsersAsync(term, isActive: true, page: 1, pageSize: 10);
            page.TotalCount.Should().Be(1);
            page.Items.Should().ContainSingle().Which.Id.Should().Be(user.Id);
        }
    }
}

public sealed class SearchPostgreSqlFactAttribute : FactAttribute
{
    internal const string ConnectionSetting = "SEARCH_TEST_POSTGRES";

    public SearchPostgreSqlFactAttribute()
    {
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(ConnectionSetting)))
            Skip = $"Set {ConnectionSetting} to a disposable UTF-8 PostgreSQL database.";
    }
}
