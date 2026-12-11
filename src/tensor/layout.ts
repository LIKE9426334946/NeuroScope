import type { Position, Shape } from '../types/network.ts'
import { checkedShape, elementCount } from './indices.js'

export { checkedShape, elementCount, indexToCoords, coordsToIndex, MAX_DIMENSION } from './indices.js'
export const SPACING = 1.35

export function parseShape(text: string): Shape {
  const cleaned = text
    .trim()
    .replace(/^\[([^\[\]]*)\]$/, '$1')
    .trim()
  if (!/^\d+(?:\s*[,，x×]\s*\d+)*$/i.test(cleaned)) {
    throw new RangeError('用逗号分隔维度，例如 3, 4, 5。')
  }
  return checkedShape(cleaned.split(/[,，x×]/i).map(Number))
}
export const formatShape = (shape: Shape) => '[' + shape.join(', ') + ']'

// Each sample is a complete CHW grid. Leave two empty channel planes between samples.
export function batchLayout(shape: Shape) {
  if (shape.length !== 4) return null
  const [count, channels, height, width] = shape
  const pitch = (channels + 2) * SPACING
  const centers = Array.from({ length: count }, (_, n) => ((count - 1) / 2 - n) * pitch)
  return {
    centers,
    sampleSize: channels * height * width,
    planeSize: height * width,
    halfWidth: ((width - 1) / 2) * SPACING,
    halfHeight: ((height - 1) / 2) * SPACING,
    halfDepth: centers[0] + ((channels - 1) / 2) * SPACING
  }
}

export type BatchLayout = NonNullable<ReturnType<typeof batchLayout>>

export function layoutFor(shape: Shape) {
  const width = shape.at(-1)!
  const height = shape.at(-2) ?? 1
  const channels = shape.at(-3) ?? 1
  const batch = batchLayout(shape)
  const positions = new Array<Position>(elementCount(shape))
  let index = 0
  for (const center of batch?.centers ?? [0]) {
    for (let c = 0; c < channels; c++) {
      const z = center + (c - (channels - 1) / 2) * SPACING
      for (let h = 0; h < height; h++) {
        const y = ((height - 1) / 2 - h) * SPACING
        for (let w = 0; w < width; w++) {
          positions[index++] = [(w - (width - 1) / 2) * SPACING, y, z]
        }
      }
    }
  }
  return { positions, batch }
}

export const positionsFor = (shape: Shape) => layoutFor(shape).positions
