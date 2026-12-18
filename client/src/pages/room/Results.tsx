import { motion } from 'motion/react'
import { useEffect } from 'react'
import type { CSSProperties } from 'react'
import { Link } from 'react-router'
import { Avatar } from '../../components/Avatar'
import { Burst } from '../../components/Burst'
import { CameraIndicator } from '../../components/Layout'
import { Button, Panel, buttonClass } from '../../components/ui'
import { clock, percent } from '../../lib/api'
import { sound } from '../../lib/sound'
import type { MatchResult } from '../../lib/types'
import { useMe, useSession } from '../../state/session'
import { TEAMS } from './teams'

/** Colonnes gardées sur téléphone. */
const SMALL_SCREEN = ['Dégâts', 'Précision']

export function Results({ result, onClose }: { result: MatchResult; onClose: () => void }) {
  const me = useMe()
  const { refresh } = useSession()
  const mine = result.players.find((p) => p.id === me.id)
  const won = !!mine?.won
  useEffect(() => {
    sound.end(won)
    // Les gains sont enregistrés juste après l'annonce du résultat.
    const t = setTimeout(() => void refresh().catch(() => {}), 800)
    return () => clearTimeout(t)
  }, [won, refresh])

  const winners = result.players.filter((p) => p.won).map((p) => p.username)
  const title = result.draw ? 'Égalité' : won ? 'Victoire' : 'Défaite'
  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-4 flex min-h-10 justify-end">
        <CameraIndicator />
      </div>
      <header className="relative mb-8 text-center">
        {won && <Burst />}
        <motion.h1
          initial={{ scale: 2.4, opacity: 0, skewX: -8 }}
          animate={{ scale: 1, opacity: 1, skewX: -8 }}
          transition={{ type: 'spring', stiffness: 420, damping: 22 }}
          className="callout text-7xl font-bold sm:text-8xl"
          style={{ '--holo': `var(--color-${result.draw ? 'warn' : won ? 'violet' : 'danger'})` } as CSSProperties}
        >
          {title}
        </motion.h1>
        <p className="mt-3 text-lg text-mute">
          {result.draw ? 'Aucun joueur ne l’emporte' : `${winners.join(' et ')} ${winners.length > 1 ? 'remportent' : 'remporte'} la partie`}
          {result.endReason === 'time' ? ', au temps' : ''}. Durée : {clock(result.durationMs)}.
        </p>
        {mine && (
          <ul className="mx-auto mt-7 grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [`+${mine.xp}`, 'XP', 'text-electric'],
              [`+${mine.coins}`, 'Coins', 'text-warn'],
              [percent(mine.hits, mine.shots), 'Précision', 'text-ink'],
              [mine.headshots, mine.headshots > 1 ? 'Tirs à la tête' : 'Tir à la tête', 'text-ink'],
            ].map(([value, label, color], i) => (
              <motion.li key={label} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 + i * 0.09 }} className="panel px-3 py-4">
                <span className={`block font-display text-3xl font-bold tabular-nums ${color}`}>{value}</span>
                <span className="text-mute">{label}</span>
              </motion.li>
            ))}
          </ul>
        )}
      </header>
      <Panel className="overflow-x-auto">
        <table className="w-full text-left sm:min-w-[36rem]">
          <thead className="text-mute">
            <tr>
              <th className="pb-3 font-medium">Joueur</th>
              {['Éliminations', 'Dégâts', 'Tirs réussis', 'Têtes', 'Précision'].map((h) => (
                <th key={h} className={`pb-3 text-right font-medium ${SMALL_SCREEN.includes(h) ? '' : 'max-sm:hidden'}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {result.players.map((p) => (
              <tr key={p.id} className={`border-t border-line ${p.id === me.id ? 'bg-violet/15' : ''}`}>
                <td className="py-3 pl-2">
                  <span className="flex items-center gap-3 font-semibold">
                    <Avatar id={p.avatar} size={34} frame={result.mode === 'team' ? TEAMS[p.team].color : undefined} />
                    {p.username}
                  </span>
                </td>
                <td className="text-right max-sm:hidden">{p.kills}</td>
                <td className="text-right">{p.damage}</td>
                <td className="text-right max-sm:hidden">
                  {p.hits}/{p.shots}
                </td>
                <td className="text-right max-sm:hidden">{p.headshots}</td>
                <td className="pr-2 text-right">{percent(p.hits, p.shots)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button onClick={onClose}>Revanche</Button>
        <Link to="/accueil" className={buttonClass('secondary')}>
          Quitter la room
        </Link>
      </div>
    </div>
  )
}
