interface Props {
  label: string
  hint: string
  onHistory?: () => void
  onBack?: () => void
  onSwitch: () => void
}

/** Who is using the app, with History (or Back) and Switch staff. */
export function StaffBar({ label, hint, onHistory, onBack, onSwitch }: Props) {
  return (
    <div className="staffbar no-print">
      {onBack && <button className="btn small" onClick={onBack}>← Back</button>}
      <span className="who" title="Signed in with this staff code">{label} <span className="hint-code">··{hint}</span></span>
      {onHistory && <button className="btn small" onClick={onHistory}>History</button>}
      <button className="linkbtn small" onClick={onSwitch}>Switch staff</button>
    </div>
  )
}
