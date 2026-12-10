import { StrictMode, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Activity, ArrowRight, Camera, Clapperboard, Search, Upload } from 'lucide-react'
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
  </div>
}

function SportsHome() {
  return <header className="sports-home">
    <div className="sports-intro">
      <h1><span>Анализ</span> <span>движения</span></h1>
      <div className="sports-actions">
        <Link className="button primary" to="/analyses/new"><Upload size={18} /> Загрузить видео</Link>
        <Link className="button secondary" to="/live"><Camera size={18} /> Live</Link>
      </div>
    </div>
    <div className="sports-image" aria-hidden="true" />
  </header>
}

function AnalysisLink({ id, className, backTo, children }: {
  id: string
  className: string
  backTo: string
  children: ReactNode
}) {
  const navigate = useNavigate()
  const to = `/analyses/${id}`
  return <Link className={className} to={to} onClick={(event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(to, { state: { backTo, scrollY: window.scrollY } })
    window.scrollTo(0, 0)
  }}>{children}</Link>
}

function History() {
  const [entries, setEntries] = useState(readHistory)
  const [refreshError, setRefreshError] = useState(false)
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const filter = filters.find(({ value }) => value === params.get('status'))?.value ?? 'all'
  const query = params.get('q') ?? ''
  const filterRef = useRef<HTMLInputElement>(null)
  const latest = entries[0]
  const backTo = location.pathname + location.search
  const backScroll = Number(location.state?.scrollY) || 0

  useEffect(() => {
    if (!backScroll) return
    const animation = requestAnimationFrame(() => window.scrollTo(0, backScroll))
    return () => cancelAnimationFrame(animation)
  }, [backScroll])

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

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
  const filtering = filter !== 'all' || Boolean(search)
  const visible = entries.filter((entry) => matchesFilter(entry.status, filter) &&
    (filtering || entry.id !== latest?.id) &&
    [entry.movement, entry.sport, entry.fileName].some((value) => value?.toLocaleLowerCase().includes(search)))
  return <>
    {latest ? <>
      <header className="library-heading">
        <h1>Анализы</h1>
        <Link to="/analyses/new" className="button primary"><Upload size={17} /> Загрузить видео</Link>
      </header>
      <section className="recent" aria-labelledby="recent-title">
        <AnalysisLink className="recent-link" id={latest.id} backTo={backTo}>
          <AnalysisThumbnail entry={latest} />
          <div className="recent-info">
            <h2 id="recent-title">Последняя запись</h2>
            <strong>{latest.movement}</strong>
            <div className="record-meta"><span>{latest.sport}</span><time dateTime={latest.created_at}>{dateFormat.format(new Date(latest.created_at))}</time></div>
            <StatusBadge status={latest.status} />
            <span className="recent-open">{latest.status === 'completed' ? 'Открыть разбор' : 'Открыть запись'} <ArrowRight size={18} /></span>
          </div>
        </AnalysisLink>
      </section>
    </> : <SportsHome />}
    {(entries.length !== 1 || filtering) && <section className="history" aria-labelledby="history-title">
      <h2 className="history-title" id="history-title">История анализов</h2>
      {entries.length > 0 && <>
        <div className="history-toolbar">
          <div className="history-filters" role="group" aria-label="Статус анализа">
            {filters.map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={filter === value} onClick={() => updateParam('status', value === 'all' ? '' : value)}>
                {label}
                {value === 'all' && <span>{entries.length}</span>}
              </button>
            ))}
          </div>
          <label className="history-search">
            <Search size={17} />
            <input ref={filterRef} type="search" value={query} onChange={(event) => updateParam('q', event.target.value)}
              placeholder="Поиск по записям" aria-label="Поиск по записям" />
          </label>
        </div>
      </>}
      {refreshError && <p className="notice" role="status">Не удалось обновить статус. Показываем последнее состояние.</p>}
      {visible.length === 0 ? (
        <div className="empty">
          <div>
            <h2>{entries.length ? 'Записи не найдены' : 'Здесь появятся ваши разборы'}</h2>
            {entries.length > 0 && <button type="button" className="button secondary" onClick={() => {
              setParams({}, { replace: true })
              filterRef.current?.focus()
            }}>Сбросить фильтры</button>}
          </div>
        </div>
      ) : (
        <ul className="history-list">
          {visible.map((entry) => (
            <li key={entry.id}>
              <AnalysisLink className="analysis-card" id={entry.id} backTo={backTo}>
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
              </AnalysisLink>
            </li>
          ))}
        </ul>
      )}
    </section>}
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
