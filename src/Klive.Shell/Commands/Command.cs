using System.Windows.Input;
using Avalonia.Input;

namespace Klive.Shell.Commands;

/// <summary>
/// Something the user can do, shown by menus, toolbars and tab rows (UI shell plan, K1). It is an
/// <see cref="ICommand"/>, so a menu item, a button or a key binding can run it directly.
/// </summary>
/// <param name="id">The id: dotted and lower camelCase, such as <c>view.toggleFullScreen</c>.</param>
/// <param name="name">The name in menus and tooltips.</param>
/// <param name="run">What the command does.</param>
/// <param name="canRun">Whether it can run now; always, when <see langword="null"/>. Call
/// <see cref="NotifyCanRunChanged"/> when its answer may have changed.</param>
public sealed class Command(string id, string name, Action run, Func<bool>? canRun = null) : ICommand
{
    /// <summary>The command's unique id. Settings and the shortcut table refer to it.</summary>
    public string Id { get; } = !string.IsNullOrWhiteSpace(id) ? id : throw new ArgumentException("A command needs an id.", nameof(id));

    /// <summary>
    /// The name in menus, and the tooltip of its icon. A command whose name says what it will do
    /// next, such as Switch to Light Theme, changes it with <see cref="Rename"/>.
    /// </summary>
    public string Name { get; private set; } = name;

    /// <summary>Raised when <see cref="Name"/> changes, so menus can show the new one.</summary>
    public event EventHandler? NameChanged;

    /// <summary>The name of its icon, or <see langword="null"/> for a command shown only as text.</summary>
    public string? Icon { get; init; }

    /// <summary>The keyboard shortcut, from the shortcut table when the command is registered.</summary>
    public KeyGesture? Shortcut { get; internal set; }

    /// <summary>Whether the command can run now.</summary>
    public bool CanRun => canRun?.Invoke() ?? true;

    /// <summary>Raised when <see cref="CanRun"/> may have changed.</summary>
    public event EventHandler? CanExecuteChanged;

    /// <summary>Runs the command if it can run now.</summary>
    /// <returns>Whether it ran.</returns>
    public bool Run()
    {
        if (!CanRun)
        {
            return false;
        }

        run();
        return true;
    }

    /// <summary>Gives the command a new name, and tells whoever shows it.</summary>
    public void Rename(string newName)
    {
        if (newName != Name)
        {
            Name = newName;
            NameChanged?.Invoke(this, EventArgs.Empty);
        }
    }

    /// <summary>Tells the menus and buttons showing the command to ask <see cref="CanRun"/> again.</summary>
    public void NotifyCanRunChanged() => CanExecuteChanged?.Invoke(this, EventArgs.Empty);

    bool ICommand.CanExecute(object? parameter) => CanRun;

    void ICommand.Execute(object? parameter) => Run();
}
