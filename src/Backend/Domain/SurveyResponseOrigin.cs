namespace Domain;

public sealed class SurveyResponseOrigin
{
    public int ResponseId { get; set; }
    public Guid? RequestId { get; set; }
    public SurveyResponse Response { get; set; } = null!;
    public byte[]? NetworkHash { get; set; }
    public byte[]? BrowserHash { get; set; }
}
