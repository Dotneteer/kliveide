# Klive.Layout

The layout of the main window, with nothing about Klive in it (UI shell plan, TC1): the activity
bar, the two side bars, and the middle column with the main content area and the panel. It is a
model in plain C# and the Avalonia views over it. The model's tests are in
`tests/Klive.Layout.Tests`; the views are tested in the app's window, in `tests/Klive.App.Tests`.

## The model

`WindowLayout` covers the space between the toolbar and the status bar. It holds:

- the width of each side bar and the height of the panel, and whether each is shown;
- which side the primary side bar is on: the activity bar is always on the same side, the
  secondary side bar on the other (L3);
- whether the panel is below or above the main content area, and whether it is maximized (L9).

`Columns` and `Rows` give what is shown, in order, with their sizes; the views lay them out as
they are. `Changed` tells the views after every change.

The views report back:

- `Drag` when a splitter moves (L6). Below half of a part's minimum the part hides; up to the
  minimum it stops at the minimum, so dragging back out opens it at the minimum. A part never
  grows past `MaximumOf`, where the main content area keeps its minimum.
- `Resize` when the window's size changes (L7). The main content area gives up space first, then
  the side bars (in proportion to what each has above its minimum) and the panel, down to their
  minimum. A growing window gives the extra to the main content area.
- `SetVisible`, `Toggle`, `MaximizePanel` and `RestorePanel` for the View commands (L8, L9). A
  hidden part keeps its size and shows again at it, shrinking the others if it does not fit.

The minimums of rule L5 are in `LayoutMinimums`. The activity bar's width comes from the views,
because it follows the zoom; the minimums do not. The side bars start at a quarter of the width
and the panel at a third of the height, as in the current Klive IDE, in whole pixels. Shrinking
keeps whole pixels too, so the edges stay sharp.

## Activities and panes

A `Pane` is an item of a side bar: an id, a name, its content (any object; the views show it,
the model never looks inside), its commands (`PaneCommand`: a name, an icon and an `ICommand`,
P4) and whether it is expanded. A `PaneGroup` stacks panes from top to bottom, at most eight
(M6): `Arrange` says where each goes, collapsed ones showing only their header and expanded ones
sharing the rest in whole pixels; `MoveSplitterBelow` trades height between two expanded
neighbors, neither below `MinimumBodyHeight` (panes stop at their minimum instead of hiding, L6).

An `Activity` is a named group of panes with an icon and an optional badge. `ActivityBarModel`
holds the activities and the one the primary side bar shows; `Click` is what clicking an icon
does: it selects the activity and shows the side bar, or hides the side bar when that activity is
already shown (P2, L8).

A `PanelTab` holds one to three panes side by side (P3, M6). A tab with one pane is named after it,
and its pane's commands go to the tab row (`TabRowCommands`, K4); a tab with several panes has a
name of its own and pane headers. `Arrange` and `MoveSplitterAfter` work as in a `PaneGroup`,
across. `PanelModel` holds the tabs and the selected one.

A `Document` is an item of the main content area: an id, a name, an icon for its kind, its
content and commands, and whether it has unsaved changes or is in a temporary tab (C4, C5). A
`Region` holds documents as tabs and the active one; `DocumentArea` holds the regions and the
active one (C6). `DocumentArea.Open` puts a document into the active region, or brings one of the
same id to the front where it is (C10). A temporary opening takes the temporary tab's place, any
other goes to the end, as in the current Klive IDE; a change, a double click or a permanent
opening makes a temporary tab permanent. Closing the active document activates the one active
before it. A tab's close button calls `RequestCloseAsync`, which first asks the document's
`ConfirmClose`, if set, for example about unsaved changes. `DocumentsChanged` tells when any
region's documents changed, so the app can update commands such as Save.

The area's regions form a tree (`Root`): a `Region`, or a `RegionSplit` of nodes side by side
(a row) or above each other (a column), each with a weight. `Split` puts a document into a new
region on any side of its own (C8); the new region shares its neighbor's space and becomes active.
A document with `CreateView` (a code editor) stays, and the new region shows a second view of it
(C9); any other document moves, so it is never shown twice (C10). `CanSplit` allows a split only
while no straight line across the area would cross more than three regions (C1), and, for a
document that moves, while its region keeps another document. The count comes from the tree: a line crosses
every child of a split across it and one child of a split along it, so the rule holds wherever
the splitters stand. A region whose last document closes leaves the tree (C7): its siblings take
its space in proportion, a split left with one child gives way to it (joining a split of the same
direction around it), and the last region stays. `Arrange` gives each region and each edge
between regions in whole pixels; `MoveEdge` trades size across an edge, leaving each side at
least `MinimumRegionSize` per region across.

