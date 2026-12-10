import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Button, ErrorBox, Field, Loading, Logo } from '@/brand/components'
import { LangSwitcher } from '@/app/LangSwitcher'
import { homeFor, useAuth, type LoginResponse } from '@/app/auth'
import { useAuthConfig, useDemoLogin, useDemoUsers, useGoogleLogin, useGuestLogin } from './api'
import { GoogleButton } from './GoogleButton'

// Decorative dormitory facade for the brand panel: a fixed pattern of lit and dark windows.
const WINDOWS = '1101110111011101111011010111110110111011101101111011101101110111011110110111011'

export default function AuthPage() {
  const { t } = useTranslation('auth')
  const { me, login } = useAuth()
  const navigate = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from
  const config = useAuthConfig()
  const demoUsers = useDemoUsers(!!config.data?.demo_login)
  const demo = useDemoLogin()
  const google = useGoogleLogin()
  const guest = useGuestLogin()
  const [bookingId, setBookingId] = useState('')
  const [code, setCode] = useState('')
  const [gFail, setGFail] = useState(false)

  // Back to the page that sent the person here; a page the role may not open forwards to its home.
  const target = (role: LoginResponse['user']['role']) => (from && !from.startsWith('/login') ? from : homeFor(role))
  if (me) return <Navigate to={target(me.role)} replace />

  const done = (resp: LoginResponse) => {
    login(resp)
    navigate(target(resp.user.role), { replace: true })
  }

  return (
    <div className="login">
      <aside className="login-brand">
        <Logo variant="onDark" height={52} />
        <div className="login-facade" aria-hidden>
          {WINDOWS.split('').map((c, i) => <i key={i} className={c === '1' ? 'on' : ''} />)}
        </div>
        <div>
          <p className="login-line">{t('subtitle')}</p>
          <p className="login-sub">{t('brandLine')}</p>
        </div>
      </aside>

      <main className="login-main">
        <div className="login-top">
          <LangSwitcher />
        </div>
        <div className="login-body">
          <h1 className="login-title">{t('title')}</h1>
          {config.isLoading && <Loading />}
          {config.error && <ErrorBox error={config.error} />}

          {config.data?.demo_login && (
            <section className="login-section">
              <div className="login-section-head">
                <h2>{t('demoTitle')}</h2>
                <span>{t('demoHint')}</span>
              </div>
              {demoUsers.isLoading && <Loading />}
              <ErrorBox error={demoUsers.error ?? demo.error} />
              <div className="role-list">
                {demoUsers.data?.map((u) => (
                  <button key={u.username} type="button" className="role-item" disabled={demo.isPending} onClick={() => demo.mutate(u.username, { onSuccess: done })}>
                    <span className="role-item-role">{t(`common:roles.${u.role}`)}</span>
                    <span className="role-item-name">{u.full_name}</span>
                    <span className="role-item-camp">{u.camp_name && !u.full_name.includes(u.camp_name) ? u.camp_name : ''}</span>
                    <span className="role-item-go" aria-hidden>→</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {config.data?.google_client_id && (
            <section className="login-section">
              <div className="login-section-head"><h2>{t('googleTitle')}</h2><span>{t('googleHint')}</span></div>
              <GoogleButton clientId={config.data.google_client_id} onCredential={(c) => google.mutate(c, { onSuccess: done })} onFail={() => setGFail(true)} />
              {gFail && <div className="alert">{t('googleUnavailable')}</div>}
              <ErrorBox error={google.error} />
            </section>
          )}

          <section className="login-section">
            <div className="login-section-head"><h2>{t('guestTitle')}</h2></div>
            <form
              className="login-guest"
              onSubmit={(e) => {
                e.preventDefault()
                guest.mutate({ booking_id: bookingId.trim(), code: code.trim() }, { onSuccess: done })
              }}
            >
              <Field label={t('bookingNumber')}>
                <input className="input" value={bookingId} placeholder="Г-003" onChange={(e) => setBookingId(e.target.value)} required />
              </Field>
              <Field label={t('code')}>
                <input className="input" value={code} inputMode="numeric" maxLength={6} pattern="\d{6}" placeholder="000000" onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required />
              </Field>
              <Button type="submit" loading={guest.isPending}>{t('signIn')}</Button>
            </form>
            <ErrorBox error={guest.error} />
          </section>
        </div>
      </main>
    </div>
  )
}
