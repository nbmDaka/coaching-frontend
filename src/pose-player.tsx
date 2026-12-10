import { useEffect, useRef, useState } from 'react'
import { Clapperboard, ScanLine, TriangleAlert } from 'lucide-react'
import { errorMessage, getVideo, type PoseResult } from './analysis'

// Connections use the MediaPipe Pose Landmarker landmark order.
const connections = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [15, 17], [15, 19], [15, 21], [17, 19],
  [16, 18], [16, 20], [16, 22], [18, 20], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27],
  [24, 26], [26, 28], [27, 29], [29, 31], [27, 31], [28, 30], [30, 32], [28, 32],
]

function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function PosePlayer({ id, result }: { id: string; result: PoseResult }) {
  const stage = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState('')
  const [videoError, setVideoError] = useState('')
  const [revision, setRevision] = useState(0)
  const [showPose, setShowPose] = useState(true)
  const [position, setPosition] = useState(0)
  const duration = Math.max(1, result.duration_ms)

  useEffect(() => {
    const controller = new AbortController()
    getVideo(id, controller.signal)
      .then(({ url }) => { if (!controller.signal.aborted) setUrl(url) })
      .catch((cause) => { if (!controller.signal.aborted) setVideoError(errorMessage(cause)) })
    return () => controller.abort()
  }, [id, revision])

  useEffect(() => {
    const overlay = canvas.current
    const player = video.current
    const container = stage.current
    const ctx = overlay?.getContext('2d')
    if (!overlay || !ctx || !container) return
    let animation: number

    const draw = () => {
      const { width, height } = container.getBoundingClientRect()
      if (!width || !height) return
      const scale = window.devicePixelRatio || 1
      const pixelWidth = Math.round(width * scale)
      const pixelHeight = Math.round(height * scale)
      if (overlay.width !== pixelWidth || overlay.height !== pixelHeight) {
        overlay.width = pixelWidth
        overlay.height = pixelHeight
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      ctx.clearRect(0, 0, width, height)
      if (!showPose || (player && !player.videoWidth)) return
      const ms = player ? player.currentTime * 1000 : position
      const frame = result.pose_frames.findLast((frame) => frame.timestamp_ms <= ms)
      if (!frame || ms - frame.timestamp_ms >= result.sample_interval_ms) return
      const ratio = player ? player.videoWidth / player.videoHeight : 16 / 9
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
      ctx.strokeStyle = '#38bdf8'
      ctx.fillStyle = '#a5ebff'
      ctx.lineWidth = 2.5
      ctx.lineCap = 'round'
      for (const [from, to] of connections) {
        const a = frame.landmarks[from]
        const b = frame.landmarks[to]
        if (!a || !b || a.visibility < 0.5 || b.visibility < 0.5) continue
        ctx.beginPath()
        ctx.moveTo(x(a.x), y(a.y))
        ctx.lineTo(x(b.x), y(b.y))
        ctx.stroke()
      }
      for (const [index, point] of frame.landmarks.entries()) {
        if ((index > 0 && index < 11) || point.visibility < 0.5) continue
        ctx.beginPath()
        ctx.arc(x(point.x), y(point.y), 3, 0, 2 * Math.PI)
        ctx.fill()
      }
      ctx.restore()
    }
    const tick = () => {
      draw()
      if (player && !player.paused && !player.ended) animation = requestAnimationFrame(tick)
    }
    const play = () => {
      cancelAnimationFrame(animation)
      tick()
    }
    const observer = new ResizeObserver(draw)
    observer.observe(container)
    player?.addEventListener('play', play)
    player?.addEventListener('seeked', draw)
    player?.addEventListener('loadedmetadata', draw)
    player?.addEventListener('loadeddata', draw)
    tick()
    return () => {
      cancelAnimationFrame(animation)
      observer.disconnect()
      player?.removeEventListener('play', play)
      player?.removeEventListener('seeked', draw)
      player?.removeEventListener('loadedmetadata', draw)
      player?.removeEventListener('loadeddata', draw)
    }
  }, [position, result, showPose, url, videoError])

  function seek(ms: number) {
    if (video.current?.readyState) video.current.currentTime = ms / 1000
    setPosition(ms)
  }

  function retryVideo() {
    setUrl('')
    setVideoError('')
    setRevision((value) => value + 1)
  }

  return <div className="result-grid">
    <section className="player">
      <div className="panel-heading">
        <h2><Clapperboard size={16} /> Видео и поза</h2>
        <label className="pose-toggle"><input type="checkbox" checked={showPose} onChange={(event) => setShowPose(event.target.checked)} /> Скелет</label>
      </div>
      <div className="video-stage" ref={stage}>
        {url && !videoError && <video ref={video} src={url} controls playsInline preload="metadata"
          onTimeUpdate={(event) => setPosition(Math.round(event.currentTarget.currentTime * 1000))}
          onError={() => setVideoError('Не удалось воспроизвести видео. Возможно, браузер не поддерживает его кодек.')} />}
        {!url && !videoError && <span className="video-label" role="status">Загружаем видео…</span>}
        {videoError && <span className="video-label">Просмотр позы без видео</span>}
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <div className="timeline">
        {videoError && <div className="notice" role="alert">
          <p>{videoError}</p>
          <button className="button secondary" onClick={retryVideo}>Повторить загрузку видео</button>
        </div>}
        <div className="timeline-label"><strong>Таймлайн</strong><span>{formatTime(position)} / {formatTime(duration)}</span></div>
        <div className="segments" aria-hidden="true">
          {result.timeline.map((segment) => <span key={segment.start_ms} style={{
            left: `${(segment.start_ms / duration) * 100}%`,
            width: `${((segment.end_ms - segment.start_ms) / duration) * 100}%`,
          }} />)}
        </div>
        <input type="range" min={0} max={duration} value={Math.min(position, duration)} onChange={(event) => seek(event.target.valueAsNumber)}
          aria-label="Позиция на таймлайне" aria-valuetext={formatTime(position)} />
        <div className="legend"><i /> Поза распознана</div>
      </div>
    </section>
    <aside className="insights">
      <h2>Данные разбора</h2>
      <div className="coverage"><ScanLine size={20} /><div><strong>{Math.round(result.pose_coverage * 100)}%</strong><span>кадров с распознанной позой</span></div></div>
      <meter className="coverage-meter" value={result.pose_coverage} min={0} max={1} aria-label="Доля кадров с распознанной позой" />
      <div className="sample-count"><span>Проверено кадров</span><strong>{result.sampled_frames}</strong></div>
      <h3>Подсказки по съёмке</h3>
      {result.recommendations.length ? result.recommendations.map((tip) => (
        <button className="tip" key={`${tip.code}:${tip.timestamp_ms}`} onClick={() => seek(tip.timestamp_ms)}>
          <TriangleAlert size={18} />
          <span><strong>{formatTime(tip.timestamp_ms)}</strong>
            {tip.code === 'keep_body_in_frame' ? 'Встаньте целиком в кадр и обеспечьте равномерное освещение.' : tip.text}</span>
        </button>
      )) : <p className="muted">Подсказок по съёмке нет.</p>}
    </aside>
  </div>
}
