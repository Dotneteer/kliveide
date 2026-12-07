using Avalonia.Controls;
using Avalonia.Threading;

namespace Klive.App;

/// <summary>
/// The <c>--smoke-test</c> switch (build plan, E3): the kit workflow starts the packed app with it
/// to check that the app starts on its platform. The app opens its main window, waits until a
/// frame has been drawn, then shows each step of a tour (every fake document and pane, UI shell
/// plan step 28), one a frame, and exits with code 0; if that does not happen in time, or a step
/// throws, it exits with 1.
/// </summary>
internal static class SmokeTest
{
    public const string Switch = "--smoke-test";

    /// <summary>How long the app may take to draw its first frame and the tour; slow CI runners included.</summary>
    public static readonly TimeSpan Timeout = TimeSpan.FromSeconds(60);

    public static bool IsRequested(IEnumerable<string>? args) =>
        args?.Contains(Switch, StringComparer.Ordinal) == true;

    /// <summary>
    /// Calls <paramref name="exit"/> once: with 0 after the window drew a frame and each of
    /// <paramref name="tour"/>'s steps drew one, or with 1.
    /// </summary>
    public static void Watch(Window window, Action<int> exit, TimeSpan timeout, IEnumerable<(string Name, Action Show)>? tour = null)
    {
        var finished = false;
        var timer = new DispatcherTimer { Interval = timeout };
        var shown = 0;
        var left = (tour ?? []).ToList();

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

        // After each frame drawn, the next step; once none is left, the test passed.
        void Next()
        {
            if (finished)
            {
                return;
            }

            if (shown == left.Count)
            {
                Finish(0, shown == 0
                    ? "Smoke test passed: the main window drew a frame."
                    : $"Smoke test passed: the main window drew a frame, and {shown} tour steps drew one each.");
                return;
            }

            var (name, show) = left[shown++];
            try
            {
                show();
            }
            catch (Exception e)
            {
                Finish(1, $"Smoke test failed: showing {name} threw: {e}");
                return;
            }

            AfterFrame(Next);
        }

        // The callback of one animation frame runs before that frame is drawn, so the second one
        // proves that the first frame was drawn. The next step runs after the callbacks, as a job of
        // its own: in the headless tests, a frame asked for from inside the second callback never came.
        void AfterFrame(Action then) =>
            window.RequestAnimationFrame(_ => window.RequestAnimationFrame(_ => Dispatcher.UIThread.Post(then)));

        timer.Tick += (_, _) => Finish(1, shown == 0
            ? $"Smoke test failed: no frame drawn in {timeout.TotalSeconds} s."
            : $"Smoke test failed: the tour did not finish in {timeout.TotalSeconds} s, at step {shown} of {left.Count}.");
        window.Opened += (_, _) => AfterFrame(Next);
        timer.Start();
    }
}
