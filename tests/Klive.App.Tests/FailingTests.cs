using Xunit;

namespace Klive.App.Tests;

public class FailingTests
{
    [Fact]
    public void This_test_fails_on_purpose() => Assert.Equal(1, 2);
}
