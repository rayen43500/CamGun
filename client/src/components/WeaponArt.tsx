import { useEffect, useState } from 'react'
import type { WeaponId } from '../lib/types'

/** Photo de l'arme en 3D. Le moteur 3D n'est téléchargé qu'au premier affichage. */
export function WeaponArt({ weapon, color, className = '' }: { weapon: WeaponId; color: string; className?: string }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let stale = false
    import('../three/studio')
      .then((studio) => studio.weaponImage(weapon, color))
      .then((url) => !stale && setSrc(url))
      .catch((err) => console.info('Aperçu 3D indisponible :', err))
    return () => {
      stale = true
    }
  }, [weapon, color])
  return (
    <span className={`block aspect-[2/1] ${className}`}>
      {src && <img src={src} alt="" draggable={false} className="size-full object-contain" />}
    </span>
  )
}
