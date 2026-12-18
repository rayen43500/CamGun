import { Coins, LogOut } from 'lucide-react'
import { Link, NavLink, Navigate, Outlet, useLocation } from 'react-router'
import { api } from '../lib/api'
import { useCamera } from '../state/camera'
import { useSession } from '../state/session'
import { Avatar } from './Avatar'

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-display text-xl font-bold">
      <img src="/favicon.svg" alt="" width={30} height={30} />
      GameCam
    </span>
  )
}

/** Toujours visible quand la caméra tourne, sur toutes les pages. */
export function CameraIndicator() {
  const { stream, stop } = useCamera()
  if (!stream) return null
  return (
    <button
      type="button"
      onClick={stop}
      title="Couper la caméra"
      className="flex items-center gap-2 rounded-md bg-danger px-3 py-1.5 font-semibold whitespace-nowrap text-void"
    >
      <span className="size-2.5 animate-pulse rounded-full bg-void motion-reduce:animate-none" />
      Caméra active
      <span className="border-l border-void/40 pl-2">Couper</span>
    </button>
  )
}

export function RequireAuth() {
  const { me } = useSession()
  const { pathname } = useLocation()
  return me ? <Outlet /> : <Navigate to={`/connexion?suite=${encodeURIComponent(pathname)}`} replace />
}

const LINKS = [
  ['/jouer', 'Jouer'],
  ['/arsenal', 'Arsenal'],
  ['/boutique', 'Boutique'],
  ['/classement', 'Classement'],
  ['/historique', 'Historique'],
  ['/camera', 'Caméra'],
]

export function AppLayout() {
  const { me, setMe, cosmetic } = useSession()
  const { stop } = useCamera()
  if (!me) return null
  const logout = async () => {
    stop()
    await api('/auth/logout', 'POST').catch(() => {})
    setMe(null)
  }
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
        <Link to="/accueil" aria-label="GameCam, accueil">
          <Logo />
        </Link>
        <nav className="order-last flex w-full gap-1 overflow-x-auto lg:order-none lg:w-auto lg:flex-1">
          {LINKS.map(([to, label]) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `rounded-md px-2.5 py-2 font-medium whitespace-nowrap transition-colors ${isActive ? 'bg-raised text-ink' : 'text-mute hover:text-ink'}`
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-4">
          <CameraIndicator />
          <span className="flex items-center gap-1.5 font-semibold text-warn" title="Vos coins">
            <Coins aria-hidden size={18} /> {me.coins}
          </span>
          <Link to="/profil" title={me.username} aria-label={`Profil de ${me.username}`}>
            <Avatar id={me.avatar} frame={cosmetic(me.equipped.frame).color} size={34} />
          </Link>
          <button type="button" onClick={logout} aria-label="Se déconnecter" title="Se déconnecter" className="text-mute hover:text-ink">
            <LogOut size={20} />
          </button>
        </div>
      </header>
      <main className="pt-6">
        <Outlet />
      </main>
    </div>
  )
}
