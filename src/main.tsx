import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { Activity, ArrowUpRight, Clapperboard, Film, ListVideo, Plus, Search, Upload } from 'lucide-react'
import { dateFormat, getAnalysis, readHistory, rememberAnalysis, type Status } from './analysis'
import { Result, StatusBadge } from './result'
import { UploadForm } from './upload-form'
import './style.css'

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
    <header className="page-heading heading-actions">
      <div>
        <h1>Анализы</h1>
        <p>Записи тренировок и результаты разбора.</p>
      </div>
      <Link className="button primary" to="/analyses/new"><Plus size={19} /> Новый анализ</Link>
    </header>
    <section className="history" aria-label="История анализов">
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
      <div className="history-columns" aria-hidden="true"><span>Запись</span><span>Дата</span><span>Статус</span><span /></div>
      {refreshError && <p className="notice" role="status">Не удалось обновить статус. Показываем последнее состояние.</p>}
      {visible.length === 0 ? (
        <div className="empty">
          <span className="empty-icon"><Film size={25} strokeWidth={1.5} /></span>
          <h2>{entries.length ? 'Записи не найдены' : 'Здесь пока нет анализов'}</h2>
          <p>{entries.length ? 'Измените запрос или выберите другой статус.' : 'Загрузите видео тренировки, чтобы начать первый разбор.'}</p>
        </div>
      ) : (
        <ul className="history-list">
          {visible.map((entry) => (
            <li key={entry.id}>
              <Link to={`/analyses/${entry.id}`}>
                <div className="row-record">
                  <span className="row-icon"><Clapperboard size={19} /></span>
                  <div className="row-main">
                    <strong>{entry.movement}</strong>
                    <span>{entry.sport}{entry.fileName && ` · ${entry.fileName}`}</span>
                  </div>
                </div>
                <time dateTime={entry.created_at}>{dateFormat.format(new Date(entry.created_at))}</time>
                <StatusBadge status={entry.status} />
                <ArrowUpRight className="row-arrow" size={16} />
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
  const isUpload = pathname === '/analyses/new'
  const isAnalysis = pathname.startsWith('/analyses/') && !isUpload
  return <div className="workspace">
    <aside className="sidebar">
      <Link className="brand" to="/"><span><Activity size={22} /></span><strong>Motion <em>Intelligence</em></strong></Link>
      <nav aria-label="Основная навигация">
        <NavLink end to="/" className={isAnalysis ? 'section-active' : undefined}><ListVideo size={18} /> Анализы</NavLink>
        <NavLink to="/analyses/new"><Upload size={18} /> Загрузка</NavLink>
      </nav>
    </aside>
    <div className="workspace-main">
      <header className="workspace-bar">
        {isUpload || isAnalysis ? <>
          <Link to="/">Анализы</Link><span className="breadcrumb-divider" aria-hidden="true">/</span>
          <span>{isUpload ? 'Новый анализ' : 'Результат'}</span>
        </> : <span>Анализы</span>}
      </header>
      <main className="shell">
      <Routes>
        <Route path="/" element={<History />} />
        <Route path="/analyses/new" element={<UploadForm />} />
        <Route path="/analyses/:id" element={<Result />} />
        <Route path="*" element={<div className="page-heading"><h1>Страница не найдена</h1><Link className="button secondary" to="/">К анализам</Link></div>} />
      </Routes>
      </main>
    </div>
  </div>
}

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>)
