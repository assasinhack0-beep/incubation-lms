import { useEffect, useMemo, useState } from 'react'
import { PageHeader } from '../../../components/Layout'
import { Empty, PageLoader, cx, useDebounced } from '../../../components/ui'
import { useAdminSettings } from '../../../lib/queries'
import { useCertList, useIssuedCertificates } from '../../../lib/queries/certificates'
import { syncCatalog } from '../../../lib/aiCatalog'
import { useTitle } from '../../../lib/useTitle'
import { throwIfFailed } from '../../../lib/errors'
import type { Certificate, CertListRow } from '../../../lib/types'
import { ReadyList, ProgressList } from './StudentLists'
import { IssuedList } from './IssuedList'
import { CertDialogs, type Dialog } from './CertDialogs'

type Tab = 'ready' | 'issued' | 'progress'
const finished = (r: CertListRow) => r.levels > 0 && r.levels_done === r.levels

/** Item 17: who can get a certificate, issue / re-issue / revoke, and download any of them. */
export default function AdminCertificates() {
  useTitle('Certificates')
  const settings = useAdminSettings()
  const list = useCertList()
  const issued = useIssuedCertificates()
  const [tab, setTab] = useState<Tab>('ready')
  const [search, setSearch] = useState('')
  const q = useDebounced(search.trim().toLowerCase(), 200)
  const [dialog, setDialog] = useState<Dialog>(null)
  throwIfFailed(list.data ? null : list.error)

  // The server checks completion against the synced task list: make sure it is current (usually a no-op).
  const hash = settings.data?.catalog_hash
  const loaded = settings.isSuccess
  useEffect(() => { if (loaded) syncCatalog(hash).then((n) => { if (n) list.refetch() }).catch(() => undefined) }, [loaded, hash])

  const rows = useMemo(() => (list.data ?? []).filter((r) => !q || r.full_name.toLowerCase().includes(q)), [list.data, q])
  const ready = rows.filter((r) => finished(r) && !r.cert_id)
  const going = rows.filter((r) => !finished(r) && r.is_active)
  const certs = useMemo(() => (issued.data ?? []).filter((c) => !q || c.full_name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q)), [issued.data, q])
  const nameNow = useMemo(() => new Map((list.data ?? []).map((r) => [r.id, r.full_name])), [list.data])

  if (list.isLoading) return <PageLoader />
  const tabs: [Tab, string, number][] = [['ready', 'Ready to issue', ready.length], ['issued', 'Issued', certs.length], ['progress', 'In progress', going.length]]
  return (
    <div>
      <PageHeader title="Certificates" subtitle="Students get a certificate when every level of their roadmap is complete. Anyone can check one at /verify/<ID>." />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div role="tablist" className="flex gap-1 rounded-xl bg-white/[0.04] p-1">
          {tabs.map(([k, label, n]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
              className={cx('rounded-lg px-3 py-1.5 text-sm font-semibold', tab === k ? 'bg-white/10 text-white' : 'text-ink-300 hover:text-white')}>
              {label} <span className="ml-1 tabular-nums text-ink-400">{n}</span>
            </button>
          ))}
        </div>
        <input className="input ml-auto max-w-xs" type="search" placeholder="Search name or ID" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search" />
      </div>
      {tab === 'ready' && (ready.length ? <ReadyList rows={ready} onIssue={(r) => setDialog({ kind: 'issue', row: r })} />
        : <Empty icon="done" title="Nobody is waiting" text="Students who finish every level show up here if their certificate was not issued automatically." />)}
      {tab === 'issued' && (issued.isLoading ? <PageLoader /> : certs.length
        ? <IssuedList certs={certs} nameNow={nameNow} onOpen={(c: Certificate, kind) => setDialog({ kind, cert: c })} />
        : <Empty icon="log" title="No certificates yet" />)}
      {tab === 'progress' && (going.length ? <ProgressList rows={going} /> : <Empty icon="students" title="No students in progress" />)}
      <CertDialogs dialog={dialog} nameNow={nameNow} onClose={() => setDialog(null)} />
    </div>
  )
}
