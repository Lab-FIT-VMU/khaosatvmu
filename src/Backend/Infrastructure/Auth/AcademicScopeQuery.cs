using Application.Auth;
using Domain;
using Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Infrastructure.Auth;

/// <summary>
/// Single source of truth for the effective owner of imported courses and sections.
/// A semester assignment takes precedence over the course catalog.
/// </summary>
internal static class AcademicScopeQuery
{
    internal sealed class EffectiveSectionUnit
    {
        public int CourseSectionId { get; init; }
        public int CourseId { get; init; }
        public int SemesterId { get; init; }
        public int? DepartmentId { get; init; }
        public string? DepartmentName { get; init; }
        public int? AssignedDepartmentId { get; init; }
        public int? AssignedFacultyId { get; init; }
        public int? FacultyId { get; init; }
    }

    internal static IQueryable<EffectiveSectionUnit> EffectiveSectionUnits(
        AppDbContext db, IQueryable<CourseSection>? sections = null) =>
        from section in sections ?? db.CourseSections.AsNoTracking()
        // LEFT JOIN chứ không INNER: học phần có thể không còn (đã xoá mềm) hoặc lớp trỏ
        // tới học phần thiếu khóa, khi đó vẫn phải suy được đơn vị qua giảng viên thay vì
        // làm cả lớp biến mất khỏi phạm vi của người xem.
        join courseRow in db.Courses.AsNoTracking()
            on section.CourseId equals courseRow.CourseId into courseRows
        from course in courseRows.DefaultIfEmpty()
        join lecturerRow in db.Lecturers.AsNoTracking()
            on section.LecturerId equals (int?)lecturerRow.LecturerId into lecturerRows
        from lecturer in lecturerRows.DefaultIfEmpty()
        join assignmentRow in db.CourseSemesterDepartments.AsNoTracking()
            on new { section.CourseId, section.SemesterId }
            equals new { assignmentRow.CourseId, assignmentRow.SemesterId } into assignments
        from assignment in assignments.DefaultIfEmpty()
        let assignedDepartmentId = assignment == null ? (int?)null : assignment.DepartmentId
        let assignedFacultyId = assignment == null ? null : assignment.FacultyId
        let courseDepartmentId = course == null ? null : course.DepartmentId
        let lecturerDepartmentId = lecturer == null ? null : lecturer.DepartmentId
        let departmentId = assignedDepartmentId ?? courseDepartmentId ?? lecturerDepartmentId
        join departmentRow in db.Departments.AsNoTracking()
            on departmentId equals (int?)departmentRow.DepartmentId into departmentRows
        from department in departmentRows.DefaultIfEmpty()
        select new EffectiveSectionUnit
        {
            CourseSectionId = section.CourseSectionId,
            CourseId = section.CourseId,
            SemesterId = section.SemesterId,
            DepartmentId = departmentId,
            DepartmentName = department == null ? null : department.DepartmentName,
            AssignedDepartmentId = assignedDepartmentId,
            AssignedFacultyId = assignedFacultyId,
            FacultyId = assignedFacultyId
                ?? (assignedDepartmentId == null && course != null ? course.FacultyId : null)
                ?? (department == null ? null : department.FacultyId)
                ?? (course != null && assignedDepartmentId == course.DepartmentId ? course.FacultyId : null)
                ?? (lecturer == null ? null : lecturer.FacultyId),
        };

    public static IQueryable<CourseSection> CourseSectionsInScope(
        AppDbContext db,
        IQueryable<CourseSection> query,
        UserScope scope)
    {
        if (scope.SeesEverything) return query;
        if (scope.SeesNothing) return query.Where(_ => false);
        if (scope.SeesOnlyOwn) return query.Where(x => x.LecturerId == scope.LecturerId);

        var units = EffectiveSectionUnits(db);
        if (scope.SeesWholeFaculty)
        {
            var facultyId = scope.FacultyId;
            return query.Where(section => units.Any(unit =>
                unit.CourseSectionId == section.CourseSectionId
                && unit.FacultyId == facultyId));
        }

        var departmentId = scope.DepartmentId;
        return query.Where(section => units.Any(unit =>
            unit.CourseSectionId == section.CourseSectionId
            && unit.DepartmentId == departmentId));
    }

    public static IQueryable<CourseSectionSurvey> SectionSurveysInScope(
        AppDbContext db,
        IQueryable<CourseSectionSurvey> query,
        UserScope scope)
    {
        if (scope.SeesEverything) return query;
        if (scope.SeesNothing) return query.Where(_ => false);

        var visibleSections = CourseSectionsInScope(db, db.CourseSections.AsNoTracking(), scope);
        return query.Where(sectionSurvey => visibleSections.Any(section =>
            section.CourseSectionId == sectionSurvey.CourseSectionId));
    }

    public static IQueryable<Course> CoursesInScope(
        AppDbContext db,
        IQueryable<Course> query,
        UserScope scope)
    {
        if (scope.SeesEverything) return query;
        if (scope.SeesNothing) return query.Where(_ => false);
        if (scope.SeesOnlyOwn)
        {
            return query.Where(course => db.CourseSections.Any(section =>
                section.CourseId == course.CourseId
                && section.LecturerId == scope.LecturerId));
        }

        var units = EffectiveSectionUnits(db);
        if (scope.SeesWholeFaculty)
        {
            var facultyId = scope.FacultyId;
            return query.Where(course =>
                course.FacultyId == facultyId
                || (course.FacultyId == null && db.Departments.Any(department =>
                    department.DepartmentId == course.DepartmentId
                    && department.FacultyId == facultyId))
                || units.Any(unit => unit.CourseId == course.CourseId
                    && unit.FacultyId == facultyId));
        }

        var departmentId = scope.DepartmentId;
        return query.Where(course =>
            course.DepartmentId == departmentId
            || units.Any(unit =>
                unit.CourseId == course.CourseId
                && (unit.AssignedDepartmentId == departmentId
                    || (course.DepartmentId == null && unit.DepartmentId == departmentId))));
    }

    public static IQueryable<Lecturer> LecturersInScope(
        AppDbContext db,
        IQueryable<Lecturer> query,
        UserScope scope)
    {
        if (scope.SeesEverything) return query;
        if (scope.SeesNothing) return query.Where(_ => false);
        if (scope.SeesOnlyOwn) return query.Where(x => x.LecturerId == scope.LecturerId);

        if (scope.SeesWholeFaculty)
        {
            var facultyId = scope.FacultyId;
            return query.Where(lecturer =>
                lecturer.FacultyId == facultyId
                || (lecturer.FacultyId == null && db.Departments.Any(department =>
                    department.DepartmentId == lecturer.DepartmentId
                    && department.FacultyId == facultyId)));
        }

        return query.Where(x => x.DepartmentId == scope.DepartmentId);
    }
}
