import { StrictMode, lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Activity, ArrowRight, Camera, Clapperboard, Film, Play, Search, Upload } from 'lucide-react'
import { dateFormat, getAnalysis, getVideo, readHistory, rememberAnalysis, type AnalysisEntry, type Status } from './analysis'
import { Result, StatusBadge } from './result'
import { UploadForm } from './upload-form'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-800.css'
import '@fontsource/inter/cyrillic-400.css'
import '@fontsource/inter/cyrillic-600.css'
import '@fontsource/inter/cyrillic-800.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import './style.css'

const Live = lazy(() => import('./live'))

const filters = [
  { value: 'all', label: 'Все' },
  { value: 'pending', label: 'В работе' },
  { value: 'completed', label: 'Готовые' },
  { value: 'failed', label: 'С ошибками' },
] as const
type Filter = typeof filters[number]['value']

function matchesFilter(status: Status, filter: Filter) {
  if (filter === 'all') return true
  if (filter === 'pending') return status === 'queued' || status === 'uploading'
  return status === filter
}

function AnalysisThumbnail({ entry }: { entry: AnalysisEntry }) {
  const container = useRef<HTMLDivElement>(null)
  const [preview, setPreview] = useState('')
  useEffect(() => {
    if (entry.status !== 'completed' || !container.current) return
    const controller = new AbortController()
    const observer = new IntersectionObserver(([item]) => {
      if (!item.isIntersecting) return
      observer.disconnect()
      getVideo(entry.id, controller.signal).then(({ url }) => {
        if (!controller.signal.aborted) setPreview(`${url}#t=0.1`)
      }).catch(() => {
        // Keep the video icon when a frame cannot be loaded.
      })
    }, { rootMargin: '100px' })
    observer.observe(container.current)
    return () => {
      controller.abort()
      observer.disconnect()
    }
  }, [entry.id, entry.status])

  return <div className="record-frame" ref={container} aria-hidden="true">
    {preview ? <video src={preview} preload="metadata" muted playsInline onError={() => setPreview('')} /> : <Clapperboard size={30} strokeWidth={1.4} />}
    {preview && <span><Play size={15} fill="currentColor" /></span>}
  </div>
}

function SportsHome() {
  return <header className="sports-home">
    <div className="sports-intro">
      <h1><span>Анализ</span> <span>движения</span></h1>
      <p>Загрузите запись тренировки или включите камеру, чтобы увидеть движение по кадрам.</p>
      <div className="sports-actions">
        <Link className="button primary" to="/analyses/new"><Upload size={18} /> Загрузить видео</Link>
        <Link className="button secondary" to="/live"><Camera size={18} /> Live-камера</Link>
      </div>
    </div>
    <div className="sports-image" aria-hidden="true" />
  </header>
}

function History() {
  const [entries, setEntries] = useState(readHistory)
  const [refreshError, setRefreshError] = useState(false)
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    const refresh = async () => {
      const pending = readHistory().filter(({ status }) => status === 'queued')
      if (!pending.length) {
        setEntries(readHistory())
        setRefreshError(false)
        return
      }
      const results = await Promise.allSettled(pending.map(({ id }) => getAnalysis(id, controller.signal)))
      if (controller.signal.aborted) return
      for (const result of results) {
        if (result.status === 'fulfilled') {
          const { id, sport, movement, status, created_at } = result.value
          rememberAnalysis({ id, sport, movement, status, created_at })
        }
      }
      setEntries(readHistory())
      setRefreshError(results.some(({ status }) => status === 'rejected'))
      if (readHistory().some(({ status }) => status === 'queued')) {
        timer = window.setTimeout(refresh, 4000)
      }
    }
    let timer: number | undefined
    void refresh()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [])

  const search = query.trim().toLocaleLowerCase()
  const visible = entries.filter((entry) => matchesFilter(entry.status, filter) &&
    [entry.movement, entry.sport, entry.fileName].some((value) => value?.toLocaleLowerCase().includes(search)))
  return <>
    <SportsHome />
    <section className="history" aria-labelledby="history-title">
      <h2 className="history-title" id="history-title">История анализов</h2>
      {entries.length > 0 && <>
        <div className="history-toolbar">
          <div className="history-filters" role="group" aria-label="Статус анализа">
            {filters.map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>
                {label}
                {value === 'all' && <span>{entries.length}</span>}
              </button>
            ))}
          </div>
          <label className="history-search">
            <Search size={17} />
            <input type="search" value={query} onChange={(event) => setQuery(event.target.value)}
              placeholder="Поиск по записям" aria-label="Поиск по записям" />
          </label>
        </div>
      </>}
      {refreshError && <p className="notice" role="status">Не удалось обновить статус. Показываем последнее состояние.</p>}
      {visible.length === 0 ? (
        <div className="empty">
          <span className="empty-icon"><Film size={30} strokeWidth={1.5} /></span>
          <div>
            <h2>{entries.length ? 'Записи не найдены' : 'Здесь появятся ваши разборы'}</h2>
            <p>{entries.length ? 'Измените запрос или выберите другой статус.' : 'Загрузите видео тренировки в MP4, MOV или WebM.'}</p>
          </div>
        </div>
      ) : (
        <ul className="history-list">
          {visible.map((entry) => (
            <li key={entry.id}>
              <Link className="analysis-card" to={`/analyses/${entry.id}`}>
                <AnalysisThumbnail entry={entry} />
                <div className="record-info">
                  <div className="record-title">
                    <strong>{entry.movement}</strong><ArrowRight size={18} />
                  </div>
                  <span>{entry.sport}</span>
                  <div className="record-meta">
                    <time dateTime={entry.created_at}>{dateFormat.format(new Date(entry.created_at))}</time>
                    <StatusBadge status={entry.status} />
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  </>
}

function App() {
  const { pathname } = useLocation()
  const isLive = pathname === '/live'
  return <>
    <header className="workspace-bar">
      <div className="top-inner">
        <Link className="brand" to="/"><span><Activity size={23} /></span><strong>Motion Intelligence</strong></Link>
        <nav aria-label="Основная навигация">
          <NavLink end to="/" className={pathname.startsWith('/analyses/') && pathname !== '/analyses/new' ? 'section-active' : undefined}>Анализы</NavLink>
          <NavLink to="/analyses/new">Загрузка</NavLink>
          <NavLink to="/live">Live</NavLink>
        </nav>
      </div>
    </header>
    <main className={isLive ? 'live-main' : 'shell'}>
      <Routes>
        <Route path="/" element={<History />} />
        <Route path="/analyses/new" element={<UploadForm />} />
        <Route path="/analyses/:id" element={<Result />} />
        <Route path="/live" element={<Suspense fallback={<p className="live-loading" role="status">Открываем Live…</p>}><Live /></Suspense>} />
        <Route path="*" element={<div className="page-heading"><h1>Страница не найдена</h1><Link className="button secondary" to="/">К анализам</Link></div>} />
      </Routes>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>)
