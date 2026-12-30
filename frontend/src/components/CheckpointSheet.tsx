import type { Checkpoint } from '../api/types'
import { CheckpointDetail } from './CheckpointDetail'

interface Props {
  checkpoint: Checkpoint
  zone: string
  onClose: () => void
}

/** The popup's content for small screens, where a popup would not fit on the map. */
export function CheckpointSheet({ checkpoint, zone, onClose }: Props) {
  return (
    <section className="checkpoint-sheet" aria-label="Checkpoint">
      <CheckpointDetail checkpoint={checkpoint} zone={zone} />
      <button type="button" aria-label="Close checkpoint" onClick={onClose}>
        &times;
      </button>
    </section>
  )
}
