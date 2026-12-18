import { Link, Navigate } from 'react-router'
import { AmbushDemo } from '../components/AmbushDemo'
import { Logo } from '../components/Layout'
import { WeaponArt } from '../components/WeaponArt'
import { buttonClass } from '../components/ui'
import { useSession } from '../state/session'
import type { Weapon, WeaponId } from '../lib/types'

const STEPS = [
  ['Partagez le code', 'Créez une room et envoyez son code à votre adversaire. Le navigateur du téléphone suffit, rien à installer.'],
  ['Cachez-vous', 'Quinze secondes pour prendre position : derrière un meuble, au bout du couloir, dans l’angle d’une porte.'],
  ['Visez, tirez', 'Placez le viseur sur votre adversaire à travers la caméra et touchez FIRE. Son téléphone vibre, ses points de vie tombent.'],
]

export function LandingPage() {
  const { me, catalog, cosmetic } = useSession()
  if (me) return <Navigate to="/accueil" replace />
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <header className="flex items-center justify-between py-5">
        <Logo />
        <Link to="/connexion" className="font-medium text-mute hover:text-ink">
          Se connecter
        </Link>
      </header>

      <main>
        <section className="grid items-center gap-10 pt-8 pb-20 lg:grid-cols-[4fr_5fr] lg:pt-10">
          <div>
            <h1 className="text-5xl text-wrap sm:text-6xl">
              Votre chambre devient votre <span className="text-violet">arène</span>.
            </h1>
            <p className="mt-5 max-w-[46ch] text-xl text-mute">
              Un laser game en réalité augmentée, sans équipement. Visez vos amis à travers la caméra du téléphone, esquivez
              pour de vrai, tendez des embuscades.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/inscription" className={buttonClass('primary', 'text-lg')}>
                Créer un compte gratuit
              </Link>
              <Link to="/connexion?suite=/jouer" className={buttonClass('secondary', 'text-lg')}>
                J’ai un code de room
              </Link>
            </div>
          </div>
          <div>
            <AmbushDemo />
            <p className="mt-3 text-mute">Essayez : il sort de sa cachette, visez et tirez. La tête fait le double de dégâts.</p>
          </div>
        </section>

        <section className="border-t border-line py-16">
          <h2 className="mb-8 text-3xl">Une partie en trois gestes</h2>
          <ol className="grid gap-8 md:grid-cols-3">
            {STEPS.map(([title, text], i) => (
              <li key={title}>
                <span className="font-display text-4xl font-bold text-electric">{i + 1}</span>
                <h3 className="mt-2 text-xl">{title}</h3>
                <p className="mt-1.5 text-mute">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="border-t border-line py-16">
          <h2 className="text-3xl">Vos amis sont loin ?</h2>
          <p className="mt-3 max-w-[62ch] text-mute">
            Jouez à distance, chacun chez soi face à sa caméra : vous les visez dans leur vidéo en direct, jusqu’à quatre
            joueurs, en duel, chacun pour soi ou par équipes.
          </p>
        </section>

        <section className="border-t border-line py-16">
          <div>
            <h2 className="text-3xl">Quatre armes, aucune à vendre</h2>
            <p className="mt-3 max-w-[50ch] text-mute">
              Toutes les armes sont accessibles dès la première partie. La boutique ne propose que des apparences.
            </p>
            <ul className="mt-8 grid grid-cols-2 gap-x-6 gap-y-10 lg:grid-cols-4">
              {(Object.entries(catalog.weapons) as [WeaponId, Weapon][]).map(([id, w]) => (
                <li key={id}>
                  <WeaponArt weapon={id} color={cosmetic('beam-default').color} className="w-full" />
                  <h3 className="mt-3 text-xl">{w.name}</h3>
                  <p className="text-mute">
                    {w.damage} de dégâts, {w.magazine} tirs
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="border-t border-line py-16">
          <div>
            <h2 className="text-3xl">Votre image reste entre joueurs</h2>
            <ul className="mt-6 grid gap-x-12 gap-y-6 text-mute md:grid-cols-2">
              <li>
                <strong className="text-ink">Aucun enregistrement.</strong> Sur place, la vidéo ne quitte pas votre
                téléphone. À distance, elle est chiffrée et visible seulement par les joueurs de la room.
              </li>
              <li>
                <strong className="text-ink">Détection sur votre appareil.</strong> Notre serveur reçoit des coordonnées,
                jamais d’image.
              </li>
              <li>
                <strong className="text-ink">Un bouton pour tout couper.</strong> Il reste visible tant que la caméra
                tourne.
              </li>
              <li>
                <strong className="text-ink">Mineurs protégés.</strong> Avant 18 ans, seules les rooms privées sur
                invitation sont accessibles.
              </li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  )
}
