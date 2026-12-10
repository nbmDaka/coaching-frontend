export type Status = 'uploading' | 'queued' | 'completed' | 'failed'
export type Point = { x: number; y: number; visibility: number }
export type PoseFrame = { timestamp_ms: number; landmarks: Point[] }
export type Segment = { start_ms: number; end_ms: number }
export type Recommendation = { timestamp_ms: number; code: string; text: string }

export type PoseResult = {
  duration_ms: number
  sample_interval_ms: number
  sampled_frames: number
  pose_coverage: number
  pose_frames: PoseFrame[]
  timeline: Segment[]
  recommendations: Recommendation[]
}

export type AnalysisEntry = {
  id: string
  sport: string
  movement: string
  status: Status
  created_at: string
  fileName?: string
}

export type Analysis = AnalysisEntry & {
  result: PoseResult | { code: string; error: string } | null
}

export const statusLabels: Record<Status, string> = {
  uploading: 'Ожидает подтверждения',
  queued: 'В обработке',
  completed: 'Готово',
  failed: 'Ошибка',
}

export const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium', timeStyle: 'short' })

export function formatTime(ms: number) {
  const seconds = Math.floor(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}.${Math.floor(ms / 100) % 10}`
}

const historyKey = 'motion-intelligence.analyses'

export function readHistory(): AnalysisEntry[] {
  try {
    return JSON.parse(localStorage.getItem(historyKey) ?? '[]') as AnalysisEntry[]
  } catch {
    return []
  }
}

export function rememberAnalysis(entry: AnalysisEntry) {
  const history = readHistory()
  const previous = history.find(({ id }) => id === entry.id)
  const next = [{ ...previous, ...entry }, ...history.filter(({ id }) => id !== entry.id)]
  next.sort((a, b) => b.created_at.localeCompare(a.created_at))
  try {
    localStorage.setItem(historyKey, JSON.stringify(next))
  } catch {
    // The result URL still works when storage is unavailable.
  }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/v1${path}`, init)
  } catch (error) {
    if (init?.signal?.aborted) throw error
    throw new Error('Не удалось связаться с сервером. Проверьте подключение и повторите попытку.')
  }
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: 'Проверьте локальную настройку доступа к API.',
      404: 'Анализ не найден.',
      409: 'Сервер ещё не подтвердил загрузку файла.',
    }
    throw new Error(messages[response.status] ?? 'Сервер не смог выполнить запрос. Повторите попытку.')
  }
  return response.json() as Promise<T>
}

type UploadSlot = { id: string; upload: { url: string; fields: Record<string, string> } }

export function createAnalysis(sport: string, movement: string, contentType: string, signal: AbortSignal) {
  return api<UploadSlot>('/analyses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sport, movement, content_type: contentType }),
    signal,
  })
}

export function uploadVideo(
  { url, fields }: UploadSlot['upload'],
  file: File,
  onProgress: (progress: number) => void,
  signal: AbortSignal,
) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted()
    const request = new XMLHttpRequest()
    const abort = () => request.abort()
    signal.addEventListener('abort', abort, { once: true })
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.floor((event.loaded / event.total) * 100))
    }
    request.onloadend = () => signal.removeEventListener('abort', abort)
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve()
      else reject(new Error('Хранилище отклонило загрузку. Повторите попытку.'))
    }
    request.onerror = () => reject(new Error('Не удалось загрузить видео в хранилище. Повторите попытку.'))
    request.onabort = () => reject(signal.reason)
    const form = new FormData()
    for (const [name, value] of Object.entries(fields)) form.append(name, value)
    form.append('file', file)
    request.open('POST', url)
    request.send(form)
  })
}

export function confirmUpload(id: string, signal: AbortSignal) {
  return api<{ status: Status }>(`/analyses/${encodeURIComponent(id)}/complete-upload`, {
    method: 'POST',
    signal,
  })
}

export function getAnalysis(id: string, signal: AbortSignal) {
  return api<Analysis>(`/analyses/${encodeURIComponent(id)}`, { signal })
}

export function getVideo(id: string, signal: AbortSignal) {
  return api<{ url: string }>(`/analyses/${encodeURIComponent(id)}/video`, { signal })
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Произошла ошибка. Повторите попытку.'
}
