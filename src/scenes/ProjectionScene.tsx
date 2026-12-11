import { useLayoutEffect, useRef } from 'react'
import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { FOV, RADIUS, fitBatchView, focusNode, frameLayer, sampleCaptions, visibleRange } from './camera'
import { nodeTone, showIndex } from '../neuron/appearance'
import { sphereSprite } from './sphereSprite'
import type { SceneProps } from './sceneProps'

interface Projected {
  index: number
  x: number
  y: number
  z: number
  r: number
}

/** Software projection for browsers with WebGL2 disabled. Repaint only on change. */
export function ProjectionScene(props: SceneProps) {
  const { positions, batch, selected, related, labels, command } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const live = useRef(props)
  const heading = useRef<Vector3 | null>(null)
  const renderer = useRef<{ redraw: () => void; move: (index: number | null) => void } | null>(null)
  useLayoutEffect(() => {
    live.current = props
  })
  useLayoutEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    const camera = batch ? new OrthographicCamera() : new PerspectiveCamera(FOV, 1, 0.05, 500)
    if (batch && heading.current) camera.position.copy(heading.current)
    const controls = new OrbitControls(camera, canvas)
    controls.enableDamping = false
    const sprites = {
      normal: sphereSprite('normal'),
      selected: sphereSprite('selected'),
      related: sphereSprite('related')
    }
    const work = new Vector3()
    const points: Projected[] = []
    let width = 1
    let height = 1
    let frame = 0
    function draw() {
      frame = 0
      if (batch && camera instanceof OrthographicCamera) fitBatchView(camera, batch, width, height)
      else camera.updateMatrixWorld()
      ctx.clearRect(0, 0, width, height)
      const focal = height / (2 * Math.tan((FOV * Math.PI) / 360))
      const pixelsPerUnit =
        camera instanceof OrthographicCamera
          ? (height * camera.zoom) / (camera.top - camera.bottom)
          : null
      const { start, count } = visibleRange(camera, batch, positions.length)
      let visible = 0
      for (let index = start; index < start + count; index++) {
        work.fromArray(positions[index]).applyMatrix4(camera.matrixWorldInverse)
        const z = -work.z
        if (z < camera.near || z > camera.far) continue
        const scale = pixelsPerUnit ?? focal / z
        const r = RADIUS * scale
        const x = width / 2 + work.x * scale
        const y = height / 2 - work.y * scale
        if (x + r < 0 || y + r < 0 || x - r > width || y - r > height) continue
        const p = points[visible++]
        if (!p) {
          points.push({ index, x, y, z, r })
          continue
        }
        p.index = index
        p.x = x
        p.y = y
        p.z = z
        p.r = r
      }
      points.length = visible
      points.sort((a, b) => b.z - a.z)
      const { selected, related, labels } = live.current
      ctx.font = '600 10px Consolas, monospace'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const p of points) {
        const tone = nodeTone(p.index, selected, related)
        ctx.drawImage(sprites[tone], p.x - p.r, p.y - p.r, p.r * 2, p.r * 2)
        if (showIndex(p.index, selected, labels, positions.length)) {
          ctx.fillStyle = '#152330'
          ctx.fillText('#' + p.index, p.x, p.y)
        }
      }
      if (batch && camera instanceof OrthographicCamera) {
        ctx.font = '500 12px sans-serif'
        ctx.fillStyle = '#9fb1c0'
        for (const caption of sampleCaptions(camera, batch, width)) {
          if (caption) ctx.fillText(caption.text, caption.x, height * 0.97 - 8)
        }
      }
    }
    function redraw() {
      if (!frame) frame = requestAnimationFrame(draw)
    }
    function move(index: number | null, keepAngle = false) {
      if (index === null) {
        const distance = frameLayer(camera, positions, width, height, batch, keepAngle)
        controls.target.set(0, 0, 0)
        controls.minDistance = 0.55
        controls.maxDistance = Math.max(80, distance * 3)
      } else {
        focusNode(camera, controls.target, positions[index])
      }
      controls.update()
      redraw()
    }
    function size() {
      width = Math.max(1, canvas.clientWidth)
      height = Math.max(1, canvas.clientHeight)
      const dpr = Math.min(window.devicePixelRatio || 1, 1.6)
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      move(null, true)
    }
    function hit(event: MouseEvent) {
      const rect = canvas.getBoundingClientRect()
      const x = event.clientX - rect.left
      const y = event.clientY - rect.top
      // Draw far-to-near, pick near-to-far so occluded balls cannot steal a click.
      for (let i = points.length - 1; i >= 0; i--) {
        const p = points[i]
        if (p.z >= camera.near && (x - p.x) ** 2 + (y - p.y) ** 2 <= p.r ** 2) return p.index
      }
      return null
    }
    let down: [number, number] | null = null
    let dragged = false
    function start(event: PointerEvent) {
      if (!event.isPrimary) {
        dragged = true
        return
      }
      down = [event.clientX, event.clientY]
      dragged = false
    }
    function motion(event: PointerEvent) {
      if (down && Math.hypot(event.clientX - down[0], event.clientY - down[1]) > 5) dragged = true
    }
    function activate(event: MouseEvent) {
      if (event.button !== 0 || dragged) return
      const index = hit(event)
      if (index !== null) (event.type === 'dblclick' ? live.current.onFocus : live.current.onPick)(index)
      down = null
    }
    size()
    const observer = new ResizeObserver(size)
    observer.observe(canvas)
    controls.addEventListener('change', redraw)
    canvas.addEventListener('pointerdown', start)
    canvas.addEventListener('pointermove', motion)
    canvas.addEventListener('click', activate)
    canvas.addEventListener('dblclick', activate)
    renderer.current = { redraw, move }
    return () => {
      heading.current = batch ? camera.getWorldDirection(new Vector3()).negate() : null
      renderer.current = null
      observer.disconnect()
      controls.removeEventListener('change', redraw)
      controls.dispose()
      canvas.removeEventListener('pointerdown', start)
      canvas.removeEventListener('pointermove', motion)
      canvas.removeEventListener('click', activate)
      canvas.removeEventListener('dblclick', activate)
      cancelAnimationFrame(frame)
    }
  }, [positions, batch])
  useLayoutEffect(() => {
    renderer.current?.redraw()
  }, [selected, related, labels])
  useLayoutEffect(() => {
    if (command) renderer.current?.move(command.index)
  }, [command])
  return (
    <canvas ref={canvasRef} className="projection-canvas" aria-label="可旋转、可选择神经元的三维视图" />
  )
}
