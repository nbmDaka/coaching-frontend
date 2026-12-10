export const sessionExpired = 'motion-intelligence:session-expired'

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`/v1${path}`, init)
  } catch (error) {
    if (init?.signal?.aborted) throw error
    throw new Error('Не удалось связаться с сервером. Проверьте подключение и повторите попытку.')
  }
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/') && !init?.signal?.aborted) {
      window.dispatchEvent(new Event(sessionExpired))
    }
    const messages: Record<number, string> = {
      401: 'Войдите в аккаунт, чтобы продолжить.',
      404: 'Анализ не найден.',
      409: 'Сервер ещё не подтвердил загрузку файла.',
      429: 'Слишком много попыток. Повторите через 10 минут.',
    }
    throw new ApiError(response.status, messages[response.status] ?? 'Сервер не смог выполнить запрос. Повторите попытку.')
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>
}
