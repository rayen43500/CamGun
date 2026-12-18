import type { RoomState } from '../../lib/types'

/** Rappel affiché dans le lobby et pendant le compte à rebours du mode sur place. */
export function SafetyRules({ room }: { room: RoomState }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5 marker:text-warn">
      {room.walkOnly && (
        <li>
          <strong>Marche uniquement</strong>, on ne court pas.
        </li>
      )}
      <li>
        {room.playArea ? (
          <>
            Zone de jeu : <strong>{room.playArea}</strong>.
          </>
        ) : (
          'Mettez-vous d’accord sur les pièces autorisées.'
        )}
      </li>
      <li>Dégagez le sol, restez loin des escaliers et des balcons.</li>
      <li>Personne d’autre dans la zone : toute personne visée compte comme l’adversaire.</li>
    </ul>
  )
}
