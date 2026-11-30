import type { PrintSnapshot } from '../print/snapshot'
import { isPrintSnapshot, printSnapshot, sameOutput } from '../print/snapshot'
import { computeLayout, defaultSettings, type Settings } from '../print/layout'

export const outcomes = ['confirmed', 'pending', 'unconfirmed', 'failed'] as const
export type Outcome = typeof outcomes[number]
export const scenarios = ['standard', 'processing', 'rejected', 'unknown', 'awaiting'] as const
export type Scenario = typeof scenarios[number]

type Evidence =
  | { receipt: 'awaiting' | 'unconfirmed'; queue: 'unknown' }
  | { receipt: 'confirmed'; queue: 'unknown' | 'processing' | 'ready' }
  | { receipt: 'rejected'; queue: 'not-created' }

const evidence: Record<Outcome, Evidence> = {
  confirmed: { receipt: 'confirmed', queue: 'unknown' },
  pending: { receipt: 'awaiting', queue: 'unknown' },
  unconfirmed: { receipt: 'unconfirmed', queue: 'unknown' },
  failed: { receipt: 'rejected', queue: 'not-created' },
}

type Activity = { kind: 'submit'; outcome: Outcome; due: number } | { kind: 'check'; due: number }

export interface Job {
  id: string
  name: string
  snapshot?: PrintSnapshot
  legacySummary?: string
  previousId?: string
  evidence: Evidence
  submittedAt: number
  attempt: number
  attemptAt: number
  eventAt: number
  checkedAt: number | null
  checks: number
  scenario: Scenario
  activity?: Activity
}

export type JobState = Outcome | 'submitting' | 'processing' | 'ready'

export function jobState(job: Job): JobState {
  if (job.activity?.kind === 'submit') return 'submitting'
  switch (job.evidence.receipt) {
    case 'awaiting': return 'pending'
    case 'unconfirmed': return 'unconfirmed'
    case 'rejected': return 'failed'
    case 'confirmed': return job.evidence.queue === 'unknown' ? 'confirmed' : job.evidence.queue
  }
}

export const canCheck = (job: Job) =>
  !job.activity && job.evidence.receipt !== 'rejected' && job.evidence.queue !== 'ready'

const base = Date.UTC(2026, 10, 23, 2, 15)
const notesSettings: Settings = { ...defaultSettings, paper: 'A4', orientation: 'portrait' }
const reportSettings: Settings = { ...notesSettings, duplex: 'long' }

// Fingerprints of the bundled synthetic samples, including the HTTP LAN fallback.
const notesSnapshot = printSnapshot(
  globalThis.crypto?.subtle
    ? 'sha256:0121061b6408ad7dd1ff65df34916c6a92a64831c931984884e7e8f0388ea20e'
    : 'local:afdf1158cf1575d2:7342',
  notesSettings, computeLayout(notesSettings, 2),
)
const reportSnapshot = printSnapshot(
  globalThis.crypto?.subtle
    ? 'sha256:de9a25f1525079982f0d89323e81e6f54204bafa8a699a53cf884210d082e9fb'
    : 'local:a8fe86a653b02392:8897',
  reportSettings, computeLayout(reportSettings, 3),
)

export function scenarioJob(scenario: Scenario): Job {
  const initial = scenario === 'unknown' ? 'confirmed' : scenario === 'awaiting' ? 'pending' : 'unconfirmed'
  return {
    id: 'DEMO-1042', name: 'lecture_notes.pdf',
    snapshot: notesSnapshot,
    evidence: evidence[initial], scenario,
    submittedAt: base, attempt: 1, attemptAt: base,
    eventAt: base + 1000, checkedAt: null, checks: 0,
  }
}

export function seedJobs(): Job[] {
  return [
    scenarioJob('standard'),
    {
      ...scenarioJob('standard'),
      id: 'DEMO-1041', name: 'group_report.pdf',
      snapshot: reportSnapshot,
      evidence: evidence.confirmed,
      submittedAt: base - 900000, attemptAt: base - 900000, eventAt: base - 899000,
    },
  ]
}

export function newJob(
  jobs: Job[], name: string, snapshot: PrintSnapshot, outcome: Outcome, now: number, previousId?: string,
): Job {
  const highest = jobs.reduce((max, job) => Math.max(max, Number(job.id.slice(5))), 1042)
  return {
    id: 'DEMO-' + (highest + 1), name, snapshot, previousId,
    evidence: evidence.pending, scenario: 'standard',
    submittedAt: now, attempt: 1, attemptAt: now, eventAt: now,
    checkedAt: null, checks: 0,
    activity: { kind: 'submit', outcome, due: now + 850 },
  }
}

export function matchingJobs(jobs: Job[], snapshot: PrintSnapshot) {
  const sameSource = jobs.filter(job => job.snapshot?.source === snapshot.source)
  return {
    previous: sameSource[0],
    duplicate: sameSource.find(job => job.snapshot && sameOutput(job.snapshot, snapshot) &&
      (job.evidence.receipt === 'awaiting' || job.evidence.receipt === 'unconfirmed')),
  }
}

