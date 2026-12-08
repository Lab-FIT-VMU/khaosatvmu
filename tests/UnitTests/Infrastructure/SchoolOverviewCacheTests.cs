using Application.Reports;
using Infrastructure.Reports;
using Xunit;

namespace UnitTests.InfrastructureTests;

public sealed class SchoolOverviewCacheTests
{
    [Fact]
    public async Task ConcurrentRequestsShareTheBuildAndCanCancelIndependently()
    {
        using var cache = new SchoolOverviewCacheVersion();
        using var canceledRequest = new CancellationTokenSource();
        var release = new TaskCompletionSource<SchoolSurveyOverviewDto?>(TaskCreationOptions.RunContinuationsAsynchronously);
        var builds = 0;

        Task<SchoolSurveyOverviewDto?> Build()
        {
            Interlocked.Increment(ref builds);
            return release.Task;
        }

        var first = cache.GetOrBuildAsync("term", Build, CancellationToken.None);
        var canceled = cache.GetOrBuildAsync("term", Build, canceledRequest.Token);
        var another = cache.GetOrBuildAsync("term", Build, CancellationToken.None);
        canceledRequest.Cancel();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => canceled);
        release.SetResult(null);
        await Task.WhenAll(first, another);
        Assert.Equal(1, builds);
    }
}
