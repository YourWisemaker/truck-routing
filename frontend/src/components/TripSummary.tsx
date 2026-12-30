import { formatDateTime } from '../lib/time'
import { shortLabel, type Trip } from '../lib/trip'

interface Props {
  trip: Trip
  onEdit: () => void
}

export function TripSummary({ trip, onEdit }: Props) {
  const { origin, destination, departure, loadLb } = trip
  return (
    <div className="trip-summary">
      <div>
        <p className="trip-places">
          {shortLabel(origin)} to {shortLabel(destination)}
        </p>
        <p className="muted">
          Leaves {formatDateTime(new Date(departure), origin.zone)} with{' '}
          {loadLb.toLocaleString('en-US')} lb. All times are in the origin's zone.
        </p>
      </div>
      <button type="button" className="quiet-button" onClick={onEdit}>
        Edit trip
      </button>
    </div>
  )
}
