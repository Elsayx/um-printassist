import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  seedJobs, scenarioJob, readJobs, newJob, checkJob, retryJob, resolveJobs,
  jobState, matchingJobs, outcomes, type Job, type Scenario,
} from '../src/jobs/model'
import { computeLayout, defaultSettings } from '../src/print/layout'
import { printSnapshot } from '../src/print/snapshot'

const source = 'sha256:' + 'a'.repeat(64)
const settings = { ...defaultSettings, nup: 4 } as const
const snapshot = printSnapshot(source, settings, computeLayout(settings, 12))

const cases = [
  ['standard', 'unconfirmed', 'unconfirmed', 'unconfirmed'],
  ['processing', 'unconfirmed', 'processing', 'ready'],
  ['rejected', 'unconfirmed', 'failed', 'failed'],
  ['unknown', 'confirmed', 'confirmed', 'confirmed'],
  ['awaiting', 'pending', 'pending', 'ready'],
] as const

for (const [scenario, start, first, second] of cases) {
  test(scenario + ' follows its fixed recheck sequence without changing job identity', () => {
    const seeded = scenarioJob(scenario)
    assert.equal(jobState(seeded), start)
    const original = [seeded, seedJobs()[1]]
    const now = seeded.eventAt + 1000
    const checking = checkJob(original, seeded.id, now)
    assert.equal(checking[0].checkedAt, null)
    assert.equal(jobState(checking[0]), start)
    assert.deepEqual(checkJob(checking, seeded.id, now + 20), checking)
    assert.equal(resolveJobs(checking, now + 999), checking)
    const checked = resolveJobs(checking, now + 1000)
    assert.equal(jobState(checked[0]), first)
    assert.equal(checked[0].checks, 1)
    assert.equal(checked[0].checkedAt, now + 1000)
    assert.equal(checked[0].eventAt, first === start ? seeded.eventAt : now + 1000)
    assert.equal(checked[1], original[1])
    const next = resolveJobs(checkJob(checked, seeded.id, now + 1000), now + 2000)
    assert.equal(jobState(next[0]), second)
    assert.equal(next[0].checks, scenario === 'rejected' ? 1 : 2)
    assert.equal(next[0].id, 'DEMO-1042')
    assert.equal(next[0].name, 'lecture_notes.pdf')
    assert.equal(next[0].submittedAt, seeded.submittedAt)
    assert.equal(next[0].attempt, seeded.attempt)
    if (second === 'ready' || second === 'failed') {
      assert.deepEqual(checkJob(next, seeded.id, now + 3000), next)
    }
    assert.deepEqual(seedJobs()[0], scenarioJob('standard'))
  })
}

test('new submissions settle with independent receipt and queue evidence', () => {
  let jobs = seedJobs()
  for (const outcome of outcomes) {
    const job = newJob(jobs, 'report.pdf', snapshot, outcome, 1000)
    jobs = [job, ...jobs]
    assert.equal(jobState(job), 'submitting')
    const due = job.activity!.due
    assert.equal(jobState(resolveJobs(jobs, due - 1)[0]), 'submitting')
    jobs = resolveJobs(jobs, due)
    assert.equal(jobState(jobs[0]), outcome)
    assert.equal(jobs[0].activity, undefined)
    assert.equal(jobs[0].eventAt, outcome === 'pending' ? job.eventAt : due)
    assert.equal(jobs[0].evidence.queue, outcome === 'failed' ? 'not-created' : 'unknown')
    assert.equal(jobs[0].snapshot, snapshot)
  }
  assert.equal(new Set(jobs.map(job => job.id)).size, jobs.length)
})

