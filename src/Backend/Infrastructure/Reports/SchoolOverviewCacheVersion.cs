using System.Collections.Concurrent;
using Application.Reports;
using Microsoft.Extensions.Caching.Memory;

namespace Infrastructure.Reports;

/// <summary>
/// Cache riêng cho báo cáo tổng quan toàn trường và bộ đếm phiên bản của nó.
///
/// Khoá cache của báo cáo đó ghép từ bốn tham số (học kỳ, đợt, kỳ đối chiếu, đợt
/// đối chiếu) nên không liệt kê hết được, mà <c>IMemoryCache</c> lại không xoá
/// theo tiền tố. Thay vì cố dò từng khoá, nhét số phiên bản này vào khoá: tăng
/// một cái là mọi khoá cũ thành không ai hỏi tới nữa, TTL 90 giây tự dọn phần rác.
///
/// Đăng ký singleton để cả tiến trình dùng chung một số đếm.
/// </summary>
public sealed class SchoolOverviewCacheVersion : IDisposable
{
    private readonly MemoryCache _cache = new(new MemoryCacheOptions { SizeLimit = 64 });
    private readonly ConcurrentDictionary<string, TaskCompletionSource<(bool Built, SchoolSurveyOverviewDto? Value)>> _builds = new();
    private long _value;

    public long Current => Interlocked.Read(ref _value);

    /// <summary>
    /// Gọi sau mỗi thao tác làm số liệu tổng hợp đổi ngay lập tức — huỷ phiếu của
    /// một lớp chẳng hạn. Không gọi thì thanh tra bấm xong, mở báo cáo vẫn thấy
    /// điểm cũ hơn một phút, trông như hệ thống hỏng.
    /// </summary>
    public void Bump() => Interlocked.Increment(ref _value);

    internal async Task<SchoolSurveyOverviewDto?> GetOrBuildAsync(
        string key,
        Func<Task<SchoolSurveyOverviewDto?>> build,
        CancellationToken cancellationToken)
    {
        while (true)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (_cache.TryGetValue(key, out SchoolSurveyOverviewDto? cached))
            {
                return cached;
            }

            var completion = new TaskCompletionSource<(bool Built, SchoolSurveyOverviewDto? Value)>(
                TaskCreationOptions.RunContinuationsAsynchronously);
            var existing = _builds.GetOrAdd(key, completion);
            if (existing != completion)
            {
                // A failed or canceled request leaves another caller free to build with its own DbContext.
                var result = await existing.Task.WaitAsync(cancellationToken);
                if (result.Built)
                {
                    return result.Value;
                }

                continue;
            }

            try
            {
                // Another caller may have populated the cache between the lookup and GetOrAdd.
                if (!_cache.TryGetValue(key, out cached))
                {
                    cached = await build();
                    if (cached is not null)
                    {
                        _cache.Set(key, cached, new MemoryCacheEntryOptions
                        {
                            AbsoluteExpirationRelativeToNow = TimeSpan.FromSeconds(90),
                            Size = 1
                        });
                    }
                }

                completion.SetResult((true, cached));
                return cached;
            }
            finally
            {
                _builds.TryRemove(key, out _);
                completion.TrySetResult((false, null));
            }
        }
    }

    public void Dispose() => _cache.Dispose();
}
