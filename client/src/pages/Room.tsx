import { useParams, Link } from 'react-router'
import { Panel, buttonClass } from '../components/ui'
import { useRoom } from '../hooks/useRoom'
import { useMe } from '../state/session'
import { Arena } from './room/Arena'
import { OnsiteArena } from './room/OnsiteArena'
import { Lobby } from './room/Lobby'
import { Results } from './room/Results'

export function RoomPage() {
  const code = (useParams().code ?? '').toUpperCase()
  return <RoomView key={code} code={code} />
}

function RoomView({ code }: { code: string }) {
  const me = useMe()
  const { room, tick, result, closeResult, fatal, connected, streams } = useRoom(code, me.id)

  if (fatal) {
    return (
      <div className="grid min-h-dvh place-items-center p-4">
        <Panel className="max-w-md text-center">
          <h1 className="mb-3 text-2xl">Vous n’êtes pas dans la room</h1>
          <p className="mb-6 text-mute">{fatal}</p>
          <Link to="/jouer" className={buttonClass()}>
            Choisir une autre room
          </Link>
        </Panel>
      </div>
    )
  }
  if (!room) return <p className="grid min-h-dvh place-items-center text-mute">Connexion à la room {code}…</p>

  return (
    <>
      {!connected && (
        <p role="alert" className="fixed inset-x-0 top-0 z-50 bg-warn p-2 text-center font-semibold text-void">
          Connexion perdue. Reconnexion en cours…
        </p>
      )}
      {result ? (
        <Results result={result} onClose={closeResult} />
      ) : room.inMatch && room.place === 'onsite' ? (
        <OnsiteArena room={room} tick={tick} />
      ) : room.inMatch ? (
        <Arena room={room} tick={tick} streams={streams} />
      ) : (
        <Lobby room={room} streams={streams} />
      )}
    </>
  )
}
