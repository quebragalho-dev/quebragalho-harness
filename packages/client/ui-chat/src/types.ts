/** Chat deployment-owned presentation choices shared by the Host and Client faces. */
import type { Volatile } from '@deepseek-ai/cordis'

/** Artwork shown beside the running-turn elapsed time. */
export type RunningIndicator = 'whale' | 'think'

/** Running-artwork selection synchronized to the browser. */
export interface RunningIndicatorConfig {
  /** Artwork beside the running-turn elapsed time. */
  runningIndicator: Volatile<RunningIndicator>
}
