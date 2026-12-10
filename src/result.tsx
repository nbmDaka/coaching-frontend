import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Activity, ArrowLeft, Clock3, ScanLine, TriangleAlert } from 'lucide-react'
import { confirmUpload, dateFormat, errorMessage, getAnalysis, rememberAnalysis, statusLabels, type Analysis, type Status } from './analysis'
import { PosePlayer } from './pose-player'

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`status status-${status}`}><span />{statusLabels[status]}</span>
}

export function Result() {
  const { id = '' } = useParams()
  return <AnalysisResult key={id} id={id} />
}

const failureMessages: Record<string, string> = {
  invalid_video: 'Не удалось прочитать видео. Попробуйте экспортировать его как MP4 (H.264).',
  no_video_stream: 'В файле нет видеодорожки.',
  no_video_frames: 'В файле нет кадров, пригодных для анализа.',
  unsupported_video_codec: 'Кодек видео не поддерживается. Попробуйте MP4 (H.264).',
  video_too_long: 'Видео длится больше 60 секунд.',
  video_resolution_too_large: 'Размер кадра превышает 4096 пикселей.',
  too_many_frames: 'Видео содержит больше 7200 кадров.',
}

function AnalysisResult({ id }: { id: string }) {
  const location = useLocation()
  const [analysis, setAnalysis] = useState<Analysis>()
  const [loadError, setLoadError] = useState('')
  const [confirmError, setConfirmError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [revision, setRevision] = useState(0)
  const confirmation = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    const refresh = async () => {
      try {
        const data = await getAnalysis(id, controller.signal)
        if (controller.signal.aborted) return
        setAnalysis(data)
        setLoadError('')
        const { sport, movement, status, created_at } = data
        rememberAnalysis({ id, sport, movement, status, created_at })
        if (status === 'queued') timer = window.setTimeout(refresh, 2500)
      } catch (cause) {
        if (!controller.signal.aborted) setLoadError(errorMessage(cause))
      }
    }
    void refresh()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [id, revision])

  useEffect(() => () => confirmation.current?.abort(), [])

  async function retryConfirmation() {
    if (confirmation.current) return
    const controller = new AbortController()
    confirmation.current = controller
    setConfirming(true)
    setConfirmError('')
    try {
      await confirmUpload(id, controller.signal)
      if (!controller.signal.aborted) setRevision((value) => value + 1)
    } catch (cause) {
      if (!controller.signal.aborted) setConfirmError(errorMessage(cause))
    } finally {
      confirmation.current = null
      if (!controller.signal.aborted) setConfirming(false)
    }
  }

  const result = analysis?.result
  return <>
    <Link className="back-to-history" to={location.state?.backTo ?? '/'} state={{ scrollY: location.state?.scrollY }}>
      <ArrowLeft size={17} /> К анализам
    </Link>
    <header className="page-heading result-heading">
      <div>
        <h1>{analysis?.movement ?? 'Результат анализа'}</h1>
        {analysis && <p>{analysis.sport} · {dateFormat.format(new Date(analysis.created_at))}</p>}
      </div>
      {analysis && <StatusBadge status={analysis.status} />}
    </header>
    {loadError ? <div className="panel state-panel" role="alert">
      <TriangleAlert size={26} />
      <h2>Не удалось получить результат</h2>
      <p>{loadError}</p>
      <button className="button secondary" onClick={() => {
        setLoadError('')
        setRevision((value) => value + 1)
      }}>Повторить запрос</button>
    </div> : !analysis ? (
      <div className="panel state-panel" role="status"><Activity size={26} /><h2>Загружаем данные анализа…</h2></div>
    ) : analysis.status === 'uploading' ? (
      <div className="panel state-panel">
        <TriangleAlert size={26} /><h2>Загрузка ожидает подтверждения</h2>
        <p>Если видео уже было загружено, повторите подтверждение.</p>
        {confirmError && <p className="notice danger" role="alert">{confirmError}</p>}
        <button className="button primary" onClick={retryConfirmation} disabled={confirming}>
          {confirming ? 'Подтверждаем…' : 'Подтвердить загрузку'}
        </button>
      </div>
    ) : analysis.status === 'queued' ? (
      <div className="panel state-panel" role="status">
        <Clock3 size={26} /><h2>Видео обрабатывается</h2>
        <p>Результат появится здесь автоматически. К анализу можно вернуться из истории.</p>
        <Link className="button secondary" to="/">К анализам</Link>
      </div>
    ) : analysis.status === 'failed' ? (
      <div className="panel state-panel" role="alert">
        <TriangleAlert size={26} /><h2>Не удалось проанализировать видео</h2>
        <p>{result && 'code' in result ? failureMessages[result.code] ?? 'Попробуйте загрузить другое видео.' : 'Попробуйте загрузить другое видео.'}</p>
        <Link className="button primary" to="/analyses/new">Загрузить видео</Link>
      </div>
    ) : result && 'pose_frames' in result ? (
      <PosePlayer id={id} result={result} />
    ) : (
      <div className="panel state-panel"><ScanLine size={26} /><h2>Данные о позе недоступны</h2></div>
    )}
  </>
}
