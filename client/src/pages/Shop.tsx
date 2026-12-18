import { Coins } from 'lucide-react'
import { Avatar } from '../components/Avatar'
import { Crosshair } from '../components/Reticle'
import { WeaponArt } from '../components/WeaponArt'
import { Button, ErrorText, PageTitle, Panel, useAction } from '../components/ui'
import { api } from '../lib/api'
import type { Cosmetic, Me, Slot } from '../lib/types'
import { useMe, useSession } from '../state/session'

const SLOTS: [Slot, string][] = [
  ['crosshair', 'Viseurs'],
  ['beam', 'Couleurs de tir'],
  ['frame', "Cadres d'avatar"],
]

function Preview({ item, me }: { item: Cosmetic; me: Me }) {
  if (item.slot === 'crosshair') return <Crosshair item={item} size={92} />
  if (item.slot === 'beam') return <WeaponArt weapon={me.weapon} color={item.color} className="w-28" />
  return <Avatar id={me.avatar} frame={item.color} size={56} />
}

export function ShopPage() {
  const me = useMe()
  const { catalog, setMe } = useSession()
  const { busy, error, run } = useAction()
  const post = (path: string) => run(async () => setMe(await api<Me>(path, 'POST')))

  return (
    <>
      <PageTitle title="Boutique">
        Gagnez des coins en jouant, dépensez-les en style. Aucun objet ne donne d’avantage en combat.
      </PageTitle>
      <ErrorText>{error}</ErrorText>
      {SLOTS.map(([slot, title]) => (
        <section key={slot} className="mb-10">
          <h2 className="mb-4 text-2xl">{title}</h2>
          <ul className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {catalog.cosmetics
              .filter((c) => c.slot === slot)
              .map((item) => (
                <li key={item.id}>
                  <Panel className="flex h-full flex-col items-center gap-3 text-center">
                    <div className="grid h-20 place-items-center">
                      <Preview item={item} me={me} />
                    </div>
                    <h3 className="text-lg">{item.name}</h3>
                    <div className="mt-auto flex min-h-12 items-center">
                      {me.equipped[slot] === item.id ? (
                        <span className="font-semibold text-ok">Équipé</span>
                      ) : me.inventory.includes(item.id) ? (
                        <Button variant="secondary" disabled={busy} onClick={() => post(`/inventory/${item.id}/equip`)}>
                          Équiper
                        </Button>
                      ) : (
                        <Button
                          disabled={busy || me.coins < item.price}
                          aria-label={`Acheter ${item.name} pour ${item.price} coins`}
                          onClick={() => post(`/shop/${item.id}/buy`)}
                        >
                          <Coins aria-hidden size={18} /> {item.price}
                        </Button>
                      )}
                    </div>
                  </Panel>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </>
  )
}
