import { Camera, CameraOff } from 'lucide-react'
import { useEffect } from 'react'
import { useSight } from '../hooks/useSight'
import type { Zone } from '../lib/types'
import { useCamera } from '../state/camera'
import { useMe, useSession } from '../state/session'
import { Reticle } from './Reticle'
import { Button, ErrorText, Field, inputClass } from './ui'

const SEEN: Record<Zone, string> = { head: 'la tête', body: 'le corps', limb: 'un bras ou une jambe' }

/** Stand de tir du lobby : caméra arrière, viseur et retour immédiat sur ce qui est visé. */
export function SightPanel({ onReady }: { onReady: (ready: boolean) => void }) {
  const camera = useCamera()
  const me = useMe()
  const { cosmetic } = useSession()
  const { video, status, aim } = useSight(camera.stream)
  const ready = !!camera.stream && status === 'ready'
  useEffect(() => onReady(ready), [onReady, ready])

  let hint = { text: 'Activez la caméra arrière. La vidéo reste sur votre téléphone.', color: 'text-mute' }
  if (camera.stream) {
    if (status === 'loading') hint = { text: 'Chargement de la détection…', color: 'text-mute' }
    else if (status === 'error') {
      hint = { text: 'La détection ne démarre pas. Rechargez la page ou essayez un autre navigateur.', color: 'text-danger' }
    } else if (aim.kind === 'hit') hint = { text: `Vous visez ${SEEN[aim.zone]}. La détection fonctionne.`, color: 'text-ok' }
    else if (aim.kind === 'doubt') hint = { text: 'Cible incertaine : rapprochez le viseur du corps.', color: 'text-warn' }
    else hint = { text: 'Entraînez-vous : visez votre adversaire.', color: 'text-ink' }
  }

  return (
    <div className="space-y-4">
      <div className="relative aspect-[4/5] max-h-[60dvh] w-full overflow-hidden bg-black sm:aspect-video">
        <video ref={video} muted playsInline autoPlay hidden={!camera.stream} className="size-full object-cover" />
        {camera.stream ? (
          <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-1/2">
            <Reticle item={cosmetic(me.equipped.crosshair)} zone={aim.kind === 'hit' ? aim.zone : undefined} doubt={aim.kind === 'doubt'} shot={0} cooldownMs={0} hit={null} size={150} />
          </div>
        ) : (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-2 text-mute">
            <CameraOff aria-hidden size={28} />
            Caméra coupée
          </div>
        )}
      </div>
      <p role="status" className={hint.color}>
        {hint.text}
      </p>
      <ErrorText>{camera.error}</ErrorText>
      {camera.stream ? (
        <div className="flex flex-wrap items-end gap-4">
          <Button variant="danger" onClick={camera.stop}>
            <CameraOff aria-hidden size={18} /> Couper la caméra
          </Button>
          {camera.devices.length > 1 && (
            <div className="min-w-48 flex-1">
              <Field label="Objectif">
                <select
                  className={inputClass}
                  value={camera.deviceId}
                  onChange={(e) => camera.start({ facing: 'environment', deviceId: e.target.value })}
                >
                  {camera.devices.map((d, i) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Caméra ${i + 1}`}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}
        </div>
      ) : (
        <Button onClick={() => camera.start({ facing: 'environment' })} disabled={camera.starting}>
          <Camera aria-hidden size={18} /> {camera.starting ? 'Ouverture…' : 'Activer la caméra arrière'}
        </Button>
      )}
    </div>
  )
}
