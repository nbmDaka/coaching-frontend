import { useState, type FormEvent } from 'react'
import { Activity } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { api, ApiError } from './api'
import { errorMessage } from './analysis'
import { AuthMotion } from './auth-motion'

export type Account = {
  id: string
  username: string
  first_name: string
  last_name: string
  role: 'user' | 'admin'
}

export function getAccount(signal: AbortSignal) {
  return api<Account>('/auth/me', { signal })
}

export function logout() {
  return api<void>('/auth/logout', { method: 'POST' })
}

export function AuthPage({ register, onSignIn }: { register: boolean; onSignIn: (user: Account) => void }) {
  const location = useLocation()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const title = register ? 'Регистрация' : 'Вход'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    const username = String(data.get('username')).trim()
    const password = String(data.get('password'))
    const first_name = String(data.get('first_name') ?? '').trim()
    const last_name = String(data.get('last_name') ?? '').trim()
    setError('')
    if (register) {
      if (!first_name || !last_name) {
        setError('Укажите имя и фамилию.')
        return
      }
      const length = Array.from(password).length
      if (length < 15 || length > 128) {
        setError('Пароль должен содержать от 15 до 128 символов.')
        return
      }
    }
    setPending(true)
    try {
      const user = await api<Account>(register ? '/auth/register' : '/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(register ? { username, password, first_name, last_name } : { username, password }),
      })
      onSignIn(user)
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) setError('Неверный логин или пароль.')
      else if (cause instanceof ApiError && cause.status === 409 && register) setError('Этот логин уже занят.')
      else if (cause instanceof ApiError && cause.status === 400 && register) setError('Проверьте имя, фамилию, логин и пароль.')
      else setError(errorMessage(cause))
    } finally {
      setPending(false)
    }
  }

  return <main className="auth-layout">
    <AuthMotion />
    <div className="auth-surface">
      <div className="auth-shell">
        <div className="brand"><span><Activity size={23} aria-hidden="true" /></span><strong>Motion Intelligence</strong></div>
        <h1>{title}</h1>
        <form className="fields auth-form" onSubmit={submit}>
          {register && <>
            <label>Имя<input name="first_name" autoComplete="given-name" maxLength={80} required disabled={pending} /></label>
            <label>Фамилия<input name="last_name" autoComplete="family-name" maxLength={80} required disabled={pending} /></label>
          </>}
          <label>Логин
            <input name="username" autoComplete="username" autoCapitalize="none" spellCheck={false}
              pattern={register ? '[A-Za-z0-9_.\\-]{3,32}' : undefined}
              aria-describedby={register ? 'username-hint' : undefined} maxLength={32} required disabled={pending} />
            {register && <span id="username-hint" className="auth-hint">3–32 символа. Латинские буквы, цифры, точка, дефис и подчёркивание.</span>}
          </label>
          <label>Пароль
            <input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'}
              aria-describedby={register ? 'password-hint' : undefined} maxLength={256} required disabled={pending} />
            {register && <span id="password-hint" className="auth-hint">От 15 до 128 символов.</span>}
          </label>
          {error && <p className="notice danger" role="alert">{error}</p>}
          <button type="submit" className="button primary" disabled={pending}>
            {pending ? 'Подождите…' : register ? 'Зарегистрироваться' : 'Войти'}
          </button>
        </form>
        {!pending && <Link className="auth-switch" to={register ? '/login' : '/register'} state={location.state}>
          {register ? 'Уже есть аккаунт? Войти' : 'Создать аккаунт'}
        </Link>}
      </div>
    </div>
  </main>
}
