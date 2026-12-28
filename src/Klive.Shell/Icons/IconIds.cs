using Klive.Theming.Icons;

namespace Klive.Shell.Icons;

/// <summary>
/// What each icon means (icons plan, I5): the icon id for every use, so one meaning has one icon
/// everywhere. Commands, panes, activities and documents take their icon from here, never as a
/// literal id. Each value is the file name of an icon of the set (<see cref="KliveIcons"/>); the
/// icons plan's table gives the reasons.
/// </summary>
public static class IconIds
{
    // --- Activities

    /// <summary>The Explorer activity.</summary>
    public const string Explorer = "files";

    /// <summary>The Debug activity.</summary>
    public const string Debug = "bug";

    /// <summary>The Machine Info activity.</summary>
    public const string MachineInfo = "cpu";

    /// <summary>The Scripting activity.</summary>
    public const string Scripting = "scroll-text";

    /// <summary>The Testing activity.</summary>
    public const string Testing = "flask-conical";

    // --- The machine's controls

    /// <summary>Start the machine; run tests.</summary>
    public const string Run = "play";

    /// <summary>Start the machine with debugging.</summary>
    public const string RunDebug = "bug-play";

    /// <summary>Pause the machine.</summary>
    public const string Pause = "pause";

    /// <summary>Stop the machine.</summary>
    public const string Stop = "square";

    /// <summary>Restart the machine.</summary>
    public const string Restart = "rotate-ccw";

    /// <summary>Step into.</summary>
    public const string StepInto = "arrow-down-to-dot";

    /// <summary>Step over.</summary>
    public const string StepOver = "redo-dot";

    /// <summary>Step out.</summary>
    public const string StepOut = "arrow-up-from-dot";

    // --- Commands of panes and documents

    /// <summary>Read the data again.</summary>
    public const string Refresh = "refresh-cw";

    /// <summary>Add an item: a file, a watch, a breakpoint.</summary>
    public const string Add = "plus";

    /// <summary>Remove every item, or clear a list.</summary>
    public const string ClearAll = "list-x";

    /// <summary>Close a tab or a window.</summary>
    public const string Close = "x";

    /// <summary>Close every document.</summary>
    public const string CloseAll = "x";

    /// <summary>A document has unsaved changes.</summary>
    public const string Unsaved = "dot";

    /// <summary>Collapse every node of a tree.</summary>
    public const string CollapseAll = "chevrons-down-up";

    /// <summary>Keep a log scrolled to its end.</summary>
    public const string ScrollLock = "arrow-down-to-line";

    /// <summary>Save a document.</summary>
    public const string Save = "save";

    /// <summary>Edit something.</summary>
    public const string Edit = "pencil";

    /// <summary>Go to an address or a place.</summary>
    public const string GoTo = "arrow-right";

    /// <summary>Show or hide a keyboard.</summary>
    public const string Keyboard = "keyboard";

    /// <summary>Fast loading from the tape: the current Klive IDE's rocket.</summary>
    public const string FastLoad = "rocket";

    /// <summary>Rewind the tape.</summary>
    public const string RewindTape = "rewind";

    /// <summary>Maximize the panel.</summary>
    public const string Maximize = "chevron-up";

    /// <summary>Restore the maximized panel.</summary>
    public const string Restore = "chevron-down";

    /// <summary>Move the panel above the main content area.</summary>
    public const string PanelTop = "panel-top";

    /// <summary>Move the panel below the main content area.</summary>
    public const string PanelBottom = "panel-bottom";

    // --- The layout's own marks

    /// <summary>An expanded pane's chevron.</summary>
    public const string PaneExpanded = "chevron-down";

    /// <summary>A collapsed pane's chevron.</summary>
    public const string PaneCollapsed = "chevron-right";

    /// <summary>The tab row's button that lists the open documents.</summary>
    public const string DocumentList = "chevron-down";

    // --- Documents

    /// <summary>The Welcome page.</summary>
    public const string Welcome = "house";

    /// <summary>The memory viewer.</summary>
    public const string Memory = "memory-stick";

    /// <summary>The emulator: the machine's screen.</summary>
    public const string Emulator = "monitor";

    /// <summary>The disassembly viewer.</summary>
    public const string Disassembly = "binary";

    /// <summary>A code file.</summary>
    public const string CodeFile = "file-code";

    // --- The status bar

    /// <summary>The machine's time for a frame: the current Klive IDE's running machine.</summary>
    public const string FrameTime = "monitor-play";

    /// <summary>The machine's frame count: the current Klive IDE's window.</summary>
    public const string FrameCount = "app-window";

    // --- Fallback

    /// <summary>What has no icon of its own; also what an unknown id draws.</summary>
    public const string Fallback = KliveIcons.Fallback;
}
