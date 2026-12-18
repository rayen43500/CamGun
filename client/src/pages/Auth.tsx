import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { Avatar } from '../components/Avatar'
import { Logo } from '../components/Layout'
import { Button, ErrorText, Field, Panel, inputClass, useAction } from '../components/ui'
import { api } from '../lib/api'
import type { Me } from '../lib/types'
import { useSession } from '../state/session'

export function AvatarPicker({ value, onChange }: { value: number; onChange: (id: number) => void }) {
  const { catalog } = useSession()
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium">Avatar</legend>
      <div className="flex flex-wrap gap-2.5">
        {Array.from({ length: catalog.avatarCount }, (_, id) => (
          <button
            key={id}
            type="button"
            aria-label={`Avatar ${id + 1}`}
            aria-pressed={value === id}
            onClick={() => onChange(id)}
            className={`rounded-lg transition-opacity ${value === id ? '' : 'opacity-55 hover:opacity-100'}`}
          >
            <Avatar id={id} size={46} frame={value === id ? 'var(--color-electric)' : undefined} />
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { me, setMe } = useSession()
  const [params] = useSearchParams()
  const { busy, error, run } = useAction()
  const [avatar, setAvatar] = useState(0)
  const next = params.get('suite') ?? ''
  // Uniquement un chemin interne : jamais de redirection vers un autre site.
  const target = /^\/[a-z]/i.test(next) ? next : '/accueil'
  if (me) return <Navigate to={target} replace />

  const register = mode === 'register'
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = Object.fromEntries(new FormData(e.currentTarget))
    void run(async () =>
      setMe(await api<Me>(register ? '/auth/register' : '/auth/login', 'POST', register ? { ...form, avatar } : form)),
    )
  }
  const search = next ? `?suite=${encodeURIComponent(next)}` : ''

  return (
    <div className="mx-auto max-w-md px-4 py-8">
      <Link to="/" className="mb-8 inline-block" aria-label="GameCam, accueil">
        <Logo />
      </Link>
      <Panel>
        <h1 className="mb-6 text-3xl">{register ? 'Créer un compte' : 'Se connecter'}</h1>
        <form onSubmit={submit} className="space-y-5">
          {register ? (
            <>
              <Field label="Pseudo" hint="3 à 16 lettres, chiffres ou _. Visible par les autres joueurs.">
                <input name="username" required pattern="[A-Za-z0-9_]{3,16}" autoComplete="username" className={inputClass} />
              </Field>
              <Field label="E-mail">
                <input name="email" type="email" required autoComplete="email" className={inputClass} />
              </Field>
              <Field label="Date de naissance" hint="Avant 18 ans, vous jouez uniquement en rooms privées.">
                <input name="birthDate" type="date" required autoComplete="bday" className={inputClass} />
              </Field>
              <AvatarPicker value={avatar} onChange={setAvatar} />
            </>
          ) : (
            <Field label="Pseudo ou e-mail">
              <input name="login" required autoComplete="username" className={inputClass} />
            </Field>
          )}
          <Field label="Mot de passe" hint={register ? '8 caractères minimum.' : undefined}>
            <input
              name="password"
              type="password"
              required
              minLength={register ? 8 : undefined}
              autoComplete={register ? 'new-password' : 'current-password'}
              className={inputClass}
            />
          </Field>
          <ErrorText>{error}</ErrorText>
          <Button type="submit" disabled={busy} className="w-full">
            {register ? 'Créer mon compte' : 'Se connecter'}
          </Button>
        </form>
        <p className="mt-6 text-mute">
          {register ? 'Déjà inscrit ? ' : 'Pas encore de compte ? '}
          <Link to={(register ? '/connexion' : '/inscription') + search} className="font-semibold text-electric hover:underline">
            {register ? 'Se connecter' : 'Créer un compte'}
          </Link>
        </p>
      </Panel>
    </div>
  )
}
