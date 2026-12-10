import { useMemo, useState } from 'react'
import { formatTime, type Point, type PoseResult } from './analysis'

const sides = [
  { label: 'Левое колено', indices: [23, 25, 27], color: '#38bdf8' },
  { label: 'Правое колено', indices: [24, 26, 28], color: '#ff6b35' },
]

function kneeAngle(points: Point[], indices: number[], aspect: number) {
  const [hip, knee, ankle] = indices.map((index) => points[index])
  if (![hip, knee, ankle].every((point) => point && point.visibility >= 0.5)) return null
  const ax = (hip.x - knee.x) * aspect
  const ay = hip.y - knee.y
  const bx = (ankle.x - knee.x) * aspect
  const by = ankle.y - knee.y
  if (Math.hypot(ax, ay) < 0.00001 || Math.hypot(bx, by) < 0.00001) return null
  return Math.atan2(Math.abs(ax * by - ay * bx), ax * bx + ay * by) * 180 / Math.PI
}

export function AngleChart({ result, position, duration, aspect, seek }: {
  result: PoseResult
  position: number
  duration: number
  aspect: number
  seek: (ms: number) => void
}) {
  const [side, setSide] = useState(0)
  const { label, indices, color } = sides[side]
  const series = useMemo(() => aspect ? result.pose_frames.map((frame) => ({
    time: frame.timestamp_ms,
    angle: kneeAngle(frame.landmarks, indices, aspect),
  })) : [], [aspect, indices, result.pose_frames])
  const plotWidth = 500
  const plotHeight = 144
  const current = series.findLast(({ time }) => time <= position)
  const currentAngle = current && position - current.time < result.sample_interval_ms ? current.angle : null
  const path = series.map(({ angle, time }, index) => {
    if (angle === null) return ''
    const previous = series[index - 1]
    const command = previous && previous.angle !== null && time - previous.time <= result.sample_interval_ms * 1.25 ? 'L' : 'M'
    return `${command}${time / duration * plotWidth},${plotHeight - angle / 180 * plotHeight}`
  }).join(' ')

  return <section className="angle-chart" aria-labelledby="angle-title">
    <div className="angle-heading">
      <h2 id="angle-title">Угол в колене</h2>
      <strong style={{ color }} aria-label={currentAngle == null ? 'Угол недоступен' : undefined}>{currentAngle == null ? '—' : `${Math.round(currentAngle)}°`}</strong>
    </div>
    <div className="angle-selector" role="group" aria-label="Колено">
      {sides.map(({ label }, index) => <button type="button" key={label} aria-pressed={side === index}
        onClick={() => setSide(index)}>{label}</button>)}
    </div>
    <p className="graph-note">{currentAngle == null ? 'Угол недоступен на этом кадре' : 'Угол в плоскости кадра'}</p>
    <details className="angle-detail">
      <summary>График угла</summary>
      {path ? (
      <div className="chart-area">
        <div className="chart-scale" aria-hidden="true"><span>180°</span><span>90°</span><span>0°</span></div>
        <div className="chart-plot">
          <svg viewBox={`0 0 ${plotWidth} ${plotHeight}`} preserveAspectRatio="none" aria-hidden="true">
            {[1, plotHeight / 2, plotHeight - 1].map((y) => <line key={y} x1="0" y1={y} x2={plotWidth} y2={y} className="chart-grid-line" />)}
            <path d={path} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
            {series.filter(({ angle }) => angle !== null).map(({ time, angle }) =>
              <circle key={time} cx={time / duration * plotWidth} cy={plotHeight - angle! / 180 * plotHeight} r="1.6" fill={color} />)}
          </svg>
          <input className="chart-seek" type="range" min={0} max={duration} value={Math.min(duration, position)}
            aria-label={`Позиция на графике: ${label.toLowerCase()}`}
            aria-valuetext={formatTime(position)}
            onChange={(event) => seek(event.target.valueAsNumber)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft' || event.key === 'ArrowDown' || event.key === 'ArrowRight' || event.key === 'ArrowUp') {
                event.preventDefault()
                seek(position + result.sample_interval_ms * (event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : -1))
              }
            }} />
        </div>
        <div className="chart-time" aria-hidden="true"><span>{formatTime(0)}</span><span>{formatTime(duration / 2)}</span><span>{formatTime(duration)}</span></div>
      </div>
      ) : <p className="muted chart-empty">Недостаточно видимых точек для графика.</p>}
    </details>
  </section>
}
