import { Link, createFileRoute } from '@tanstack/react-router'
import { BackIcon } from '../components/BackIcon'
import { FlowBar } from '../components/FlowBar'
import { NewAppForm } from '../features/apps/components/NewAppForm'

export const Route = createFileRoute('/_app/new')({
  validateSearch: (search): { idea?: string } => (typeof search.idea === 'string' ? { idea: search.idea } : {}),
  component: NewApp,
})

function NewApp() {
  const { me } = Route.useRouteContext()
  const idea = Route.useSearch().idea ?? me.idea ?? undefined
  return (
    <div className="page">
      <FlowBar
        title="New app"
        step="brief"
        back={
          <Link to="/" className="back" aria-label="Back to apps">
            <BackIcon />
          </Link>
        }
      />
      <div className="scroll">
        <main className="center">
          <div className="start">
            <h1>What do you want to build?</h1>
            <p className="mut" style={{ marginTop: 10, fontSize: 15 }}>
              Describe it in a sentence. We’ll ask the rest.
            </p>

            <NewAppForm idea={idea} />
          </div>
        </main>
      </div>
    </div>
  )
}
