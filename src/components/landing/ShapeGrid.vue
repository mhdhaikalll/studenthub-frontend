<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * A drifting field of monoline shapes that lights up under the pointer.
 *
 * A Vue port of the Shape Grid background (reactbits.dev), recoloured to
 * StudentHub's palette: ink hairlines on the canvas, lime cells when the
 * cursor passes. Adapted, not copied wholesale — the tilt, rainbow mode and
 * click cascade are gone because a landing background should never move the
 * content or cry for attention.
 */
const props = withDefaults(
  defineProps<{
    shape?: 'square' | 'tile' | 'hexagon' | 'triangle' | 'diamond' | 'circle' | 'cross' | 'dot'
    cellSize?: number
    lineWidth?: number
    speed?: number
    lineColor?: string
    hoverColor?: string
    hoverFillColor?: string
    fillOpacity?: number
    radius?: number
    trail?: number
    glow?: number
    fade?: number
  }>(),
  {
    shape: 'square',
    cellSize: 56,
    lineWidth: 1,
    speed: 0.12,
    lineColor: '',
    hoverColor: '',
    hoverFillColor: '',
    fillOpacity: 0.16,
    radius: 2.2,
    trail: 0.55,
    glow: 0.3,
    fade: 1,
  },
)

const container = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)

const SQRT3 = Math.sqrt(3)
const OFFSET = 32768
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max)
const smoothstep = (edge0: number, edge1: number, value: number) => {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}
const smootherstep = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
const keyOf = (i: number, j: number) => (i + OFFSET) * 65536 + (j + OFFSET)

interface Layout {
  stepX: number
  stepY: number
  radius?: number
  side?: number
}

function layoutFor(shape: string, size: number): Layout {
  if (shape === 'hexagon') {
    const radius = size / SQRT3
    return { stepX: radius * 1.5, stepY: size, radius }
  }
  if (shape === 'triangle') {
    const side = (size * 2) / SQRT3
    return { stepX: side / 2, stepY: size, side }
  }
  return { stepX: size, stepY: size }
}

function centerOf(shape: string, layout: Layout, i: number, j: number): [number, number] {
  const { stepX, stepY } = layout
  if (shape === 'hexagon') return [i * stepX, j * stepY + (Math.abs(i) % 2 === 1 ? stepY / 2 : 0)]
  if (shape === 'triangle') {
    const up = (((i + j) % 2) + 2) % 2 === 0
    return [i * stepX, j * stepY + (up ? stepY * (2 / 3) : stepY / 3)]
  }
  if (shape === 'cross' || shape === 'dot') return [i * stepX, j * stepY]
  return [(i + 0.5) * stepX, (j + 0.5) * stepY]
}