test('only a rejection permits a new mock receipt attempt with the same ID', () => {
  const failed = newJob(seedJobs(), 'sample.pdf', snapshot, 'failed', 0)
  const jobs = resolveJobs([failed, ...seedJobs()], failed.activity!.due)
  const retried = retryJob(jobs, failed.id, 1000)
  assert.equal(retried[0].id, failed.id)
  assert.equal(retried[0].snapshot, snapshot)
  assert.equal(retried[0].submittedAt, 0)
  assert.equal(retried[0].attemptAt, 1000)
  assert.equal(retried[0].attempt, 2)
  assert.equal(jobState(retried[0]), 'submitting')
  assert.deepEqual(retryJob(retried, failed.id, 1200), retried)
  const done = resolveJobs(retried, retried[0].activity!.due)
  assert.equal(jobState(done[0]), 'confirmed')
  assert.deepEqual(retryJob(done, failed.id, 3000), done)
  assert.deepEqual(retryJob(done, 'DEMO-1042', 3000), done)
})

test('repeat matching uses document content and effective output, independent of filename and range syntax', () => {
  const job = newJob(seedJobs(), 'report.pdf', snapshot, 'unconfirmed', 0)
  const inFlight = [job, ...seedJobs()]
  assert.equal(matchingJobs(inFlight, snapshot).duplicate?.id, job.id)
  const jobs = resolveJobs(inFlight, job.activity!.due)
  const custom = { ...settings, rangeMode: 'custom', range: '2-12,1,2' } as const
  const equivalent = printSnapshot(source, custom, computeLayout(custom, 12))
  assert.equal(matchingJobs(jobs, equivalent).duplicate?.id, job.id)
  assert.equal(matchingJobs(jobs, { ...snapshot, copies: 2 }).duplicate, undefined)
  assert.equal(matchingJobs(jobs, { ...snapshot, copies: 2 }).previous?.id, job.id)
  assert.deepEqual(matchingJobs(jobs, { ...snapshot, source: 'sha256:' + 'b'.repeat(64) }), {
    previous: undefined, duplicate: undefined,
  })
})

test('reload resumes a scheduled check, and reset replaces any outstanding work', () => {
  const scenario: Scenario = 'processing'
  const initial = [scenarioJob(scenario), seedJobs()[1]]
  const begun = checkJob(initial, 'DEMO-1042', initial[0].eventAt + 100)
  assert.deepEqual(readJobs(JSON.stringify(begun)), begun)
  const due = begun[0].activity!.due
  const settled = resolveJobs(readJobs(JSON.stringify(begun)), due)
  assert.equal(jobState(settled[0]), 'processing')
  assert.equal(settled[0].checks, 1)
  assert.equal(resolveJobs(settled, due + 1000), settled)
  assert.deepEqual(resolveJobs(seedJobs(), due), seedJobs())
})

test('migrates legacy evidence conservatively and rejects corrupt persisted jobs', () => {
  const { evidence, snapshot: seededSnapshot, ...seed } = seedJobs()[0]
  const legacySummary = 'A4 · Portrait · One-sided · 1 copy'
  const legacy = { ...seed, summary: legacySummary, state: 'confirmed' }
  const older = { ...legacy, name: 'other.pdf', id: 'DEMO-1043' }

  const [migrated] = readJobs(JSON.stringify([legacy]))
  assert.deepEqual(migrated.evidence, { receipt: 'confirmed', queue: 'unknown' })
  assert.equal(migrated.id, seed.id)
  assert.deepEqual(migrated.snapshot, seededSnapshot)
  assert.equal(readJobs(JSON.stringify([legacy, older]))[1].legacySummary, older.summary)
  assert.equal(matchingJobs(seedJobs(), seededSnapshot!).duplicate?.id, 'DEMO-1042')
  const invalid: unknown[] = [
    '{}', '[]', '[null]', 'broken', null,
    JSON.stringify([...seedJobs(), seedJobs()[0]]),
    JSON.stringify([{ ...seed, legacySummary, evidence: { receipt: 'unconfirmed', queue: 'ready' } }]),
    JSON.stringify([{ ...seed, legacySummary, evidence, eventAt: 9e15 }]),
    JSON.stringify([{ ...seed, legacySummary, evidence, snapshot: { ...snapshot, sheetsPerCopy: 99 } }]),
    JSON.stringify([{ ...seed, legacySummary, evidence, activity: { kind: 'submit', due: 1000, outcome: 'failed' } } satisfies Job]),
  ]
  for (const bad of invalid) assert.deepEqual(readJobs(bad as string | null), seedJobs())
})
