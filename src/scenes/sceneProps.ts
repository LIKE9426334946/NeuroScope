import type { Position } from '../types/network'
import type { BatchLayout } from '../tensor/layout'
export interface SceneProps {
  positions: Position[]
  batch: BatchLayout | null
  selected: number | null
  related: ReadonlySet<number>
  labels: boolean
  command: { index: number | null } | null
  onPick: (index: number) => void
  onFocus: (index: number) => void
}
