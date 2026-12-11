import { Box3, OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'

import type { BatchLayout } from '../tensor/layout.ts'
import type { Position } from '../types/network'
export type { Position }
type TensorCamera = OrthographicCamera | PerspectiveCamera
export const RADIUS = 0.29
export const FOV = 34

// Fit the rotated stack to the viewport without changing the user's zoom.
// At the front, depth has no effect on scale. At the side, the whole batch fits.
export function fitBatchView(
  camera: OrthographicCamera,
  batch: BatchLayout,
  width: number,
  height: number
) {
  camera.updateMatrixWorld()
  const m = camera.matrixWorld.elements
  const extent = (axis: number) =>
    Math.abs(m[axis]) * batch.halfWidth +
    Math.abs(m[axis + 1]) * batch.halfHeight +
    Math.abs(m[axis + 2]) * batch.halfDepth +
    RADIUS
  const aspect = Math.max(1, width) / Math.max(1, height)
  const halfHeight = Math.max(extent(4), extent(0) / aspect, 1.1, 1.1 / aspect) * 1.3
  camera.top = halfHeight
  camera.bottom = -halfHeight
  camera.right = halfHeight * aspect
  camera.left = -camera.right
  camera.updateProjectionMatrix()
}

// Labels sit under the projected sample centers. Aligned samples share the nearest caption.
export function sampleCaptions(camera: OrthographicCamera, batch: BatchLayout, width: number) {
  const point = new Vector3()
  const pixels = batch.centers.map((z) => ((point.set(0, 0, z).project(camera).x + 1) * width) / 2)
  const gap = pixels.length > 1 ? Math.abs(pixels[1] - pixels[0]) : 0
  const nearest = camera.matrixWorld.elements[10] >= 0 ? 0 : pixels.length - 1
  const stacked = Math.abs(pixels[0] - pixels[pixels.length - 1]) < 2
  return pixels.map((x, i) => {
    if (x < 10 || x > width - 10 || (stacked ? i !== nearest : gap < 18)) return null
    return { x, text: stacked || gap >= 58 ? '样本 ' + (i + 1) : String(i + 1) }
  })
}

// On the depth axis every other channel projects exactly behind the nearest plane.
// Restrict both drawing and picking to that plane, especially for large batches.
export function visibleRange(camera: TensorCamera, batch: BatchLayout | null, count: number) {
  const z = camera.matrixWorld.elements[10]
  if (!batch || Math.abs(z) < 1 - 1e-12) return { start: 0, count }
  const start = z > 0 ? batch.sampleSize - batch.planeSize : count - batch.sampleSize
  return { start, count: batch.planeSize }
}

// HTML labels do not participate in the WebGL depth test.
export function labelOccluded(camera: OrthographicCamera, positions: Position[], index: number) {
  const [x, y, z] = positions[index]
  const m = camera.matrixWorld.elements
  for (const point of positions) {
    const dx = point[0] - x
    const dy = point[1] - y
    const dz = point[2] - z
    const along = dx * m[8] + dy * m[9] + dz * m[10]
    if (along > 0 && dx * dx + dy * dy + dz * dz - along * along < RADIUS * RADIUS) return true
  }
  return false
}

/** Fit projected bounds in both screen dimensions, including long, thin tensors. */
export function frameLayer(
  camera: TensorCamera,
  positions: Position[],
  width: number,
  height: number,
  batch: BatchLayout | null = null,
  keepAngle = false
) {
  if (camera instanceof OrthographicCamera) {
    if (!batch) throw new Error('四维视图缺少样本布局。')
    const distance = 3 * Math.hypot(batch.halfWidth, batch.halfHeight, batch.halfDepth) + 5
    const heading = keepAngle ? camera.getWorldDirection(new Vector3()).negate() : new Vector3(0, 0, 1)
    camera.position.copy(heading).multiplyScalar(distance)
    camera.lookAt(0, 0, 0)
    camera.zoom = 1
    camera.near = 0.05
    camera.far = 3 * distance
    fitBatchView(camera, batch, width, height)
    return distance
  }
  const box = new Box3()
  const point = new Vector3()
  for (const p of positions) box.expandByPoint(point.fromArray(p))
  box.expandByScalar(RADIUS)
  const direction = new Vector3(
    ...(box.max.z - box.min.z > 1 ? ([0.69, 0.48, 1.16] as const) : ([0, 0, 1] as const))
  ).normalize()
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), direction).normalize()
  const up = new Vector3().crossVectors(direction, right)
  const tanY = Math.tan((FOV * Math.PI) / 360)
  const aspect = Math.max(0.05, width / Math.max(1, height))
  let distance = 3
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        point.set(x, y, z)
        const reach = Math.max(
          Math.abs(point.dot(up)) / tanY,
          Math.abs(point.dot(right)) / (tanY * aspect)
        )
        distance = Math.max(distance, point.dot(direction) + reach * 1.35)
      }
  camera.position.copy(direction).multiplyScalar(distance)
  camera.aspect = aspect
  camera.fov = FOV
  camera.near = 0.05
  camera.far = Math.max(500, distance * 10)
  camera.lookAt(0, 0, 0)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return distance
}

export function focusNode(camera: TensorCamera, target: Vector3, p: Position) {
  const offset = camera.position.clone().sub(target)
  if (camera instanceof OrthographicCamera) {
    camera.zoom = Math.max(camera.zoom, Math.min(camera.right, camera.top) / 1.2)
    camera.updateProjectionMatrix()
  } else {
    offset.setLength(3.7)
  }
  target.fromArray(p)
  camera.position.copy(target).add(offset)
  camera.lookAt(target)
  camera.updateMatrixWorld()
}
