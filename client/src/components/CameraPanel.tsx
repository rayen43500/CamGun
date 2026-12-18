import { Camera, CameraOff } from 'lucide-react'
import { QUALITIES, useCamera, useFacing, useOwnPose } from '../state/camera'
import type { Quality } from '../state/camera'
import { VideoTile } from './VideoTile'
import { Button, ErrorText, Field, inputClass } from './ui'

/** Mode à distance : aperçu de sa propre caméra avec la silhouette détectée, et réglages. */
export function CameraPanel({ settings = false }: { settings?: boolean }) {
  const camera = useCamera()
  const pose = useOwnPose()
  useFacing('user')

  let status = { text: 'Caméra coupée. Personne ne vous voit.', color: 'text-mute' }
  if (camera.stream) {
    if (camera.detector === 'error') {
      status = { text: 'La détection ne démarre pas. Rechargez la page ou essayez un autre navigateur.', color: 'text-danger' }
    } else if (camera.detector === 'loading') status = { text: 'Chargement de la détection…', color: 'text-mute' }
    else if (!pose) status = { text: 'Aucune silhouette : reculez et montrez votre tête et vos épaules.', color: 'text-warn' }
    else if (!pose.head || !pose.torso) status = { text: 'Presque : montrez votre tête et votre buste.', color: 'text-warn' }
    else status = { text: 'Silhouette détectée. Vous êtes prêt à jouer.', color: 'text-ok' }
  }

  return (
    <div className="space-y-4">
      <div className="aspect-video">
        <VideoTile stream={camera.stream} mirrored pose={pose} />
      </div>
      <p role="status" className={status.color}>
        {status.text}
      </p>
      <ErrorText>{camera.error}</ErrorText>
      {camera.stream ? (
        <Button variant="danger" onClick={camera.stop}>
          <CameraOff aria-hidden size={18} /> Couper la caméra
        </Button>
      ) : (
        <Button onClick={() => camera.start({ facing: 'user' })} disabled={camera.starting}>
          <Camera aria-hidden size={18} /> {camera.starting ? 'Ouverture…' : 'Activer la caméra'}
        </Button>
      )}
      {settings && camera.stream && (
        <div className="grid gap-4 pt-2 sm:grid-cols-2">
          <Field label="Appareil">
            <select
              className={inputClass}
              value={camera.deviceId}
              onChange={(e) => camera.start({ facing: 'user', deviceId: e.target.value })}
            >
              {camera.devices.map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || `Caméra ${i + 1}`}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Qualité" hint="Choisissez « Économe » si la vidéo saccade.">
            <select
              className={inputClass}
              value={camera.quality}
              onChange={(e) => camera.start({ facing: 'user', quality: e.target.value as Quality })}
            >
              {Object.entries(QUALITIES).map(([id, q]) => (
                <option key={id} value={id}>
                  {q.label}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}
    </div>
  )
}
