import { Component, type ReactNode } from 'react'

/** Without WebGL, or if the map script fails to load, the plan in the panel must keep working. */
export class MapBoundary extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  state = { hasFailed: false }

  static getDerivedStateFromError() {
    return { hasFailed: true }
  }

  render() {
    if (!this.state.hasFailed) return this.props.children
    return (
      <p className="map-message" role="alert">
        The map could not load in this browser. Routes and checkpoints are listed in the panel.
      </p>
    )
  }
}
