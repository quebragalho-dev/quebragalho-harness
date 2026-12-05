/** Profile-selected presentation shared by the Host and Client faces. */
import type { Volatile } from '@deepseek-ai/cordis'

/** Brand selected by the application profile. */
export interface BrandConfig {
  /** Select the QG presentation or the upstream presentation. */
  brand: Volatile<'original' | 'qg'>
}
