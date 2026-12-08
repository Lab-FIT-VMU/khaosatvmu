using Application.Surveys;
using Microsoft.Extensions.Caching.Memory;
using System.Text.Json;

namespace Infrastructure.Surveys;

/// <summary>A separate budget so public traffic cannot evict or grow the reporting cache.</summary>
public sealed class PublicSurveyContentCache(long maximumEstimatedBytes = PublicSurveyContentCache.MaximumEstimatedBytes) : IDisposable
{
    public const long MaximumEstimatedBytes = 32 * 1024 * 1024;
    private readonly MemoryCache entries = new(new MemoryCacheOptions { SizeLimit = maximumEstimatedBytes });
    // Fixed-size coordination keeps arbitrary request keys from growing lock state.
    private readonly LoadSlot[] slots = Enumerable.Range(0, 64).Select(_ => new LoadSlot()).ToArray();

    public bool TryGetValue(string key, out PublicSurveyDto? value) => entries.TryGetValue(key, out value);

    public void Remove(string key)
    {
        var slot = SlotFor(key);
        lock (slot)
        {
            slot.Version++;
            entries.Remove(key);
        }
    }

    public async Task<PublicSurveyDto?> GetOrLoadAsync(
        string key,
        Func<Task<PublicSurveyDto?>> load,
        CancellationToken cancellationToken)
    {
        if (TryGetValue(key, out var content))
            return content;

        var slot = SlotFor(key);
        await slot.Gate.WaitAsync(cancellationToken);
        try
        {
            long version;
            lock (slot)
            {
                if (TryGetValue(key, out content))
                    return content;
                version = slot.Version;
            }

            content = await load();
            lock (slot)
            {
                if (content is not null && version == slot.Version)
                    Set(key, content);
            }
            return content;
        }
        finally
        {
            slot.Gate.Release();
        }
    }

    public void Set(string key, PublicSurveyDto value)
    {
        // Include string/object overhead as well as the serialized content. Entries
        // exceeding the entire budget are served directly without being cached.
        var size = JsonSerializer.SerializeToUtf8Bytes(value).LongLength * 2
            + key.Length * 2L + 1024 + value.Questions.Count * 256L;
        entries.Set(key, value, new MemoryCacheEntryOptions
        {
            Size = size,
            AbsoluteExpirationRelativeToNow = TimeSpan.FromMinutes(15),
        });
    }

    private LoadSlot SlotFor(string key) => slots[(uint)StringComparer.Ordinal.GetHashCode(key) % slots.Length];

    public void Dispose()
    {
        entries.Dispose();
        foreach (var slot in slots)
            slot.Gate.Dispose();
    }

    private sealed class LoadSlot
    {
        public SemaphoreSlim Gate { get; } = new(1, 1);
        public long Version { get; set; }
    }
}
