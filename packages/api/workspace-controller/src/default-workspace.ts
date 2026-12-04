/**
 * Fixed first-use Workspace naming, shared by the Host that creates the
 * directory and by browser consumers that label the resulting row. A pure fold
 * with no imports, so client bundles inline it instead of requesting a
 * module-table row this package does not publish.
 * @module @deepseek-ai/dsh-api-workspace-controller/default-workspace
 */

/**
 * Stored marker for the automatic first-use Workspace. The Workspace may point
 * at the product's home or Documents location; this marker lets browser
 * consumers render its title through the active locale.
 */
export const DEFAULT_WORKSPACE_DIRECTORY = 'default-workspace'

/**
 * The text one Workspace is labeled with. A Workspace still carrying the
 * automatic first-use marker reads as the caller's localized home-folder name;
 * every other title reads verbatim in every language. A title the user typed as
 * exactly {@link DEFAULT_WORKSPACE_DIRECTORY} is labeled as the home folder too;
 * nothing else depends on the distinction.
 * @param title - stored Workspace title.
 * @param localizedDefault - the default Workspace name in the active language.
 * @returns the title to display.
 */
export function workspaceDisplayTitle(title: string, localizedDefault: string): string {
  return title === DEFAULT_WORKSPACE_DIRECTORY ? localizedDefault : title
}
