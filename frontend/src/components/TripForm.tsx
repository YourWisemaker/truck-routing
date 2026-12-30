import { useState, type FormEvent } from 'react'
import type { IntervalMi } from '../api/types'
import { wallTimeToUtc, zoneLabel } from '../lib/time'
import { exampleDraft, validateTrip, type Trip, type TripDraft, type TripErrors } from '../lib/trip'
import { Field } from './Field'
import { PlaceField } from './PlaceField'
import { Segmented } from './Segmented'
import { TripSummary } from './TripSummary'

interface Props {
  isOpen: boolean
  submittedTrip: Trip | null
  isPlanning: boolean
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
  const { isOpen, submittedTrip, isPlanning, serverErrors, onSubmit, onEdit, onIntervalChange } = props
  const [draft, setDraft] = useState(() => exampleDraft(new Date()))
  const [ownErrors, setOwnErrors] = useState<TripErrors>({})
  // Server errors describe the values that were sent, so any edit retires them.
  const [retiredErrors, setRetiredErrors] = useState<TripErrors | null>(null)
  const errors = { ...(serverErrors === retiredErrors ? null : serverErrors), ...ownErrors }
  const zone = departureZone(draft)

  const update = (change: Partial<TripDraft>) => {
    setDraft((current) => ({ ...current, ...change }))
    setOwnErrors({})
    setRetiredErrors(serverErrors)
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const { trip, errors: found } = validateTrip(draft, new Date())
    setOwnErrors(found ?? {})
    if (trip) onSubmit(trip)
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
            onChange={(origin) => update({ origin })}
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
                  onChange={(event) => update({ departure: event.target.value })}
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
          onIntervalChange(intervalMi)
        }}
      />
      {isOpen && (
        <button type="submit" className="primary-button" disabled={isPlanning}>
          {isPlanning ? 'Comparing routes' : 'Compare routes'}
        </button>
      )}
    </form>
  )
}
