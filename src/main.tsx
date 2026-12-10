import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router-dom'
import { Activity, ArrowUpRight, Clapperboard, FolderOpen, Plus, Upload } from 'lucide-react'
import { dateFormat, getAnalysis, readHistory, rememberAnalysis } from './analysis'
import { Result, StatusBadge } from './result'
import { UploadForm } from './upload-form'
import './style.css'

function History() {
  const [entries, setEntries] = useState(readHistory)
  const [refreshError, setRefreshError] = useState(false)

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

  return <>
    <header className="page-heading">
      <h1>Анализы</h1>
      <p>Загружайте записи тренировок и смотрите, как вы двигались.</p>
    </header>
    <section className="start-panel">
      <div className="start-content">
        <span className="icon-box"><Clapperboard size={25} /></span>
        <h2>Новый анализ видео</h2>
        <p>Выберите движение и загрузите короткую запись. Мы отметим положение тела и моменты, где поза видна в кадре.</p>
        <Link className="button primary" to="/analyses/new"><Upload size={18} /> Загрузить видео</Link>
      </div>
      <div className="pose-motif" aria-hidden="true">
        <i className="corner tl" /><i className="corner tr" /><i className="corner bl" /><i className="corner br" />
        <div className="pose-head" />
        {[[50, 26, 50, 46], [34, 34, 67, 34], [34, 34, 22, 52], [22, 52, 12, 40],
          [67, 34, 77, 49], [77, 49, 91, 40], [50, 46, 39, 60], [50, 46, 62, 60],
          [39, 60, 62, 60], [39, 60, 30, 79], [30, 79, 20, 87], [62, 60, 71, 73],
          [71, 73, 81, 83]].map(([x, y, endX, endY], index) => (
          <i className="pose-line" key={index} style={{
            left: `${x}%`, top: `${y}%`,
            width: `${Math.hypot(endX - x, endY - y)}%`,
            transform: `rotate(${Math.atan2(endY - y, endX - x)}rad)`,
          }} />
        ))}
      </div>
    </section>
    <section className="history" aria-labelledby="history-title">
      <div className="section-heading">
        <h2 id="history-title">История анализов</h2>
        <span className="muted">{entries.length > 0 && entries.length}</span>
      </div>
      {refreshError && <p className="notice" role="status">Не удалось обновить статус. Показываем последнее состояние.</p>}
      {entries.length === 0 ? (
        <div className="empty">
          <FolderOpen size={26} />
          <h3>Здесь пока нет анализов</h3>
          <p>После загрузки запись появится в этом списке.</p>
        </div>
      ) : (
        <ul className="history-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <Link to={`/analyses/${entry.id}`}>
                <span className="row-icon"><Clapperboard size={19} /></span>
                <div className="row-main">
                  <strong>{entry.movement}</strong>
                  <span>{entry.sport}{entry.fileName && ` · ${entry.fileName}`}</span>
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
  return <>
    <div className="site-header">
      <div className="shell topbar">
        <Link className="brand" to="/"><span><Activity size={22} /></span> Motion Intelligence</Link>
        <nav aria-label="Основная навигация">
          <NavLink end to="/">Анализы</NavLink>
          <NavLink to="/analyses/new"><Plus size={16} /> Новый анализ</NavLink>
        </nav>
      </div>
    </div>
    <main className="shell">
      <Routes>
        <Route path="/" element={<History />} />
        <Route path="/analyses/new" element={<UploadForm />} />
        <Route path="/analyses/:id" element={<Result />} />
        <Route path="*" element={<div className="page-heading"><h1>Страница не найдена</h1><Link className="button secondary" to="/">К анализам</Link></div>} />
      </Routes>
    </main>
  </>
}

createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><App /></BrowserRouter></StrictMode>)
