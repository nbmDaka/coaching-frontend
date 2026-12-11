import { Pause, Play } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import demo from './auth-demo-poses.json'
import { drawOverlay } from './pose-overlay'

const clip = import.meta.env.BASE_URL + 'auth-demo.mp4'
const poster = import.meta.env.BASE_URL + 'auth-demo-poster.jpg'
const source = 'https://commons.wikimedia.org/wiki/File:Kettlebell_Racked_Squats_(side_view).webm'

const frames = demo.frames.map(({ points, angle }) => ({
  landmarks: points.map(([x, y, visibility]) => ({ x, y, visibility })),
  angle,
}))

export function AuthMotion() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const kneeRef = useRef<HTMLSpanElement>(null)
  const angleRef = useRef<HTMLElement>(null)
  const [playing, setPlaying] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    const canvas = canvasRef.current
    const knee = kneeRef.current
    const angle = angleRef.current
    if (!video || !canvas || !knee || !angle) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let callback: number | undefined

    function paint(time: number) {
      if (!video || !canvas || !knee || !angle || !video.videoWidth) return
      const index = Math.min(Math.round(time * demo.fps), frames.length - 1)
      const pose = frames[index]
      if (!pose) return
      drawOverlay(canvas, video.videoWidth / video.videoHeight, pose.landmarks)
      const point = pose.landmarks[25]
      knee.hidden = pose.angle === null || !point
      if (!knee.hidden) {
        knee.style.left = `${point.x * 100}%`
        knee.style.top = `${point.y * 100}%`
      }
      const value = pose.angle === null ? '—' : `${pose.angle}°`
      if (angle.textContent !== value) angle.textContent = value
    }

    function paintCurrentFrame() {
      if (video) paint(video.currentTime)
    }

    function queueFrame() {
      if (!video || video.paused || callback !== undefined) return
      callback = video.requestVideoFrameCallback((_now, frame) => {
        callback = undefined
        paint(frame.mediaTime)
        queueFrame()
      })
    }

    function cancelFrame() {
      if (callback === undefined) return
      video?.cancelVideoFrameCallback(callback)
      callback = undefined
    }

    function respectMotionPreference() {
      if (reducedMotion.matches) video?.pause()
    }

    const frameEvent = typeof video.requestVideoFrameCallback === 'function' ? 'playing' : 'timeupdate'
    const onFrame = frameEvent === 'playing' ? queueFrame : paintCurrentFrame
    const observer = new ResizeObserver(paintCurrentFrame)
    observer.observe(canvas)
    video.addEventListener(frameEvent, onFrame)
    video.addEventListener('loadeddata', paintCurrentFrame)
    video.addEventListener('seeked', paintCurrentFrame)
    video.addEventListener('pause', cancelFrame)
    reducedMotion.addEventListener('change', respectMotionPreference)

    if (!reducedMotion.matches) void video.play().catch(() => {})
    return () => {
      observer.disconnect()
      cancelFrame()
      video.removeEventListener(frameEvent, onFrame)
      video.removeEventListener('loadeddata', paintCurrentFrame)
      video.removeEventListener('seeked', paintCurrentFrame)
      video.removeEventListener('pause', cancelFrame)
      reducedMotion.removeEventListener('change', respectMotionPreference)
      video.pause()
    }
  }, [])

  function togglePlayback() {
    const video = videoRef.current
    if (!video) return
    if (video.paused) void video.play().catch(() => {})
    else video.pause()
  }

  return <figure className="auth-visual">
    <div className="auth-demo">
      <figcaption className="auth-demo-caption">
        <div>
          <span>Демонстрация анализа</span>
          <strong>Приседание с гирей</strong>
        </div>
        <button className="auth-demo-play" type="button" disabled={failed} onClick={togglePlayback}
          aria-label={playing ? 'Приостановить демонстрацию' : 'Воспроизвести демонстрацию'}>
          {playing ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
        </button>
      </figcaption>
      <div className="auth-demo-frame">
        <video ref={videoRef} src={clip} poster={poster} muted loop playsInline preload="auto" aria-hidden="true"
          onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)} onError={() => setFailed(true)} />
        <canvas ref={canvasRef} aria-hidden="true" />
        <span className="auth-demo-knee" ref={kneeRef} hidden aria-hidden="true" />
      </div>
      <div className="auth-demo-details">
        <span className="auth-demo-metric">Угол в колене <strong ref={angleRef}>—</strong></span>
        <small className="auth-demo-credit">
          <a href={source} target="_blank" rel="noreferrer">Фрагмент видео Taco Fleur</a>
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer">CC BY-SA 4.0</a>
        </small>
      </div>
    </div>
  </figure>
}
