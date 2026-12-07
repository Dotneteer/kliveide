using Avalonia;
using Avalonia.Controls;
using Avalonia.Headless.XUnit;
using Avalonia.Layout;
using Xunit;

namespace Klive.Theming.Tests;

public class ZoomTests
{
    [Fact]
    public void At_150_percent_every_size_and_font_token_is_one_and_a_half_times_its_base()
    {
        var scaled = Dimensions.Scaled(1.5);

        Assert.Equal(Dimensions.All.Keys.Order(), scaled.Keys.Order());
        foreach (var (key, value) in Dimensions.All)
        {
            switch (value)
            {
                case double size:
                    Assert.Equal(size * 1.5, (double)scaled[key], precision: 9);
                    break;
                case Thickness inset:
                    Assert.Equal(new Thickness(inset.Left * 1.5, inset.Top * 1.5, inset.Right * 1.5, inset.Bottom * 1.5), scaled[key]);
                    break;
                case CornerRadius radius:
                    Assert.Equal(new CornerRadius(radius.TopLeft * 1.5), scaled[key]);
                    break;
                default:
                    // Durations do not zoom.
                    Assert.Equal(value, scaled[key]);
                    break;
            }
        }
    }

    [Fact]
    public void Scaling_leaves_the_base_values_alone()
    {
        _ = Dimensions.Scaled(3);

        Assert.Equal(45d, Dimensions.All[TokenKeys.StripToolbar]);
    }

    [AvaloniaFact]
    public void Zooming_replaces_the_tokens_and_whatever_refers_to_them_follows()
    {
        var resources = new ResourceDictionary();
        KliveTheme.Install(resources, AccentId.SinclairBlue);
        var window = new Window();
        window.Resources.MergedDictionaries.Add(resources);
        var strip = new Border();
        strip[!Layoutable.HeightProperty] = strip.GetResourceObservable(TokenKeys.StripToolbar).ToBinding();
        window.Content = strip;
        window.Show();
        Assert.Equal(1, KliveTheme.CurrentZoom(resources));
        Assert.Equal(45, strip.Height);

        KliveTheme.SetZoom(resources, 1.5);

        Assert.Equal(1.5, KliveTheme.CurrentZoom(resources));
        Assert.Equal(67.5, strip.Height);
        Assert.Throws<ArgumentOutOfRangeException>(() => KliveTheme.SetZoom(resources, 0));
    }
}
