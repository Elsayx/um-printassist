import { useCallback, useEffect, useRef, useState } from 'react'
import { facilitatorMode } from '../facilitatorMode'
import type { PrintSnapshot } from '../print/snapshot'
import {
  checkJob, matchingJobs, newJob, readJobs, resolveJobs, retryJob, scenarioJob, seedJobs,
  type Job, type Outcome, type Scenario,
} from './model'

const STORAGE_KEY = facilitatorMode ? 'um-printassist.facilitator.jobs.v1' : 'um-printassist.jobs.v1'
function loadJobs(): Job[] {
  try {
    const jobs = readJobs(window.sessionStorage.getItem(STORAGE_KEY))
    // Older releases let the same tab switch modes. Restore only the study
    // fixture if that tab still has a facilitator scenario in participant history.
    const records = facilitatorMode ? jobs : jobs.map(job =>
      job.id === 'DEMO-1042' && job.scenario !== 'standard' ? scenarioJob('standard') : job)
    return resolveJobs(records, Date.now())
  } catch {
    return seedJobs()
  }
}

export function useJobs() {
  const [jobs, setJobs] = useState(loadJobs)
  const current = useRef(jobs)

  const update = useCallback((next: Job[]) => {
    if (next === current.current) return
    current.current = next
    setJobs(next)
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch { /* memory only */ }
  }, [])

  useEffect(() => {
    const nextDue = () => current.current.reduce(
      (due, job) => Math.min(due, job.activity?.due ?? Infinity),
      Infinity,
    )
    if (!Number.isFinite(nextDue())) return
    let timer: number
    const settle = () => {
      window.clearTimeout(timer)
      const now = Date.now()
      const next = resolveJobs(current.current, now)
      if (next !== current.current) update(next)
      else schedule(now)
    }
    const schedule = (now: number) => {
      // Re-arm if the browser clock moves or the timeout limit is reached.
      const due = nextDue()
      if (Number.isFinite(due))
        timer = window.setTimeout(settle, Math.min(2_147_483_647, Math.max(0, due - now)))
    }
    schedule(Date.now())
    document.addEventListener('visibilitychange', settle)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', settle)
    }
  }, [jobs, update])

  const submit = useCallback((name: string, snapshot: PrintSnapshot, outcome: Outcome, allowDuplicateOf?: string) => {
    const now = Date.now()
    const list = resolveJobs(current.current, now)
    const { duplicate, previous } = matchingJobs(list, snapshot)
    if (duplicate && duplicate.id !== allowDuplicateOf) {
      update(list)
      return { duplicate: duplicate.id }
    }
    const job = newJob(list, name, snapshot, facilitatorMode ? outcome : 'confirmed', now, previous?.id)
    update([job, ...list])
    return { id: job.id }
  }, [update])

  const reset = useCallback(() => update(seedJobs()), [update])
  const setScenario = useCallback((scenario: Scenario) => {
    if (!facilitatorMode) return
    update(current.current.map(job => job.id === 'DEMO-1042' ? scenarioJob(scenario) : job))
  }, [update])
  const check = useCallback((id: string) => update(checkJob(current.current, id, Date.now())), [update])
  const retry = useCallback((id: string) => update(retryJob(current.current, id, Date.now())), [update])
  return { jobs, submit, reset, setScenario, check, retry }
}
