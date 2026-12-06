# Klive.Shell

The IDE's shell: what the user works with around the documents. Today that is the user settings;
the UI shell plan adds commands, menus, documents, panes and their fakes here. Its tests are in
`tests/Klive.Shell.Tests`.

## The settings

`UserSettings` holds the user's settings, the same for every project: the theme, the accent, the
zoom and where macOS shows the menus. Every property has its default in the record. The Settings
dialog is a plan of its own; the layout joins the settings in a later step.

`SettingsStore` reads and writes them as JSON, in `~/Klive/klive-preview.settings`:

```json
{
  "theme": "light",
  "accent": "sinclair-blue",
  "zoomPercent": 100,
  "macMenuBar": "native"
}
```

- The file sits beside the current Klive IDE's `klive.settings` but is a file of its own: the
  formats differ, and both IDEs are installed side by side for now.
- The environment variable `KLIVE_SETTINGS_FILE` names another file, by an absolute path, for
  isolated test runs.
- A value that is missing or broken (an unknown accent, a zoom that is not a step) falls back to
  its default; `SettingsLoad.Problems` says which. The other values stay.
- A file that cannot be read as JSON loads the defaults (`SettingsFileState.Damaged`). The next
  save first keeps it as `klive-preview.settings.damaged` (then `.damaged-2` and on), so a typo
  never costs the user their settings.
- Values this version does not know, written by a newer one, are kept when it saves.

## Rules

- The JSON is source-generated (`SettingsJsonContext`): the app publishes with Native AOT, and
  `IsAotCompatible` makes the analyzers report code that needs reflection.
- A new setting gets a default in `UserSettings`, a name in `SettingsStore`, a check of its values,
  and a round-trip test.
- Loading never throws for the file's content. Saving writes a new file and then swaps it in, so a
  crash leaves the old one whole.
