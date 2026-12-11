using Application.Surveys;
using Domain;
using Microsoft.EntityFrameworkCore;

namespace Infrastructure.Surveys;

/// <summary>
/// Thống kê đợt CTĐT và khảo sát giảng viên. Khác khảo sát học phần ở chỗ tính SỐNG từ
/// phiếu mỗi lần gọi thay vì đọc ảnh chụp của bước Cập nhật điểm: một đợt chỉ có vài
/// chục đơn vị, và hai loại này không có màn phân tích chuẩn hoá nào cần một mốc chốt
/// chung. Luật lọc phiếu và luật ngưỡng thì dùng đúng của khảo sát học phần.
/// </summary>
public sealed partial class EfSurveyService
{
    public async Task<SurveyOperationResult<UnitSurveyReportDto>> GetUnitSurveyReportAsync(
        int semesterSurveyId,
        CancellationToken cancellationToken = default)
    {
        // Đi qua danh sách đơn vị để dùng chung phần kiểm quyền, kiểm loại đợt và tên đơn vị.
        var unitsResult = await GetSurveyUnitsAsync(semesterSurveyId, cancellationToken);
        if (!unitsResult.Succeeded || unitsResult.Value is not { } units)
        {
            return Failed<UnitSurveyReportDto>(unitsResult.ErrorCode ?? SurveyErrorCodes.SemesterSurveyNotFound);
        }

        var survey = await db.SemesterSurveys.AsNoTracking()
            .FirstAsync(x => x.SemesterSurveyId == semesterSurveyId, cancellationToken);
        var templateName = await db.SurveyTemplates.AsNoTracking().IgnoreQueryFilters()
            .Where(x => x.SurveyTemplateId == survey.SurveyTemplateId)
            .Select(x => x.TemplateName)
            .FirstOrDefaultAsync(cancellationToken) ?? string.Empty;
        var semester = await db.Semesters.AsNoTracking()
            .FirstOrDefaultAsync(x => x.SemesterId == survey.SemesterId, cancellationToken);
        var academicYearName = semester is null
            ? string.Empty
            : await db.AcademicYears.AsNoTracking()
                .Where(x => x.AcademicYearId == semester.AcademicYearId)
                .Select(x => x.AcademicYearName)
                .FirstOrDefaultAsync(cancellationToken) ?? string.Empty;
        var thresholds = await scoringThresholds.GetAsync(cancellationToken);

        var unitIds = units.Select(x => x.CourseSectionSurveyId).ToList();
        var responses = db.SurveyResponses.AsNoTracking()
            .Where(x => unitIds.Contains(x.CourseSectionSurveyId));
        var countedResponses = responses.Where(thresholds.CountsTowardScore());
        var responseGroups = await responses
            .GroupBy(x => new { x.CourseSectionSurveyId, x.RejectionReasons })
            .Select(g => new { UnitId = g.Key.CourseSectionSurveyId, g.Key.RejectionReasons, Count = g.Count(), TotalScore = g.Sum(x => x.Score) })
            .ToListAsync(cancellationToken);
        var responseGroupsByUnit = responseGroups.ToLookup(x => x.UnitId);
        var commentRows = await responses
            .Where(x => x.AdditionalComments != null && x.AdditionalComments != "")
            .OrderByDescending(x => x.SubmittedAt)
            .Select(x => new
            {
                x.ResponseId,
                x.CourseSectionSurveyId,
                x.RejectionReasons,
                x.AdditionalComments,
                x.SubmittedAt,
            })
            .ToListAsync(cancellationToken);
        var commentsByUnit = commentRows
            .Where(x => !string.IsNullOrWhiteSpace(x.AdditionalComments))
            .ToLookup(x => x.CourseSectionSurveyId);

        // Câu có điểm: mọi câu không phải câu bẫy — cùng luật với Score của phiếu.
        var questions = await (
                from question in db.SurveyQuestions.AsNoTracking()
                join section in db.SurveyQuestionSections.AsNoTracking()
                    on question.SectionId equals section.SectionId
                where section.SurveyTemplateId == survey.SurveyTemplateId
                orderby question.QuestionId
                select new
                {
                    question.QuestionId,
                    question.QuestionText,
                    question.AttentionCheckValue,
                    section.SectionId,
                    section.SectionName,
                })
            .ToListAsync(cancellationToken);
        var scale = await ScaleOfTemplateAsync(survey.SurveyTemplateId, cancellationToken);
        var scoredQuestionIds = questions
            .Where(x => x.AttentionCheckValue == null)
            .Select(x => x.QuestionId)
            .ToList();

        var answerCounts = responseGroups.Count == 0 || scoredQuestionIds.Count == 0
            ? []
            : await (from response in countedResponses
                     join answer in db.SurveyResponseAnswers.AsNoTracking()
                         on response.ResponseId equals answer.ResponseId
                     where scoredQuestionIds.Contains(answer.QuestionId)
                     group answer by new { UnitId = response.CourseSectionSurveyId, answer.QuestionId, answer.AnswerValue } into g
                     select new { g.Key.UnitId, g.Key.QuestionId, g.Key.AnswerValue, Count = g.Count() })
                .ToListAsync(cancellationToken);
        var answers = answerCounts
            .Select(x => (x.UnitId, x.QuestionId, x.Count,
                Value: int.TryParse(x.AnswerValue, out var value) ? value : (int?)null))
            .Where(x => x.Value.HasValue)
            .Select(x => (x.UnitId, x.QuestionId, x.Count, Value: x.Value!.Value))
            .ToList();
        var answersByUnit = answers.ToLookup(x => x.UnitId);

        var rows = units
            .Select(unit =>
            {
                var groups = responseGroupsByUnit[unit.CourseSectionSurveyId];
                var responseCount = groups.Sum(x => x.Count);
                var countedGroups = groups.Where(x => thresholds.CountsTowardScore(x.RejectionReasons)).ToList();
                var counted = countedGroups.Sum(x => x.Count);
                var questionScores = answersByUnit[unit.CourseSectionSurveyId]
                    .GroupBy(x => x.QuestionId)
                    .Select(group =>
                    {
                        var count = group.Sum(x => x.Count);
                        return new UnitQuestionScoreDto(group.Key,
                            Math.Round((decimal)(group.Sum(x => (long)x.Value * x.Count) / (double)count), 3),
                            count);
                    })
                    .OrderBy(x => x.QuestionId)
                    .ToList();

                return new UnitReportRowDto(
                    unit.CourseSectionSurveyId,
                    unit.UnitId,
                    unit.UnitCode,
                    unit.UnitName,
                    unit.CohortName,
                    survey.SurveyType == SurveyTypes.Program ? unit.UnitName : string.Empty,
                    unit.FacultyId,
                    unit.FacultyName,
                    // CTĐT và khảo sát giảng viên không có sĩ số: không có tỷ lệ phản hồi,
                    // đủ điều kiện tính điểm chỉ xét tỷ lệ phiếu hợp lệ.
                    null,
                    responseCount,
                    counted,
                    null,
                    thresholds.HasEnoughResponsesToScore((int?)null, responseCount, counted),
                    counted == 0 ? null : Math.Round(countedGroups.Sum(x => x.TotalScore) / counted, 3),
                    questionScores,
                    commentsByUnit[unit.CourseSectionSurveyId].Count());
            })
            .ToList();

        // Điểm câu toàn đợt chỉ lấy đơn vị được tính điểm, giống điểm tổng.
        var scoredUnitIds = rows.Where(x => x.IsScored).Select(x => x.CourseSectionSurveyId).ToHashSet();
        var scoredAnswersByQuestion = answers
            .Where(x => scoredUnitIds.Contains(x.UnitId))
            .ToLookup(x => x.QuestionId);
        var questionDtos = questions
            .Select((question, index) =>
            {
                var isScored = scoredQuestionIds.Contains(question.QuestionId);
                var values = scoredAnswersByQuestion[question.QuestionId].ToLookup(x => x.Value);
                var count = values.Sum(group => group.Sum(x => x.Count));
                var options = scale?.Options ?? [];
                return new UnitReportQuestionDto(
                    question.QuestionId,
                    index + 1,
                    question.QuestionText,
                    question.SectionId,
                    question.SectionName,
                    isScored,
                    count == 0 ? null : Math.Round(
                        (decimal)(values.Sum(group => (long)group.Key * group.Sum(x => x.Count)) / (double)count), 3),
                    count,
                    isScored
                        ? options
                            .OrderBy(x => x.Value)
                            .Select(option => new UnitReportValueCountDto(
                                option.Value,
                                option.DisplayText,
                                values[option.Value].Sum(x => x.Count)))
                            .ToList()
                        : [],
                    question.AttentionCheckValue != null);
            })
            .ToList();

        var summary = new UnitReportSummaryDto(
            rows.Count,
            rows.Count(x => x.ResponseCount > 0),
            rows.Count(x => x.IsScored),
            null,
            rows.Sum(x => x.ResponseCount),
            rows.Sum(x => x.ValidResponseCount),
            null,
            MeanOfScored(rows));

        var unitsById = units.ToDictionary(x => x.CourseSectionSurveyId);
        var comments = commentRows
            .Where(x => !string.IsNullOrWhiteSpace(x.AdditionalComments))
            .Select(x =>
            {
                var unit = unitsById[x.CourseSectionSurveyId];
                return new UnitReportCommentDto(
                    x.ResponseId,
                    unit.UnitCode,
                    unit.UnitName,
                    unit.FacultyName,
                    x.AdditionalComments!.Trim(),
                    thresholds.CountsTowardScore(x.RejectionReasons),
                    x.SubmittedAt);
            })
            .ToList();

        var isProgram = survey.SurveyType == SurveyTypes.Program;
        return Succeeded(new UnitSurveyReportDto(
            survey.SemesterSurveyId,
            survey.SurveyName,
            survey.SurveyType,
            templateName,
            semester?.SemesterName ?? string.Empty,
            academicYearName,
            survey.StartTime,
            survey.EndTime,
            thresholds.MinimumResponseRate,
            thresholds.MinimumValidRate,
            summary,
            questionDtos,
            rows.OrderBy(x => x.FacultyName).ThenBy(x => x.UnitCode).ToList(),
            GroupRows(rows, x => x.FacultyId?.ToString() ?? string.Empty,
                x => x.FacultyName.Length == 0 ? "Chưa gắn khoa" : x.FacultyName),
            isProgram ? GroupRows(rows, x => x.MajorName, x => x.MajorName) : [],
            isProgram ? GroupRows(rows, x => x.CohortName, x => x.CohortName) : [],
            comments));
    }

    /// <summary>Trung bình cộng điểm các đơn vị được tính điểm, mỗi đơn vị nặng như nhau.</summary>
    private static decimal? MeanOfScored(IEnumerable<UnitReportRowDto> rows)
    {
        var scores = rows
            .Where(x => x.IsScored && x.AverageScore is not null)
            .Select(x => x.AverageScore!.Value)
            .ToList();
        return scores.Count == 0 ? null : Math.Round(scores.Average(), 3);
    }

    private static List<UnitReportGroupDto> GroupRows(
        IEnumerable<UnitReportRowDto> rows,
        Func<UnitReportRowDto, string> keyOf,
        Func<UnitReportRowDto, string> nameOf) =>
        rows
            .GroupBy(keyOf)
            .Select(group =>
            {
                return new UnitReportGroupDto(
                    group.Key,
                    nameOf(group.First()),
                    group.Count(),
                    group.Count(x => x.IsScored),
                    null,
                    group.Sum(x => x.ResponseCount),
                    group.Sum(x => x.ValidResponseCount),
                    null,
                    MeanOfScored(group));
            })
            .OrderBy(x => x.Name)
            .ToList();
}
