import type { Brief, BriefSection } from '@bms/shared/brief'
import { SectionForm } from './SectionForm'

/** One section of the brief: what it says, or the inputs to change it while it is being edited. */
export function SummarySection(props: {
  section: BriefSection
  brief: Brief
  canEdit: boolean
  editing: boolean
  busy: boolean
  onEdit: () => void
  onSave: (next: Brief) => void
  onCancel: () => void
}) {
  const { section } = props
  return (
    <section aria-label={section.heading}>
      <div className="row between" style={{ alignItems: 'baseline', marginBottom: 4 }}>
        <h2>{section.heading}</h2>
        {props.canEdit && !props.editing && (
          <button className="link small" style={{ fontWeight: 400 }} onClick={props.onEdit}>
            Edit
          </button>
        )}
      </div>
      {props.editing ? (
        <SectionForm section={section.key} brief={props.brief} busy={props.busy} onSave={props.onSave} onCancel={props.onCancel} />
      ) : (
        <dl>
          {section.rows.map((row, i) => (
            <div key={i}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  )
}
