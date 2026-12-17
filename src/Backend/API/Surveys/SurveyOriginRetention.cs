using Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace API.Surveys;

public sealed class SurveyOriginRetention(IServiceScopeFactory scopes, ILogger<SurveyOriginRetention> logger, int days)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                using var scope = scopes.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var cutoff = DateTime.UtcNow.AddDays(-days);
                int count;
                do
                {
                    count = await db.Database.ExecuteSqlInterpolatedAsync($"""
                        DELETE FROM "SurveyResponseOrigin" WHERE "ResponseId" IN (
                            SELECT o."ResponseId" FROM "SurveyResponseOrigin" o
                            JOIN "SurveyResponses" r USING ("ResponseId")
                            WHERE r."SubmittedAt" < {cutoff}
                            ORDER BY o."ResponseId" LIMIT 1000 FOR UPDATE OF o SKIP LOCKED
                        )
                        """, stoppingToken);
                    if (count == 1000) await Task.Delay(100, stoppingToken);
                } while (count == 1000);
            }
            catch (Exception error) when (!stoppingToken.IsCancellationRequested)
            {
                logger.LogError(error, "Survey origin retention failed");
            }
            await Task.Delay(TimeSpan.FromHours(6), stoppingToken);
        }
    }
}
