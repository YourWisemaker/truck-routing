interface Props {
  status: 'loading' | 'ready' | 'failed'
  onRetry: () => void
}

export function HeatmapStatus({ status, onRetry }: Props) {
  return (
    <div className="heatmap-status" role="status">
      {status === 'loading' && <p>Loading the 48 hour forecast map</p>}
      {status === 'failed' && (
        <p>
          The forecast map did not load. The routes are not affected.{' '}
          <button type="button" className="link-button" onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
    </div>
  )
}
