import type { Checkpoint } from '../api/types'
import { formatAmount } from '../lib/format'
import { formatDateTime } from '../lib/time'
import { LevelBadge } from './LevelBadge'

interface Props {
  checkpoint: Checkpoint
  zone: string
}

export function CheckpointDetail({ checkpoint, zone }: Props) {
  const { levels } = checkpoint
  const conditions = [
    { name: 'Wind', amount: formatAmount(checkpoint.wind_mph, 0), unit: 'mph', level: levels.wind },
    { name: 'Rain', amount: formatAmount(checkpoint.rain_in_hr, 2), unit: 'in/hr', level: levels.rain },
    { name: 'Snow', amount: formatAmount(checkpoint.snow_in_hr, 1), unit: 'in/hr', level: levels.snow },
  ]
  return (
    <div className="detail">
      <p className="detail-title">
        Mile {Math.round(checkpoint.mile).toLocaleString('en-US')}
        <LevelBadge level={checkpoint.level} />
      </p>
      <p className="muted">{formatDateTime(new Date(checkpoint.eta), zone)}</p>
      <table>
        <tbody>
          {conditions.map(({ name, amount, unit, level }) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td>
                {amount} {unit}
              </td>
              <td>
                <LevelBadge level={level} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {checkpoint.load_adjusted && <p className="raised">Wind level raised for load weight</p>}
    </div>
  )
}
