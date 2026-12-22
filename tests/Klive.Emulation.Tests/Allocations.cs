using Xunit;

namespace Klive.Emulation.Tests;

/* Shared with Klive.Shell.Tests, which links this file */
internal static class Allocations
{
    private const int Rounds = 10;

    /*
     * Fails when every round of the work allocates on this thread. One round is not enough to tell: when
     * a background collection runs, for the tests beside this one, the runtime's count for a thread
     * that allocates nothing can still grow by what is left of its 8 KB allocation context.
     */
    public static void AssertNone(Action work, Action? betweenRounds = null)
    {
        var seen = new long[Rounds];
        for (var round = 0; round < Rounds; round++)
        {
            var before = GC.GetAllocatedBytesForCurrentThread();
            work();
            seen[round] = GC.GetAllocatedBytesForCurrentThread() - before;
            if (seen[round] == 0)
            {
                return;
            }
            betweenRounds?.Invoke();
        }
        Assert.Fail($"Every round allocated, in bytes: {string.Join(", ", seen)}");
    }
}
