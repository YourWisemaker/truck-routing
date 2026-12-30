import type { Plan } from '../api/types'
import { RouteCard } from './RouteCard'

interface Props {
  plan: Plan
  zone: string
  selectedId: string | undefined
  onSelect: (id: string) => void
}

export function RouteList({ plan, zone, selectedId, onSelect }: Props) {
  const { route_id: bestId, do_not_depart: isBlocked } = plan.recommendation
  return (
    <section aria-label="Routes">
      <ol className="route-list">
        {plan.routes.map((route) => (
          <RouteCard
            key={route.id}
            route={route}
            zone={zone}
            isSelected={route.id === selectedId}
            isRecommended={route.id === bestId && !isBlocked}
            onSelect={() => onSelect(route.id)}
          />
        ))}
      </ol>
      <p className="muted">Driving time leaves out rest breaks, fuel stops and traffic.</p>
    </section>
  )
}
