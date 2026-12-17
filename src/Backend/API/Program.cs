using API.Auth;
using API.AuditGrades;
using API.Catalog;
using API.Cohorts;
using API.CourseGrades;
using API.GraduationAnalytics2;
using API.Middleware;
using API.Reports;
using API.Surveys;
using API.UserAdministration;
using Application.Auth;
using Application.Catalog;
using Application.Cohorts;
using Application.Common.Interfaces;
using Application.Reports;
using Application.Surveys;
using Application.UserAdministration;
using Infrastructure.Auth;
using Infrastructure.Catalog;
using Infrastructure.Cohorts;
using Infrastructure.Configuration;
using Infrastructure.Persistence;
using Infrastructure.Reports;
using Infrastructure.Sentiment;
using Infrastructure.Services;
using Infrastructure.Surveys;
using Infrastructure.UserAdministration;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using System.Net;
using System.Threading.RateLimiting;

LocalEnvironmentFile.LoadNearest();

var builder = WebApplication.CreateBuilder(args);

if (args.Contains("--migrate-only", StringComparer.Ordinal))
{
    var options = new DbContextOptionsBuilder<AppDbContext>()
        .UseNpgsql(builder.Configuration.GetConnectionString("DefaultConnection")).Options;
    await using var migrationDb = new AppDbContext(options);
    await migrationDb.Database.MigrateAsync();
    return;
}

if (builder.Configuration["DataProtection:KeysPath"] is { Length: > 0 } keysPath)
{
    builder.Services.AddDataProtection()
        .SetApplicationName("khaosatvmu-api")
        .PersistKeysToFileSystem(new DirectoryInfo(keysPath));
}

// Exception Handling & Problem Details
builder.Services.AddExceptionHandler<GlobalExceptionHandler>();
builder.Services.AddProblemDetails();

builder.Services.AddOpenApi();
builder.Services.AddMemoryCache();
builder.Services.AddSingleton<PublicSurveyContentCache>();
builder.Services.AddHttpContextAccessor();
builder.Services.AddPersistence(builder.Configuration);
// Chỉ đọc/ghi bảng kết quả cảm xúc. Model ONNX và phần suy luận nằm ở tiến trình RIÊNG
// (project SentimentWorker) để API không phải trả RAM cho model hơn 500 MB.
builder.Services.AddOpenCommentSentimentReporting(builder.Configuration);

// Health Checks with Database Readiness
builder.Services.AddHealthChecks()
    .AddDbContextCheck<AppDbContext>("database", HealthStatus.Unhealthy);

// CORS Policy for Frontend Integration
var frontendBaseUrl = builder.Configuration["Authentication:FrontendBaseUrl"] ?? "http://localhost:5173";
builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendPolicy", policy =>
    {
        policy.WithOrigins(frontendBaseUrl, "http://localhost:5173", "http://127.0.0.1:5173")
            .AllowAnyHeader()
            .AllowAnyMethod()
            .WithExposedHeaders("X-Trace-Id")
            .AllowCredentials();
    });
});

builder.Services.AddRateLimiter(options =>
{
    var publicActionConcurrency = builder.Configuration.GetValue("PublicSurvey:ActionConcurrency", 16);
    var publicActionQueue = builder.Configuration.GetValue("PublicSurvey:ActionQueueLimit", 128);
    var submissionsPerMinute = builder.Configuration.GetValue("PublicSurvey:SubmissionsPerMinutePerIp", 120);
    var startsPerMinute = builder.Configuration.GetValue("PublicSurvey:StartsPerMinutePerIp", 300);
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
        context.GetEndpoint()?.Metadata.GetMetadata<PublicSurveyActionAttribute>() is not null
            ? RateLimitPartition.GetConcurrencyLimiter("PublicSurveyAction", _ => new ConcurrencyLimiterOptions
            {
                PermitLimit = publicActionConcurrency,
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                QueueLimit = publicActionQueue,
            })
            : RateLimitPartition.GetNoLimiter("OtherEndpoints"));
    options.AddConcurrencyLimiter("PublicSurveyConcurrency", limiterOptions =>
    {
        limiterOptions.PermitLimit = builder.Configuration.GetValue("PublicSurvey:ReadConcurrency", 96);
        limiterOptions.QueueProcessingOrder = QueueProcessingOrder.OldestFirst;
        limiterOptions.QueueLimit = builder.Configuration.GetValue("PublicSurvey:ReadQueueLimit", 500);
    });
    options.AddConcurrencyLimiter("CourseGradeImport", limiterOptions =>
    {
        limiterOptions.PermitLimit = builder.Configuration.GetValue("CourseGrades:ImportConcurrency", 1);
        limiterOptions.QueueProcessingOrder = QueueProcessingOrder.OldestFirst;
        limiterOptions.QueueLimit = builder.Configuration.GetValue("CourseGrades:ImportQueueLimit", 2);
    });
    options.AddConcurrencyLimiter("GraduationWorkbookImport", limiterOptions =>
    {
        limiterOptions.PermitLimit = builder.Configuration.GetValue("GraduationAnalytics:ImportConcurrency", 1);
        limiterOptions.QueueProcessingOrder = QueueProcessingOrder.OldestFirst;
        limiterOptions.QueueLimit = builder.Configuration.GetValue("GraduationAnalytics:ImportQueueLimit", 2);
    });
    options.AddPolicy("PublicSurveySubmission", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = submissionsPerMinute,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            }));
    // Phát vé bắt đầu làm bài. Nới tay hơn nộp bài vì bấm lại bao nhiêu lần cũng
    // được, nhưng vẫn chặn kiểu quay vòng xin vé hàng loạt.
    options.AddPolicy("PublicSurveyStart", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = startsPerMinute,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true
            }));
});

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    if (!builder.Configuration.GetValue("ForwardedHeaders:UseLoopbackProxy", builder.Environment.IsDevelopment()))
    {
        options.KnownIPNetworks.Clear();
        options.KnownProxies.Clear();
    }
    var knownProxies = builder.Configuration.GetSection("ForwardedHeaders:KnownProxies").Get<string[]>() ?? [];
    foreach (var proxy in knownProxies)
        options.KnownProxies.Add(IPAddress.Parse(proxy));

    options.ForwardLimit = Math.Max(1, knownProxies.Length);
    if (builder.Configuration["ForwardedHeaders:TrustedEdgeIp"] is { Length: > 0 } edge)
    {
        options.KnownProxies.Add(IPAddress.Parse(edge));
        options.ForwardLimit++;
    }
    if (options.KnownProxies.Count == 0 && options.KnownIPNetworks.Count == 0)
        options.ForwardedHeaders = ForwardedHeaders.None;
});

