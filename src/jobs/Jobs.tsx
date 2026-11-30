import { t, countLabel, translateSummary, formatTime } from '../i18n'
import { useEffect, useRef, useState, type RefObject } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock3,
  ExternalLink,
  FileText,
  HelpCircle,
  Hourglass,
  LoaderCircle,
  MapPin,
  Printer,
  RefreshCw,
  Send,
  Unplug,
  XCircle,
} from 'lucide-react'
import { jobState, type Job, type JobState } from './model'
import { settingRows } from '../print/snapshot'
import './jobs.css'

const status = {
  confirmed: {
    label: 'Confirmed received', Icon: CheckCircle2, action: 'check',
    body: 'The simulated service acknowledged receipt. Queue readiness is unknown.',
    next: 'Check queue readiness for this job. A receipt alone does not tell you when you can release it.',
    campus: 'Find the existing job in your campus print queue and verify its readiness there.',
    result: 'Receipt confirmed. Queue readiness is still unknown.',
  },
  pending: {
    label: 'Pending', Icon: Clock3, action: 'check',
    body: 'The simulator is waiting for a receipt. Queue readiness is unknown.',
    next: 'Give the service time to respond. You can check this job again without submitting another copy.',
    campus: 'Check your existing campus print queue before sending another copy.',
    result: 'Still pending. Receipt is still awaited.',
  },
  unconfirmed: {
    label: 'Unconfirmed', Icon: Unplug, action: 'check',
    body: 'The connection dropped before a receipt came back. The job may have reached the service.',
    next: 'Check for a receipt before trying again. Resending now could create a duplicate.',
    campus: 'Look for {name} in your campus print queue. Ask the ICTO Help Desk before sending another copy if you cannot identify it.',
    result: 'Still unconfirmed. No receipt has arrived.',
  },
  failed: {
    label: 'Failed', Icon: XCircle, action: 'retry',
    body: 'The simulated service rejected this attempt before creating a queue entry.',
    next: 'Review the saved print settings, then request another simulated receipt for the same job.',
    campus: 'Review the rejection and settings before trying again. Contact ICTO if the rejection repeats.',
    result: 'The check found a rejection. No queue entry was created.',
  },
  submitting: {
    label: 'Submitting', Icon: LoaderCircle, action: 'wait',
    body: 'The simulator is waiting for a reply to this submission attempt.',
    next: 'The job status will update automatically when the simulated service responds.',
    campus: 'Check your existing campus print queue before sending another copy.',
    result: '',
  },
  processing: {
    label: 'Processing in queue', Icon: Hourglass, action: 'check',
    body: 'The simulator has a receipt and is preparing the job in its queue.',
    next: 'Wait and check this job again. You already have a receipt.',
    campus: 'Wait for the campus queue to finish processing the existing job.',
    result: 'Receipt confirmed. The simulated queue is processing the job.',
  },
  ready: {
    label: 'Ready in simulation', Icon: Printer, action: 'printers',
    body: 'The simulated queue is ready. Campus printer release and printing are unverified.',
    next: 'Browse campus printer locations and follow the official release guide for a real job.',
    campus: 'Follow the ICTO release guide at a suitable printer. Check its availability and compatibility on campus.',
    result: 'The simulated queue is ready.',
  },
} as const

const receiptLabels = {
  awaiting: 'Awaiting receipt', confirmed: 'Confirmed received',
  unconfirmed: 'Unconfirmed', rejected: 'Rejected',
} as const
const queueLabels = {
  unknown: 'Unknown', 'not-created': 'No queue entry',
  processing: 'Processing in queue', ready: 'Ready in simulation',
} as const

export function JobStatusHelp() {
  const states = ['pending', 'unconfirmed', 'confirmed', 'processing', 'ready', 'failed'] as const
  return (
    <ul className="job-status-legend">
      {states.map(state => (
        <li key={state}>
          <StateLabel state={state} />
          <p>{t(status[state].body)}</p>
        </li>
      ))}
    </ul>
  )
}

function Time({ value, short = false }: { value: number; short?: boolean }) {
  return (
    <time dateTime={new Date(value).toISOString()}>
      {formatTime(value, short)}
    </time>
  )
}

function StateLabel({ state }: { state: JobState }) {
  const { Icon, label } = status[state]
  return (
    <span className={'job-chip job-tone-' + state}>
      <Icon size={15} aria-hidden="true" />
      {t(label)}
    </span>
  )
}

