import { useEffect } from 'react'

/** Garde l'écran allumé : un joueur en embuscade peut rester longtemps sans toucher son téléphone. */
export function useWakeLock() {
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let stopped = false
    const request = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock?.request('screen')
        if (stopped) void next?.release()
        else lock = next ?? null
      } catch {
        // Refusé en mode économie d'énergie : le jeu reste utilisable.
      }
    }
    void request()
    // Le système relâche le verrou dès que l'onglet passe en arrière-plan.
    document.addEventListener('visibilitychange', request)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', request)
      void lock?.release()
    }
  }, [])
}
