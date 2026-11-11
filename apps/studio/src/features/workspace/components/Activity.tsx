const Spinner = () => (
  <svg className="spin" viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="9" fill="none" stroke="#e4e7eb" strokeWidth="3" />
    <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
  </svg>
)

/** What the builder is doing right now, or why it has not started. */
export const Activity = ({ text, working }: { text: string; working: boolean }) => (
  <div className="doing" data-testid="activity" role="status">
    {working && <Spinner />}
    {text}
  </div>
)
