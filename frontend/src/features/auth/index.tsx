import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Navigate, useNavigate } from 'react-router-dom'
import { Button, Card, ErrorBox, Field, Loading } from '@/brand/components'
import { LangSwitcher } from '@/app/LangSwitcher'
import { homeFor, useAuth, type LoginResponse } from '@/app/auth'
import { useAuthConfig, useDemoLogin, useDemoUsers, useGoogleLogin, useGuestLogin } from './api'
import { GoogleButton } from './GoogleButton'

export default function AuthPage() {
  const { t } = useTranslation('auth')
  const { me, login } = useAuth()
  const navigate = useNavigate()
  const config = useAuthConfig()
  const demoUsers = useDemoUsers(!!config.data?.demo_login)
  const demo = useDemoLogin()
  const google = useGoogleLogin()
  const guest = useGuestLogin()
  const [bookingId, setBookingId] = useState('')
  const [code, setCode] = useState('')
  const [gFail, setGFail] = useState(false)

  if (me) return <Navigate to={homeFor(me.role)} replace />

  const done = (resp: LoginResponse) => {
    login(resp)
    navigate(homeFor(resp.user.role), { replace: true })
  }

  return (
    <div style={{ minHeight: '100%', background: 'var(--c-surface)', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: 24, gap: 24 }}>
      <div className="row" style={{ width: '100%', maxWidth: 880 }}>
        <span style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--c-yellow)', display: 'inline-block' }} />
        <span style={{ fontWeight: 500, fontSize: 20 }}>{t('common:appName')}</span>
        <div className="grow" />
        <LangSwitcher />
      </div>
      <div style={{ width: '100%', maxWidth: 880 }}>
        <h1 style={{ fontSize: 44 }}>{t('title')}</h1>
        <div className="muted">{t('subtitle')}</div>
      </div>

      <div className="col" style={{ width: '100%', maxWidth: 880, gap: 16 }}>
        {config.isLoading && <Loading />}
        {config.error && <ErrorBox error={config.error} />}

        {config.data?.demo_login && (
          <Card title={t('demoTitle')}>
            {demoUsers.isLoading && <Loading />}
            <ErrorBox error={demoUsers.error ?? demo.error} />
            <div className="grid-cards">
              {demoUsers.data?.map((u) => (
                <button
                  key={u.username}
                  className="card card-link"
                  style={{ textAlign: 'left', borderColor: 'var(--c-light)', font: 'inherit' }}
                  disabled={demo.isPending}
                  onClick={() => demo.mutate(u.username, { onSuccess: done })}
                >
                  <div className="caps">{t(`common:roles.${u.role}`)}</div>
                  <div style={{ fontWeight: 500, fontSize: 17 }}>{u.full_name}</div>
                  {u.camp_name && <div className="muted">{u.camp_name}</div>}
                </button>
              ))}
            </div>
          </Card>
        )}

        {config.data?.google_client_id && (
          <Card title={t('googleTitle')}>
            <div className="col">
              <GoogleButton clientId={config.data.google_client_id} onCredential={(c) => google.mutate(c, { onSuccess: done })} onFail={() => setGFail(true)} />
              {gFail && <div className="alert">{t('googleUnavailable')}</div>}
              <ErrorBox error={google.error} />
              <div className="muted">{t('googleHint')}</div>
            </div>
          </Card>
        )}

        <Card title={t('guestTitle')}>
          <form
            className="row wrap"
            style={{ alignItems: 'flex-end' }}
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
            <Button type="submit" loading={guest.isPending}>
              {t('signIn')}
            </Button>
          </form>
          <div style={{ marginTop: 8 }}>
            <ErrorBox error={guest.error} />
          </div>
        </Card>
      </div>
    </div>
  )
}
