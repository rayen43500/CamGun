import { RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button, Choice, ErrorText, Field, PageTitle, Panel, inputClass, useAction } from '../components/ui'
import { api, messageOf } from '../lib/api'
import { call } from '../lib/socket'
import type { ModeId, PlaceId } from '../lib/types'
import { useMe, useSession } from '../state/session'

interface PublicRoom {
  code: string
  mode: ModeId
  host: string
  players: number
  maxPlayers: number
}

const PLACE_HELP: Record<PlaceId, string> = {
  onsite: 'Dans la même maison, chacun avec son téléphone. On vise avec la caméra arrière, on se cache, on tend des embuscades.',
  remote: 'Chacun chez soi, face à sa caméra. On vise ses amis dans leur vidéo.',
}
const MODE_HELP: Record<ModeId, string> = {
  duel: 'Un contre un. Le premier à zéro perd.',
  ffa: 'Chacun pour soi, de 2 à 4 joueurs. Le dernier en vie gagne.',
  team: 'Deux équipes. La dernière équipe en vie gagne.',
}

export function JoinForm() {
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        navigate(`/room/${code}`)
      }}
    >
      <Field label="Rejoindre avec un code">
        <span className="flex gap-3">
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z2-9]/g, '').slice(0, 6))}
            placeholder="K7PQ2M"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className={`${inputClass} max-w-44 font-display text-xl tracking-[0.2em]`}
          />
          <Button type="submit" variant="secondary" disabled={code.length !== 6}>
            Rejoindre
          </Button>
        </span>
      </Field>
    </form>
  )
}

export function PlayPage() {
  const me = useMe()
  const { catalog } = useSession()
  const navigate = useNavigate()
  const { busy, error, run } = useAction()
  const [place, setPlace] = useState<PlaceId>('onsite')
  const [playArea, setPlayArea] = useState('')
  const [walkOnly, setWalkOnly] = useState(true)
  const [chosenMode, setMode] = useState<ModeId>('duel')
  const [maxPlayers, setMaxPlayers] = useState(4)
  const [isPrivate, setPrivate] = useState(true)
  const modes = catalog.places[place].modes
  const mode = modes.includes(chosenMode) ? chosenMode : modes[0]
  const onsite = place === 'onsite'
  const [rooms, setRooms] = useState<PublicRoom[] | null>(null)
  const [listError, setListError] = useState('')

  const load = useCallback(async () => {
    try {
      setRooms(await api<PublicRoom[]>('/rooms'))
      setListError('')
    } catch (err) {
      setListError(messageOf(err))
    }
  }, [])
  useEffect(() => {
    if (me.minor) return
    void load()
    const timer = setInterval(load, 5_000)
    return () => clearInterval(timer)
  }, [load, me.minor])

  const create = () =>
    run(async () => {
      const { code } = await call<{ code: string }>('room:create', {
        place,
        playArea,
        walkOnly,
        mode,
        isPrivate,
        maxPlayers: mode === 'duel' ? 2 : maxPlayers,
      })
      navigate(`/room/${code}`)
    })

  return (
    <>
      <PageTitle title="Jouer">Créez une room et partagez son code, ou rejoignez une partie ouverte.</PageTitle>
      <div className="grid gap-5 lg:grid-cols-2">
        <Panel className="space-y-6">
          <h2 className="text-2xl">Créer une room</h2>
          <div>
            <Choice
              label="Où jouez-vous ?"
              value={place}
              onChange={setPlace}
              options={(Object.keys(catalog.places) as PlaceId[]).map((id) => ({ value: id, label: catalog.places[id].name }))}
            />
            <p className="mt-2 text-mute">{PLACE_HELP[place]}</p>
          </div>
          {onsite ? (
            <>
              <Field label="Zone de jeu" hint="Les pièces autorisées, rappelées à tous avant le départ.">
                <input
                  value={playArea}
                  onChange={(e) => setPlayArea(e.target.value)}
                  maxLength={80}
                  placeholder="Salon, couloir et cuisine"
                  className={inputClass}
                />
              </Field>
              <label className="flex items-center gap-2.5">
                <input type="checkbox" className="size-5 accent-violet" checked={walkOnly} onChange={(e) => setWalkOnly(e.target.checked)} />
                Marche uniquement, interdiction de courir
              </label>
              <p className="text-mute">Partie à deux joueurs, sur invitation : seule la personne ayant le code peut entrer.</p>
            </>
          ) : (
            <div>
              <Choice
                label="Mode"
                value={mode}
                onChange={setMode}
                options={modes.map((id) => ({ value: id, label: catalog.modes[id].name }))}
              />
              <p className="mt-2 text-mute">{MODE_HELP[mode]}</p>
            </div>
          )}
          {mode !== 'duel' && (
            <Choice
              label="Joueurs maximum"
              value={maxPlayers}
              onChange={setMaxPlayers}
              options={[2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
            />
          )}
          {!onsite && <div>
            <Choice
              label="Accès"
              value={isPrivate ? 'private' : 'public'}
              onChange={(v) => setPrivate(v === 'private')}
              options={[
                { value: 'private', label: 'Privée' },
                { value: 'public', label: 'Publique', disabled: me.minor },
              ]}
            />
            <p className="mt-2 text-mute">
              {isPrivate ? 'Seules les personnes ayant le code peuvent entrer.' : 'Tout joueur majeur peut entrer et voir votre caméra.'}
            </p>
          </div>}
          <ErrorText>{error}</ErrorText>
          <Button onClick={create} disabled={busy}>
            Créer la room
          </Button>
        </Panel>

        <div className="space-y-5">
          <Panel>
            <JoinForm />
          </Panel>
          <Panel>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-2xl">Rooms publiques</h2>
              {!me.minor && (
                <button type="button" onClick={load} aria-label="Actualiser la liste" className="p-2 text-mute hover:text-ink">
                  <RefreshCw size={20} />
                </button>
              )}
            </div>
            <ErrorText>{listError}</ErrorText>
            {me.minor ? (
              <p className="text-mute">
                Les rooms publiques sont réservées aux joueurs majeurs. Jouez avec vos amis grâce à un code privé.
              </p>
            ) : rooms?.length ? (
              <ul className="divide-y divide-line">
                {rooms.map((r) => (
                  <li key={r.code} className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <p className="font-semibold">{r.host}</p>
                      <p className="text-mute">
                        {catalog.modes[r.mode].name}, {r.players}/{r.maxPlayers} joueurs
                      </p>
                    </div>
                    <Button variant="secondary" onClick={() => navigate(`/room/${r.code}`)}>
                      Rejoindre
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              rooms && <p className="text-mute">Aucune room ouverte pour le moment. Créez la première.</p>
            )}
          </Panel>
        </div>
      </div>
    </>
  )
}
