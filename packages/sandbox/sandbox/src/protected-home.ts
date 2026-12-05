/**
 * Personal-folder directories the sandbox denies by default. Single source of
 * truth shared by the sandbox policy and Workspace default-folder admission,
 * so both refuse the same secrets without copying the list.
 * @module @deepseek-ai/dsh-sandbox/src/protected-home
 */

/**
 * Home-relative directories no confined operation and no default Workspace
 * may use. Entries stay relative and `..`-free so every consumer joins them
 * under a detected home directory.
 */
export const DEFAULT_PROTECTED_HOME_DIRECTORIES = ['.qg-code', '.ssh', '.aws', '.gnupg', 'Library/Keychains', '.config'] as const
