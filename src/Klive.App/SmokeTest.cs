using Avalonia.Controls;
using Avalonia.Threading;

namespace Klive.App;

/// <summary>
/// The <c>--smoke-test</c> switch (build plan, E3): the kit workflow starts the packed app with it
/// to check that the app starts on its platform. The app opens its main window, waits until a
/// frame has been drawn, and exits with code 0; if that does not happen in time, it exits with 1.
/// </summary>
internal static class SmokeTest
{
    public const string Switch = "--smoke-test";

    /// <summary>How long the app may take to draw its first frame; slow CI runners included.</summary>
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(60);

    public static bool IsRequested(IEnumerable<string>? args) =>
        args?.Contains(Switch, StringComparer.Ordinal) == true;

    /// <summary>Calls <paramref name="exit"/> once: with 0 after the window drew a frame, or with 1.</summary>
    public static void Watch(Window window, Action<int> exit, TimeSpan timeout)
    {
        var finished = false;
        var timer = new DispatcherTimer { Interval = timeout };

        void Finish(int exitCode, string message)
        {
            if (finished)
            {
                return;
            }

            finished = true;
            timer.Stop();
            (exitCode == 0 ? Console.Out : Console.Error).WriteLine(message);
            exit(exitCode);
        }

        timer.Tick += (_, _) => Finish(1, $"Smoke test failed: no frame drawn in {timeout.TotalSeconds} s.");

        // The callback of one animation frame runs before that frame is drawn, so the second one
        // proves that the first frame was drawn.
        window.Opened += (_, _) => window.RequestAnimationFrame(_ =>
            window.RequestAnimationFrame(_ => Finish(0, "Smoke test passed: the main window drew a frame.")));
        timer.Start();
    }
}
