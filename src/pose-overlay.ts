import type { Point, PoseFrame } from './analysis'

// Connections follow the MediaPipe Pose Landmarker landmark order.
const connections = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [15, 17], [15, 19], [15, 21], [17, 19],
  [16, 18], [16, 20], [16, 22], [18, 20], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27],
  [24, 26], [26, 28], [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
]

export function drawOverlay(canvas: HTMLCanvasElement, ratio: number, points?: Point[], trail: PoseFrame[] = []) {
  const { width, height } = canvas.getBoundingClientRect()
  const ctx = canvas.getContext('2d')
  if (!ctx || !width || !height) return

  const scale = window.devicePixelRatio || 1
  const pixelWidth = Math.round(width * scale)
  const pixelHeight = Math.round(height * scale)
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth
    canvas.height = pixelHeight
  }
  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  ctx.clearRect(0, 0, width, height)
  if (!points) return

  const drawWidth = Math.min(width, height * ratio)
  const drawHeight = drawWidth / ratio
  const offsetX = (width - drawWidth) / 2
  const offsetY = (height - drawHeight) / 2
  const x = (value: number) => offsetX + value * drawWidth
  const y = (value: number) => offsetY + value * drawHeight
  ctx.save()
  ctx.beginPath()
  ctx.rect(offsetX, offsetY, drawWidth, drawHeight)
  ctx.clip()
  ctx.lineCap = 'round'
  ctx.lineWidth = 2.5
  ctx.strokeStyle = '#ff6b35'
  for (const wrist of [15, 16]) {
    let previous: Point | undefined
    for (const [index, frame] of trail.entries()) {
      const point = frame.landmarks[wrist]
      if (point && previous && point.visibility >= 0.5 && previous.visibility >= 0.5) {
        ctx.globalAlpha = (index / trail.length) * 0.8
        ctx.beginPath()
        ctx.moveTo(x(previous.x), y(previous.y))
        ctx.lineTo(x(point.x), y(point.y))
        ctx.stroke()
      }
      previous = point
    }
  }
  ctx.globalAlpha = 1
  ctx.strokeStyle = '#38bdf8'
  ctx.fillStyle = '#f8fafc'
  for (const [from, to] of connections) {
    const a = points[from]
    const b = points[to]
    if (!a || !b || a.visibility < 0.5 || b.visibility < 0.5) continue
    ctx.beginPath()
    ctx.moveTo(x(a.x), y(a.y))
    ctx.lineTo(x(b.x), y(b.y))
    ctx.stroke()
  }
  for (const [index, point] of points.entries()) {
    if ((index > 0 && index < 11) || point.visibility < 0.5) continue
    ctx.beginPath()
    ctx.arc(x(point.x), y(point.y), 2.8, 0, 2 * Math.PI)
    ctx.fill()
  }
  ctx.restore()
}
