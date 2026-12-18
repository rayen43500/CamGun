import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button, ErrorText, Field, PageTitle, Panel, inputClass, useAction } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { api } from '../lib/api'
import type { Me } from '../lib/types'
import { useCamera } from '../state/camera'
import { useMe, useSession } from '../state/session'
import { AvatarPicker } from './Auth'

export function ProfilePage() {
  const me = useMe()
  const { setMe } = useSession()
  const { stop } = useCamera()
  const profile = useAction()
  const blocks = useApi<{ id: string; username: string }[]>('/blocks')
  const unblock = useAction()
  const removal = useAction()
  const [confirming, setConfirming] = useState(false)

  const save = (patch: object) => profile.run(async () => setMe(await api<Me>('/profile', 'PATCH', patch)))
  const remove = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const password = new FormData(e.currentTarget).get('password')
    void removal.run(async () => {
      await api('/auth/me', 'DELETE', { password })
      stop()
      setMe(null)
    })
  }

  return (
    <>
      <PageTitle title={me.username}>{me.email}</PageTitle>
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Panel className="space-y-6">
          <h2 className="text-2xl">Profil et confidentialité</h2>
          <AvatarPicker value={me.avatar} onChange={(avatar) => save({ avatar })} />
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              className="mt-1 size-5 accent-violet"
              checked={me.showInLeaderboard}
              onChange={(e) => save({ showInLeaderboard: e.target.checked })}
            />
            <span>
              <span className="font-medium">Apparaître dans le classement</span>
              <span className="block text-mute">Votre pseudo et vos statistiques y sont visibles par tous les joueurs.</span>
            </span>
          </label>
          <ErrorText>{profile.error}</ErrorText>
        </Panel>

        <Panel>
          <h2 className="mb-4 text-2xl">Joueurs bloqués</h2>
          <ErrorText>{blocks.error || unblock.error}</ErrorText>
          {blocks.data?.length === 0 && (
            <p className="text-mute">Aucun. Vous pouvez bloquer un joueur depuis une room, avec l’icône de drapeau.</p>
          )}
          <ul className="divide-y divide-line">
            {blocks.data?.map((b) => (
              <li key={b.id} className="flex items-center justify-between py-2.5 font-semibold">
                {b.username}
                <Button
                  variant="secondary"
                  disabled={unblock.busy}
                  onClick={() =>
                    unblock.run(async () => {
                      await api(`/blocks/${b.id}`, 'DELETE')
                      await blocks.reload()
                    })
                  }
                >
                  Débloquer
                </Button>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel className="space-y-4 lg:col-span-2">
          <h2 className="text-2xl">Supprimer le compte</h2>
          <p className="text-mute">
            Votre profil, vos coins et vos objets sont effacés définitivement. Votre pseudo reste dans l’historique des
            matchs de vos adversaires.
          </p>
          {confirming ? (
            <form onSubmit={remove} className="max-w-sm space-y-4">
              <Field label="Confirmez avec votre mot de passe">
                <input name="password" type="password" required autoComplete="current-password" className={inputClass} />
              </Field>
              <ErrorText>{removal.error}</ErrorText>
              <div className="flex flex-wrap gap-3">
                <Button type="submit" variant="danger" disabled={removal.busy}>
                  Supprimer définitivement
                </Button>
                <Button variant="secondary" onClick={() => setConfirming(false)}>
                  Annuler
                </Button>
              </div>
            </form>
          ) : (
            <Button variant="secondary" onClick={() => setConfirming(true)}>
              Supprimer mon compte
            </Button>
          )}
        </Panel>
      </div>
    </>
  )
}