builder.Services.AddApplicationAuthentication(builder.Configuration, builder.Environment);
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "X-CSRF-TOKEN";
    options.Cookie.Name = ".khaosatvmu.csrf";
    options.Cookie.HttpOnly = true;
    options.Cookie.SameSite = SameSiteMode.Lax;
    options.Cookie.SecurePolicy = builder.Environment.IsDevelopment()
        ? CookieSecurePolicy.SameAsRequest
        : CookieSecurePolicy.Always;
});

// Ma trận quyền nằm ở AuthSetup.AddModuleAuthorizationPolicies để bài kiểm thử đọc được.
builder.Services.AddModuleAuthorizationPolicies();

builder.Services.AddHttpClient<IAgentMemoryService, AgentMemoryService>();
builder.Services.AddScoped<IAuthService, EfAuthService>();
builder.Services.AddScoped<IAuthSessionService, EfAuthSessionService>();
builder.Services.AddScoped<IUserAdministrationService, EfUserAdministrationService>();
builder.Services.AddScoped<ICatalogService, EfCatalogService>();
builder.Services.AddScoped<ICohortService, EfCohortService>();
builder.Services.AddScoped<ISurveyService, EfSurveyService>();
builder.Services.AddScoped<ICourseSurveyQrExporter, ClosedXmlCourseSurveyQrExporter>();
builder.Services.AddScoped<IScoringThresholdProvider, EfScoringThresholdProvider>();
builder.Services.AddScoped<IProgressTargetProvider, EfProgressTargetProvider>();
builder.Services.AddScoped<ISurveyPublicationService, EfSurveyPublicationService>();
// Kho ảnh của phiếu khảo sát; không giữ trạng thái nên dùng chung một thể hiện.
builder.Services.AddSingleton<SurveyFormAssetStore>();
var signingKey = builder.Configuration["SurveyTicket:SigningKey"];
if (string.IsNullOrWhiteSpace(signingKey) || (builder.Environment.IsProduction()
    && (signingKey.Length < 32 || signingKey.StartsWith("replace-me", StringComparison.OrdinalIgnoreCase)
        || signingKey.StartsWith("dev-", StringComparison.OrdinalIgnoreCase))))
{
    throw new InvalidOperationException("Configure SurveyTicket__SigningKey with a private random production key of at least 32 characters.");
}
builder.Services.AddSingleton(new SurveyOriginCollector(signingKey));
var retentionDays = builder.Configuration.GetValue("SurveyOrigin:RetentionDays", 90);
if (retentionDays is < 1 or > 3650)
    throw new InvalidOperationException("SurveyOrigin:RetentionDays must be between 1 and 3650.");
builder.Services.AddHostedService(sp => new SurveyOriginRetention(
    sp.GetRequiredService<IServiceScopeFactory>(), sp.GetRequiredService<ILogger<SurveyOriginRetention>>(), retentionDays));
