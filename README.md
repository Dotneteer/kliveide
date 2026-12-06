# Klive IDE

Klive IDE is a retro-computer emulator and IDE for the ZX Spectrum and related machines. This
branch holds its rewrite in C# with Avalonia UI. The current Klive IDE (Electron) lives on the
`master` branch.

## Building

You need the .NET 10 SDK, version 10.0.400 or later (`global.json`). Run every command from the
repository root.

| Task | Command |
|---|---|
| Build | `dotnet build` |
| Start the app | `dotnet run --project src/Klive.App` |
| Unit tests (without `Slow` and `E2E`) | `dotnet test` |
| All tests but E2E, `Slow` included | `dotnet run build/klive.cs -- test-all` |
| Coverage summary | `dotnet run build/klive.cs -- coverage` |
| Fix the formatting | `dotnet format` |

Warnings are errors, and CI checks the formatting with `dotnet format --verify-no-changes`.

## Licence

See [LICENSE](LICENSE).
