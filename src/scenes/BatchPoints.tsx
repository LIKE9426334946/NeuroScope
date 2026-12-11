import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  PointsMaterial,
  SRGBColorSpace
} from 'three'
import { nodeTone, palette } from '../neuron/appearance'
import type { BatchLayout } from '../tensor/layout'
import { RADIUS, visibleRange } from './camera'
import type { SceneProps } from './sceneProps'
import { sphereSprite } from './sphereSprite'

// Beyond one full 30³ tensor, render one depth-tested sphere sprite per element.
// In orthographic projection all spheres share the same diameter in pixels.
export function BatchPoints({
  positions,
  batch,
  selected,
  related,
  onPick,
  onFocus
}: SceneProps & { batch: BatchLayout }) {
  const { invalidate, raycaster } = useThree()
  const material = useRef<PointsMaterial>(null)
  const map = useMemo(() => {
    const texture = new CanvasTexture(sphereSprite('normal'))
    texture.colorSpace = SRGBColorSpace
    return texture
  }, [])
  const geometry = useMemo(() => {
    const data = new Float32Array(positions.length * 3)
    for (let i = 0; i < positions.length; i++) data.set(positions[i], 3 * i)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(data, 3))
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(data.length), 3))
    return geometry
  }, [positions])
  useLayoutEffect(() => {
    const previous = raycaster.params.Points.threshold
    raycaster.params.Points.threshold = RADIUS
    return () => {
      raycaster.params.Points.threshold = previous
      map.dispose()
    }
  }, [raycaster, map])
  useLayoutEffect(() => () => geometry.dispose(), [geometry])
  useLayoutEffect(() => {
    const colors = geometry.getAttribute('color')
    const tones = {
      normal: new Color('white'),
      selected: new Color(palette.selected),
      related: new Color(palette.related)
    }
    for (let i = 0; i < colors.count; i++) {
      const color = tones[nodeTone(i, selected, related)]
      colors.setXYZ(i, color.r, color.g, color.b)
    }
    colors.needsUpdate = true
    invalidate()
  }, [geometry, selected, related, invalidate])
  useFrame(({ camera, size }) => {
    const range = visibleRange(camera, batch, positions.length)
    geometry.setDrawRange(range.start, range.count)
    material.current!.size = RADIUS * size.height * camera.projectionMatrix.elements[5]
  })
  function activate(event: ThreeEvent<MouseEvent>, action: (i: number) => void) {
    event.stopPropagation()
    if (event.button === 0 && event.delta <= 5 && event.index != null) action(event.index)
  }
  return (
    <points
      geometry={geometry}
      onClick={(e) => activate(e, onPick)}
      onDoubleClick={(e) => activate(e, onFocus)}
    >
      <pointsMaterial ref={material} vertexColors map={map} alphaTest={0.5} sizeAttenuation={false} />
    </points>
  )
}
