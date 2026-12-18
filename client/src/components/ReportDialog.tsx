import { useEffect, useRef, useState } from 'react'
import { api } from '../lib/api'
import { Button, ErrorText, Field, inputClass, useAction } from './ui'

export function ReportDialog({ player, onClose }: { player: { id: string; username: string }; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [reason, setReason] = useState('nudity')
  const [details, setDetails] = useState('')
  const [block, setBlock] = useState(true)
  const [sent, setSent] = useState(false)
  const { busy, error, run } = useAction()
  useEffect(() => ref.current?.showModal(), [])

  const submit = () =>
    run(async () => {
      await api('/reports', 'POST', { userId: player.id, reason, details })
      if (block) await api(`/blocks/${player.id}`, 'PUT')
      setSent(true)
    })

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="report-title"
      className="cut m-auto w-[min(30rem,92vw)] bg-panel p-6 text-ink backdrop:bg-black/70"
    >
      <h2 id="report-title" className="mb-4 text-2xl">
        Signaler {player.username}
      </h2>
      {sent ? (
        <div className="space-y-5">
          <p>Signalement envoyé{block ? `. ${player.username} ne pourra plus rejoindre vos rooms` : ''}.</p>
          <Button onClick={() => ref.current?.close()}>Fermer</Button>
        </div>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <Field label="Motif">
            <select className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="nudity">Nudité ou contenu choquant</option>
              <option value="harassment">Harcèlement ou menaces</option>
              <option value="minor">Mineur en danger</option>
              <option value="cheating">Triche</option>
              <option value="other">Autre</option>
            </select>
          </Field>
          <Field label="Précisions (facultatif)">
            <textarea
              className={inputClass}
              rows={3}
              maxLength={500}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
          </Field>
          <label className="flex items-center gap-2.5">
            <input type="checkbox" className="size-5 accent-violet" checked={block} onChange={(e) => setBlock(e.target.checked)} />
            Bloquer aussi ce joueur
          </label>
          <ErrorText>{error}</ErrorText>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" variant="danger" disabled={busy}>
              Envoyer le signalement
            </Button>
            <Button variant="secondary" onClick={() => ref.current?.close()}>
              Annuler
            </Button>
          </div>
        </form>
      )}
    </dialog>
  )
}
