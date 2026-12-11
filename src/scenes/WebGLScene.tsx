import { useLayoutEffect, useMemo, useRef, type ComponentRef, type RefObject } from 'react'
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import { Color, InstancedMesh, Matrix4, OrthographicCamera, Vector3 } from 'three'
import {
  FOV,
  RADIUS,
  fitBatchView,
  focusNode,
  frameLayer,
  labelOccluded,
  sampleCaptions
} from './camera'
import { BatchPoints } from './BatchPoints'
import { nodeTone, palette } from '../neuron/appearance'
import type { SceneProps } from './sceneProps'

function CameraRig({ positions, batch, command }: Pick<SceneProps, 'positions' | 'batch' | 'command'>) {
  const ref = useRef<ComponentRef<typeof OrbitControls>>(null)
  const { camera, size, invalidate } = useThree()
  useLayoutEffect(() => {
    const control = ref.current!
    if (command?.index != null) {
      focusNode(camera, control.target, positions[command.index])
    } else {
      const distance = frameLayer(camera, positions, size.width, size.height, batch, !command)
      control.target.set(0, 0, 0)
      control.minDistance = 0.55
      control.maxDistance = Math.max(80, distance * 3)
    }
    control.update()
    invalidate()
  }, [camera, positions, batch, size.width, size.height, command, invalidate])
  useFrame(() => {
    if (batch && camera instanceof OrthographicCamera)
      fitBatchView(camera, batch, size.width, size.height)
  }, -0.5)
  return <OrbitControls ref={ref} makeDefault enableDamping={false} />
}

function Spheres({ positions, selected, related, onPick, onFocus }: SceneProps) {
  const ref = useRef<InstancedMesh>(null)
  const invalidate = useThree((state) => state.invalidate)
  useLayoutEffect(() => {
    const mesh = ref.current!
    const transform = new Matrix4()
    positions.forEach(([x, y, z], index) => mesh.setMatrixAt(index, transform.makeTranslation(x, y, z)))
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
    invalidate()
  }, [positions, invalidate])
  useLayoutEffect(() => {
    const mesh = ref.current!
    const color = new Color()
    for (let i = 0; i < positions.length; i++)
      mesh.setColorAt(i, color.set(palette[nodeTone(i, selected, related)]))
    mesh.instanceColor!.needsUpdate = true
    invalidate()
  }, [positions, selected, related, invalidate])
  function activate(event: ThreeEvent<MouseEvent>, action: (i: number) => void) {
    event.stopPropagation()
    if (event.button === 0 && event.delta <= 5 && event.instanceId != null) action(event.instanceId)
  }
  const dense = positions.length > 1000
  return (
    <instancedMesh
      key={positions.length}
      ref={ref}
      args={[undefined, undefined, positions.length]}
      onClick={(e) => activate(e, onPick)}
      onDoubleClick={(e) => activate(e, onFocus)}
    >
      <sphereGeometry args={[RADIUS, dense ? 10 : 28, dense ? 7 : 20]} />
      <meshStandardMaterial color="white" roughness={0.31} metalness={0.15} />
    </instancedMesh>
  )
}

// Each canvas projects its own labels. React DOM alone owns the label elements.
function ProjectLabels({
  overlay,
  positions,
  batch,
  indices
}: Pick<SceneProps, 'positions' | 'batch'> & {
  overlay: RefObject<HTMLDivElement | null>
  indices: number[]
}) {
  const point = useMemo(() => new Vector3(), [])
  const invalidate = useThree((s) => s.invalidate)
  useLayoutEffect(invalidate, [positions, indices, invalidate])
  useFrame(({ camera, size }) => {
    const container = overlay.current
    if (!container?.childElementCount) return
    camera.updateMatrixWorld()
    const captions =
      batch && camera instanceof OrthographicCamera ? sampleCaptions(camera, batch, size.width) : []
    for (const child of container.children) {
      const label = child as HTMLElement
      if (label.dataset.sample != null) {
        const caption = captions[Number(label.dataset.sample)]
        label.style.visibility = caption ? 'visible' : 'hidden'
        if (caption) {
          if (label.textContent !== caption.text) label.textContent = caption.text
          label.style.left = caption.x + 'px'
        }
        continue
      }
      const index = Number(label.dataset.index)
      const position = positions[index]
      if (
        !position ||
        (camera instanceof OrthographicCamera && labelOccluded(camera, positions, index))
      ) {
        label.style.visibility = 'hidden'
        continue
      }
      point.fromArray(position).project(camera)
      label.style.visibility = point.z >= -1 && point.z <= 1 ? 'visible' : 'hidden'
      const x = ((point.x + 1) * size.width) / 2
      const y = ((1 - point.y) * size.height) / 2
      label.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`
    }
  })
  return null
}

export default function WebGLScene(props: SceneProps) {
  const overlay = useRef<HTMLDivElement>(null)
  const { labels, positions, selected, batch } = props
  const indices = useMemo(
    () =>
      labels && positions.length <= 80 ? positions.map((_, i) => i) : selected == null ? [] : [selected],
    [positions, labels, selected]
  )
  return (
    <>
      <Canvas
        key={batch ? 'batch' : 'single'}
        orthographic={Boolean(batch)}
        dpr={[1, 1.6]}
        frameloop="demand"
        camera={batch ? undefined : { fov: FOV }}
        gl={{ alpha: true, antialias: true }}
      >
        <ambientLight intensity={0.95} />
        <hemisphereLight args={['#ffffff', '#475c77', 1]} />
        <directionalLight position={[-4, 7, 5]} intensity={2.2} />
        <directionalLight position={[5, 2, -3]} intensity={1.2} color="#c9e6ff" />
        <CameraRig positions={positions} batch={batch} command={props.command} />
        {batch && positions.length > 27000 ? (
          <BatchPoints {...props} batch={batch} />
        ) : (
          <Spheres {...props} />
        )}
        <ProjectLabels overlay={overlay} positions={positions} batch={batch} indices={indices} />
      </Canvas>
      <div ref={overlay} className="index-overlay" aria-hidden="true">
        {batch?.centers.map((_, n) => (
          <span key={'sample-' + n} data-sample={n} className="sample-label" />
        ))}
        {indices.map((index) => (
          <span
            key={index}
            data-index={index}
            className={'sphere-label' + (index === selected ? ' anchor' : '')}
          >
            #{index}
          </span>
        ))}
      </div>
    </>
  )
}
