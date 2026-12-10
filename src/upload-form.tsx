import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { FileVideo, Upload, X } from 'lucide-react'
import { confirmUpload, createAnalysis, errorMessage, rememberAnalysis, uploadVideo, type AnalysisEntry } from './analysis'

const formats: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' }
const maxSize = 500 * 1024 * 1024

export function UploadForm() {
  const navigate = useNavigate()
  const [file, setFile] = useState<File>()
  const [preview, setPreview] = useState('')
  const [error, setError] = useState('')
  const [fileError, setFileError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<number>()
  const [dragging, setDragging] = useState(false)
  const [previewError, setPreviewError] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)

  useEffect(() => {
    if (!file) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(file)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [file])

  useEffect(() => () => request.current?.abort(), [])

  function select(candidate: File | undefined) {
    if (!candidate || busy) return
    const extension = candidate.name.split('.').pop()?.toLowerCase() ?? ''
    if (!Object.hasOwn(formats, extension) || candidate.size < 1 || candidate.size > maxSize) {
      setFileError('Выберите непустое видео MP4, MOV или WebM размером до 500 МБ.')
      return
    }
    setError('')
    setFileError('')
    setPreviewError(false)
    setFile(candidate)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (request.current) return
    const data = new FormData(event.currentTarget)
    const sport = String(data.get('sport')).trim()
    const movement = String(data.get('movement')).trim()
    const encoder = new TextEncoder()
    if (!sport || !movement || encoder.encode(sport).length > 80 || encoder.encode(movement).length > 120) {
      setError('Укажите вид спорта и движение короткими названиями.')
      return
    }
    if (!file) {
      setFileError('Выберите видео для анализа.')
      return
    }
    const extension = file.name.split('.').pop()!.toLowerCase()
    const controller = new AbortController()
    request.current = controller
    setError('')
    setBusy(true)
    setProgress(0)
    try {
      const slot = await createAnalysis(sport, movement, formats[extension], controller.signal)
      await uploadVideo(slot.upload, file, setProgress, controller.signal)
      const entry: AnalysisEntry = {
        id: slot.id, sport, movement, status: 'uploading',
        created_at: new Date().toISOString(), fileName: file.name,
      }
      rememberAnalysis(entry)
      try {
        const { status } = await confirmUpload(slot.id, controller.signal)
        rememberAnalysis({ ...entry, status })
      } finally {
        // The result screen can retry confirmation without uploading the file again.
        if (!controller.signal.aborted) navigate(`/analyses/${slot.id}`)
      }
    } catch (cause) {
      if (!controller.signal.aborted) setError(errorMessage(cause))
    } finally {
      request.current = null
      if (!controller.signal.aborted) setBusy(false)
    }
  }

  return <div className="form-page">
    <header className="page-heading">
      <h1>Новый анализ</h1>
    </header>
    <form className="upload-form" onSubmit={submit}>
      <div className="upload-field">
        <input id="video-file" ref={input} type="file" className="visually-hidden" aria-label="Выбрать видео"
          aria-invalid={!!fileError} aria-describedby={fileError ? 'file-error' : undefined}
          accept=".mp4,.mov,.webm,video/mp4,video/quicktime,video/webm" disabled={busy}
          onChange={(event) => {
            select(event.currentTarget.files?.[0])
            event.currentTarget.value = ''
          }} />
        {file ? (
          <div className="selection">
            {preview && !previewError && <video src={preview} controls playsInline preload="metadata"
              onError={() => setPreviewError(true)}
              onLoadedMetadata={(event) => {
                const duration = event.currentTarget.duration
                if (Number.isFinite(duration) && duration > 60) {
                  setFile(undefined)
                  setFileError('Длительность видео должна быть до 60 секунд.')
                }
              }} />}
            {previewError && <p className="muted">Браузер не поддерживает предпросмотр этого видео.</p>}
            <div className="selected-file">
              <FileVideo size={20} /><span>{file.name}</span>
              <button type="button" className="icon-button" aria-label="Убрать файл" disabled={busy}
                onClick={() => { setFile(undefined); setFileError(''); input.current?.focus() }}><X size={18} /></button>
            </div>
          </div>
        ) : (
          <label htmlFor="video-file" className={`drop-zone ${dragging ? 'dragging' : ''}`}
            onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              select(event.dataTransfer.files[0])
            }}>
            <strong><Upload size={19} /> Выбрать видео</strong>
            <span>MP4, MOV, WebM · до 60 секунд и 500 МБ</span>
            <span className="drop-hint">Можно перетащить файл сюда</span>
          </label>
        )}
        {fileError && <p id="file-error" className="notice danger file-error" role="alert">{fileError}</p>}
      </div>
      <section className="upload-settings">
        <h2>О тренировке</h2>
        <div className="fields">
          <label>Вид спорта<input name="sport" placeholder="Например, фитнес" required maxLength={80} disabled={busy} /></label>
          <label>Движение<input name="movement" placeholder="Например, приседание" required maxLength={120} disabled={busy} /></label>
        </div>
        {error && <p className="notice danger" role="alert">{error}</p>}
        {busy && <div className="upload-progress" role="status">
          <progress max={100} value={progress} aria-label="Прогресс загрузки" />
          <span>{progress === 100 ? 'Подтверждаем загрузку…' : `Загрузка видео · ${progress}%`}</span>
        </div>}
        <div className="form-actions">
          <button type="submit" className="button primary" disabled={busy || !file}><Upload size={17} /> Запустить анализ</button>
          <Link to="/" className="button secondary">Отмена</Link>
        </div>
      </section>
    </form>
  </div>
}
