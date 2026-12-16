import type { Check } from '../onboarding/planCheck'

/* What the app found when it checked the plan. One row per check.
   When a plan misses, the only thing offered is a daily calorie number. */
const MARK = { ok: '✓', look: '!', stop: '×', note: 'i' }

export default function PlanCheck({ checks, calories, onUse }: { checks: Check[]; calories: number; onUse: (calories: number) => void }) {
  return (
    <ul className="plan-check">
      {checks.map(c => (
        <li key={c.key} className={`plan-check__row plan-check__row--${c.verdict}`}>
          <span className="plan-check__mark" aria-hidden="true">{MARK[c.verdict]}</span>
          <div>
            <p className="plan-check__title">{c.title}</p>
            <p className="plan-check__detail">{c.detail}</p>
            {c.fix !== undefined && c.fix !== calories && (
              <button type="button" className="text-button plan-check__fix" onClick={() => onUse(c.fix!)}>
                Use {c.fix.toLocaleString('en-IN')} a day
              </button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}
