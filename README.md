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
| Start the app at its real speed | `dotnet run -c Release --project src/Klive.App` |
| Unit tests (without `Slow` and `E2E`) | `dotnet test` |
| All tests but E2E, `Slow` included | `dotnet run build/klive.cs -- test-all` |
| Coverage summary | `dotnet run build/klive.cs -- coverage` |
| This platform's install kits, smoke-tested | `dotnet run build/klive.cs -- kit` |
| Check the documentation | `dotnet run build/klive.cs -- docs` |
| Fetch the Lucide icons the manifest lists | `dotnet run build/klive.cs -- icons` |
| Fix the formatting | `dotnet format` |

Warnings are errors, and CI checks the formatting with `dotnet format --verify-no-changes`.

A Debug build optimizes the emulated machines (`Klive.Emulation`), so the machine keeps real time
in Debug as well. The IDE around them is still slower in Debug, so use Release to judge the speed.
To step through a machine's code in the debugger, build it unoptimized with
`-p:KliveDebugEmulation=true --no-incremental`. Add `--no-incremental` whenever you switch it on
or off: an incremental build does not notice the change and keeps the old code.

The kits are built with Native AOT, which needs the platform's C toolchain: Xcode's command line
tools on macOS, Visual Studio's C++ workload on Windows, `clang` and `zlib1g-dev` on Linux. On
macOS, Apple's `clang` must come first on the `PATH`; another one, such as Homebrew's, fails to
link.

## Installing a kit

The kits are not signed. While the current Klive IDE is in use, they install as "Klive IDE
Preview", beside it.

- **macOS:** macOS blocks a downloaded unsigned installer or app. Allow it once in System
  Settings > Privacy & Security > Open Anyway, or remove the download's quarantine flag first,
  for example `xattr -d com.apple.quarantine KliveIde-*-Setup.pkg`.
- **Windows:** SmartScreen warns about an unknown publisher; choose More info > Run anyway.
- **Linux:** make the AppImage executable (`chmod +x`) and run it.

## Where to go next

- [docs/architecture.md](docs/architecture.md): how the app is put together.
- [docs/contributing.md](docs/contributing.md): branches, tests, pull requests and documentation.

## Licence

See [LICENSE](LICENSE).