A region's `CloseOthersAsync`, `CloseToTheRightAsync` and `CloseAllAsync` close documents one by
one through `RequestCloseAsync`, so each may ask about unsaved changes; an answer that keeps one
open stops the rest. `DocumentArea.Move` takes a document into another region (`RegionNextTo`
finds the previous or next one), which becomes active; the document becomes permanent. A view
moved where another view of its file is shown closes, and that view comes to the front.

`CanDrop` and `Drop` move a dragged document (M4). `DropOnTabRow` onto its own tab row reorders
the tabs (`Region.Reorder`); onto another region's, or `DropOnRegion` onto its middle, moves it
there, as `Move` does. `DropOnEdge` makes a new region on that side of the region: of its own
region it is `Split`; of another, the C1 count leaves out the document's region when that region
would empty and go. Its own region's middle, and its own tab row when it is the only tab, do
nothing.

`DocumentWindows` holds the main window's area and the pop-out windows' areas (W1-W3), each a
`DocumentArea` with regions of its own. `PopOut` takes a document into a new area, raising
`PoppedOut` for the app to show its window; `CanPopOut` says no at `MaximumPopOuts` (16) and for a
document alone in its pop-out window. A document that cannot be closed, the emulator, pops out
alone instead (EM2, EM3): it becomes `Alone`, in a window with no regions (`PoppedOutAlone`), and
counts toward the limit (`PopOutCount`). `PutBack`, when that window closes, raises `AloneClosed`
for the window to let go of it, then puts it back at its place in the region it came from, or
into the active region if that one is gone; opening it meanwhile raises `AloneBroughtToFront`.
`MoveToMain` takes it back into the main window's active region. An area whose last
document leaves goes (`Closed`), and `CloseAsync` closes a pop-out window's documents, asking
about each, as closing its window does. `ActiveArea` is the window that was active last, whose
active document the commands act on. An area of several windows (`DocumentArea.Windows`) opens
a document already open in another window there, raising `BroughtToFront` (C10);
`AllRegions` lists every window's regions. `CanDrop` and `Drop` take a document dragged into
another window's tab row, region or region's edge (M4, W1), within rule C1; the emulator goes
into no pop-out window, and the target window comes to the front. `ByRecency` lists the areas
in the order their windows were last active.

The layout is saved when the IDE closes and comes back when it starts (S1), as the plain records
of `SavedLayout.cs`, which the settings write as JSON. `WindowLayout.Save` and `Restore` keep the
side bars' and the panel's sizes and visibility, the panel's position and maximized state and the
primary side bar's side; the next `Resize` fits them into the window (L7). `PaneArrangement.Save`
and `Restore` keep every pane's place, expanded state and share, the activities and panel tabs
with the ones moves made, and the selected ones; a pane named nowhere is hidden, a built-in
activity or tab left out comes back empty (M8), and an arrangement that names an unknown pane,
names one twice or overfills a place (M6) changes nothing. `DocumentArea.Save` and `Restore` keep
the regions and their weights, each region's documents in order with their temporary state,
the active tab and the active region; each document's own state goes through its `SaveState`
and `RestoreState`. A document that cannot come back is left out, and so is a region it leaves
empty; a tree that breaks rule C1 changes nothing. `DocumentWindows.Save` and `Restore` do this
for every window: the pop-out windows come back through `PoppedOut`, an id saved twice comes back
as a second view (`CreateView`, C9), and a document that cannot be closed goes into no pop-out
window. `SavedDocuments.EmulatorWindow` says the emulator was alone in its window; the app pops
it out again. `WindowFit.Fit` puts a saved window on the screens connected now (S3): one whose
monitor is gone, or that is partly off the screens, moves onto the screen it is most on, or the
nearest, and shrinks to fit a smaller screen.

A document with `CanClose` off, the emulator, stays open (EM1): `Close` and `RequestCloseAsync`
leave it, and Close Others, Close to the Right and Close All close the others around it. It
still splits and moves like any other document; a region it holds never empties, so it stays.
Its tab has no close button, and the tab menu's closing items are disabled where they would
close nothing.

`StatusBarModel` is the status bar (B2). Its left side holds the items about the whole IDE
(`Add`); its right side is the active document's `StatusItems`, so it follows the active
document, and then the IDE's items of the right end (`AddRight`). A bar can do without documents, as
the emulator window's does. A `StatusBarItem` has an id, a name for the menu, a text that can
change and an optional icon; two bars can show the same item. Items are
hidden by id (`SetHidden`, `Toggle`, `SetHiddenIds`), so a hidden item of a closed document
stays hidden in its next view; `HiddenChanged` tells the app to save them.

