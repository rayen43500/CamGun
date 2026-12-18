import { ErrorText, PageTitle, Panel } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { clock, percent } from '../lib/api'
import type { HistoryEntry } from '../lib/types'
import { useMe, useSession } from '../state/session'

const when = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })

export function HistoryPage() {
  const me = useMe()
  const { catalog } = useSession()
  const { data, error } = useApi<HistoryEntry[]>('/history')
  return (
    <>
      <PageTitle title="Historique">Vos trente derniers matchs.</PageTitle>
      <ErrorText>{error}</ErrorText>
      {data?.length === 0 && <p className="text-mute">Aucun match pour l’instant. Vos résultats apparaîtront ici.</p>}
      <ul className="space-y-3">
        {data?.map((m) => {
          const mine = m.players.find((p) => p.user === me.id)!
          const outcome = mine.won
            ? { text: 'Victoire', color: 'text-ok' }
            : m.players.some((p) => p.won)
              ? { text: 'Défaite', color: 'text-danger' }
              : { text: 'Égalité', color: 'text-warn' }
          const others = m.players.filter((p) => p.user !== me.id).map((p) => p.username)
          return (
            <li key={m._id}>
              <Panel className="flex flex-wrap items-center gap-x-8 gap-y-3 py-4!">
                <p className={`w-24 font-display text-xl font-semibold ${outcome.color}`}>{outcome.text}</p>
                <div className="min-w-48 flex-1">
                  <p className="font-semibold">
                    {catalog.modes[m.mode].name} {m.place === 'onsite' ? 'sur place' : 'à distance'} avec {others.join(', ')}
                  </p>
                  <p className="text-mute">
                    {when.format(new Date(m.endedAt))}, durée {clock(m.durationMs)}
                  </p>
                </div>
                <dl className="flex gap-6 tabular-nums">
                  {[
                    ['Dégâts', mine.damage],
                    ['Précision', percent(mine.hits, mine.shots)],
                    ['XP', `+${mine.xp}`],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-mute">{label}</dt>
                      <dd className="font-semibold">{value}</dd>
                    </div>
                  ))}
                </dl>
              </Panel>
            </li>
          )
        })}
      </ul>
    </>
  )
}
