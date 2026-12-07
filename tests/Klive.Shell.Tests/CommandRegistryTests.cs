using System.Windows.Input;
using Avalonia.Input;
using Klive.Shell.Commands;
using Xunit;

namespace Klive.Shell.Tests;

public class CommandRegistryTests
{
    private static readonly Dictionary<string, KeyGesture> _shortcuts = new()
    {
        ["test.save"] = new KeyGesture(Key.S, KeyModifiers.Control),
    };

    [Fact]
    public void A_registered_command_is_found_by_its_id()
    {
        var registry = new CommandRegistry(_shortcuts);
        var command = registry.Register(new Command("test.open", "Open", () => { }) { Icon = "folder-open" });

        Assert.Same(command, registry.Find("test.open"));
        Assert.Same(command, registry["test.open"]);
        Assert.Equal("Open", command.Name);
        Assert.Equal("folder-open", command.Icon);
        Assert.Null(registry.Find("test.close"));
        Assert.Throws<KeyNotFoundException>(() => registry["test.close"]);
    }

    [Fact]
    public void Commands_keep_the_order_they_were_registered_in()
    {
        var registry = new CommandRegistry(_shortcuts);
        registry.Register(new Command("b", "B", () => { }));
        registry.Register(new Command("a", "A", () => { }));

        Assert.Equal(["b", "a"], registry.All.Select(c => c.Id));
    }

    [Fact]
    public void A_duplicate_id_is_rejected()
    {
        var registry = new CommandRegistry(_shortcuts);
        registry.Register(new Command("test.open", "Open", () => { }));

        var error = Assert.Throws<ArgumentException>(() => registry.Register(new Command("test.open", "Open again", () => { })));

        Assert.Contains("test.open", error.Message, StringComparison.Ordinal);
        Assert.Equal("Open", registry["test.open"].Name);
        Assert.Single(registry.All);
    }

    [Fact]
    public void A_command_needs_an_id() =>
        Assert.Throws<ArgumentException>(() => new Command(" ", "Nothing", () => { }));

    [Fact]
    public void Running_a_command_runs_its_action()
    {
        var registry = new CommandRegistry(_shortcuts);
        var runs = 0;
        registry.Register(new Command("test.count", "Count", () => runs++));

        Assert.True(registry.Run("test.count"));
        ((ICommand)registry["test.count"]).Execute(null);

        Assert.Equal(2, runs);
    }

    [Fact]
    public void A_command_that_cannot_run_now_does_nothing()
    {
        var registry = new CommandRegistry(_shortcuts);
        var runs = 0;
        var command = registry.Register(new Command("test.count", "Count", () => runs++, () => false));

        Assert.False(command.CanRun);
        Assert.False(((ICommand)command).CanExecute(null));
        Assert.False(registry.Run("test.count"));
        ((ICommand)command).Execute(null);
        Assert.Equal(0, runs);
    }

    [Fact]
    public void A_change_of_can_run_reaches_whoever_shows_the_command()
    {
        var enabled = false;
        var command = new Command("test.toggle", "Toggle", () => { }, () => enabled);
        var notified = 0;
        command.CanExecuteChanged += (sender, _) =>
        {
            Assert.Same(command, sender);
            notified++;
        };

        enabled = true;
        command.NotifyCanRunChanged();

        Assert.Equal(1, notified);
        Assert.True(command.CanRun);
    }

    [Fact]
    public void A_command_gets_its_shortcut_from_the_table()
    {
        var registry = new CommandRegistry(_shortcuts);

        var save = registry.Register(new Command("test.save", "Save", () => { }));
        var open = registry.Register(new Command("test.open", "Open", () => { }));

        Assert.Equal(new KeyGesture(Key.S, KeyModifiers.Control), save.Shortcut);
        Assert.Null(open.Shortcut);
    }

    [Fact]
    public void Renaming_a_command_tells_whoever_shows_it_once()
    {
        var command = new Command("test.theme", "Switch to Light Theme", () => { });
        var renamed = 0;
        command.NameChanged += (_, _) => renamed++;

        command.Rename("Switch to Dark Theme");
        command.Rename("Switch to Dark Theme");

        Assert.Equal("Switch to Dark Theme", command.Name);
        Assert.Equal(1, renamed);
    }

    [Fact]
    public void A_command_that_shows_something_has_a_check_mark_that_follows_it()
    {
        var shown = false;
        var command = new Command("test.toggle", "Thing", () => shown = !shown) { IsCheckedWhen = () => shown };
        var notified = 0;
        command.CheckedChanged += (_, _) => notified++;

        Assert.True(command.IsToggle);
        Assert.False(command.IsChecked);
        command.Run();
        command.NotifyCheckedChanged();

        Assert.True(command.IsChecked);
        Assert.Equal(1, notified);
        Assert.False(new Command("test.plain", "Plain", () => { }).IsToggle);
    }
}
