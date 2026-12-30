const HIGHWAY = /^(I|US)[- ](\d+)\s*(.*)$/

const SHIELDS: Record<string, string> = {
  I: 'M3 5 C7 6 10 5 14 2 C18 5 21 6 25 5 C28 13 25 23 14 27 C3 23 0 13 3 5Z',
  US: 'M4 2 L8 4 L14 2 L20 4 L24 2 L27 7 C24 13 28 21 14 27 C0 21 4 13 1 7Z',
}

function Highway({ text }: { text: string }) {
  const match = HIGHWAY.exec(text)
  if (!match) return <span>{text}</span>
  const [, system, number, rest] = match
  return (
    <span className="highway">
      <svg viewBox="0 0 28 28" width="30" height="30">
        <path d={SHIELDS[system]} className="shield" />
        <text x="14" y="18.5" textAnchor="middle" className="shield-number">
          {number}
        </text>
      </svg>
      {rest}
    </span>
  )
}

/** "via I-80 W, I-76 W" drawn with the shields a driver reads on the road. */
export function RouteName({ name }: { name: string }) {
  const roads = name.replace(/^via /, '').split(', ')
  return (
    <span className="route-name">
      <span className="sr-only">{roads.join(', ')}</span>
      <span className="route-roads" aria-hidden="true">
        {roads.map((road) => (
          <Highway key={road} text={road} />
        ))}
      </span>
    </span>
  )
}
