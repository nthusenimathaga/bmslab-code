import { ideas } from '@bms/shared/brief'
import { Link } from '@tanstack/react-router'
import { Icon } from '../../../components/Icon'

/** The apps page before there are any apps: what to do first, and a few ideas to start from. */
export function EmptyApps({ canBuild }: { canBuild: boolean }) {
  return (
    <main className="empty">
      <div>
        <div className="tiles" aria-hidden="true">
          <span />
          <span>
            <Icon name="plus" size={20} />
          </span>
          <span />
        </div>
        <h1>No apps yet</h1>
        <p className="mut" style={{ marginTop: 8, lineHeight: 1.6 }}>
          Describe what your business needs.
          <br />
          We’ll plan it with you before anything is built.
        </p>
        {canBuild && (
          <>
            <div className="row wrap" style={{ marginTop: 24, justifyContent: 'center' }}>
              <Link className="b bp" to="/new">
                <Icon name="plus" size={15} stroke={2} />
                New app
              </Link>
            </div>
            <p className="small" style={{ margin: '40px 0 10px', color: 'var(--subtle)' }}>
              Popular with businesses like yours
            </p>
            <div className="chips">
              {ideas.map((idea) => (
                <Link key={idea} className="chip-lg" to="/new" search={{ idea }}>
                  {idea}
                </Link>
              ))}
            </div>
          </>
        )}
        <p className="small" style={{ marginTop: 32 }}>
          Not sure where to start?{' '}
          <Link to="/help" search={{ topic: 'other' }}>
            Talk to a person
          </Link>
        </p>
      </div>
    </main>
  )
}
