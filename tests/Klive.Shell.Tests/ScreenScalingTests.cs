using Klive.Shell.Machines;
using Xunit;

namespace Klive.Shell.Tests;

/// <summary>View › Emulator Screen: the picture fits its space, snapped down to a step, never under 0.5x.</summary>
public class ScreenScalingTests
{
    [Theory]
    // 352 × 288 in a space of 1.7 times that: the fit, then each step's.
    [InlineData(ScreenScaling.Fit, 1.7)]
    [InlineData(ScreenScaling.HalfSteps, 1.5)]
    [InlineData(ScreenScaling.WholeSteps, 1.0)]
    public void The_scale_is_the_fit_snapped_down_to_the_step(ScreenScaling scaling, double scale) =>
        Assert.Equal(scale, ScreenScalingRule.Scale(scaling, 352, 288, 352 * 1.7, 288 * 3), 9);

    [Theory]
    [InlineData(ScreenScaling.Fit, 0.3, 0.5)]
    [InlineData(ScreenScaling.Fit, 0.6, 0.6)]
    [InlineData(ScreenScaling.HalfSteps, 0.9, 0.5)]
    [InlineData(ScreenScaling.HalfSteps, 2.0, 2.0)]
    [InlineData(ScreenScaling.WholeSteps, 0.9, 0.5)]
    [InlineData(ScreenScaling.WholeSteps, 2.99, 2.0)]
    public void The_scale_is_never_under_one_half(ScreenScaling scaling, double fit, double scale) =>
        Assert.Equal(scale, ScreenScalingRule.Scale(scaling, 352, 288, 352 * 3, 288 * fit), 9);

    [Fact]
    public void The_names_say_the_steps_as_the_current_Klive_IDE_does()
    {
        Assert.Equal("Fit to Space", ScreenScalingRule.Name(ScreenScaling.Fit));
        Assert.Equal("Half Steps (0.5x, 1x, 1.5x)", ScreenScalingRule.Name(ScreenScaling.HalfSteps));
        Assert.Equal("Whole Steps (1x, 2x, 3x)", ScreenScalingRule.Name(ScreenScaling.WholeSteps));
    }
}
