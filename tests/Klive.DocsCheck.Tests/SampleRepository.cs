namespace Klive.DocsCheck.Tests;

/// <summary>A throwaway repository folder that a test fills with sample files.</summary>
internal sealed class SampleRepository : IDisposable
{
    public SampleRepository()
    {
        Root = Path.Combine(Path.GetTempPath(), "klive-docs-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(Root);
    }

    public string Root { get; }

    public SampleRepository Write(string path, string content)
    {
        var full = Path.Combine(Root, path);
        Directory.CreateDirectory(Path.GetDirectoryName(full)!);
        File.WriteAllText(full, content);
        return this;
    }

    public SampleRepository WriteLines(string path, int count) =>
        Write(path, string.Concat(Enumerable.Repeat("line\n", count)));

    public string[] Lines(string path) => File.ReadAllLines(Path.Combine(Root, path));

    public void Dispose() => Directory.Delete(Root, recursive: true);
}
