/*
 * What the Settings dialog shows, derived from its state (`dev/plans/MENU_REDESIGN_PLAN.md` §4).
 */
import {
  SETTINGS_PAGES,
  SETTINGS_ROWS,
  type SettingsPageId,
  type SettingsRow,
  isSettingsRowApplicable,
  isSettingsRowLocked,
  readSettingsRowValue,
  settingsPageTitle,
  settingsRowDescription,
  settingsRowGroup,
  settingsRowMatches,
  settingsRowOptions,
  settingsRowTitle
} from "@common/settings/settings-pages";
import { MI_VIC20 } from "@common/machines/constants";
import { machineRegistry } from "@common/machines/machine-registry";
import type { SettingsState } from "./SettingsModel";
import { t } from "@common/i18n/i18n";

export type SettingsOptionVm = { value: string; label: string };

export type SettingsButtonVm = { label: string; enabled: boolean; index: number };

export type SettingsRowVm = {
  id: string;
  title: string;
  description?: string;
  /** "Was: <menu path>", shown while searching */
  replaces?: string;
  editor: SettingsRow["editor"];
  /** A switch's state */
  checked: boolean;
  /** A select's or accent's value, as the option key; a text row's text */
  value: string;
  options: SettingsOptionVm[];
  /** A file row's shown value */
  displayValue?: string;
  /** What is wrong with a text row's text */
  error?: string;
  /** The hint of a text row's empty field */
  placeholder?: string;
  buttons: SettingsButtonVm[];
  enabled: boolean;
};

export type SettingsGroupVm = { title: string; rows: SettingsRowVm[] };

export type SettingsSectionVm = { pageId: SettingsPageId; title: string; groups: SettingsGroupVm[] };

export type SettingsNavVm = { id: SettingsPageId; title: string; selected: boolean; matches?: number };

export type SettingsVm = {
  nav: SettingsNavVm[];
  query: string;
  searching: boolean;
  sections: SettingsSectionVm[];
  /** Shown when nothing is listed */
  emptyMessage?: string;
  /** A note above the Machine page */
  machineNote?: string;
  error?: string;
  /** The page has rows a reset can change */
  resetEnabled: boolean;
};

/** The key a select uses for an option value */
export const optionKey = (value: unknown): string => String(value);

/** The file name of a path, for a file row */
export function formatFileValue(path: unknown, emptyText: string): string {
  const text = typeof path === "string" ? path.trim() : "";
  if (!text) return emptyText;
  const parts = text.split(/[\\/]/);
  return parts[parts.length - 1] || text;
}

function emptyFileText(row: SettingsRow, machineId: string | undefined): string {
  switch (row.id) {
    case "sp48Rom":
      return t("settings.file.builtInRom");
    case "keyMapping":
      return t("settings.file.none");
    case "borielBasic":
      return t("settings.file.notSetUp");
    case "ca65LinkerConfig":
      return machineId === MI_VIC20
        ? t("settings.integrations.ca65LinkerConfig.vic20Default")
        : t("settings.integrations.ca65LinkerConfig.default");
    default:
      return t("settings.file.notSet");
  }
}

const draftOf = (row: SettingsRow, state: SettingsState): string | undefined =>
  state.draft?.rowId === row.id ? state.draft.text : undefined;

export function rowViewModel(row: SettingsRow, state: SettingsState): SettingsRowVm {
  const appState = state.env.appState;
  const value = readSettingsRowValue(row, appState);
  const locked = isSettingsRowLocked(row, appState);
  const busy = state.busyRowId === row.id;
  const hasValue = typeof value === "string" ? !!value.trim() : value !== undefined && value !== null;
  const text = row.editor === "text" ? (draftOf(row, state) ?? String(value ?? "")) : undefined;
  const problem = text === undefined ? undefined : row.validate?.(text);
  return {
    id: row.id,
    title: settingsRowTitle(row),
    description: row.describeValue?.(value, appState) ?? settingsRowDescription(row, state.env.platform),
    replaces: state.query && row.replaces ? t("settings.was", { path: row.replaces }) : undefined,
    editor: row.editor,
    checked: !!value,
    value: text ?? optionKey(value),
    error: problem && t(problem),
    placeholder: row.placeholderKey && t(row.placeholderKey),
    options: settingsRowOptions(row, state.env.platform).map((o) => ({
      value: optionKey(o.value),
      label: o.label
    })),
    displayValue:
      row.editor !== "file"
        ? undefined
        : row.formatValue
          ? row.formatValue(value, appState)
          : formatFileValue(value, emptyFileText(row, appState?.emulatorState?.machineId)),
    buttons: (row.buttons ?? []).map((b, index) => ({
      label: t(b.labelKey),
      index,
      enabled: !locked && !busy && (!b.needsValue || hasValue)
    })),
    // --- A text field stays enabled while it is written: a disabled one loses the focus
    enabled: !locked && (!busy || row.editor === "text")
  };
}

function groupsOf(rows: SettingsRowVm[], source: SettingsRow[]): SettingsGroupVm[] {
  const groups: SettingsGroupVm[] = [];
  rows.forEach((vm, i) => {
    const title = settingsRowGroup(source[i]);
    const last = groups[groups.length - 1];
    if (last?.title === title) last.rows.push(vm);
    else groups.push({ title, rows: [vm] });
  });
  return groups;
}

/** The rows of a page that apply now, in order */
export function applicableRows(page: SettingsPageId, state: SettingsState): SettingsRow[] {
  return SETTINGS_ROWS.filter((r) => r.page === page && isSettingsRowApplicable(r, state.env.appState));
}

export function selectViewModel(state: SettingsState): SettingsVm {
  const searching = !!state.query.trim();
  const sections: SettingsSectionVm[] = [];
  const nav: SettingsNavVm[] = [];
  for (const page of SETTINGS_PAGES) {
    const rows = applicableRows(page.id, state).filter((r) => !searching || settingsRowMatches(r, state.query));
    nav.push({
      id: page.id,
      title: settingsPageTitle(page.id),
      selected: !searching && page.id === state.page,
      matches: searching ? rows.length : undefined
    });
    if (searching ? rows.length > 0 : page.id === state.page) {
      sections.push({
        pageId: page.id,
        title: settingsPageTitle(page.id),
        groups: groupsOf(
          rows.map((r) => rowViewModel(r, state)),
          rows
        )
      });
    }
  }

  const machineId = state.env.appState?.emulatorState?.machineId;
  const machineName = machineRegistry.find((m) => m.machineId === machineId)?.displayName;
  const pageRows = applicableRows(state.page, state);
  const emptyMessage = searching
    ? sections.length
      ? undefined
      : t("settings.noMatch", { query: state.query.trim() })
    : pageRows.length
      ? undefined
      : state.page === "machine"
        ? machineName
          ? t("settings.machine.noOptions", { machine: machineName })
          : t("settings.machine.noOptionsUnknown")
        : t("settings.empty");

  return {
    nav,
    query: state.query,
    searching,
    sections,
    emptyMessage,
    machineNote:
      !searching && state.page === "machine" && machineName
        ? t("settings.machine.note", { machine: machineName })
        : undefined,
    error: state.error,
    resetEnabled:
      !searching &&
      pageRows.some((r) => r.source && r.editor !== "file" && !isSettingsRowLocked(r, state.env.appState))
  };
}
