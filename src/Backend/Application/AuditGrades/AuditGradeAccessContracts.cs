using System.Security.Claims;

namespace Application.AuditGrades;

/// <summary>Mã quyền của module phân tích điểm bản audit, cùng cách tách như module trong hệ thống.</summary>
public static class AuditGradePermissionCodes
{
    /// <summary>Mở module và xem báo cáo trong phạm vi vai trò.</summary>
    public const string View = "AUDIT_GRADE_MODULE_ACCESS";

    /// <summary>Nạp, nạp lại, gỡ học kỳ và tính lại.</summary>
    public const string Upload = "AUDIT_GRADE_UPLOAD_ACCESS";

    /// <summary>Sửa và khôi phục tham số ngưỡng.</summary>
    public const string Thresholds = "AUDIT_GRADE_THRESHOLDS_ACCESS";
}

/// <summary>
/// Quyền của người xem đối với module audit, gửi sang container dưới dạng header.
/// </summary>
/// <param name="Scope">
/// Phạm vi dữ liệu: <c>ALL</c> (toàn trường), <c>KHOA:111,112</c> (mọi bộ môn của khoa),
/// <c>BM:111</c> (một bộ môn) hoặc <c>GV:&lt;email&gt;</c> (lớp mình dạy). Mã bộ môn của
/// audit trùng <c>DepartmentId</c>.
/// </param>
/// <param name="CanUpload">Được nạp / gỡ học kỳ.</param>
/// <param name="CanEditThresholds">Được sửa tham số ngưỡng.</param>
public sealed record AuditGradeAccess(string Scope, bool CanUpload, bool CanEditThresholds);

public interface IAuditGradeAccessResolver
{
    /// <summary>
    /// Null khi vai trò không xem được gì (bị giới hạn phạm vi nhưng không biết giới hạn vào
    /// đâu) — khi đó không chuyển yêu cầu sang container.
    /// </summary>
    Task<AuditGradeAccess?> ResolveAsync(ClaimsPrincipal user, CancellationToken cancellationToken = default);
}
