import { useEffect } from 'react'
import { Link } from 'react-router'
import { Avatar } from '../components/Avatar'
import { WeaponViewer } from '../components/WeaponViewer'
import { Panel, buttonClass } from '../components/ui'
import { percent } from '../lib/api'
import { useMe, useSession } from '../state/session'
import { JoinForm } from './Play'

const xpFor = (level: number) => 50 * (level - 1) ** 2

export function DashboardPage() {
  const me = useMe()
  const { catalog, cosmetic, refresh } = useSession()
  useEffect(() => void refresh().catch(() => {}), [refresh])

  const floor = xpFor(me.level)
  const ceil = xpFor(me.level + 1)
  const stats = [
    ['Parties', me.stats.matches],
    ['Victoires', me.stats.wins],
    ['Éliminations', me.stats.kills],
    ['Précision', percent(me.stats.hits, me.stats.shots)],
  ]

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
      <Panel className="flex flex-col gap-6">
        <div>
          <h1 className="text-4xl sm:text-5xl">Prêt, {me.username} ?</h1>
          <p className="mt-2 text-mute">
            Prenez vos téléphones, créez une room et partagez son code avec votre adversaire.
          </p>
        </div>
        <div>
          <WeaponViewer weapon={me.weapon} color={cosmetic(me.equipped.beam).color} className="h-56 w-full sm:h-72" />
          <p className="mt-2 text-center">
            <strong className="font-display text-lg">{catalog.weapons[me.weapon].name}</strong>
            <Link to="/arsenal" className="ml-3 font-semibold text-electric hover:underline">
              Changer d’arme
            </Link>
          </p>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <Link to="/jouer" className={buttonClass('primary', 'px-8! py-3.5! text-xl')}>
            Créer une room
          </Link>
          <JoinForm />
        </div>
      </Panel>

        <Panel>
          <div className="flex items-center gap-4">
            <Avatar id={me.avatar} size={60} frame={cosmetic(me.equipped.frame).color} />
            <div className="min-w-0 flex-1">
              <p className="font-display text-xl font-semibold">Niveau {me.level}</p>
              <div className="mt-2 h-2 overflow-hidden rounded-sm bg-void">
                <div className="h-full bg-electric" style={{ width: `${((me.xp - floor) / (ceil - floor)) * 100}%` }} />
              </div>
              <p className="mt-1.5 text-mute tabular-nums">
                {me.xp} / {ceil} XP
              </p>
            </div>
          </div>
          <dl className="mt-6 grid grid-cols-2 gap-4">
            {stats.map(([label, value]) => (
              <div key={label}>
                <dt className="text-mute">{label}</dt>
                <dd className="font-display text-2xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
    </div>
  )
}
