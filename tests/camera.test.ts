import assert from 'node:assert/strict'
import test from 'node:test'
import { OrthographicCamera, Vector3 } from 'three'
import {
  fitBatchView,
  frameLayer,
  labelOccluded,
  sampleCaptions,
  visibleRange
} from '../src/scenes/camera.ts'
import { layoutFor } from '../src/tensor/layout.ts'

test('front and back show the nearest sample only, a side drag separates all samples', () => {
  const { batch, positions } = layoutFor([3, 3, 10, 10])
  assert.ok(batch)
  const camera = new OrthographicCamera()
  const project = (index: number) => new Vector3(...positions[index]).project(camera)
  const distance = frameLayer(camera, positions, 820, 500, batch)
  const captions = () => sampleCaptions(camera, batch, 820).map((c) => c?.text)
  assert.deepEqual(captions(), ['样本 1', undefined, undefined])
  assert.deepEqual(visibleRange(camera, batch, positions.length), { start: 200, count: 100 })
  for (const i of [200, 255, 299]) {
    const front = project(i)
    const rear = project(i + 600)
    assert.equal(front.x, rear.x)
    assert.equal(front.y, rear.y)
    assert.ok(front.z < rear.z)
    assert.equal(labelOccluded(camera, positions, i), false)
    assert.equal(labelOccluded(camera, positions, i + 600), true)
  }
  camera.position.set(-distance, 0, 0)
  camera.lookAt(0, 0, 0)
  fitBatchView(camera, batch, 820, 500)
  assert.deepEqual(captions(), ['样本 1', '样本 2', '样本 3'])
  assert.ok(project(0).x > project(500).x && project(300).x > project(800).x)
  for (const index of [0, 299, 300, 599, 600, 899]) {
    const { x, y, z } = project(index)
    assert.ok(Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) < 1)
  }
  camera.position.set(0, 0, -distance)
  camera.lookAt(0, 0, 0)
  fitBatchView(camera, batch, 820, 500)
  assert.deepEqual(captions(), [undefined, undefined, '样本 3'])
  assert.deepEqual(visibleRange(camera, batch, positions.length), { start: 600, count: 100 })
})
