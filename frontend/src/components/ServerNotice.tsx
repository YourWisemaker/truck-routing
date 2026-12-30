import type { ServerStatus } from '../hooks/useServerWake'

interface Props {
  status: ServerStatus
  onRetry: () => void
}

export function ServerNotice({ status, onRetry }: Props) {
  return (
    <div role="status">
      {status === 'waking' && (
        <p className="notice">
          Waking the server, first load can take about a minute. You can fill in the trip meanwhile.
        </p>
      )}
      {status === 'unreachable' && (
        <p className="notice">
          The server has not answered for two minutes.{' '}
          <button type="button" className="link-button" onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
    </div>
  )
}
