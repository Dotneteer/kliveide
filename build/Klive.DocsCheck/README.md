# Klive.DocsCheck

The documentation checks of the documentation plan (M3), as a library so its rules have unit
tests. `dotnet run build/klive.cs -- docs` runs them, locally and in CI. Its tests are in
`tests/Klive.DocsCheck.Tests`.

## The rules

`DocsChecker.Check` runs them all and returns a `DocsProblem` for each place that breaks one:

- **Links:** every relative Markdown link points to a file or folder that exists.
- **Paths:** every path in backticks exists: a name with a known file extension, or a name with
  `/` whose first folder exists. Branch names such as `dotneteer/aui` are not paths.
- **Type names:** in `docs/` and the project READMEs, every PascalCase name in backticks appears
  in the code. Write a name in backticks only when it exists; a planned one goes in plain text.
- **Sizes:** `AGENTS.md` stays within 80 lines, a note in `.ai/` within 200.
- **Project READMEs:** every project folder in `src/` has a `README.md`.

The plans in `.ai/plans/` and the reference documents (`.ai/current-klive-features.md`) are not
checked: plans name files and types that do not exist yet.
