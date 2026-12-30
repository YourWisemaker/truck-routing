import type { Plan } from '../api/types'
import { RouteName } from './RouteName'

/** Reads like a highway guide sign: green to go, red to stay. */
export function Recommendation({ plan }: { plan: Plan }) {
  const { do_not_depart: isBlocked, reason, route_id: routeId } = plan.recommendation
  const route = plan.routes.find(({ id }) => id === routeId)
  return (
    <section className="sign" data-blocked={isBlocked} aria-label="Recommendation">
      <h2>
        {isBlocked ? 'Do not depart' : 'Take '}
        {!isBlocked && route && <RouteName name={route.name} />}
      </h2>
      <p>{reason}</p>
      {isBlocked && route && (
        <p className="sign-least-bad">
          Least bad route: <RouteName name={route.name} />
        </p>
      )}
    </section>
  )
}