// Vé bắt đầu làm bài. Khóa ký khác nhau giữa máy dev và máy chạy thật, lấy từ
// cấu hình chứ không viết trong mã. Đổi khóa thì mọi vé đang phát mất hiệu lực.
builder.Services.AddSingleton(new SurveyStartTicket(signingKey));
// Singleton: số phiên bản cache tổng quan phải dùng chung cho cả tiến trình, một
// request huỷ phiếu tăng nó là mọi request khác đọc ngay số mới.
builder.Services.AddSingleton<SchoolOverviewCacheVersion>();
builder.Services.AddScoped<IReportService, EfReportService>();
// Module thống kê tốt nghiệp chính thức dùng dữ liệu danh mục khoá/ngành.
builder.Services.AddScoped<
    Application.GraduationAnalytics2.IGraduationImportParser,
    Infrastructure.GraduationAnalytics2.ClosedXmlGraduationImportParser>();
builder.Services.AddScoped<
    Application.GraduationAnalytics2.IGraduationImportCatalogResolver,
    Infrastructure.GraduationAnalytics2.EfGraduationImportCatalogResolver>();
builder.Services.AddScoped<
    Application.GraduationAnalytics2.IGraduationAnalyticsV3Service,
    Infrastructure.GraduationAnalytics2.EfGraduationAnalyticsV3Service>();
// Phân tích điểm học phần: khóa mã hóa điểm nằm ở mục "CourseGrades" (Docker secret khi triển khai).
builder.Services.Configure<Infrastructure.CourseGrades.CourseGradeEncryptionOptions>(
    builder.Configuration.GetSection(Infrastructure.CourseGrades.CourseGradeEncryptionOptions.SectionName));
builder.Services.AddSingleton<
    Application.CourseGrades.IGradeCipher,
    Infrastructure.CourseGrades.AesGcmGradeCipher>();
builder.Services.AddScoped<
    Application.CourseGrades.ICourseGradeImportService,
    Infrastructure.CourseGrades.EfCourseGradeImportService>();
builder.Services.AddScoped<
    Application.CourseGrades.ICourseGradeAnalysisService,
    Infrastructure.CourseGrades.EfCourseGradeAnalysisService>();
builder.Services.AddScoped<
    Application.CourseGrades.IGradeAnalysisThresholdService,
    Infrastructure.CourseGrades.EfGradeAnalysisThresholdService>();
// Tự chạy worker phân tích điểm ngay khi có lượt tính đang chờ (bật ở môi trường phát triển).
builder.Services.Configure<GradeAnalysisWorkerOptions>(
    builder.Configuration.GetSection(GradeAnalysisWorkerOptions.SectionName));
builder.Services.AddSingleton<GradeAnalysisWorkerLauncher>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<GradeAnalysisWorkerLauncher>());
// Module phân tích điểm bản audit: container riêng, API chuyển tiếp kèm phạm vi người xem.
builder.Services.AddAuditGradeModule(builder.Configuration);
builder.Services.AddScoped<ApplicationCookieEvents>();
builder.Services.AddScoped<IAuthorizationHandler, PermissionAuthorizationHandler>();
builder.Services.AddScoped<IAuthorizationHandler, AnyPermissionAuthorizationHandler>();

if (args.Contains("--validate-runtime-config", StringComparer.Ordinal))
    return;

var app = builder.Build();

app.UseExceptionHandler();
app.UseMiddleware<RequestTraceMiddleware>();
// Verify the immediate TCP peer before forwarded headers rewrite RemoteIpAddress.
var surveyProxy = builder.Configuration["ForwardedHeaders:KnownProxies:0"];
var surveyProxyIp = IPAddress.TryParse(surveyProxy, out var proxyAddress) ? proxyAddress.MapToIPv6() : null;
app.Use(async (context, next) =>
{
    SurveyOriginCollector.AcceptProxyRequestId(context, surveyProxyIp);
    await next(context);
});
app.UseForwardedHeaders();

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    if (!builder.Configuration.GetValue("Database:ExternallyMigrated", false))
        await db.Database.MigrateAsync();
    await DatabaseSeeder.SeedAsync(db, app.Environment.IsDevelopment());
}

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseHttpsRedirection();
app.UseCors("FrontendPolicy");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();
// Hồ sơ chỉ xem không ghi được gì, chặn tập trung sau khi đã biết người gọi là ai.
app.UseMiddleware<API.Auth.ReadOnlyProfileGuard>();

app.MapGet("/", () => Results.Ok(new
{
    service = "khaosatvmu-api",
    status = "ok"
}));

app.MapAuthEndpoints();
app.MapUserAdministrationEndpoints();
app.MapCatalogEndpoints();
app.MapCohortEndpoints();
app.MapSurveyEndpoints();
app.MapReportEndpoints();
app.MapGraduationAnalytics2Endpoints();
app.MapCourseGradeEndpoints();
app.MapCourseGradeAnalysisEndpoints();
app.MapAuditGradeModuleEndpoints();

app.MapHealthChecks("/healthz");
app.MapHealthChecks("/api/health");

app.Run();
