using System.Security.Claims;
using Application.AuditGrades;
using Application.Auth;
using Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Infrastructure.AuditGrades;

/// <summary>
/// Phạm vi của module audit theo cùng quy tắc với module phân tích điểm trong hệ thống:
/// quản trị và Ban giám hiệu thấy toàn trường, quản lý khoa thấy mọi bộ môn của khoa, quản lý
/// bộ môn thấy bộ môn mình, giảng viên thấy lớp mình dạy (so theo email, vì dữ liệu audit chỉ
/// có email giảng viên). Nạp học kỳ và sửa tham số tác động cả trường nên chỉ vai trò toàn
/// trường được ghi (<see cref="UserScope.ManagesEverything"/>) mới làm được, và còn phải có
/// quyền tương ứng.
/// </summary>
public sealed class EfAuditGradeAccessResolver(
    AppDbContext db,
    IUserScopeResolver userScope,
    IAuthService auth) : IAuditGradeAccessResolver
{
    public async Task<AuditGradeAccess?> ResolveAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default)
    {
        var scope = await userScope.ResolveAsync(cancellationToken);
        if (scope.SeesNothing)
        {
            return null;
        }

        string value;
        if (scope.SeesEverything)
        {
            value = "ALL";
        }
        else if (scope.SeesOnlyOwn)
        {
            var email = await db.Lecturers.AsNoTracking()
                .Where(x => x.LecturerId == scope.LecturerId)
                .Select(x => x.Email)
                .SingleOrDefaultAsync(cancellationToken);
            if (string.IsNullOrWhiteSpace(email))
            {
                return null;
            }
            value = "GV:" + Uri.EscapeDataString(email.Trim().ToLowerInvariant());
        }
        else if (scope.SeesWholeFaculty)
        {
            var departments = await db.Departments.AsNoTracking()
                .Where(x => x.FacultyId == scope.FacultyId)
                .OrderBy(x => x.DepartmentId)
                .Select(x => x.DepartmentId)
                .ToListAsync(cancellationToken);
            if (departments.Count == 0)
            {
                return null;
            }
            value = "KHOA:" + string.Join(',', departments);
        }
        else
        {
            value = "BM:" + scope.DepartmentId;
        }

        var canWrite = scope.ManagesEverything;
        return new AuditGradeAccess(
            value,
            canWrite && await auth.HasPermissionAsync(user, AuditGradePermissionCodes.Upload),
            canWrite && await auth.HasPermissionAsync(user, AuditGradePermissionCodes.Thresholds));
    }
}
