import { StrictMode, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, matchPath, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Activity, ArrowRight, Clapperboard, ListVideo, Search, Upload, Video, X } from 'lucide-react'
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
  const visible = entries.filter((entry) => matchesFilter(entry.status, filter) &&
    [entry.movement, entry.sport, entry.fileName].some((value) => value?.toLocaleLowerCase().includes(search)))

  return <>
    <header className="library-heading">
      <h1 id="library-title">Анализы</h1>
    </header>
    <section className="history" aria-labelledby="library-title">
      {entries.length > 0 && <div className="history-toolbar">
        <div className="history-search">
          <label htmlFor="record-search">Поиск по записям</label>
          <div className="history-search-field">
            <Search size={19} aria-hidden="true" />
            <input id="record-search" ref={filterRef} type="search" value={query} onChange={(event) => updateParam('q', event.target.value)}
              placeholder="Движение, спорт или файл" />
            {query && <button type="button" className="icon-button" aria-label="Очистить поиск" onClick={() => {
              updateParam('q', '')
              filterRef.current?.focus()
            }}><X size={18} aria-hidden="true" /></button>}
          </div>
        </div>
        <div className="history-filterbar">
          <div className="history-filters" role="group" aria-label="Статус анализа">
            {filters.map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={filter === value} onClick={() => updateParam('status', value === 'all' ? '' : value)}>
                {label}
              </button>
            ))}
          </div>
          <span className="history-count" role="status">Показано {visible.length} из {entries.length}</span>
        </div>
      </div>}
      {refreshError && <p className="notice" role="status">Не удалось обновить статус. Показываем последнее состояние.</p>}
      {visible.length === 0 ? (
        <div className="empty">
          <div>
            <h2>{entries.length ? 'Записи не найдены' : 'Записей пока нет'}</h2>
            {entries.length > 0 ? <button type="button" className="button secondary" onClick={() => {
              const next = new URLSearchParams(params)
              next.delete('status')
              next.delete('q')
              setParams(next, { replace: true })
              filterRef.current?.focus()
            }}>Сбросить фильтры</button> : <Link to="/analyses/new" className="button primary">Загрузить видео</Link>}
          </div>
        </div>
      ) : <>
        <div className="history-columns record-row" aria-hidden="true">
          <span>Запись</span><span>Вид спорта</span><span>Добавлено</span><span>Статус</span>
        </div>
        <ul className="history-list">
          {visible.map((entry) => (
            <li key={entry.id}>
              <AnalysisLink className="analysis-row record-row" id={entry.id} backTo={backTo}>
                <div className="record-main">
                  <AnalysisThumbnail entry={entry} />
                  <div className="record-identity">
                    <strong>{entry.movement}</strong>
                    {entry.fileName && <span className="record-file">{entry.fileName}</span>}
                  </div>
                </div>
                <span className="record-sport">{entry.sport}</span>
                <time className="record-date" dateTime={entry.created_at}>{dateFormat.format(new Date(entry.created_at))}</time>
                <div className="record-status"><StatusBadge status={entry.status} /></div>
                <ArrowRight className="record-open" size={18} aria-hidden="true" />
              </AnalysisLink>
            </li>
          ))}
        </ul>
      </>}
    </section>
  </>
}

function App() {
  const { pathname } = useLocation()
  const isLive = Boolean(matchPath('/live', pathname))
  const inAnalysis = matchPath('/analyses/:id', pathname) && !matchPath('/analyses/new', pathname)
  return <div className="workspace">
    <header className="workspace-navigation">
      <Link className="brand" to="/"><span><Activity size={23} aria-hidden="true" /></span><strong>Motion Intelligence</strong></Link>
      <nav aria-label="Основная навигация">
        <Link to="/" aria-current={pathname === '/' ? 'page' : inAnalysis ? 'location' : undefined}>
          <ListVideo size={19} aria-hidden="true" /> Анализы
        </Link>
        <NavLink to="/analyses/new"><Upload size={18} aria-hidden="true" /> Загрузка</NavLink>
        <NavLink to="/live"><Video size={18} aria-hidden="true" /> Live</NavLink>
      </nav>
    </header>
    <main className={isLive ? 'live-main' : pathname === '/' ? 'shell library-shell' : 'shell'}>
      <Routes>
        <Route path="/" element={<History />} />
        <Route path="/analyses/new" element={<UploadForm />} />
        <Route path="/analyses/:id" element={<Result />} />
        <Route path="/live" element={<Suspense fallback={<p className="live-loading" role="status">Открываем Live…</p>}><Live /></Suspense>} />
        <Route path="*" element={<div className="page-heading"><h1>Страница не найдена</h1><Link className="button secondary" to="/">К анализам</Link></div>} />
      </Routes>
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>)
