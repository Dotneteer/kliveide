using Avalonia.Input;

namespace Klive.Shell.Commands;

/// <summary>
/// Every command of the IDE, by id (UI shell plan, K1). Menus, toolbars and tab rows show commands
/// from here, and the main window binds their shortcuts. Not thread-safe: the UI thread owns it.
/// </summary>
/// <param name="shortcuts">The shortcuts by command id, normally <see cref="Shortcuts.ForThisPlatform"/>.</param>
public sealed class CommandRegistry(IReadOnlyDictionary<string, KeyGesture> shortcuts)
{
    private readonly Dictionary<string, Command> _commands = [];
    private readonly List<Command> _inOrder = [];

    /// <summary>The commands in the order they were registered.</summary>
    public IReadOnlyList<Command> All => _inOrder;

    /// <summary>Adds a command and gives it its shortcut from the table.</summary>
    /// <exception cref="ArgumentException">A command with the same id is already registered.</exception>
    public Command Register(Command command)
    {
        if (!_commands.TryAdd(command.Id, command))
        {
            throw new ArgumentException($"A command with the id '{command.Id}' is already registered.", nameof(command));
        }

        command.Shortcut = shortcuts.GetValueOrDefault(command.Id);
        _inOrder.Add(command);
        return command;
    }

    /// <summary>The command with <paramref name="id"/>, or <see langword="null"/>.</summary>
    public Command? Find(string id) => _commands.GetValueOrDefault(id);

    /// <summary>The command with <paramref name="id"/>.</summary>
    /// <exception cref="KeyNotFoundException">No command has that id.</exception>
    public Command this[string id] =>
        Find(id) ?? throw new KeyNotFoundException($"No command has the id '{id}'.");

    /// <summary>Runs the command with <paramref name="id"/> if it can run now.</summary>
    /// <returns>Whether it ran.</returns>
    public bool Run(string id) => this[id].Run();

    /// <summary>
    /// Binds the shortcut of every command that has one on <paramref name="target"/>, usually the
    /// main window, so the shortcuts work whether or not a menu shows the command.
    /// </summary>
    public void BindShortcuts(InputElement target)
    {
        foreach (var command in _inOrder.Where(c => c.Shortcut is not null))
        {
            target.KeyBindings.Add(new KeyBinding { Gesture = command.Shortcut!, Command = command });
        }
    }
}