`PaneArrangement` keeps every pane in exactly one place, or hidden (P5, P6). Created once the
built-in panes are in place, it records that arrangement. `Hide` takes a pane out; an activity
or panel tab made from a pane and left empty leaves the bar or the panel, and the selection moves
to the first one left; a built-in one (`IsBuiltIn`) left empty stays, and a pane can be dropped
back into it (M8). `Show` puts a hidden pane back where it started, with its activity or tab if that had
gone. `Reset` (Reset Layout) restores every built-in pane, activity and tab, with the expanded
states they started with. `All` lists the built-in panes for the menus, and `PlaceOf` says where
one is now. `CanDrop` and `Drop` move a dragged pane (M4): `DropInGroup` into a side bar's panes
(its own reorders it), `DropOnActivityBar` to a new activity, `DropOnActivity` into one,
`DropOnPanelTabRow` to a new panel tab, `DropInPanelTab` into one (its own reorders it). A full
place refuses (M6), a pane alone in its activity or tab cannot make a new one, and a hidden pane
does not move. A new activity or tab takes the pane's name and `Icon` (M7; by default none, an
empty id); a panel tab keeps the name it was made with when panes join it.
An emptied made activity or tab goes, an emptied built-in one stays (M8), and the place a pane
lands in is shown. Reset Layout drops
the activities and tabs moves made. `ActivityBarModel.Reorder` moves an activity's icon (P2), and
`PanelModel.Reorder` a panel tab.

## The views

`LayoutHost` (in `Views/`) draws a model. Its five slots, `ActivityBar`, `PrimarySideBar`,
`SecondarySideBar`, `MainContent` and `PanelContent`, take any control; the host places each
where the model says and hides what the model hides. It gives the model its size on every layout
pass, so a resized window keeps rule L7.

The views know no icon set (icons plan, I8). They make every icon through `LayoutIcons`: the
icons of activities, documents and commands, and their own marks (a tab's close button and
unsaved mark, a pane's chevron, the open-documents button), each with the `icon` class. By
default an icon is its id as text; the app sets `LayoutIcons.Factory` and the marks' ids once at
start, before it makes a view (`AppIcons` in `Klive.App`).

A `LayoutSplitter` sits on the inner edge of each side bar and of the panel, over the parts on
both sides: it takes no space of its own. It draws a line (`LineBrush`) and, while the mouse is
over it or drags it, fills itself (`HighlightBrush`). Dragging it calls the model's `Drag`; a
splitter being dragged stays while its part is hidden, so dragging back out opens it again. The
app styles the brushes and gives the activity bar's width and the splitter's thickness from
tokens. Its constructor is public, so a view outside the layout, such as the emulator's split
between its screen and its keyboard, uses the same splitter.

The host shows that a snap is on purpose (L6a, `Views/LayoutHost.Snap.cs`); the model still snaps at
once, and only the drawing differs:

- Below the minimum the splitter's cursor points one way: towards closing while the part is
  shown, towards opening while it is hidden and dragged back out (Avalonia's `LeftSide`,
  `RightSide`, `TopSide` and `BottomSide` cursors; how each platform draws them is not checked
  yet on Windows and Linux).
- Between the minimum and half of it, where the part stays at the minimum, the part's content
  fades to `ClosingOpacity` as it nears the closing point.
- A part that snaps closed or open slides there over `SnapDuration` (the app gives it from a
  token; zero snaps at once). While it slides, its content keeps the minimum size against the
  middle column and is clipped to what shows, so it slides under the edge instead of squeezing.
  The tests drive the slide with `Clock` and `TickSlides`.
- The selected activity's marker on the activity bar fades with the primary side bar: through
  the dead zone as its content does, and in step with its slide, so it goes when the side bar
  has slid closed (`ActivityBarView.MarkerFade`, which the host sets).

`ActivityBarView` shows a button for each activity, with its badge; the shown activity's button
has the `selected` class, and every button the `right` class while the bar is on the right, so
the app can put the marker on the window's edge. `SideBarView` is a title row and a
`PaneGroupView`: the primary side bar follows the activity bar, the secondary one shows a fixed
group. `PaneGroupView` draws a group: a `PaneHeader` for each pane (a chevron, the name, and the
commands while the mouse is over it; clicking it collapses or expands the pane), the expanded
panes' content, and a `LayoutSplitter` between expanded neighbors. A header collapses or
expands its pane when let go, not when pressed, so a press can start a drag. An empty group
shows `EmptyHint` ("Drag a pane here."), and its side bar takes a dropped pane as a whole. The views add classes; the
app's styles give them their look.

`PanelView` is the panel: a tab row (the `tabRow` class) with a button for each tab, then at its
right end the selected tab's commands and the `TabRowEnd` control (the app's panel commands), and
below it a `PanelTabView` for each tab, only the selected one shown. Each tab keeps its view, so
its panes keep their state. The tabs scroll when they do not fit, as a region's do (below), and
the selected one is shown whole. `PanelTabView` lays a tab's panes side by side with splitters between
them; in a tab with several panes each has a header with its name and its commands, always
shown (P4). An empty tab shows `EmptyHint` ("Drag a pane here.") and takes a dropped pane as a
whole.

