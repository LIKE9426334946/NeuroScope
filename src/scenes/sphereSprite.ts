import { palette, type NodeTone } from '../neuron/appearance'

export function sphereSprite(tone: NodeTone) {
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 100
  const ctx = sprite.getContext('2d')!
  const stops = {
    normal: ['#ffffff', palette.normal, '#c6d2e2', '#8a9bb1', '#536678'],
    selected: ['#d0ffed', '#8cffc8', palette.selected, '#24ad76', '#17654c'],
    related: ['#e0f2ff', '#a4d1ff', palette.related, '#396cc7', '#254c84']
  }[tone]
  const fill = ctx.createRadialGradient(36, 27, 1, 49, 51, 49)
  const offsets = [0, 0.24, 0.56, 0.82, 1]
  stops.forEach((color, i) => fill.addColorStop(offsets[i], color))
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.arc(50, 50, 48.5, 0, Math.PI * 2)
  ctx.fill()
  return sprite
}
