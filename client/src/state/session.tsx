import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ApiError, api, messageOf } from '../lib/api'
import { socket } from '../lib/socket'
import type { Catalog, Cosmetic, Me } from '../lib/types'

interface Session {
  catalog: Catalog
  me: Me | null
  setMe: (me: Me | null) => void
  refresh: () => Promise<void>
  cosmetic: (id: string) => Cosmetic
}
const SessionContext = createContext<Session | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<Catalog | null>(null)
  const [me, setMe] = useState<Me | null>(null)
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    try {
      setMe(await api<Me>('/auth/me'))
    } catch (err) {
      if (!(err instanceof ApiError && err.status === 401)) throw err
      setMe(null)
    }
  }, [])

  const load = useCallback(async () => {
    setError('')
    try {
      const [data] = await Promise.all([api<Catalog>('/catalog'), refresh()])
      setCatalog(data)
    } catch (err) {
      setError(messageOf(err))
    }
  }, [refresh])
  useEffect(() => void load(), [load])

  const userId = me?.id
  useEffect(() => {
    if (!userId) return
    socket.connect()
    return () => void socket.disconnect()
  }, [userId])

  const value = useMemo(
    () => catalog && { catalog, me, setMe, refresh, cosmetic: (id: string) => catalog.cosmetics.find((c) => c.id === id)! },
    [catalog, me, refresh],
  )
  if (value) return <SessionContext value={value}>{children}</SessionContext>
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      {error ? (
        <div>
          <p className="mb-4 text-mute">{error}</p>
          <button onClick={load} className="cut bg-violet px-5 py-2 font-semibold text-void">
            Réessayer
          </button>
        </div>
      ) : (
        <p className="text-mute">Chargement…</p>
      )}
    </div>
  )
}

export function useSession() {
  const session = useContext(SessionContext)
  if (!session) throw new Error('SessionProvider manquant')
  return session
}
/** À utiliser dans les pages protégées par <RequireAuth>. */
export function useMe() {
  const { me } = useSession()
  if (!me) throw new Error('Page protégée rendue sans utilisateur')
  return me
}
