/** Default-folder settings row state and Host-backed switching.
 *
 * The row never guesses the Host folder: it reads the effective directory
 * through the workspace controller and writes back only through the validated
 * `setDefaultDirectory` verb. Choosing reuses (or registers) the picked
 * folder's Workspace and marks it as the default; the previous default keeps
 * its registration, sessions, and order. Nothing is renamed, moved, or
 * deleted on disk.
 */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { IWorkspaces } from '@deepseek-ai/dsh-api-workspace-controller/client'

/** Localized failure reported by the row; picker cancellation stays silent. */
export type DefaultDirectoryErrorKey =
  | 'defaultDirectory.error.save'
  | 'defaultDirectory.error.invalid'

/** Browser state of the default-folder row. */
export interface DefaultDirectoryState {
  /** Metadata phase; unavailable means the Host verb failed. */
  status: 'idle' | 'loading' | 'ready' | 'unavailable'
  /** Whether a choose/restore round trip is in flight. */
  busy: boolean
  /** Effective default directory, empty while unresolved. */
  path: string
  /** Detected personal folder: the restore target. */
  systemDefault: string
  /** Whether the default was switched away from the personal folder. */
  userOverridden: boolean
  /** Last localized failure; the UI renders the key through its own `t` seat. */
  error: DefaultDirectoryErrorKey | null
}

/** Narrow Host face the row drives; the client service owns the rest. */
export interface DefaultDirectoryHost {
  /** Read the effective default directory without creating anything. */
  resolveDefaultDirectory(signal?: AbortSignal): Promise<{
    readonly path: string
    readonly systemDefault: string
    readonly userOverridden: boolean
  }>
  /** Mark the Workspace owning an existing directory as the default. */
  setDefaultDirectory(path: string): Promise<unknown>
}

/** Narrow picker face; cancellation resolves `null` and stays silent. */
export interface DefaultDirectoryPicker {
  /** Open the native single-directory chooser. */
  pickDirectory(): Promise<string | null>
}

/**
 * Derive the row state from its Host face and native picker. One instance per
 * settings registration; the row component calls `load` on mount and the
 * actions on user gestures. Concurrent gestures collapse behind `busy`.
 */
export class DefaultDirectoryController {
  /** uSES-safe state source shared by the registered row. */
  readonly store: SnapshotStore<DefaultDirectoryState> = createSnapshotStore<DefaultDirectoryState>({
    status: 'idle', busy: false, path: '', systemDefault: '', userOverridden: false, error: null,
  })

  /**
   * @param host - workspace controller face with the default-directory verbs.
   * @param picker - native single-directory chooser.
   */
  constructor(
    private readonly host: Pick<IWorkspaces, 'resolveDefaultDirectory' | 'setDefaultDirectory'> | DefaultDirectoryHost,
    private readonly picker: DefaultDirectoryPicker,
  ) {}

  /**
   * Load the effective default directory once; concurrent calls collapse
   * behind the in-flight read.
   * @returns after the snapshot reflects the Host answer.
   */
  async load(): Promise<void> {
    const current = this.store.getSnapshot()
    if (current.status === 'loading' || current.busy) return
    this.store.update((state) => {
      state.status = 'loading'
      state.error = null
    })
    try {
      const view = await this.host.resolveDefaultDirectory()
      this.store.update((state) => {
        state.status = 'ready'
        state.path = view.path
        state.systemDefault = view.systemDefault
        state.userOverridden = view.userOverridden
      })
    } catch (_readFailure) {
      this.store.update((state) => {
        state.status = 'unavailable'
      })
    }
  }

  /**
   * Open the native chooser and mark the picked folder as the default.
   * Cancellation is silent; failures surface one localized key.
   * @returns after the snapshot reflects the switch or its failure.
   */
  async choose(): Promise<void> {
    if (!this.begin()) return
    try {
      const picked = await this.picker.pickDirectory()
      if (picked === null) return
      await this.host.setDefaultDirectory(picked)
      await this.reload()
    } catch (error) {
      this.fail(isInvalidPath(error) ? 'defaultDirectory.error.invalid' : 'defaultDirectory.error.save')
    } finally {
      this.end()
    }
  }

  /**
   * Mark the detected personal folder as the default again.
   * @returns after the snapshot reflects the restore or its failure.
   */
  async restore(): Promise<void> {
    if (!this.begin()) return
    try {
      const target = this.store.getSnapshot().systemDefault
      if (target === '') return
      await this.host.setDefaultDirectory(target)
      await this.reload()
    } catch (error) {
      this.fail(isInvalidPath(error) ? 'defaultDirectory.error.invalid' : 'defaultDirectory.error.save')
    } finally {
      this.end()
    }
  }

  private begin(): boolean {
    const current = this.store.getSnapshot()
    if (current.status !== 'ready' || current.busy) return false
    this.store.update((state) => {
      state.busy = true
      state.error = null
    })
    return true
  }

  private end(): void {
    this.store.update((state) => {
      state.busy = false
    })
  }

  private fail(error: DefaultDirectoryErrorKey): void {
    this.store.update((state) => {
      state.error = error
    })
  }

  private async reload(): Promise<void> {
    const view = await this.host.resolveDefaultDirectory()
    this.store.update((state) => {
      state.path = view.path
      state.systemDefault = view.systemDefault
      state.userOverridden = view.userOverridden
    })
  }
}

/** Whether the failure names an invalid directory rather than a save fault. */
function isInvalidPath(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error
    && (error as { code?: unknown }).code === 'workspace/invalid-path'
}
