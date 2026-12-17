using System.Net;
using API.Surveys;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace UnitTests.ApplicationTests;

public class SurveyOriginCollectorTests
{
    [Theory]
    [InlineData("192.0.2.1", true)]
    [InlineData("192.0.2.2", false)]
    public void OnlyImmediateTrustedProxyCanAssignRequestId(string peer, bool trusted)
    {
        var context = new DefaultHttpContext();
        var id = Guid.NewGuid();
        context.Request.Headers["X-Survey-Request-Id"] = id.ToString("N");
        context.Connection.RemoteIpAddress = IPAddress.Parse(peer);
        SurveyOriginCollector.AcceptProxyRequestId(context, IPAddress.Parse("192.0.2.1").MapToIPv6());
        var origin = new SurveyOriginCollector("test-key").Read(context, "a");
        Assert.NotNull(origin.RequestId);
        Assert.Equal(trusted, origin.RequestId == id);
    }

    [Fact]
    public void ScopeAndCookieSeparateNetworkAndBrowserMatches()
    {
        var collector = new SurveyOriginCollector("test-key");
        var context = new DefaultHttpContext();
        context.Request.Scheme = "https";
        context.Connection.RemoteIpAddress = IPAddress.Parse("192.0.2.12");
        context.Request.Headers["X-Forwarded-For"] = "192.0.2.55";
        var first = collector.Read(context, "a");
        Assert.Null(first.BrowserHash);
        SurveyOriginCollector.EnsureBrowserCookie(context, "a");
        var cookie = context.Response.Headers.SetCookie.ToString();
        Assert.Contains("path=/api/public/surveys/a", cookie);
        Assert.Contains("httponly", cookie.ToLowerInvariant());
        Assert.Contains("secure", cookie.ToLowerInvariant());
        context.Request.Headers.Cookie = cookie.Split(';')[0];
        context.Connection.RemoteIpAddress = IPAddress.Parse("::ffff:192.0.2.12");
        var second = collector.Read(context, "a");
        Assert.Equal(first.NetworkHash, second.NetworkHash);
        Assert.NotNull(second.BrowserHash);
        var other = collector.Read(context, "b");
        Assert.NotEqual(second.NetworkHash, other.NetworkHash);
        Assert.NotEqual(second.BrowserHash, other.BrowserHash);
        context.Connection.RemoteIpAddress = null;
        var third = collector.Read(context, "a");
        Assert.Null(third.NetworkHash);
        Assert.Equal(second.BrowserHash, third.BrowserHash);
    }
}
