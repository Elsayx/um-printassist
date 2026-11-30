import { Check, RotateCcw } from 'lucide-react'
import Dialog from './Dialog'
import { t } from './i18n'
import type { Outcome, Scenario } from './jobs/model'
import './study-controls.css'

type Props = {
  outcome: Outcome
  setOutcome: (outcome: Outcome) => void
  scenario: Scenario
  setScenario: (scenario: Scenario) => void
  reset: () => void
  close: () => void
}

export default function StudyControls({ outcome, setOutcome, scenario, setScenario, reset, close }: Props) {
  return (
    <Dialog title={t("Study controls")} close={close}>
      <div className="pa-dialog-body">
        <p className="pa-intro">{t("Facilitator controls for this browser session.")}</p>
        <label className="pa-field">
          <span>{t("Initial response for new jobs")}</span>
          <select
            value={outcome}
            onChange={(e) => setOutcome(e.target.value as Outcome)}
          >
            <option value="confirmed">{t("Confirmed received")}</option>
            <option value="unconfirmed">{t("Unconfirmed")}</option>
            <option value="pending">{t("Pending")}</option>
            <option value="failed">{t("Rejected")}</option>
          </select>
        </label>
        <label className="pa-field pa-study-scenario">
          <span>{t('Recheck behavior for DEMO-1042')}</span>
          <select
            value={scenario}
            onChange={e => setScenario(e.target.value as Scenario)}
          >
            <option value="standard">{t('Stays unconfirmed')}</option>
            <option value="processing">{t('Unconfirmed → Processing → Ready')}</option>
            <option value="rejected">{t('Unconfirmed → Rejected')}</option>
            <option value="unknown">{t('Stays confirmed · queue unknown')}</option>
            <option value="awaiting">{t('Pending → Pending → Ready')}</option>
          </select>
        </label>
        <div className="pa-study-reset">
          <h3>{t("Reset for a participant")}</h3>
          <p>{t("Clears this session’s jobs and settings and restores the handout and the interrupted lecture-notes job.")}</p>
          <button className="pa-secondary" onClick={reset}>
            <RotateCcw size={16} />{t("Reset scenario")}</button>
        </div>
        <div className="pa-dialog-actions">
          <button className="pa-primary" onClick={close}>
            <Check size={16} />{t("Done")}</button>
        </div>
      </div>
    </Dialog>
  )
}
