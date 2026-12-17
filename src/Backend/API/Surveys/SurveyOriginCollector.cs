using System.Net;
using System.Security.Cryptography;
using System.Text;
using Application.Surveys;

namespace API.Surveys;

public sealed class SurveyOriginCollector(string signingKey)
{
    private const string CookieName = "vmu.survey.browser";
    private readonly byte[] key = HMACSHA256.HashData(Encoding.UTF8.GetBytes(signingKey), "survey-origin-v1"u8);

    public static void AcceptProxyRequestId(HttpContext context, IPAddress? trustedProxy)
    {
        if (context.Request.Headers.TryGetValue("X-Survey-Request-Id", out var value)
            && trustedProxy is not null && trustedProxy.Equals(context.Connection.RemoteIpAddress?.MapToIPv6())
            && Guid.TryParseExact(value.ToString(), "N", out var id))
        {
            context.Items[typeof(SurveyOriginCollector)] = id;
        }
    }

    public static void EnsureBrowserCookie(HttpContext context, string linkToken)
    {
        if (Guid.TryParseExact(context.Request.Cookies[CookieName], "N", out _)) return;
        context.Response.Cookies.Append(CookieName, Guid.NewGuid().ToString("N"), new CookieOptions
        {
            Path = $"{context.Request.PathBase}/api/public/surveys/{linkToken}",
            HttpOnly = true,
            Secure = context.Request.IsHttps,
            SameSite = SameSiteMode.Lax,
            MaxAge = TimeSpan.FromDays(90)
        });
    }

    public SubmissionOrigin Read(HttpContext context, string linkToken)
    {
        var address = context.Connection.RemoteIpAddress;
        if (address?.IsIPv4MappedToIPv6 == true) address = address.MapToIPv4();
        var browserHash = Guid.TryParseExact(context.Request.Cookies[CookieName], "N", out var browser)
            ? Hash(linkToken, "browser", browser.ToString("N"))
            : null;
        var requestId = context.Items[typeof(SurveyOriginCollector)] as Guid? ?? Guid.NewGuid();
        return new SubmissionOrigin(address is null ? null : Hash(linkToken, "network", address.ToString()), browserHash, requestId);
    }

    private byte[] Hash(string scope, string kind, string value) =>
        HMACSHA256.HashData(key, Encoding.UTF8.GetBytes($"{scope}|{kind}|{value}"));
}
