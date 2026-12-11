import { createContext, useContext, useState, type FormEvent, type ReactNode } from 'react'
import { FieldError } from './ui'
import { time12 } from '../lib/attendance'

/* Item 15: inline form validation. <Form> uses the fields' own rules (required, type="email",
   minLength…) but shows the message under the field in plain words instead of a browser bubble,
   focuses the first problem, and updates while the person types. Nothing typed is ever cleared. */

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
const Errors = createContext<Record<string, string>>({})

function message(el: Field): string {
  const v = el.validity
  if (v.valid) return ''
  if (v.valueMissing) return el.type === 'checkbox' ? 'Please tick this.' : 'This is required.'
  if (v.typeMismatch && el.type === 'email') return 'Enter a valid email address, like name@example.com.'
  if (v.typeMismatch && el.type === 'url') return 'Enter a full link starting with https://'
  if (v.patternMismatch && el.title) return el.title
  if (v.tooShort) return `Use at least ${(el as HTMLInputElement).minLength} characters.`
  if (v.tooLong) return `Use at most ${(el as HTMLInputElement).maxLength} characters.`
  const day = (d: string) => new Date(`${d}T00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' })
  if (el.type === 'time' && v.rangeUnderflow) return `Pick ${time12((el as HTMLInputElement).min)} or later.`
  if (el.type === 'time' && v.rangeOverflow) return `Pick ${time12((el as HTMLInputElement).max)} or earlier.`
  if (el.type === 'date' && v.rangeUnderflow) return `Pick ${day((el as HTMLInputElement).min)} or later.`
  if (el.type === 'date' && v.rangeOverflow) return `Pick ${day((el as HTMLInputElement).max)} or earlier.`
  if (v.rangeUnderflow) return `The lowest allowed is ${(el as HTMLInputElement).min}.`
  if (v.rangeOverflow) return `The highest allowed is ${(el as HTMLInputElement).max}.`
  return el.validationMessage
}

const fields = (f: HTMLFormElement) => Array.from(f.elements).filter((e): e is Field => 'validity' in e && !!(e as Field).id)

export function Form({ onSubmit, children, className }: { onSubmit: (e: FormEvent<HTMLFormElement>) => void; children: ReactNode; className?: string }) {
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [tried, setTried] = useState(false)

  const check = (f: HTMLFormElement) => {
    const next: Record<string, string> = {}
    for (const el of fields(f)) {
      const m = message(el)
      if (m) next[el.id] = m
      el.setAttribute('aria-invalid', m ? 'true' : 'false')
      if (m) el.setAttribute('aria-describedby', `${el.id}-err`)
    }
    setErrors(next)
    return next
  }

  return (
    <Errors.Provider value={errors}>
      <form
        noValidate
        className={className}
        onInput={(e) => tried && check(e.currentTarget)}
        onSubmit={(e) => {
          setTried(true)
          const bad = check(e.currentTarget)
          const first = Object.keys(bad)[0]
          if (first) {
            e.preventDefault()
            document.getElementById(first)?.focus()
            return
          }
          onSubmit(e)
        }}
      >
        {children}
      </form>
    </Errors.Provider>
  )
}

/** The message for one field of the surrounding <Form>, by the field's id. */
export function Err({ for: id }: { for: string }) {
  const text = useContext(Errors)[id]
  return <FieldError id={`${id}-err`} text={text} />
}

/** Show a server-side problem under the form (input stays as typed). */
export function FormError({ text }: { text?: string }) {
  if (!text) return null
  return <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-sm text-rose-300" role="alert">{text}</p>
}
