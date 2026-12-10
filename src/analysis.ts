import { api } from './api'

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

export function listAnalyses(signal: AbortSignal) {
  return api<AnalysisEntry[]>('/analyses', { signal })
}

type UploadSlot = { id: string; upload: { url: string; fields: Record<string, string> } }

export function createAnalysis(sport: string, movement: string, contentType: string, fileName: string, signal: AbortSignal) {
  return api<UploadSlot>('/analyses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sport, movement, content_type: contentType, file_name: fileName }),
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
