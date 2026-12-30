import { useState, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import type { IntervalMi } from '../api/types'
import { nextQuarterHour, wallTimeToUtc, zoneLabel } from '../lib/time'
import { exampleDraft, validateTrip, type Place, type Trip, type TripDraft, type TripErrors } from '../lib/trip'
import { Field } from './Field'
import { PlaceField } from './PlaceField'
import { Segmented } from './Segmented'
import { TripSummary } from './TripSummary'

interface Props {
  isOpen: boolean
  submittedTrip: Trip | null
  serverErrors: TripErrors
  onSubmit: (trip: Trip) => void
  onEdit: () => void
  onIntervalChange: (interval: IntervalMi) => void
}

const INTERVALS = ([10, 25, 50] as const).map((value) => ({ value, label: `${value} mi` }))

function departureZone({ origin, departure }: TripDraft) {
  if (!origin) return null
  const utc = wallTimeToUtc(departure, origin.zone)
  return zoneLabel(Number.isNaN(utc.getTime()) ? new Date() : utc, origin.zone)
}

export function TripForm(props: Props) {
  const { isOpen, submittedTrip, serverErrors, onSubmit, onEdit, onIntervalChange } = props
  const [draft, setDraft] = useState(() => exampleDraft(new Date()))
  const [ownErrors, setOwnErrors] = useState<TripErrors>({})
  // Server errors describe the values that were sent, so any edit retires them.
  const [retiredErrors, setRetiredErrors] = useState<TripErrors | null>(null)
  const errors = { ...(serverErrors === retiredErrors ? null : serverErrors), ...ownErrors }
  const [isDepartureTyped, setIsDepartureTyped] = useState(false)
  const zone = departureZone(draft)

  const update = (change: Partial<TripDraft>) => {
    setDraft((current) => ({ ...current, ...change }))
    setOwnErrors({})
    setRetiredErrors(serverErrors)
  }

  function changeOrigin(origin: Place | null) {
    // "Leaving now" means something else on another clock, unless the driver chose the time.
    const isDefault = origin && !isDepartureTyped
    update(isDefault ? { origin, departure: nextQuarterHour(new Date(), origin.zone) } : { origin })
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const { trip, errors: found } = validateTrip(draft, new Date())
    // The errors must be on the page before the first one can take focus.
    const form = event.currentTarget
    flushSync(() => setOwnErrors(found ?? {}))
    if (trip) onSubmit(trip)
    else form.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
  }

  return (
    <form className="trip" noValidate onSubmit={submit} aria-label="Trip">
      {!isOpen && submittedTrip && <TripSummary trip={submittedTrip} onEdit={onEdit} />}
      {isOpen && (
        <>
          <PlaceField
            label="Origin"
            value={draft.origin}
            error={errors.origin}
            onChange={changeOrigin}
          />
          <PlaceField
            label="Destination"
            value={draft.destination}
            error={errors.destination}
            onChange={(destination) => update({ destination })}
          />
          <div className="field-row">
            <Field
              label={zone ? `Departure (${zone})` : 'Departure'}
              error={errors.departure}
              hint="Every time on this page is in the origin's time zone."
            >
              {(aria) => (
                <input
                  {...aria}
                  type="datetime-local"
                  value={draft.departure}
                  onChange={(event) => {
                    setIsDepartureTyped(true)
                    update({ departure: event.target.value })
                  }}
                />
              )}
            </Field>
            <Field label="Load weight (lb)" error={errors.load_lb} hint="Cargo only.">
              {(aria) => (
                <input
                  {...aria}
                  type="text"
                  inputMode="numeric"
                  value={draft.loadLb}
                  onChange={(event) => update({ loadLb: event.target.value })}
                />
              )}
            </Field>
          </div>
        </>
      )}
      <Segmented
        legend="Check the weather every"
        name="interval"
        options={INTERVALS}
        value={draft.intervalMi}
        onChange={(intervalMi) => {
          update({ intervalMi })
          // An open form is a trip still being written, so it waits for the button.
          if (!isOpen) onIntervalChange(intervalMi)
        }}
      />
      {isOpen && (
        <button type="submit" className="primary-button">
          Compare routes
        </button>
      )}
    </form>
  )
}
