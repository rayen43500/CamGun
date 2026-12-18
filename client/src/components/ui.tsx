import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { useState } from 'react'
import { messageOf } from '../lib/api'

const variants = {
  primary: 'bg-violet text-void hover:bg-[#bb7afa]',
  secondary: 'bg-raised text-ink hover:bg-[#2a2257]',
  danger: 'bg-danger text-void hover:bg-[#ff7a90]',
}

/** Classes partagées entre <Button> et les liens présentés comme des boutons. */
export const buttonClass = (variant: keyof typeof variants = 'primary', extra = '') =>
  `cut sheen inline-flex items-center justify-center gap-2 px-5 py-2.5 font-display font-semibold transition-colors disabled:cursor-not-allowed active:translate-y-px disabled:opacity-45 ${variants[variant]} ${extra}`

export function Button({
  variant,
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: keyof typeof variants }) {
  return <button type="button" {...props} className={buttonClass(variant, className)} />
}

export const inputClass =
  'w-full rounded-md border border-line bg-void px-3 py-2.5 text-ink placeholder:text-mute/70 focus:border-electric focus:outline-none'

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[0.95rem] text-mute">{hint}</span>}
    </label>
  )
}

export function Panel({ className = '', children }: { className?: string; children: ReactNode }) {
  return <section className={`panel p-5 sm:p-6 ${className}`}>{children}</section>
}

export function ErrorText({ children }: { children: ReactNode }) {
  return children ? (
    <p role="alert" className="text-danger">
      {children}
    </p>
  ) : null
}

export function PageTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-7">
      <h1 className="text-3xl sm:text-4xl">{title}</h1>
      {children && <p className="mt-2 max-w-[62ch] text-mute">{children}</p>}
    </header>
  )
}

/** Choix exclusif présenté en boutons, accessible au clavier comme des boutons radio. */
export function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string; disabled?: boolean }[]
  onChange: (value: T) => void
}) {
  return (
    <fieldset>
      <legend className="mb-1.5 font-medium">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={o.value === value}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={`rounded-md border px-4 py-2 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
              o.value === value ? 'border-violet bg-violet/20 text-ink' : 'border-line text-mute hover:text-ink'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

/** Exécute une action serveur en gérant l'attente et le message d'erreur. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(messageOf(err))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}
