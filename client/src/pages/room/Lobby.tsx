import { Check, Copy, Crown, Flag, LogOut, UserX } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { CameraPanel } from '../../components/CameraPanel'
import { CameraIndicator } from '../../components/Layout'
import { ReportDialog } from '../../components/ReportDialog'
import { SightPanel } from '../../components/SightPanel'
import { VideoTile } from '../../components/VideoTile'
import { Button, Choice, ErrorText, Panel, useAction } from '../../components/ui'
import { call } from '../../lib/socket'
import type { Member, RoomState, WeaponId } from '../../lib/types'
import { useMe, useSession } from '../../state/session'
import { WeaponPicker, WeaponStats } from '../Arsenal'
import { SafetyRules } from './SafetyRules'
import { TEAMS } from './teams'

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      variant="secondary"
      onClick={async () => {
        await navigator.clipboard.writeText(text)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
    >
      {copied ? <Check aria-hidden size={18} /> : <Copy aria-hidden size={18} />}
      {copied ? 'Copié' : label}
    </Button>
  )
}

export function Lobby({ room, streams }: { room: RoomState; streams: Record<string, MediaStream> }) {
  const user = useMe()
  const { catalog, cosmetic, setMe } = useSession()
  const { busy, error, run } = useAction()
  const [reported, setReported] = useState<Member | null>(null)
  const [sightReady, setSightReady] = useState(false)
  const me = room.members.find((m) => m.id === user.id)
  if (!me) return null

  const onsite = room.place === 'onsite'
  const canBeReady = me.cameraOn && (!onsite || sightReady)
  const isHost = room.hostId === me.id
  const mode = catalog.modes[room.mode]
  const opponents = room.members.filter((m) => m.id !== me.id)
  const emptySeats = room.maxPlayers - room.members.length
  const waiting = room.members.filter((m) => !m.ready)
  const update = (patch: object) => run(() => call('room:update', patch))

  let startHint = ''
  if (room.members.length < mode.minPlayers) startHint = 'En attente d’un adversaire.'
  else if (waiting.length) startHint = `En attente de : ${waiting.map((m) => m.username).join(', ')}.`
  else if (room.mode === 'team' && new Set(room.members.map((m) => m.team)).size < 2) {
    startHint = 'Chaque équipe doit avoir au moins un joueur.'
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
      <header className="mb-6 flex flex-wrap items-end gap-x-8 gap-y-4">
        <div>
          <p className="text-mute">
            {mode.name} {onsite ? 'sur place' : 'à distance'}, room {room.isPrivate ? 'privée' : 'publique'}
          </p>
          <h1 className="bg-linear-to-r from-violet to-electric bg-clip-text font-display text-6xl font-bold tracking-[0.12em] text-transparent">{room.code}</h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <CopyButton text={room.code} label="Copier le code" />
          <CopyButton text={`${location.origin}/room/${room.code}`} label="Copier le lien" />
        </div>
        <div className="ml-auto flex items-center gap-4">
          <CameraIndicator />
          <Link to="/jouer" className="flex items-center gap-2 font-medium text-mute hover:text-ink">
            <LogOut aria-hidden size={18} /> Quitter
          </Link>
        </div>
      </header>

      <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
        <ul className={`grid gap-5 ${onsite ? '' : 'sm:grid-cols-2'}`}>
          <li>
            <Panel className="h-full p-4!">
              {onsite ? <SightPanel onReady={setSightReady} /> : <CameraPanel />}
              <div className="mt-4 flex items-center justify-between">
                <p className="font-semibold">{me.username} (vous)</p>
                <PlayerStatus member={me} />
              </div>
            </Panel>
          </li>
            {opponents.map((m) => (
              <li key={m.id}>
                <Panel className="h-full space-y-3 p-4!">
                  {!onsite && (
                    <div className="aspect-video">
                      <VideoTile
                        stream={m.cameraOn && m.sessionId ? (streams[m.sessionId] ?? null) : null}
                        placeholder={m.cameraOn ? 'Connexion vidéo…' : 'Caméra coupée'}
                      />
                    </div>
                  )}
                  <div className="flex items-center gap-3">
                    <Avatar id={m.avatar} frame={cosmetic(m.frame).color} size={52} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate font-display text-lg font-bold">
                        {m.username}
                        {room.hostId === m.id && <Crown aria-label="Hôte" size={16} className="text-warn" />}
                      </p>
                      <p className="text-mute">
                        Niveau {m.level}
                        {room.mode === 'team' && <span style={{ color: TEAMS[m.team].color }}>, {TEAMS[m.team].name}</span>}
                      </p>
                    </div>
                    <button type="button" onClick={() => setReported(m)} aria-label={`Signaler ou bloquer ${m.username}`} title="Signaler ou bloquer" className="p-1.5 text-mute hover:text-danger">
                      <Flag size={18} />
                    </button>
                    {isHost && (
                      <button type="button" onClick={() => run(() => call('room:kick', { userId: m.id }))} aria-label={`Exclure ${m.username}`} title="Exclure" className="p-1.5 text-mute hover:text-danger">
                        <UserX size={18} />
                      </button>
                    )}
                  </div>
                  <PlayerStatus member={m} />
                </Panel>
              </li>
            ))}
            {Array.from({ length: emptySeats }, (_, i) => (
              <li key={i} className="grid min-h-28 animate-pulse place-items-center rounded-lg border border-dashed border-violet/60 p-4 text-center text-mute motion-reduce:animate-none">
                En attente d’un joueur
              </li>
            ))}
        </ul>

        <Panel className="space-y-6 lg:sticky lg:top-6">
          {onsite && (
            <div>
              <h2 className="mb-3 text-xl">Avant de commencer</h2>
              <SafetyRules room={room} />
            </div>
          )}
          {room.mode === 'team' && (
            <Choice
              label="Équipe"
              value={me.team}
              onChange={(team) => update({ team })}
              options={TEAMS.map((t, value) => ({ value, label: t.name }))}
            />
          )}
          <WeaponPicker
            value={me.weapon}
            onChange={(weapon: WeaponId) => {
              setMe({ ...user, weapon })
              void update({ weapon })
            }}
          />
          <WeaponStats weapon={catalog.weapons[me.weapon]} />
          <ErrorText>{error}</ErrorText>
          <div className="grid gap-3">
            <Button variant={me.ready ? 'secondary' : 'primary'} disabled={busy || (!me.ready && !canBeReady)} onClick={() => update({ ready: !me.ready })}>
              {me.ready ? 'Annuler « prêt »' : 'Je suis prêt'}
            </Button>
            {isHost && (
              <Button disabled={busy || !!startHint} onClick={() => run(() => call('room:start'))}>
                Lancer la partie
              </Button>
            )}
          </div>
          <p role="status" className="text-mute">
            {!canBeReady ? 'Activez votre caméra pour vous déclarer prêt.' : startHint || (isHost ? 'Tout le monde est prêt.' : 'L’hôte peut lancer la partie.')}
          </p>
        </Panel>
      </div>
      {reported && <ReportDialog player={reported} onClose={() => setReported(null)} />}
    </div>
  )
}

function PlayerStatus({ member }: { member: Member }) {
  const [text, color] = !member.sessionId
    ? ['Déconnecté', 'text-danger']
    : member.ready
      ? ['Prêt', 'text-ok']
      : ['Pas encore prêt', 'text-mute']
  return <p className={`font-semibold ${color}`}>{text}</p>
}
