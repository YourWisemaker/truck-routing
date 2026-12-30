import { useSyncExternalStore } from 'react'

// Phones, upright or on their side: too little map to hold a popup.
const COMPACT = '(max-width: 800px), (max-height: 600px)'

function subscribe(onChange: () => void) {
  const query = matchMedia(COMPACT)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

export const useIsCompact = () => useSyncExternalStore(subscribe, () => matchMedia(COMPACT).matches)
