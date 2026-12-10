import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Maximize, Minimize, Pause, Play, TriangleAlert, Volume2, VolumeX } from 'lucide-react'
import { errorMessage, formatTime, getVideo, type PoseResult } from './analysis'
import { AngleChart } from './angle-chart'
import { drawOverlay } from './pose-overlay'

export function PosePlayer({ id, result }: { id: string; result: PoseResult }) {
  const playerPanel = useRef<HTMLElement>(null)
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
  const [mediaDuration, setMediaDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [fullscreen, setFullscreen] = useState(false)
  const [transportError, setTransportError] = useState('')
  const duration = Math.max(1, result.duration_ms)
  const transportDuration = mediaDuration || duration
  const sampleStep = Math.max(1, result.sample_interval_ms)

  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === playerPanel.current)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])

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
    const target = Math.min(transportDuration, Math.max(0, ms))
    if (video.current?.readyState) video.current.currentTime = target / 1000
    setPosition(target)
  }

  async function togglePlay() {
    const player = video.current
    if (!player) return
    setTransportError('')
    if (!player.paused) {
      player.pause()
      return
    }
    try {
      await player.play()
    } catch (error) {
      if (!(error instanceof Error) || error.name !== 'AbortError') setTransportError('Не удалось запустить видео. Попробуйте ещё раз.')
    }
  }

  async function toggleFullscreen() {
    try {
      setTransportError('')
      if (document.fullscreenElement === playerPanel.current) await document.exitFullscreen()
      else await playerPanel.current?.requestFullscreen()
    } catch {
      setTransportError('Полноэкранный просмотр недоступен.')
    }
  }

  function retryVideo() {
    setUrl('')
    setVideoError('')
    setTransportError('')
    setMediaDuration(0)
    setPlaying(false)
    setRevision((value) => value + 1)
  }

  return <div className="result-grid">
    <section className="player" ref={playerPanel} aria-label="Видеостудия">
      <div className="panel-heading">
        <div className="pose-tools">
          <label className="pose-toggle"><input type="checkbox" checked={showPose} onChange={(event) => setShowPose(event.target.checked)} /> Скелет</label>
          <label className="pose-toggle"><input type="checkbox" checked={showTrail} disabled={!showPose} onChange={(event) => setShowTrail(event.target.checked)} /> Траектория кистей</label>
        </div>
        {document.fullscreenEnabled && <button className="icon-button" type="button" onClick={toggleFullscreen}
          aria-label={fullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}>
          {fullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
        </button>}
      </div>
      <div className="video-stage" ref={stage}>
        {url && !videoError && <video ref={video} src={url} muted={muted} playsInline preload="metadata" aria-label="Видео тренировки"
          onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
          onTimeUpdate={(event) => setPosition(Math.round(event.currentTarget.currentTime * 1000))}
          onLoadedMetadata={({ currentTarget }) => {
            setAspect(currentTarget.videoHeight ? currentTarget.videoWidth / currentTarget.videoHeight : 0)
            setMediaDuration(Number.isFinite(currentTarget.duration) ? Math.round(currentTarget.duration * 1000) : 0)
            currentTarget.playbackRate = speed
            if (position) currentTarget.currentTime = Math.min(position / 1000, currentTarget.duration || position / 1000)
          }}
          onError={() => {
            setPlaying(false)
            setVideoError('Не удалось воспроизвести видео. Попробуйте открыть запись ещё раз.')
          }} />}
        {!url && !videoError && <span className="video-label" role="status">Загружаем видео…</span>}
        {videoError && <span className="video-label">Просмотр позы без видео</span>}
        <canvas ref={canvas} aria-hidden="true" />
      </div>
      <div className="timeline">
        {transportError && <p className="notice danger" role="alert">{transportError}</p>}
        {videoError && <div className="notice" role="alert">
          <p>{videoError}</p>
          <button className="button secondary" onClick={retryVideo}>Повторить загрузку видео</button>
        </div>}
        <div className="timeline-label">
          <div className="frame-step">
            <button className="icon-button" aria-label="Назад на шаг анализа" disabled={position <= 0} onClick={() => seek(position - sampleStep)}><ChevronLeft size={18} /></button>
            <button className="icon-button transport-play" aria-label={playing ? 'Пауза' : 'Воспроизвести'} disabled={!url || !!videoError} onClick={togglePlay}>
              {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
            </button>
            <button className="icon-button" aria-label="Вперёд на шаг анализа" disabled={position >= transportDuration} onClick={() => seek(position + sampleStep)}><ChevronRight size={18} /></button>
            <span>{formatTime(position)} / {formatTime(transportDuration)}</span>
          </div>
          <div className="media-options">
            <select aria-label="Скорость воспроизведения" value={speed} onChange={(event) => {
              const next = Number(event.target.value)
              if (video.current) video.current.playbackRate = next
              setSpeed(next)
            }}>
              {[0.25, 0.5, 1, 1.5, 2].map((rate) => <option key={rate} value={rate}>{rate}×</option>)}
            </select>
            <button className="icon-button" aria-label={muted ? 'Включить звук' : 'Выключить звук'} onClick={() => setMuted(!muted)}>
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
          </div>
        </div>
        <div className="timeline-track">
          <div className="segments" aria-hidden="true">
            {result.timeline.map((segment) => <span key={segment.start_ms} style={{
              left: `${(segment.start_ms / transportDuration) * 100}%`,
              width: `${((segment.end_ms - segment.start_ms) / transportDuration) * 100}%`,
            }} />)}
          </div>
          <input type="range" min={0} max={transportDuration} value={Math.min(position, transportDuration)} onChange={(event) => seek(event.target.valueAsNumber)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft' || event.key === 'ArrowDown' || event.key === 'ArrowRight' || event.key === 'ArrowUp') {
                event.preventDefault()
                seek(position + (event.key === 'ArrowRight' || event.key === 'ArrowUp' ? sampleStep : -sampleStep))
              }
            }}
            aria-label="Позиция на таймлайне" aria-valuetext={formatTime(position)} />
        </div>
        <div className="legend"><i /> Поза распознана</div>
      </div>
    </section>
    <aside className="studio-inspector">
      <AngleChart result={result} position={position} duration={transportDuration} aspect={aspect} seek={seek} />
      <p className="coverage-line">Поза найдена в <strong>{result.pose_frames.length} из {result.sampled_frames}</strong> проверенных кадров</p>
      {result.recommendations.length > 0 && <section className="capture-tips">
        <h2>Подсказки по съёмке</h2>
        {result.recommendations.map((tip) => (
          <button className="tip" key={`${tip.code}:${tip.timestamp_ms}`} onClick={() => seek(tip.timestamp_ms)}>
            <TriangleAlert size={18} />
            <span><strong>{formatTime(tip.timestamp_ms)}</strong>
              {tip.code === 'keep_body_in_frame' ? 'Встаньте целиком в кадр и обеспечьте равномерное освещение.' : tip.text}</span>
          </button>
        ))}
      </section>}
    </aside>
  </div>
}
