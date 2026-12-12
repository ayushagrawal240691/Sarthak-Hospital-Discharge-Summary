import { useState } from 'react'
import { hospital } from '../summary/config'

/** The hospital logo, or its name in text if the logo can't load (no internet, blocked). */
export function Logo({ height }: { height?: number }) {
  const [failed, setFailed] = useState(false)
  if (failed || !hospital.logoUrl) return <span className="logo-text">{hospital.name.toUpperCase()}</span>
  return <img src={hospital.logoUrl} alt={hospital.name} style={height ? { height } : undefined} onError={() => setFailed(true)} />
}

export function AppBar({ subtitle }: { subtitle: string }) {
  return (
    <header className="appbar no-print">
      <Logo />
      <div className="sub">{subtitle}</div>
    </header>
  )
}