export interface JobsProps {
  jobs: Job[]
  selected: string | null
  onSelect: (id: string | null) => void
  onCheck: (id: string) => void
  onRetry: (id: string) => void
  onWorkspace: () => void
  onPrinters: (id: string) => void
  onHelp: () => void
}

function RecoveryHelp({ job, onHelp }: { job: Job; onHelp: () => void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="job-help">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="job-recovery-help"
        onClick={() => setOpen(!open)}
        className="job-help-toggle"
      >
        <HelpCircle size={18} aria-hidden="true" />
        <span>{t("What should I do next?")}</span>
        <ChevronDown
          size={17}
          aria-hidden="true"
          className={open ? 'job-turn' : ''}
        />
      </button>
      {open && (
        <div id="job-recovery-help" className="job-help-body">
          <strong>{t('For a real campus job')}</strong>
          <p>{t(status[jobState(job)].campus, { name: job.name })}</p>
          <button type="button" className="pa-small-link" onClick={event => {
            event.currentTarget.focus({ preventScroll: true })
            onHelp()
          }}>{t('Job status help')}</button>
          <a
            href="https://icto.um.edu.mo/printing/follow-you-student-printing/"
            target="_blank"
            rel="noreferrer"
          >{t("ICTO printing guide ")}<ExternalLink size={14} aria-hidden="true" />
            <span className="job-sr">
              {' '}{t("(opens in a new tab; internet required)")}</span>
          </a>
        </div>
      )}
    </div>
  )
}

function JobDetail({
  job, heading, onSelect, onCheck, onRetry, onWorkspace, onPrinters, onHelp,
}: Omit<JobsProps, 'jobs' | 'selected'> & {
  job: Job
  heading: RefObject<HTMLHeadingElement | null>
}) {
  const state = jobState(job)
  const { Icon, label, body, action, next, result } = status[state]
  const checking = job.activity?.kind === 'check'
  const primary = checking ? t('Checking existing job…')
    : action === 'check' ? t('Check again')
    : action === 'retry' ? t('Request mock receipt again')
    : action === 'printers' ? t('Browse campus printers')
    : t('Waiting for a response')
  const ActionIcon = checking || action === 'wait' ? LoaderCircle
    : action === 'retry' ? Send : action === 'printers' ? MapPin : RefreshCw
  return (
    <>
      <button type="button" className="job-back" onClick={() => onSelect(null)}>
        <ArrowLeft size={17} aria-hidden="true" />{t('All print jobs')}
      </button>
      <div className="job-detail-grid">
        <article className="job-card">
          <header className="job-file">
            <span className="job-file-ico"><FileText size={23} aria-hidden="true" /></span>
            <div>
              <h1 ref={heading} tabIndex={-1} id="job-title">{job.name}</h1>
              <span className="job-id">{job.id}</span>
            </div>
          </header>
          <div className="job-card-body">
            <div className={'job-statebox job-tone-' + state}>
              <Icon size={22} aria-hidden="true" />
              <div><h2>{t(label)}</h2><p>{t(body)}</p></div>
            </div>
            <dl className="job-facts">
              <div><dt>{t('Service receipt')}</dt><dd>{t(receiptLabels[job.evidence.receipt])}</dd></div>
              <div><dt>{t('Queue readiness')}</dt><dd>{t(queueLabels[job.evidence.queue])}</dd></div>
              <div><dt>{t('Release and printing')}</dt><dd>{t('Unverified')}</dd></div>
            </dl>
            <p className="job-evidence-note">{t('Job evidence is simulated.')}</p>
            {job.previousId && <dl className="job-facts">
              <div>
                <dt>{t('Earlier job for this document')}</dt>
                <dd><a href={'#jobs/' + job.previousId}>{job.previousId}</a></dd>
              </div>
            </dl>}
          </div>
        </article>
        <section className="job-card job-next" aria-label={t('Next steps')}>
          <h2>{t('Next steps')}</h2>
          <p>{t(next)}</p>
          <button type="button" className="job-primary" aria-disabled={checking || action === 'wait'}
            onKeyDown={event => {
              if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
            }}
            onClick={() => {
              if (checking) return
              if (action === 'check') onCheck(job.id)
              if (action === 'retry') onRetry(job.id)
              if (action === 'printers') onPrinters(job.id)
            }}>
            <ActionIcon size={17} aria-hidden="true" />{primary}
          </button>
          <p role="status" aria-atomic="true" className="job-check-feedback">
            {checking ? t('Checking existing job…') : job.checkedAt !== null ? (
              <>{t('Check {count}', { count: job.checks })} · <Time value={job.checkedAt} short />. {t(result)}</>
            ) : <span className="job-sr">{action === 'wait' ? t('Waiting for a response') : t(label)}</span>}
          </p>
          <RecoveryHelp job={job} onHelp={onHelp} />
          <button type="button" className="job-back" onClick={onWorkspace}>
            {t('Back to workspace')}<ArrowRight size={16} aria-hidden="true" />
          </button>
        </section>
        <details className="job-card job-settings">
          <summary>{t('Job history and settings')}</summary>
          <dl className="job-facts">
            <div><dt>{t('Submission attempt')}</dt><dd>{job.attempt} · <Time value={job.attemptAt} /></dd></div>
            <div><dt>{t('Evidence last changed')}</dt><dd><Time value={job.eventAt} /></dd></div>
            {job.legacySummary && <div><dt>{t('Print settings')}</dt><dd>{translateSummary(job.legacySummary)}</dd></div>}
            {job.snapshot && <>
              {settingRows(job.snapshot).map(([key, value]) => (
                <div key={key}><dt>{key}</dt><dd>{value}</dd></div>
              ))}
              <div><dt>{t('Estimated output')}</dt><dd>{countLabel(job.snapshot.sheetsPerCopy * job.snapshot.copies, 'physical sheet')}</dd></div>
            </>}
          </dl>
        </details>
      </div>
    </>
  )
}

