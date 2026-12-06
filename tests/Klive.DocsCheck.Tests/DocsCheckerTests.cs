using Xunit;

namespace Klive.DocsCheck.Tests;

public class DocsCheckerTests
{
    [Fact]
    public void A_link_to_an_existing_file_passes()
    {
        using var repo = new SampleRepository()
            .Write("docs/guide.md", "See [the README](../README.md#building).")
            .Write("README.md", "# Readme");

        Assert.Empty(DocsChecker.CheckLinks(repo.Root, "docs/guide.md", repo.Lines("docs/guide.md")));
    }

    [Fact]
    public void A_link_to_a_missing_file_fails()
    {
        using var repo = new SampleRepository()
            .Write("docs/guide.md", "Intro\nSee [the plan](plan.md) and [the web](https://example.com).");

        var problem = Assert.Single(DocsChecker.CheckLinks(repo.Root, "docs/guide.md", repo.Lines("docs/guide.md")));
        Assert.Equal(2, problem.Line);
        Assert.Contains("plan.md", problem.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void Existing_paths_pass_and_branch_names_are_not_paths()
    {
        using var repo = new SampleRepository()
            .Write("src/Klive.App/Program.cs", "")
            .Write(".ai/plans/README.md", "")
            .Write(".ai/README.md",
                "`plans/README.md`, `src/Klive.App`, `dotneteer/aui`, `KliveIde-<version>.zip`, `.axaml` files");

        Assert.Empty(DocsChecker.CheckPaths(repo.Root, ".ai/README.md", repo.Lines(".ai/README.md")));
    }

    [Fact]
    public void A_missing_path_fails()
    {
        using var repo = new SampleRepository()
            .Write("src/Klive.App/Program.cs", "")
            .Write("README.md", "Start `src/Klive.Ide` from `global.json`.");

        var problems = DocsChecker.CheckPaths(repo.Root, "README.md", repo.Lines("README.md")).ToList();

        Assert.Equal(2, problems.Count);
        Assert.Contains(problems, p => p.Message.Contains("src/Klive.Ide", StringComparison.Ordinal));
        Assert.Contains(problems, p => p.Message.Contains("global.json", StringComparison.Ordinal));
    }

    private static CodeIndex Index(string[] words, string[] namespaces, string[]? dotted = null) =>
        new(new HashSet<string>(words, StringComparer.Ordinal),
            new HashSet<string>(namespaces, StringComparer.Ordinal),
            new HashSet<string>(dotted ?? [], StringComparer.Ordinal));

    [Fact]
    public void Type_names_in_the_code_pass_and_other_words_are_left_alone()
    {
        string[] lines =
        [
            "`MainWindow`, `Program.Main`, `Run()`, `Klive.App`, `Klive.App.SmokeTest`",
            "`PATH`, `E2E`, `--smoke-test`, `kits`",
        ];
        var code = Index(["MainWindow", "Program", "Main", "Run", "SmokeTest"], ["Klive.App", "Klive.App.Tests"]);

        Assert.Empty(DocsChecker.CheckTypeNames("docs/architecture.md", lines, code));
    }

    [Fact]
    public void A_type_name_missing_from_the_code_fails()
    {
        string[] lines = ["`MainWindow` opens `Program.Start`."];
        var code = Index(["MainWindow", "Program"], []);

        var problem = Assert.Single(DocsChecker.CheckTypeNames("docs/architecture.md", lines, code));
        Assert.Contains("Start not found", problem.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_namespace_or_project_that_does_not_exist_fails_even_when_its_words_do()
    {
        string[] lines = ["`Klive.Layout` comes later."];
        var code = Index(["Klive", "Layout"], ["Klive.App"]);

        var problem = Assert.Single(DocsChecker.CheckTypeNames("docs/architecture.md", lines, code));
        Assert.Contains("no namespace or project", problem.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void A_dotted_name_written_in_the_code_passes()
    {
        string[] lines = ["Views ask for `Klive.Surface.Canvas`, not `Klive.Surface.Floor`."];
        var code = Index(["Klive", "Surface", "Canvas"], ["Klive.Theming"], ["Klive.Surface.Canvas"]);

        var problem = Assert.Single(DocsChecker.CheckTypeNames("docs/architecture.md", lines, code));
        Assert.Contains("Klive.Surface.Floor", problem.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void The_code_index_reads_code_files_only()
    {
        using var repo = new SampleRepository()
            .Write("src/App/MainWindow.cs",
                "namespace Klive.App;\npublic class MainWindow { const string K = \"Klive.Key.Name\"; }")
            .Write("src/App/Klive.App.csproj", "<PublishAot>true</PublishAot>")
            .Write("docs/notes.md", "SomethingOnlyInDocs")
            .Write("src/App/bin/Debug/Old.cs", "namespace Old.Stuff; class StaleType { }");

        var code = DocsChecker.IndexCode(repo.Root);

        Assert.Contains("MainWindow", code.Words);
        Assert.Contains("PublishAot", code.Words);
        Assert.DoesNotContain("SomethingOnlyInDocs", code.Words);
        Assert.DoesNotContain("StaleType", code.Words);
        Assert.Equal(["Klive.App"], code.Namespaces);
        Assert.Contains("Klive.Key.Name", code.DottedNames);
    }

    [Fact]
    public void Documents_within_their_size_limits_pass()
    {
        using var repo = new SampleRepository()
            .WriteLines("AGENTS.md", DocsChecker.AgentsMaxLines)
            .WriteLines(".ai/note.md", DocsChecker.NoteMaxLines)
            .WriteLines(".ai/plans/BIG_PLAN.md", 1000)
            .WriteLines(".ai/current-klive-features.md", 3000);

        Assert.Empty(DocsChecker.CheckSizes(repo.Root));
    }

    [Fact]
    public void Documents_over_their_size_limits_fail()
    {
        using var repo = new SampleRepository()
            .WriteLines("AGENTS.md", DocsChecker.AgentsMaxLines + 1)
            .WriteLines(".ai/note.md", DocsChecker.NoteMaxLines + 1);

        var problems = DocsChecker.CheckSizes(repo.Root).ToList();

        Assert.Equal(["AGENTS.md", ".ai/note.md"], problems.Select(p => p.File));
    }

    [Fact]
    public void A_project_with_a_readme_passes()
    {
        using var repo = new SampleRepository()
            .Write("src/Klive.App/Klive.App.csproj", "<Project />")
            .Write("src/Klive.App/README.md", "# Klive.App");

        Assert.Empty(DocsChecker.CheckProjectReadmes(repo.Root));
    }

    [Fact]
    public void A_project_without_a_readme_fails()
    {
        using var repo = new SampleRepository()
            .Write("src/Klive.Layout/Klive.Layout.csproj", "<Project />");

        var problem = Assert.Single(DocsChecker.CheckProjectReadmes(repo.Root));
        Assert.Equal("src/Klive.Layout", problem.File);
    }

    [Fact]
    public void The_whole_check_covers_the_documents_and_skips_plans()
    {
        using var repo = new SampleRepository()
            .Write("README.md", "See [docs](docs/architecture.md).")
            .Write("docs/architecture.md", "`MainWindow` and `Missing` and [gone](gone.md).")
            .Write(".ai/plans/A_PLAN.md", "`src/Klive.Future/Thing.cs` and [later](later.md).")
            .Write("src/App/App.csproj", "<Project />")
            .Write("src/App/MainWindow.cs", "class MainWindow { }");

        var problems = DocsChecker.Check(repo.Root).Select(p => p.ToString()).ToList();

        Assert.Equal(
        [
            "docs/architecture.md:1: The link target 'gone.md' does not exist.",
            "docs/architecture.md:1: 'Missing' is not in the code (Missing not found).",
            "src/App: The project has no README.md.",
        ], problems);
    }
}