function recheckEvidence(job: Job): Evidence {
  switch (job.scenario) {
    case 'processing': return { receipt: 'confirmed', queue: job.checks === 0 ? 'processing' : 'ready' }
    case 'rejected': return evidence.failed
    case 'awaiting': return job.checks === 0 ? evidence.pending : { receipt: 'confirmed', queue: 'ready' }
    default: return job.evidence
  }
}

export function resolveJobs(jobs: Job[], now: number): Job[] {
  if (!jobs.some(job => job.activity && job.activity.due <= now)) return jobs
  return jobs.map(job => {
    if (!job.activity || job.activity.due > now) return job
    const { activity, ...record } = job
    const next = activity.kind === 'submit' ? evidence[activity.outcome] : recheckEvidence(job)
    const changed = next.receipt !== job.evidence.receipt || next.queue !== job.evidence.queue
    return {
      ...record,
      evidence: next,
      eventAt: changed ? activity.due : job.eventAt,
      ...(activity.kind === 'check' ? { checkedAt: activity.due, checks: job.checks + 1 } : {}),
    }
  })
}

export function checkJob(jobs: Job[], id: string, now: number): Job[] {
  return jobs.map(job => job.id === id && canCheck(job)
    ? { ...job, activity: { kind: 'check', due: now + 1000 } }
    : job)
}

export function retryJob(jobs: Job[], id: string, now: number): Job[] {
  return jobs.map(job => job.id === id && jobState(job) === 'failed'
    ? {
        ...job, scenario: 'standard', evidence: evidence.pending,
        attempt: job.attempt + 1, attemptAt: now, eventAt: now,
        checkedAt: null, checks: 0,
        activity: { kind: 'submit', outcome: 'confirmed', due: now + 850 },
      }
    : job)
}

const idPattern = /^DEMO-\d{4,12}$/
const timestamp = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 8.64e15
const validEvidence = (value: Evidence | undefined) =>
  value != null && (value.receipt === 'confirmed'
    ? ['unknown', 'processing', 'ready'].includes(value.queue)
    : Object.values(evidence).some(item => item.receipt === value.receipt && item.queue === value.queue))

function migrate(entry: Record<string, unknown>) {
  if (entry.evidence !== undefined || typeof entry.summary !== 'string') return entry
  const state = entry.state as Outcome | 'submitting'
  const reply = entry.reply as { outcome: Outcome; due: number } | undefined
  if (state !== 'submitting' && !outcomes.includes(state)) return entry
  const { state: _state, summary, reply: _reply, ...record } = entry
  const snapshot = entry.id === 'DEMO-1042' && entry.name === 'lecture_notes.pdf' &&
    summary === 'A4 · Portrait · One-sided · 1 copy' ? notesSnapshot
    : entry.id === 'DEMO-1041' && entry.name === 'group_report.pdf' &&
      summary === 'A4 · Portrait · Two-sided, long edge · 1 copy' ? reportSnapshot
      : undefined
  return {
    ...record, ...(snapshot ? { snapshot } : { legacySummary: summary }), scenario: 'standard',
    evidence: state === 'submitting' ? evidence.pending : evidence[state],
    attempt: 1, attemptAt: entry.submittedAt,
    activity: state === 'submitting' ? { ...reply, kind: 'submit' } : undefined,
  }
}

export function readJobs(serialized: string | null): Job[] {
  if (!serialized) return seedJobs()
  try {
    const entries: unknown = JSON.parse(serialized)
    if (!Array.isArray(entries) || !entries.some(item => item?.id === 'DEMO-1042')) return seedJobs()
    const ids = new Set<string>()
    const result: Job[] = []
    for (const raw of entries) {
      if (!raw || typeof raw !== 'object') return seedJobs()
      const job = migrate(raw) as unknown as Job
      if (
        typeof job.id !== 'string' || !idPattern.test(job.id) || ids.has(job.id) ||
        typeof job.name !== 'string' || !job.name ||
        (job.snapshot === undefined ? typeof job.legacySummary !== 'string' : !isPrintSnapshot(job.snapshot)) ||
        (job.previousId !== undefined && (typeof job.previousId !== 'string' || !idPattern.test(job.previousId) || job.previousId === job.id)) ||
        !timestamp(job.submittedAt) || !timestamp(job.eventAt) || !timestamp(job.attemptAt) ||
        !(job.checkedAt === null || timestamp(job.checkedAt)) ||
        !Number.isSafeInteger(job.checks) || job.checks < 0 || (job.checkedAt === null) !== (job.checks === 0) ||
        !Number.isSafeInteger(job.attempt) || job.attempt < 1 ||
        !scenarios.includes(job.scenario) || !validEvidence(job.evidence)
      ) return seedJobs()
      if (job.activity !== undefined && (
        !job.activity || !timestamp(job.activity.due) ||
        !(job.activity.kind === 'submit'
          ? job.evidence.receipt === 'awaiting' && outcomes.includes(job.activity.outcome)
          : job.activity.kind === 'check' && canCheck({ ...job, activity: undefined }))
      )) return seedJobs()
      ids.add(job.id)
      result.push(job)
    }
    return result.every(job => job.previousId === undefined || ids.has(job.previousId))
      ? result : seedJobs()
  } catch {
    return seedJobs()
  }
}
