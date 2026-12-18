import { useState } from 'react'
import { WeaponArt } from '../components/WeaponArt'
import { WeaponViewer } from '../components/WeaponViewer'
import { Button, ErrorText, PageTitle, Panel, useAction } from '../components/ui'
import { api } from '../lib/api'
import { sound } from '../lib/sound'
import type { Me, Weapon, WeaponId } from '../lib/types'
import { useMe, useSession } from '../state/session'

const seconds = (ms: number) => `${(ms / 1000).toLocaleString('fr-FR')} s`

export function WeaponStats({ weapon }: { weapon: Weapon }) {
  const zones = useSession().catalog.rules.zoneMultiplier
  return (
    <dl className="grid gap-x-6 gap-y-2 min-[420px]:grid-cols-2">
      {[
        ['Dégâts tête', Math.round(weapon.damage * zones.head)],
        ['Dégâts corps', Math.round(weapon.damage * zones.body)],
        ['Bras ou jambe', Math.round(weapon.damage * zones.limb)],
        ['Chargeur', weapon.magazine],
        ['Entre deux tirs', seconds(weapon.cooldownMs)],
        ['Rechargement', seconds(weapon.reloadMs)],
      ].map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 border-b border-line pb-1.5">
          <dt className="text-mute">{label}</dt>
          <dd className="font-semibold whitespace-nowrap tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Choix d'une arme par son image : lobby et arsenal. */
export function WeaponPicker({ value, onChange }: { value: WeaponId; onChange: (weapon: WeaponId) => void }) {
  const me = useMe()
  const { catalog, cosmetic } = useSession()
  return (
    <fieldset>
      <legend className="mb-2 font-medium">Arme</legend>
      <div className="grid grid-cols-2 gap-2">
        {(Object.entries(catalog.weapons) as [WeaponId, Weapon][]).map(([id, w]) => (
          <button
            key={id}
            type="button"
            aria-pressed={id === value}
            onClick={() => {
              sound.swap()
              onChange(id)
            }}
            className={`cut min-w-0 px-2 pt-2 pb-2.5 font-display font-semibold transition-colors ${
              id === value ? 'bg-linear-to-br from-[#7c3aed] to-[#4c1d95] text-ink' : 'bg-raised text-mute hover:text-ink'
            }`}
          >
            <WeaponArt weapon={id} color={cosmetic(me.equipped.beam).color} className="mx-auto mb-1 w-full max-w-36" />
            {w.name}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

export function ArsenalPage() {
  const me = useMe()
  const { catalog, cosmetic, setMe } = useSession()
  const { busy, error, run } = useAction()
  const [shown, setShown] = useState<WeaponId>(me.weapon)
  const weapons = Object.values(catalog.weapons)
  const weapon = catalog.weapons[shown]
  const best = (pick: (w: Weapon) => number) => Math.max(...weapons.map(pick))
  const gauges = [
    ['Puissance', weapon.damage / best((w) => w.damage)],
    ['Cadence', 1 / weapon.cooldownMs / best((w) => 1 / w.cooldownMs)],
    ['Chargeur', weapon.magazine / best((w) => w.magazine)],
    ['Rechargement', 1 / weapon.reloadMs / best((w) => 1 / w.reloadMs)],
  ] as const

  return (
    <>
      <PageTitle title="Arsenal">
        Toutes les armes sont gratuites. Les plus puissantes tirent moins vite : à vous de choisir votre rythme.
      </PageTitle>
      <div className="grid items-start gap-5 lg:grid-cols-[3fr_2fr]">
        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-3xl">{weapon.name}</h2>
            {me.weapon === shown ? (
              <p className="py-2.5 font-display font-semibold text-ok">Équipée</p>
            ) : (
              <Button disabled={busy} onClick={() => run(async () => setMe(await api<Me>('/profile', 'PATCH', { weapon: shown })))}>
                Équiper
              </Button>
            )}
          </div>
          <ErrorText>{error}</ErrorText>
          <WeaponViewer weapon={shown} color={cosmetic(me.equipped.beam).color} className="my-2 h-64 w-full sm:h-88" />
          <p className="text-center text-mute">Faites glisser pour tourner l’arme.</p>
        </Panel>
        <div className="grid gap-5">
          <Panel>
            <WeaponPicker value={shown} onChange={setShown} />
          </Panel>
          <Panel className="space-y-6">
            <dl className="space-y-3">
              {gauges.map(([label, value]) => (
                <div key={label} className="grid grid-cols-[8rem_1fr] items-center gap-3">
                  <dt className="text-mute">{label}</dt>
                  <dd className="h-2.5 -skew-x-[24deg] bg-void" role="meter" aria-label={label} aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full bg-linear-to-r from-violet to-electric transition-[width] duration-300" style={{ width: `${value * 100}%` }} />
                  </dd>
                </div>
              ))}
            </dl>
            <WeaponStats weapon={weapon} />
          </Panel>
        </div>
      </div>
    </>
  )
}
