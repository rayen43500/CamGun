import { Link } from 'react-router'
import { CameraPanel } from '../components/CameraPanel'
import { PageTitle, Panel, buttonClass } from '../components/ui'

export function CameraPage() {
  return (
    <>
      <PageTitle title="Caméra pour jouer à distance">
        À distance, votre caméra vous filme et vos adversaires vous voient. Les cadres bleus montrent ce que vos adversaires peuvent toucher : la tête et le buste.
      </PageTitle>
      <div className="grid gap-5 lg:grid-cols-[3fr_2fr]">
        <Panel>
          <CameraPanel settings />
        </Panel>
        <Panel>
          <h2 className="mb-4 text-2xl">Bien se placer</h2>
          <ul className="list-disc space-y-3 pl-5 marker:text-electric">
            <li>Asseyez-vous ou tenez-vous à un ou deux mètres de la caméra.</li>
            <li>Gardez de la place sur les côtés pour esquiver.</li>
            <li>Éclairez votre visage, évitez une fenêtre derrière vous.</li>
            <li>Retirez du champ ce que vous ne voulez pas montrer.</li>
            <li>Prévenez les personnes qui partagent la pièce.</li>
          </ul>
          <p className="mt-5 text-mute">
            À distance, rester hors champ plus de quatre secondes fait perdre des points de vie. Sur place, au contraire, se
            cacher fait partie du jeu : la caméra arrière se règle dans la room.
          </p>
          <Link to="/jouer" className={buttonClass('secondary', 'mt-6')}>
            Aller jouer
          </Link>
        </Panel>
      </div>
    </>
  )
}
