import { useId, useState, type KeyboardEvent } from 'react'
import { usePlaceSearch } from '../hooks/usePlaceSearch'
import type { Place } from '../lib/trip'
import { Field } from './Field'

interface Props {
  label: string
  value: Place | null
  error?: string
  onChange: (place: Place | null) => void
}

const MESSAGES = {
  idle: null,
  searching: null,
  failed: 'Place search is not responding. Edit the name to try again.',
  done: 'No match in the US, Canada or Mexico.',
}

export function PlaceField({ label, value, error, onChange }: Props) {
  const listId = useId()
  const [text, setText] = useState(value?.label ?? '')
  // Null once a place is picked, so filling in the full name does not start another search.
  const [query, setQuery] = useState<string | null>(null)
  const [isFocused, setIsFocused] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)
  const { status, places } = usePlaceSearch(query)

  const isOpen = isFocused && query !== null && places.length > 0
  // While searching, the list still answers the previous text, so the keyboard cannot pick from it.
  const active = status === 'done' ? Math.min(activeIndex, places.length - 1) : -1
  const message = places.length === 0 ? MESSAGES[status] : null

  function type(next: string) {
    setText(next)
    setQuery(next)
    setActiveIndex(0)
    if (value) onChange(null)
  }

  function pick(place: Place) {
    setText(place.label)
    setQuery(null)
    onChange(place)
  }

  function handleKey(event: KeyboardEvent) {
    if (!isOpen) return
    const actions: Record<string, () => void> = {
      ArrowDown: () => setActiveIndex((active + 1) % places.length),
      ArrowUp: () => setActiveIndex((active - 1 + places.length) % places.length),
      Enter: () => pick(places[active]),
      Escape: () => setQuery(null),
    }
    const action = actions[event.key]
    if (!action) return
    event.preventDefault()
    if (active >= 0 || event.key === 'Escape') action()
  }

  return (
    <Field label={label} error={error} hint={message}>
      {(aria) => (
        <div className="combobox">
          <input
            {...aria}
            type="text"
            role="combobox"
            autoComplete="off"
            spellCheck={false}
            aria-autocomplete="list"
            aria-expanded={isOpen}
            aria-controls={listId}
            aria-activedescendant={isOpen && active >= 0 ? `${listId}-${active}` : undefined}
            placeholder="City or address"
            value={text}
            onChange={(event) => type(event.target.value)}
            onFocus={(event) => {
              setIsFocused(true)
              event.target.select()
            }}
            onBlur={() => setIsFocused(false)}
            onKeyDown={handleKey}
          />
          <ul id={listId} role="listbox" aria-label={`${label} suggestions`} hidden={!isOpen}>
            {places.map((place, index) => (
              <li
                key={place.label}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={index === active}
                // Pointer down, because the input's blur would close the list before a click.
                onPointerDown={(event) => {
                  event.preventDefault()
                  pick(place)
                }}
              >
                {place.label}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Field>
  )
}
