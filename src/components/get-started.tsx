import { Check, ChevronRight } from "lucide-react";

type Step = { label: string; hint: string; done: boolean; action?: { label: string; onClick: () => void } };

/** First-run checklist: add players, book a session, play a match. Each step shows what is left. */
export default function GetStarted({ steps }: { steps: Step[] }) {
  const current = steps.findIndex((step) => !step.done);
  return (
    <section aria-label="Get started" className="gs">
      <h2>Get started</h2>
      <p>Three quick steps to your first scored match.</p>
      <ol className="gs-list">
        {steps.map((step, index) => (
          <li className={`gs-step${step.done ? " is-done" : ""}${index === current ? " is-current" : ""}`} key={step.label}>
            <span aria-hidden="true" className="gs-mark">{step.done ? <Check size={14} /> : index + 1}</span>
            <span className="gs-copy">
              <strong>{step.label}</strong>
              <small>{step.hint}</small>
            </span>
            {index === current && step.action && (
              <button className="button button-primary compact-btn" onClick={step.action.onClick} type="button">
                {step.action.label}<ChevronRight size={14} />
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
