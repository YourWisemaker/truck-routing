import { useId, type ReactNode } from 'react'

interface FieldAria {
  id: string
  'aria-invalid': boolean
  'aria-describedby': string
}

interface Props {
  label: string
  error?: string
  hint?: string | null
  children: (aria: FieldAria) => ReactNode
}

/** Ties a label, a hint and an error message to one input. */
export function Field({ label, error, hint, children }: Props) {
  const id = useId()
  const messageId = `${id}-message`
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': error !== undefined, 'aria-describedby': messageId })}
      <p id={messageId} className={error ? 'field-error' : 'field-hint'} aria-live="polite">
        {error ?? hint}
      </p>
    </div>
  )
}