`DocumentAreaView` shows the area's regions, each in a `RegionView` where `Arrange` puts it, the
active one with the `active` class, and a `LayoutSplitter` over each edge between regions; a
press or the focus inside a region makes it active. The splitters are made when the tree changes,
never during a drag. A `RegionView` is a tab row
above the active document's content. Each tab (`documentTab`) has the document's icon, its name,
an unsaved marker and a close button, and the `selected` and `temporary` classes; the tabs scroll
when they do not fit, with the mouse wheel (either direction, `WheelStep` pixels a step) or
`TabScrollBar`, a thin bar over the tabs' bottom that is there only while they do not fit and that
the app's style shows while the mouse is over the row; the active one is scrolled just enough to
show it whole. Both tab rows scroll through `TabStrip`, which holds the scroller, the bar, the
wheel, the reveal and the auto-scroll step of a drag. The row's right end holds the active
document's commands and a button whose menu lists every document of the region. A tab's context
menu (C8) offers Close, Close Others, Close to the Right and Close All; Split Left, Right, Up and
Down, disabled where `CanSplit` says no; Move Tab Left and Move Tab Right; Move to Previous
Region and Move to Next Region; and, for an area of several windows, Pop Out, with Move to Main
Window in a pop-out window.

A tab can be dragged (M4, M5). Past `DragThreshold` pixels the drag starts; `DropAt` finds the
target under the mouse: a tab row (before the tab whose middle is right of the mouse), a
region's edge (within `EdgeShare` of its width or height) or its middle. `DropHighlight` shows
where the tab would land, a bar on a tab row (the `insert` class) or a region or half of one, and
only where `CanDrop` accepts; letting go calls `Drop`. A short move is still a click. Held near either end of
a tab row whose tabs do not fit, a dragged tab scrolls the row by `TabStrip.AutoScrollStep` every
`TabStrip.AutoScrollInterval`; the insert bar stays where the tabs show.

Panes and activity icons are dragged in the `LayoutHost` (M4, M5, P2), given its `Arrangement`.
A side bar's pane header, a panel pane's header, a panel tab's button and an activity's icon
start a drag past `DocumentAreaView.DragThreshold`. A panel tab dragged along the panel's tab row
reorders the tabs (`PanelModel.Reorder`); dragged elsewhere, a single-pane tab stands for its
pane, and a tab of several panes goes nowhere. `PaneDropAt`
asks the view under the mouse: `ActivityBarView` (an icon, or the empty space below the icons),
`SideBarView` (before the pane whose middle is below the mouse) or `PanelView` (its tab row, or
the shown tab's panes). `DropHighlight` shows the place where `CanDrop` accepts, a bar (the
`insert` class) or an icon or the empty space; the main content area takes no pane (M3). An
activity's icon dragged along the bar shows a bar where it would go and reorders on letting go.
A pane or panel tab held near either end of the panel's tab row scrolls it, as a document tab
does a region's.

`StatusBarView` shows a status bar: its left and right sides (`statusSide`), each item a
`statusItem` text that follows the item's text, hidden items left out. An item with an icon shows
it before the text, and its name as the tooltip. An item with no text takes
no space, so an item can come and go, as the app's layout hint does. Its context menu lists
the items on the bar, left then right, checked while shown; choosing one hides or shows it.

Given a `PaneArrangement` (their `Arrangement` property), the views offer `PaneMenus`' context
menus. A pane's header, and a single-pane tab's button, offer "Hide" for that pane; the activity
bar, a side bar's title row and the panel's tab row list every pane, grouped by where it starts
and checked while shown, and choosing one hides or shows it. The items are built each time a
menu opens. When an activity or tab goes, its view goes too: the panel's tab view lets go of its
panes' content, so a view made when the tab comes back can show it.

## Rules

- No Avalonia in the model: it is plain C# and tested without a UI. Only `Views/` uses Avalonia.
- Nothing about Klive: no tokens, no commands. The app passes in what the views need.
- The model never leaves a rule broken: every change ends by fitting the parts into the space.
- Splitters take no space of their own in the model; the views draw them over the edges.
