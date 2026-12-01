// Whether the UI offers the settings JSON as an entry point (`workbench.settings.showSettingsJsonEntry`,
// default false, as upstream): the Appearance "Options, style and colors" row and its search
// entry, and the ⌘K rows "Preferences: Open Settings (JSON)" and "Preferences: Select Style
// Variant…". Off, the settings JSON and the settings it holds still work: its commands run from
// a keybinding, an extension or `omnigent.commands.executeCommand`.

import { type ConfigurationService, configurationService } from "./configurationService";
import { useConfigurationValue } from "./useConfiguration";

export const SHOW_SETTINGS_JSON_ENTRY_SETTING = "workbench.settings.showSettingsJsonEntry";

/** The context key the ⌘K rows' `when` reads (`config.<setting>`). */
export const SHOW_SETTINGS_JSON_ENTRY_WHEN = `config.${SHOW_SETTINGS_JSON_ENTRY_SETTING}`;

export function showsSettingsJsonEntry(
  configuration: ConfigurationService = configurationService,
): boolean {
  return configuration.getValue(SHOW_SETTINGS_JSON_ENTRY_SETTING) === true;
}

/** React's read of {@link showsSettingsJsonEntry}. */
export function useShowsSettingsJsonEntry(): boolean {
  return useConfigurationValue(SHOW_SETTINGS_JSON_ENTRY_SETTING) === true;
}
