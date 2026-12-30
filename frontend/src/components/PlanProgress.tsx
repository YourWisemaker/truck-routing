/** Placeholder cards on the first plan. Later plans keep the old result, so one line is enough. */
export function PlanProgress({ hasResult }: { hasResult: boolean }) {
  return (
    <div className="progress">
      <p>
        {hasResult
          ? 'Updating. What you see below is still the previous result.'
          : 'Finding truck routes and checking the forecast along each one. This usually takes 10 seconds or less.'}
      </p>
      <div className="progress-bar" />
      {!hasResult && (
        <div className="skeletons" aria-hidden="true">
          <div />
          <div />
          <div />
        </div>
      )}
    </div>
  )
}
