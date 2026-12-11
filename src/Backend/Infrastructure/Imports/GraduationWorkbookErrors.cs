using System.IO.Compression;
using System.Xml;
using DocumentFormat.OpenXml.Packaging;

namespace Infrastructure.Imports;

internal static class GraduationWorkbookErrors
{
    private const long MaxExpandedBytes = 64 * 1024 * 1024;

    public static bool IsInvalidFormat(Exception exception) =>
        exception is FileFormatException or InvalidDataException or XmlException or OpenXmlPackageException;

    public static async Task ValidatePackageAsync(Stream stream, CancellationToken cancellationToken)
    {
        // Avoid library implementation errors on empty/incomplete ZIP archives.
        // These two root entries are required by the Open XML package format.
        using (var archive = new ZipArchive(stream, ZipArchiveMode.Read, leaveOpen: true))
        {
            if (archive.GetEntry("[Content_Types].xml") is null || archive.GetEntry("_rels/.rels") is null)
                throw new InvalidDataException("The workbook is missing required package metadata.");

            if (archive.Entries.Sum(entry => (decimal)entry.Length) > MaxExpandedBytes)
                throw new InvalidDataException("The expanded workbook exceeds the allowed size.");

            var buffer = new byte[64 * 1024];
            long expandedBytes = 0;
            foreach (var entry in archive.Entries)
            {
                await using var content = entry.Open();
                int read;
                while ((read = await content.ReadAsync(buffer, cancellationToken)) > 0)
                {
                    expandedBytes += read;
                    if (expandedBytes > MaxExpandedBytes)
                        throw new InvalidDataException("The expanded workbook exceeds the allowed size.");
                }
            }
        }
        stream.Position = 0;
    }
}