export default function Jobs({
  jobs,
  selected,
  onSelect,
  onCheck,
  onRetry,
  onWorkspace,
  onPrinters,
  onHelp,
}: JobsProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  const previous = useRef<string | null>(null)
  const rowButtons = useRef(new Map<string, HTMLButtonElement>())
  useEffect(() => {
    if (
      !selected &&
      previous.current &&
      rowButtons.current.has(previous.current)
    ) {
      rowButtons.current.get(previous.current)?.focus()
    } else {
      heading.current?.focus({ preventScroll: true })
    }
    previous.current = selected
  }, [selected])
  const job = jobs.find((item) => item.id === selected)
  return (
    <section className="jobs-screen" aria-labelledby="job-title">
      {selected && job ? (
        <JobDetail
          key={job.id}
          job={job}
          heading={heading}
          onCheck={onCheck}
          onRetry={onRetry}
          onSelect={onSelect}
          onWorkspace={onWorkspace}
          onPrinters={onPrinters}
          onHelp={onHelp}
        />
      ) : selected ? (
        <>
          <h1 ref={heading} tabIndex={-1} id="job-title">{t("Job unavailable")}</h1>
          <p>{t("This job is no longer in this session.")}</p>
          <button
            className="job-primary"
            type="button"
            onClick={() => onSelect(null)}
          >{t("All print jobs")}</button>
        </>
      ) : (
        <>
          <div className="job-heading">
            <p className="pa-eyebrow">{t("Submission history")}</p>
            <h1 ref={heading} tabIndex={-1} id="job-title">{t("Print jobs")}</h1>
            <p>{t("Find your document and check whether the simulated service received it.")}</p>
          </div>
          <div className="job-card job-list">
            <header>
              <h2>{t("Recent jobs")}</h2>
              <span>
                {countLabel(jobs.length, 'job')}
              </span>
            </header>
            <ul>
              {jobs.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    ref={(element) => {
                      if (element) rowButtons.current.set(entry.id, element)
                      else rowButtons.current.delete(entry.id)
                    }}
                    className="job-row"
                    onClick={() => onSelect(entry.id)}
                  >
                    <span className="job-file-ico">
                      <FileText size={22} aria-hidden="true" />
                    </span>
                    <span className="job-row-name">
                      <strong>{entry.name}</strong>
                      <span>
                        <span className="job-id">{entry.id}</span>
                        <span className="job-sep" aria-hidden="true">
                          {' '}
                          ·{' '}
                        </span>
                        <Time value={entry.submittedAt} />
                      </span>
                    </span>
                    <StateLabel state={jobState(entry)} />
                    <ChevronRight
                      size={18}
                      aria-hidden="true"
                      className="job-row-arrow"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </section>
  )
}
