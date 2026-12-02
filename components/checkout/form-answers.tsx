import type { FormAnswer } from "@/lib/api/registration-forms";

/**
 * A ticket holder's answers to the event's own questions (2 December 2026), each with the question as it was asked
 * when they answered. Staff only. Nothing when there are none.
 */
export function FormAnswers({ answers }: { answers: FormAnswer[] | undefined }) {
  if (!answers || answers.length === 0) return <span className="type-body-sm text-text-faint">None</span>;
  return (
    <dl className="m-0 flex flex-col gap-1">
      {answers.map((answer) => (
        <div key={answer.question_id} className="flex flex-col">
          <dt className="type-body-sm text-text-faint">{answer.prompt}</dt>
          <dd className="type-body m-0 break-words text-text">{answer.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** "Session: Morning · Job title: Lecturer", for searching and filtering a table by answers. */
export const answersText = (answers: FormAnswer[] | undefined) => (answers ?? []).map((answer) => `${answer.prompt}: ${answer.value}`).join(" · ");
