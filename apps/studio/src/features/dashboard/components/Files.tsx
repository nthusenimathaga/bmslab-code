import type { Files as FilesData } from '@bms/shared/dashboard'
import { useRef, useState } from 'react'
import { Icon } from '../../../components/Icon'
import { Problem } from '../../../components/Problem'
import { api } from '../../../lib/api'
import { bytes, when } from '../../../lib/format'
import { useAction } from '../../../lib/hooks'
import type { SectionProps } from '../sections'
import { useLoad } from '../useLoad'
import { Head, Segments, ViewOnly, Waiting } from './parts'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const isImage = (key: string) => /\.(jpe?g|png|gif|webp|svg|avif)$/i.test(key)
type Kind = 'all' | 'images' | 'documents'

/** What the app keeps in its bucket. In Test files can be added and removed; both can be downloaded. */
export function Files({ appId, env, canChange }: SectionProps) {
  const path = `/apps/${appId}/dashboard/files`
  const { data, refusal, reload } = useLoad<FilesData>(`${path}?env=${env}`)
  const [kind, setKind] = useState<Kind>('all')
  const picker = useRef<HTMLInputElement>(null)
  const action = useAction()

  const upload = (file: File | undefined) => {
    if (!file) return
    if (file.size > MAX_FILE_BYTES) return action.setError('That file is over 10 MB. Upload a smaller one.')
    void action.run(async () => {
      await api(`${path}?env=${env}&name=${encodeURIComponent(file.name)}`, { file })
      await reload()
    })
  }
  const remove = (key: string) =>
    action.run(async () => {
      await api(`${path}?env=${env}&key=${encodeURIComponent(key)}`, { method: 'DELETE' })
      await reload()
    })

  const shown = data?.files.filter((f) => kind === 'all' || (kind === 'images') === isImage(f.key)) ?? []

  return (
    <>
      <Head title="Files" env={env}>
        {env === 'live' ? (
          <ViewOnly />
        ) : (
          canChange && (
            <>
              <input ref={picker} type="file" hidden data-testid="file-picker" onChange={(e) => (upload(e.target.files?.[0]), (e.target.value = ''))} />
              <button className="b bp" disabled={action.busy} onClick={() => picker.current?.click()}>
                <Icon name="upload" size={14} />
                Upload
              </button>
            </>
          )
        )}
      </Head>
      {data ? (
        <>
          <div className="bar-row">
            <div className="meter">
              <div>
                <span className="mut">Storage</span>
                <span>
                  {bytes(data.usedBytes)} of {bytes(data.quotaBytes)}
                </span>
              </div>
              <div>
                <span style={{ width: `${Math.min(100, (data.usedBytes / data.quotaBytes) * 100)}%` }} />
              </div>
            </div>
            <span className="right">
              <Segments
                label="Filter by type"
                value={kind}
                onPick={setKind}
                options={[
                  { id: 'all', label: 'All' },
                  { id: 'images', label: 'Images' },
                  { id: 'documents', label: 'Documents' },
                ]}
              />
            </span>
          </div>
          <Problem>{action.error}</Problem>
          <div className="tw">
            <table className="t" data-testid="files">
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Size</th>
                  <th scope="col">Added</th>
                  <th scope="col">
                    <span className="sr">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((f) => (
                  <tr key={f.key}>
                    <td>
                      <span className="file">
                        <span>
                          <Icon name={isImage(f.key) ? 'image' : 'doc'} size={14} />
                        </span>
                        <span className="strong">{f.key}</span>
                      </span>
                    </td>
                    <td className="mut num" style={{ textAlign: 'left' }}>
                      {bytes(f.size)}
                    </td>
                    <td className="mut">{when(f.at)}</td>
                    <td className="acts">
                      <a className="b bq ib" aria-label={`Download ${f.key}`} href={`/api${path}/download?env=${env}&key=${encodeURIComponent(f.key)}`} download>
                        <Icon name="download" size={15} />
                      </a>
                      {canChange && (
                        <button className="b bq ib" aria-label={`Delete ${f.key}`} disabled={action.busy} onClick={() => remove(f.key)}>
                          <Icon name="trash" size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sub foot">{shown.length ? 'Files are stored in South Africa. Test and Live have separate storage.' : 'No files here yet. Test and Live have separate storage.'}</p>
        </>
      ) : (
        <Waiting refusal={refusal} />
      )}
    </>
  )
}
