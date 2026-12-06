using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Media;
using Avalonia.Styling;
using Xunit;

namespace Klive.Theming.Tests;

/// <summary>Avalonia objects belong to its UI thread, so these run in the headless session too.</summary>
public class KliveThemeTests
{
    private static object? Resolve(IResourceDictionary resources, string key, ThemeVariant variant) =>
        resources.TryGetResource(key, variant, out var value) ? value : null;

    private static Color BrushColor(IResourceDictionary resources, string key, ThemeVariant variant) =>
        Assert.IsAssignableFrom<ISolidColorBrush>(Resolve(resources, key, variant)).Color;

    [AvaloniaFact]
    public void Every_token_resolves_in_both_theme_variants()
    {
        var resources = new ResourceDictionary();
        KliveTheme.Install(resources, AccentId.SinclairBlue);

        foreach (var key in TokenTests.AllKeys())
        {
            Assert.NotNull(Resolve(resources, key, ThemeVariant.Dark));
            Assert.NotNull(Resolve(resources, key, ThemeVariant.Light));
        }
    }

    [AvaloniaFact]
    public void The_theme_variant_picks_the_value()
    {
        var resources = new ResourceDictionary();
        KliveTheme.Install(resources, AccentId.SinclairBlue);

        Assert.Equal(Color.Parse("#141517"), BrushColor(resources, TokenKeys.SurfaceCanvas, ThemeVariant.Dark));
        Assert.Equal(Color.Parse("#ffffff"), BrushColor(resources, TokenKeys.SurfaceCanvas, ThemeVariant.Light));
    }

    [AvaloniaFact]
    public void Device_surfaces_are_the_same_in_both_themes()
    {
        var resources = new ResourceDictionary();
        KliveTheme.Install(resources, AccentId.SinclairBlue);

        foreach (var key in SemanticTokens.Device.Keys)
        {
            Assert.Equal(BrushColor(resources, key, ThemeVariant.Dark), BrushColor(resources, key, ThemeVariant.Light));
        }
    }

    [AvaloniaFact]
    public void Dimensions_have_their_types()
    {
        var resources = new ResourceDictionary();
        KliveTheme.Install(resources, AccentId.SinclairBlue);

        Assert.Equal(36d, Resolve(resources, TokenKeys.StripToolbar, ThemeVariant.Dark));
        Assert.Equal(new CornerRadius(4), Resolve(resources, TokenKeys.RadiusSm, ThemeVariant.Light));
        Assert.Equal(TimeSpan.FromMilliseconds(80), Resolve(resources, TokenKeys.DurationFast, ThemeVariant.Dark));
    }

    [AvaloniaFact]
    public void Setting_the_accent_swaps_its_tokens_only()
    {
        var resources = new ResourceDictionary();
        KliveTheme.Install(resources, AccentId.SinclairBlue);
        var count = resources.MergedDictionaries.Count;

        KliveTheme.SetAccent(resources, AccentId.Ember);

        Assert.Equal(count, resources.MergedDictionaries.Count);
        Assert.Equal(AccentId.Ember, KliveTheme.CurrentAccent(resources));
        Assert.Equal(Color.Parse("#FFC933"), BrushColor(resources, TokenKeys.AccentSolid, ThemeVariant.Dark));
        Assert.Equal(Color.Parse("#8A6A00"), BrushColor(resources, TokenKeys.AccentSolid, ThemeVariant.Light));
        Assert.Equal(Color.Parse("#141517"), BrushColor(resources, TokenKeys.SurfaceCanvas, ThemeVariant.Dark));
    }

    [AvaloniaFact]
    public void Setting_the_accent_before_installing_fails() =>
        Assert.Throws<InvalidOperationException>(() => KliveTheme.SetAccent(new ResourceDictionary(), AccentId.Ember));
}
