import { useEffect, useRef, useState } from 'react'
import { Camera, Maximize, Minimize, VideoOff } from 'lucide-react'
import { PoseLandmarker } from '@mediapipe/tasks-vision'
import wasmLoaderPath from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import wasmBinaryPath from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'
import { drawOverlay } from './pose-overlay'

const modelAssetPath = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

export default function Live() {
  const studio = useRef<HTMLElement>(null)
  const camera = useRef<HTMLVideoElement>(null)
  const overlay = useRef<HTMLCanvasElement>(null)
  const session = useRef<{ cancelled: boolean; stop: () => void } | null>(null)
  const [state, setState] = useState<'idle' | 'starting' | 'running'>('idle')
  const [detected, setDetected] = useState(false)
  const [message, setMessage] = useState('')
  const [fullscreen, setFullscreen] = useState(false)

  useEffect(() => {
    const onFullscreen = () => setFullscreen(document.fullscreenElement === studio.current)
    document.addEventListener('fullscreenchange', onFullscreen)
    return () => {
      session.current?.stop()
      document.removeEventListener('fullscreenchange', onFullscreen)
    }
  }, [])

  function stop() {
    session.current?.stop()
    session.current = null
    setDetected(false)
    setState('idle')
  }

  async function start() {
    const video = camera.current
    const canvas = overlay.current
    if (session.current || !video || !canvas) return
    setMessage('')
    setState('starting')
    let stream: MediaStream | undefined
    let model: PoseLandmarker | undefined
    let animation = 0
    const work = {
      cancelled: false,
      stop() {
        work.cancelled = true
        cancelAnimationFrame(animation)
        stream?.getTracks().forEach((track) => track.stop())
        model?.close()
        video.srcObject = null
        drawOverlay(canvas, 1)
      },
    }
    session.current = work

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 960 }, height: { ideal: 540 } } })
      if (work.cancelled) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      for (const track of stream.getVideoTracks()) {
        track.addEventListener('ended', () => {
          if (work.cancelled) return
          stop()
          setMessage('Камера отключилась. Подключите её и попробуйте снова.')
        })
      }
      video.srcObject = stream
      await video.play()
      if (work.cancelled) return
      model = await PoseLandmarker.createFromOptions({ wasmLoaderPath, wasmBinaryPath }, {
        baseOptions: { modelAssetPath },
        runningMode: 'VIDEO',
        numPoses: 1,
      })
      if (work.cancelled) {
        model.close()
        return
      }
      setState('running')
      let lastFrame = -1
      let lastDetection = 0
      const tick = (now: number) => {
        if (work.cancelled || !model) return
        if (video.readyState >= 2 && video.currentTime !== lastFrame && now - lastDetection >= 65) {
          lastFrame = video.currentTime
          lastDetection = now
          try {
            const points = model.detectForVideo(video, now).landmarks[0]
            drawOverlay(canvas, video.videoWidth / video.videoHeight, points)
            setDetected(Boolean(points))
          } catch {
            stop()
            setMessage('Распознавание прервалось. Запустите камеру снова.')
            return
          }
        }
        animation = requestAnimationFrame(tick)
      }
      animation = requestAnimationFrame(tick)
    } catch (error) {
      if (work.cancelled) return
      stop()
      const name = error instanceof Error ? error.name : ''
      setMessage(name === 'NotAllowedError'
        ? 'Разрешите доступ к камере в браузере и попробуйте снова.'
        : 'Не удалось открыть камеру или загрузить модель распознавания.')
    }
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === studio.current) await document.exitFullscreen()
      else await studio.current?.requestFullscreen()
    } catch {
      setMessage('Полноэкранный режим недоступен в этом браузере.')
    }
  }

  return <section className="live-studio" ref={studio}>
    <header className="live-bar">
      <h1>Live-анализ</h1>
      <span className={`live-indicator ${state === 'running' && detected ? 'is-detected' : ''}`}>
        {state === 'running' ? detected ? 'Поза распознана' : 'Поза вне кадра' : state === 'starting' ? 'Подключение' : 'Камера выключена'}
      </span>
      {document.fullscreenEnabled && <button type="button" className="icon-button" onClick={toggleFullscreen}
        aria-label={fullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}>{fullscreen ? <Minimize size={20} /> : <Maximize size={20} />}</button>}
    </header>
    <div className="live-viewport">
      <video ref={camera} autoPlay playsInline muted aria-label="Изображение с камеры" />
      <canvas ref={overlay} aria-hidden="true" />
      <div className="live-reticle" aria-hidden="true"><i /><i /><i /><i /></div>
      {state !== 'running' && <div className="live-prompt">
        <Camera size={30} />
        <p>{state === 'starting' ? 'Подключаем камеру и загружаем модель…' : 'Встаньте так, чтобы тело целиком попадало в кадр.'}</p>
        {state === 'idle' && <button className="button primary" onClick={start}><Camera size={18} /> Включить камеру</button>}
      </div>}
    </div>
    <footer className="live-footer">
      <p role={message ? 'alert' : undefined}>{message || 'Видео обрабатывается в браузере и не отправляется на сервер.'}</p>
      {state !== 'idle' && <button className="button secondary" onClick={stop}><VideoOff size={18} /> Выключить камеру</button>}
    </footer>
  </section>
}
