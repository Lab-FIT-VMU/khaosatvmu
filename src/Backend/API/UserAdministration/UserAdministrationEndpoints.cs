using System.Security.Claims;
using API.Auth;
using Application.UserAdministration;

namespace API.UserAdministration;

public static class UserAdministrationEndpoints
{
    public static IEndpointRouteBuilder MapUserAdministrationEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints
            .MapGroup("/api/admin")
            .RequireAuthorization(AuthPolicies.UserAdminAccess);

        var accounts = group.MapGroup("").RequireAuthorization(AuthPolicies.UserAdminAccounts);
        var audit = group.MapGroup("").RequireAuthorization(AuthPolicies.UserAdminAudit);
        var permissions = group.MapGroup("").RequireAuthorization(AuthPolicies.UserAdminPermissions);
        // Assigning an existing role can grant the same privileges as editing its permissions.
        var assignments = accounts.MapGroup("").RequireAuthorization(AuthPolicies.UserAdminPermissions);

        accounts.MapGet("/users", async (
            string? search,
            bool? isActive,
            int page,
            int pageSize,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetUsersAsync(search, isActive, page, pageSize, cancellationToken)));

        accounts.MapPost("/users", async (
            CreateUserRequest request,
            ClaimsPrincipal principal,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
        {
            var actorUserId = GetRequiredGuidClaim(principal, ClaimTypes.NameIdentifier);
            var result = await service.CreateUserAsync(
                new CreateAdminUserCommand(request.Email, request.DisplayName),
                actorUserId,
                cancellationToken);
            return ToResult(result);
        }).AddEndpointFilter<RequireAntiforgeryFilter>();

        accounts.MapPost("/users/import", async (
            ImportUsersRequest request,
            ClaimsPrincipal principal,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
        {
            var commands = request.Users?
                .Select(x => new ImportAdminUserRowCommand(x.RowNumber, x.Email ?? string.Empty, x.DisplayName))
                .ToList() ?? [];
            var result = await service.ImportUsersAsync(
                commands,
                GetRequiredGuidClaim(principal, ClaimTypes.NameIdentifier),
                cancellationToken);
            return ToResult(result);
        }).AddEndpointFilter<RequireAntiforgeryFilter>();

        // Cấp hồ sơ Giảng viên cho mọi tài khoản chưa có hồ sơ nào, một cú bấm.
        accounts.MapPost("/users/profiles/bulk-lecturer", async (
            ClaimsPrincipal principal,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.BulkCreateLecturerProfilesAsync(
                GetRequiredGuidClaim(principal, ClaimTypes.NameIdentifier),
                cancellationToken);
            return ToResult(result);
        }).AddEndpointFilter<RequireAntiforgeryFilter>();

        // Cấp hồ sơ theo tệp Excel: mỗi dòng một email kèm tên vai trò.
        assignments.MapPost("/users/profiles/import", async (
            ImportProfilesRequest request,
            ClaimsPrincipal principal,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
        {
            var commands = request.Profiles?
                .Select(x => new ImportAdminProfileRowCommand(x.RowNumber, x.Email ?? string.Empty, x.RoleLabel))
                .ToList() ?? [];
            var result = await service.ImportProfilesAsync(
                commands,
                GetRequiredGuidClaim(principal, ClaimTypes.NameIdentifier),
                cancellationToken);
            return ToResult(result);
        }).AddEndpointFilter<RequireAntiforgeryFilter>();

        accounts.MapPatch("/users/{userId:guid}/status", async (
            Guid userId,
            SetStatusRequest request,
            ClaimsPrincipal principal,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.SetUserStatusAsync(
                userId,
                request.IsActive,
                GetRequiredGuidClaim(principal, ClaimTypes.NameIdentifier),
                cancellationToken);
            return ToResult(result);
        }).AddEndpointFilter<RequireAntiforgeryFilter>();

        assignments.MapPost("/users/{userId:guid}/profiles", async (
            Guid userId,
            SaveProfileRequest request,
            ClaimsPrincipal principal,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.CreateProfileAsync(
                userId,
                request.ToCommand(),
                GetRequiredGuidClaim(principal, ClaimTypes.NameIdentifier),
                cancellationToken);
            return ToResult(result);
        }).AddEndpointFilter<RequireAntiforgeryFilter>();

        assignments.MapPut("/users/{userId:guid}/profiles/{profileId:guid}", async (
            Guid userId,
            Guid profileId,
            SaveProfileRequest request,
            ClaimsPrincipal principal,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.UpdateProfileAsync(
                userId,
                profileId,
                request.ToCommand(),
                GetRequiredGuidClaim(principal, ClaimTypes.NameIdentifier),
                GetRequiredGuidClaim(principal, AuthClaimTypes.ActiveProfileId),
                cancellationToken);
            return ToResult(result);
        }).AddEndpointFilter<RequireAntiforgeryFilter>();

        assignments.MapPatch("/users/{userId:guid}/profiles/{profileId:guid}/status", async (
            Guid userId,
            Guid profileId,
            SetStatusRequest request,
            ClaimsPrincipal principal,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.SetProfileStatusAsync(
                userId,
                profileId,
                request.IsActive,
                GetRequiredGuidClaim(principal, ClaimTypes.NameIdentifier),
                GetRequiredGuidClaim(principal, AuthClaimTypes.ActiveProfileId),
                cancellationToken);
            return ToResult(result);
        }).AddEndpointFilter<RequireAntiforgeryFilter>();

        group.MapGet("/roles", async (
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetRolesAsync(cancellationToken)));

        permissions.MapPost("/roles", async (
            SaveRoleRequest request,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
            ToResult(await service.CreateRoleAsync(request.ToCommand(), cancellationToken)))
            .AddEndpointFilter<RequireAntiforgeryFilter>();

        permissions.MapPut("/roles/{roleId:guid}", async (
            Guid roleId,
            SaveRoleRequest request,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
            ToResult(await service.UpdateRoleAsync(roleId, request.ToCommand(), cancellationToken)))
            .AddEndpointFilter<RequireAntiforgeryFilter>();

        permissions.MapDelete("/roles/{roleId:guid}", async (
            Guid roleId,
            ClaimsPrincipal principal,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
            ToResult(await service.DeleteRoleAsync(
                roleId,
                GetRequiredGuidClaim(principal, ClaimTypes.NameIdentifier),
                GetRequiredGuidClaim(principal, AuthClaimTypes.ActiveProfileId),
                cancellationToken)))
            .AddEndpointFilter<RequireAntiforgeryFilter>();

        audit.MapGet("/audit-logs", async (
            Guid? userId,
            int page,
            int pageSize,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetAuditLogsAsync(userId, page, pageSize, cancellationToken)));

        permissions.MapGet("/permissions", async (
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetPermissionsAsync(cancellationToken)));

        permissions.MapGet("/role-permissions", async (
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetRolePermissionMatrixAsync(cancellationToken)));

        permissions.MapGet("/roles/{roleId:guid}/permissions", async (
            Guid roleId,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
        {
            var result = await service.GetRolePermissionsAsync(roleId, cancellationToken);
            return result is null ? Results.NotFound() : Results.Ok(result);
        });

        permissions.MapPut("/roles/{roleId:guid}/permissions", async (
            Guid roleId,
            UpdateRolePermissionsRequest request,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
        {
            var grants = request.Grants?
                .Select(g => new Application.UserAdministration.RolePermissionGrantDto(g.PermissionId, g.IsGranted))
                .ToList() ?? [];
            var result = await service.UpdateRolePermissionsAsync(roleId, grants, cancellationToken);
            return result.Succeeded ? Results.NoContent() : ToResult(result);
        }).AddEndpointFilter<RequireAntiforgeryFilter>();

        // Mục "Chung": công tắc tổng của từng quyền, áp cho mọi vai trò.
        permissions.MapPut("/permission-switches", async (
            UpdatePermissionSwitchesRequest request,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
        {
            var switches = request.Switches?
                .Select(s => new Application.UserAdministration.PermissionSwitchDto(s.PermissionId, s.IsEnabled))
                .ToList() ?? [];
            var result = await service.UpdatePermissionSwitchesAsync(switches, cancellationToken);
            return result.Succeeded ? Results.NoContent() : ToResult(result);
        }).AddEndpointFilter<RequireAntiforgeryFilter>();

        audit.MapGet("/change-audit-logs", async (
            string? tableName,
            string? recordId,
            int page,
            int pageSize,
            IUserAdministrationService service,
            CancellationToken cancellationToken) =>
            Results.Ok(await service.GetChangeAuditLogsAsync(tableName, recordId, page, pageSize, cancellationToken)));

        return endpoints;
    }

    private static IResult ToResult<T>(AdminOperationResult<T> result)
    {
        if (result.Succeeded && result.Value is not null)
        {
            return Results.Ok(result.Value);
        }

        var statusCode = result.ErrorCode switch
        {
            UserAdministrationErrorCodes.UserNotFound => StatusCodes.Status404NotFound,
            UserAdministrationErrorCodes.ProfileNotFound => StatusCodes.Status404NotFound,
            UserAdministrationErrorCodes.RoleNotFound => StatusCodes.Status404NotFound,
            UserAdministrationErrorCodes.UserEmailExists => StatusCodes.Status409Conflict,
            UserAdministrationErrorCodes.ProfileCodeExists => StatusCodes.Status409Conflict,
            UserAdministrationErrorCodes.ProfileAssignmentExists => StatusCodes.Status409Conflict,
            UserAdministrationErrorCodes.CannotDisableSelf => StatusCodes.Status409Conflict,
            UserAdministrationErrorCodes.CannotModifyActiveProfile => StatusCodes.Status409Conflict,
            UserAdministrationErrorCodes.CannotRevokeRequiredPermission => StatusCodes.Status409Conflict,
            UserAdministrationErrorCodes.RoleLimitReached => StatusCodes.Status409Conflict,
            UserAdministrationErrorCodes.RoleNameExists => StatusCodes.Status409Conflict,
            UserAdministrationErrorCodes.RoleSuffixExists => StatusCodes.Status409Conflict,
            UserAdministrationErrorCodes.RoleSystemLocked => StatusCodes.Status409Conflict,
            UserAdministrationErrorCodes.AdminRoleScopeLocked => StatusCodes.Status409Conflict,
            UserAdministrationErrorCodes.CannotDeleteOwnRole => StatusCodes.Status409Conflict,
            _ => StatusCodes.Status400BadRequest
        };
        return Results.Json(new { errorCode = result.ErrorCode }, statusCode: statusCode);
    }

    private static Guid GetRequiredGuidClaim(ClaimsPrincipal principal, string claimType) =>
        Guid.TryParse(principal.FindFirst(claimType)?.Value, out var value)
            ? value
            : throw new InvalidOperationException($"Required claim '{claimType}' is missing.");

    public sealed record CreateUserRequest(string Email, string? DisplayName);

    public sealed record ImportUsersRequest(IReadOnlyList<ImportUserRowRequest>? Users);

    public sealed record ImportUserRowRequest(int RowNumber, string Email, string? DisplayName);

    public sealed record ImportProfilesRequest(IReadOnlyList<ImportProfileRowRequest>? Profiles);

    public sealed record ImportProfileRowRequest(int RowNumber, string Email, string? RoleLabel);

    public sealed record SetStatusRequest(bool IsActive);

    public sealed record SaveProfileRequest(
        string Name,
        Guid RoleId,
        string? OrganizationUnitCode,
        string? OrganizationUnitName,
        bool IsDefault)
    {
        public SaveAdminProfileCommand ToCommand() => new(
            Name,
            RoleId,
            OrganizationUnitCode,
            OrganizationUnitName,
            IsDefault);
    }

    public sealed record UpdateRolePermissionsRequest(IReadOnlyList<PermissionGrantRequest>? Grants);

    public sealed record PermissionGrantRequest(Guid PermissionId, bool IsGranted);

    public sealed record UpdatePermissionSwitchesRequest(IReadOnlyList<PermissionSwitchRequest>? Switches);

    public sealed record PermissionSwitchRequest(Guid PermissionId, bool IsEnabled);

    /// <summary><paramref name="DataScope"/>: ALL, FACULTY, DEPARTMENT hoặc OWN.</summary>
    public sealed record SaveRoleRequest(
        string? Name,
        string? Description,
        string? DataScope,
        bool CanWrite,
        string? ProfileCodeSuffix)
    {
        public SaveRoleCommand ToCommand() => new(
            Name ?? string.Empty,
            Description,
            DataScope ?? string.Empty,
            CanWrite,
            ProfileCodeSuffix ?? string.Empty);
    }
}
