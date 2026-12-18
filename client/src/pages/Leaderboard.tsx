import { Avatar } from '../components/Avatar'
import { ErrorText, PageTitle, Panel } from '../components/ui'
import { useApi } from '../hooks/useApi'
import { percent } from '../lib/api'
import type { Stats } from '../lib/types'
import { useMe, useSession } from '../state/session'

interface Row {
  id: string
  username: string
  avatar: number
  frame: string
  xp: number
  level: number
  stats: Stats
}

export function LeaderboardPage() {
  const me = useMe()
  const { cosmetic } = useSession()
  const { data, error } = useApi<Row[]>('/leaderboard')
  return (
    <>
      <PageTitle title="Classement">Les cinquante joueurs qui ont gagné le plus d’XP.</PageTitle>
      <ErrorText>{error}</ErrorText>
      {data?.length === 0 && <p className="text-mute">Personne n’a encore joué. La première place est à prendre.</p>}
      {!!data?.length && (
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left">
            <thead className="text-mute">
              <tr>
                <th className="w-14 pb-3 font-medium">Rang</th>
                <th className="pb-3 font-medium">Joueur</th>
                <th className="pb-3 text-right font-medium">Niveau</th>
                <th className="pb-3 text-right font-medium">XP</th>
                <th className="pb-3 text-right font-medium">Victoires</th>
                <th className="pb-3 text-right font-medium">Précision</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {data.map((r, i) => (
                <tr key={r.id} className={`border-t border-line ${r.id === me.id ? 'bg-violet/15' : ''}`}>
                  <td className={`py-3 pl-2 font-display text-lg font-semibold ${i < 3 ? 'text-warn' : 'text-mute'}`}>{i + 1}</td>
                  <td>
                    <span className="flex items-center gap-3 font-semibold">
                      <Avatar id={r.avatar} size={34} frame={cosmetic(r.frame).color} />
                      {r.username}
                    </span>
                  </td>
                  <td className="text-right">{r.level}</td>
                  <td className="text-right">{r.xp}</td>
                  <td className="text-right">
                    {r.stats.wins}/{r.stats.matches}
                  </td>
                  <td className="pr-2 text-right">{percent(r.stats.hits, r.stats.shots)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </>
  )
}