function traceCell(
  ctx: CanvasRenderingContext2D,
  shape: string,
  layout: Layout,
  size: number,
  i: number,
  j: number,
  x: number,
  y: number,
  inset: number,
) {
  if (shape === 'hexagon') {
    const r = (layout.radius ?? size / 2) - inset
    for (let k = 0; k < 6; k++) {
      const angle = (Math.PI / 3) * k
      const px = x + r * Math.cos(angle)
      const py = y + r * Math.sin(angle)
      if (k === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
  } else if (shape === 'triangle') {
    const up = (((i + j) % 2) + 2) % 2 === 0
    const half = (layout.side ?? size) / 2 - inset * 1.7
    const height = size - inset * 2.6
    const top = up ? y - height * (2 / 3) : y + height * (2 / 3)
    const base = up ? y + height / 3 : y - height / 3
    ctx.moveTo(x, top)
    ctx.lineTo(x + half, base)
    ctx.lineTo(x - half, base)
    ctx.closePath()
  } else if (shape === 'diamond') {
    const r = size / 2 - inset
    ctx.moveTo(x, y - r)
    ctx.lineTo(x + r, y)
    ctx.lineTo(x, y + r)
    ctx.lineTo(x - r, y)
    ctx.closePath()
  } else if (shape === 'circle') {
    ctx.moveTo(x + size / 2 - inset, y)
    ctx.arc(x, y, Math.max(0.5, size / 2 - inset), 0, Math.PI * 2)
  } else if (shape === 'tile') {
    const half = size / 2 - Math.max(inset, size * 0.08)
    const r = Math.min(half, size * 0.18)
    ctx.roundRect(x - half, y - half, half * 2, half * 2, r)
  } else if (shape === 'cross') {
    const arm = size * 0.16 + inset
    ctx.moveTo(x - arm, y)
    ctx.lineTo(x + arm, y)
    ctx.moveTo(x, y - arm)
    ctx.lineTo(x, y + arm)
  } else if (shape === 'dot') {
    const r = size * 0.04 + inset
    ctx.moveTo(x + r, y)
    ctx.arc(x, y, r, 0, Math.PI * 2)
  } else {
    const half = size / 2 - inset
    ctx.rect(x - half, y - half, half * 2, half * 2)
  }
}

let cleanup: (() => void) | null = null

onMounted(() => {
  const host = container.value
  const el = canvas.value
  if (!host || !el) return
  const ctx = el.getContext('2d')
  if (!ctx) return

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const css = getComputedStyle(document.documentElement)
  const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback

  const lineColor = props.lineColor || token('--line', '#d1d6ca')
  const hoverColor = props.hoverColor || token('--accent-deep', '#465f10')
  const hoverFillColor = props.hoverFillColor || token('--accent', '#c6df7a')

  const state = {
    raf: 0,
    last: 0,
    time: 0,
    visible: true,
    width: 1,
    height: 1,
    ratio: 1,
    offsetX: 0,
    offsetY: 0,
    inside: false,
    pointerX: 0,
    pointerY: 0,
    spotX: 0,
    spotY: 0,
    spotVX: 0,
    spotVY: 0,
    spotPower: 0,
    lit: new Map<number, number>(),
  }

  const resize = () => {
    const width = Math.max(1, host.clientWidth)
    const height = Math.max(1, host.clientHeight)
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    state.width = width
    state.height = height
    state.ratio = ratio
    el.width = Math.round(width * ratio)
    el.height = Math.round(height * ratio)
    el.style.width = `${width}px`
    el.style.height = `${height}px`
  }

  const illuminate = (dt: number) => {
    const decay = Math.exp(-dt / props.trail)
    for (const [key, value] of state.lit) {
      const next = value * decay
      if (next < 0.004) state.lit.delete(key)
      else state.lit.set(key, next)
    }
    if (state.spotPower < 0.01) return
    const layout = layoutFor(props.shape, props.cellSize)
    const wx = state.spotX + state.offsetX
    const wy = state.spotY + state.offsetY
    const reach = Math.max(props.radius, 0.5) * props.cellSize
    const ci = Math.round(wx / layout.stepX)
    const cj = Math.round(wy / layout.stepY)
    let best = Infinity
    let hi = ci
    let hj = cj
    for (let i = ci - 2; i <= ci + 2; i++) {
      for (let j = cj - 2; j <= cj + 2; j++) {
        const [x, y] = centerOf(props.shape, layout, i, j)
        const d = (x - wx) ** 2 + (y - wy) ** 2
        if (d < best) {
          best = d
          hi = i
          hj = j
        }
      }
    }
    const spanI = Math.ceil(reach / layout.stepX) + 2
    const spanJ = Math.ceil(reach / layout.stepY) + 2
    for (let i = hi - spanI; i <= hi + spanI; i++) {
      for (let j = hj - spanJ; j <= hj + spanJ; j++) {
        const [x, y] = centerOf(props.shape, layout, i, j)
        const distance = Math.hypot(x - wx, y - wy)
        let value = props.radius > 0 ? smoothstep(reach, reach * 0.15, distance) : 0
        if (i === hi && j === hj) value = Math.max(value, 1)
        value *= state.spotPower
        if (value <= 0.004) continue
        const key = keyOf(i, j)
        if (value > (state.lit.get(key) ?? 0)) state.lit.set(key, value)
      }
    }
  }

  const draw = () => {
    const { ratio } = state
    const layout = layoutFor(props.shape, props.cellSize)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, el.width, el.height)
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)

    const size = props.cellSize
    const i0 = Math.floor((state.offsetX - size) / layout.stepX) - 1
    const i1 = Math.ceil((state.offsetX + state.width + size) / layout.stepX) + 1
    const j0 = Math.floor((state.offsetY - size) / layout.stepY) - 1
    const j1 = Math.ceil((state.offsetY + state.height + size) / layout.stepY) + 1
    const markers = props.shape === 'cross' || props.shape === 'dot'

    ctx.lineWidth = props.lineWidth
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.strokeStyle = lineColor
    ctx.fillStyle = lineColor
    ctx.beginPath()

    if (props.shape === 'square') {
      for (let i = i0; i <= i1; i++) {
        const x = i * layout.stepX - state.offsetX
        ctx.moveTo(x, -size)
        ctx.lineTo(x, state.height + size)
      }
      for (let j = j0; j <= j1; j++) {
        const y = j * layout.stepY - state.offsetY
        ctx.moveTo(-size, y)
        ctx.lineTo(state.width + size, y)
      }
    } else {
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const [cx, cy] = centerOf(props.shape, layout, i, j)
          traceCell(ctx, props.shape, layout, size, i, j, cx - state.offsetX, cy - state.offsetY, 0)
        }
      }
    }
    if (props.shape === 'dot') ctx.fill()
    else ctx.stroke()

    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const value = state.lit.get(keyOf(i, j)) ?? 0
        if (value <= 0.01) continue
        const [cx, cy] = centerOf(props.shape, layout, i, j)
        ctx.beginPath()
        traceCell(
          ctx,
          props.shape,
          layout,
          size,
          i,
          j,
          cx - state.offsetX,
          cy - state.offsetY,
          markers ? value * size * 0.08 : props.lineWidth * 0.5,
        )
        if (markers) {
          ctx.globalAlpha = Math.min(1, value)
          if (props.glow > 0) {
            ctx.shadowColor = hoverColor
            ctx.shadowBlur = props.glow * 14 * value
          }
          if (props.shape === 'dot') {
            ctx.fillStyle = hoverColor
            ctx.fill()
          } else {
            ctx.strokeStyle = hoverColor
            ctx.lineWidth = props.lineWidth * (1 + value * 0.6)
            ctx.stroke()
          }
          ctx.shadowBlur = 0
          continue
        }
        if (props.fillOpacity > 0) {
          ctx.globalAlpha = Math.min(1, value) * props.fillOpacity
          ctx.fillStyle = hoverFillColor
          ctx.fill()
        }
        ctx.globalAlpha = Math.min(1, value) * 0.85
        if (props.glow > 0) {
          ctx.shadowColor = hoverColor
          ctx.shadowBlur = props.glow * 16 * value
        }
        ctx.strokeStyle = hoverColor
        ctx.lineWidth = props.lineWidth
        ctx.stroke()
        ctx.shadowBlur = 0
      }
    }
    ctx.globalAlpha = 1
  }

  const frame = (now: number) => {
    state.raf = 0
    const dt = state.last ? Math.min(0.05, (now - state.last) / 1000) : 1 / 60
    state.last = now
    state.time += dt
    if (!reduce) {
      state.offsetX -= 0.7071 * props.speed * 60 * dt
      state.offsetY += 0.7071 * props.speed * 60 * dt
    }
    const want = state.inside ? 1 : 0
    state.spotPower += (want - state.spotPower) * (1 - Math.exp(-(want ? 10 : 5) * dt))
    const stiffness = 220
    const damping = 2 * Math.sqrt(stiffness) * 0.85
    state.spotVX += (stiffness * (state.pointerX - state.spotX) - damping * state.spotVX) * dt
    state.spotVY += (stiffness * (state.pointerY - state.spotY) - damping * state.spotVY) * dt
    state.spotX += state.spotVX * dt
    state.spotY += state.spotVY * dt
    illuminate(dt)
    draw()
    if (state.visible) state.raf = requestAnimationFrame(frame)
    else state.last = 0
  }
  const wake = () => {
    if (!state.raf && state.visible) state.raf = requestAnimationFrame(frame)
  }

  const onMove = (event: PointerEvent) => {
    const rect = host.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top
    const inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height
    if (inside && !state.inside && state.spotPower < 0.02) {
      state.spotX = x
      state.spotY = y
      state.spotVX = 0
      state.spotVY = 0
    }
    state.inside = inside
    if (inside) {
      state.pointerX = x
      state.pointerY = y
    }
  }
  const onLeave = () => {
    state.inside = false
  }

  const observer = new ResizeObserver(() => {
    resize()
    draw()
  })
  observer.observe(host)
  const visibility = new IntersectionObserver((entries) => {
    state.visible = entries.some((e) => e.isIntersecting)
    if (state.visible) wake()
  })
  visibility.observe(host)

  window.addEventListener('pointermove', onMove, { passive: true })
  document.documentElement.addEventListener('pointerleave', onLeave)
  window.addEventListener('blur', onLeave)

  resize()
  // Reduced motion: paint the grid once, then stop. No drift, no spotlight.
  if (reduce) {
    draw()
    return
  }
  // Frames continue only while this hero is on screen.
  state.visible = true
  wake()

  cleanup = () => {
    cancelAnimationFrame(state.raf)
    observer.disconnect()
    visibility.disconnect()
    window.removeEventListener('pointermove', onMove)
    document.documentElement.removeEventListener('pointerleave', onLeave)
    window.removeEventListener('blur', onLeave)
  }
})

onBeforeUnmount(() => {
  cleanup?.()
  cleanup = null
})
</script>

<template>
  <div ref="container" class="shape-grid" :style="{ maskImage: props.fade >= 1 ? 'none' : undefined }" aria-hidden="true">
    <canvas ref="canvas" class="shape-grid-canvas" />
  </div>
</template>

<style scoped>
.shape-grid {
  position: absolute;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}
.shape-grid-canvas { display: block; }
</style>
