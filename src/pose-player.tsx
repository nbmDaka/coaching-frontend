import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Clapperboard, ScanLine, TriangleAlert } from 'lucide-react'
import { errorMessage, getVideo, type PoseResult } from './analysis'
import { AngleChart } from './angle-chart'
import { drawOverlay } from './pose-overlay'

function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.${Math.floor(ms / 100) % 10}`
}

export function PosePlayer({ id, result }: { id: string; result: PoseResult }) {
  const stage = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [url, setUrl] = useState('')
  const [videoError, setVideoError] = useState('')
  const [revision, setRevision] = useState(0)
  const [showPose, setShowPose] = useState(true)
  const [showTrail, setShowTrail] = useState(false)
  const [position, setPosition] = useState(0)
  const [aspect, setAspect] = useState(0)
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
    if (!overlay || !container) return
    let animation: number

    const draw = () => {
      const ms = player ? player.currentTime * 1000 : position
      const frame = result.pose_frames.findLast((frame) => frame.timestamp_ms <= ms)
      const ratio = player?.videoWidth ? player.videoWidth / player.videoHeight : aspect || 16 / 9
      const points = showPose && (!player || player.videoWidth) && frame &&
        ms - frame.timestamp_ms < result.sample_interval_ms ? frame.landmarks : undefined
      const segment = showTrail ? result.timeline.find(({ start_ms, end_ms }) => ms >= start_ms && ms <= end_ms) : undefined
      const trail = segment ? result.pose_frames.filter(({ timestamp_ms }) =>
        timestamp_ms >= Math.max(segment.start_ms, ms - 900) && timestamp_ms <= ms) : []
      drawOverlay(overlay, ratio, points, trail)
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
  }, [aspect, position, result, showPose, showTrail, url, videoError])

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
        <div className="pose-tools">
          <label className="pose-toggle"><input type="checkbox" checked={showPose} onChange={(event) => setShowPose(event.target.checked)} /> Скелет</label>
          <label className="pose-toggle"><input type="checkbox" checked={showTrail} disabled={!showPose} onChange={(event) => setShowTrail(event.target.checked)} /> Траектория кистей</label>
        </div>
      </div>
      <div className="video-stage" ref={stage}>
        {url && !videoError && <video ref={video} src={url} controls playsInline preload="metadata"
          onTimeUpdate={(event) => setPosition(Math.round(event.currentTarget.currentTime * 1000))}
          onLoadedMetadata={(event) => setAspect(event.currentTarget.videoWidth / event.currentTarget.videoHeight)}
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
        <div className="timeline-label">
          <strong>Таймлайн</strong>
          <div className="frame-step">
            <button className="icon-button" aria-label="Назад на шаг анализа" onClick={() => seek(Math.max(0, position - result.sample_interval_ms))}><ChevronLeft size={17} /></button>
            <span>{formatTime(position)} / {formatTime(duration)}</span>
            <button className="icon-button" aria-label="Вперёд на шаг анализа" onClick={() => seek(Math.min(duration, position + result.sample_interval_ms))}><ChevronRight size={17} /></button>
          </div>
        </div>
        <div className="timeline-track">
          <div className="segments" aria-hidden="true">
            {result.timeline.map((segment) => <span key={segment.start_ms} style={{
              left: `${(segment.start_ms / duration) * 100}%`,
              width: `${((segment.end_ms - segment.start_ms) / duration) * 100}%`,
            }} />)}
          </div>
          <input type="range" min={0} max={duration} value={Math.min(position, duration)} onChange={(event) => seek(event.target.valueAsNumber)}
            aria-label="Позиция на таймлайне" aria-valuetext={formatTime(position)} />
        </div>
        <div className="legend"><i /> Поза распознана</div>
      </div>
    </section>
    <aside className="studio-inspector">
      <AngleChart result={result} position={position} aspect={aspect} seek={seek} />
      <section className="insights" aria-label="Данные разбора">
      <div className="coverage"><ScanLine size={21} /><div><strong>{Math.round(result.pose_coverage * 100)}%</strong><span>кадров с распознанной позой</span></div></div>
      <div className="sample-count"><strong>{result.sampled_frames}</strong><span>кадров проверено</span></div>
      <div className="capture-tips">
        <h2>Подсказки по съёмке</h2>
        {result.recommendations.length ? result.recommendations.map((tip) => (
          <button className="tip" key={`${tip.code}:${tip.timestamp_ms}`} onClick={() => seek(tip.timestamp_ms)}>
            <TriangleAlert size={18} />
            <span><strong>{formatTime(tip.timestamp_ms)}</strong>
              {tip.code === 'keep_body_in_frame' ? 'Встаньте целиком в кадр и обеспечьте равномерное освещение.' : tip.text}</span>
          </button>
        )) : <p className="muted">Подсказок по съёмке нет.</p>}
      </div>
      </section>
    </aside>
  </div>
}
