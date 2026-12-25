/** Outcomes offered in the panel that follows a call. */
export type CallOutcome = "REACHED" | "NO_ANSWER" | "CALL_BACK" | "NOT_INTERESTED";

export const CALL_OUTCOMES: { value: CallOutcome; label: string; title: string; reminderDays?: number }[] = [
  { value: "REACHED", label: "Joint", title: "Appel – client joint" },
  { value: "NO_ANSWER", label: "Pas de réponse", title: "Appel – pas de réponse", reminderDays: 2 },
  { value: "CALL_BACK", label: "À rappeler", title: "Appel – à rappeler", reminderDays: 1 },
  { value: "NOT_INTERESTED", label: "Pas intéressé", title: "Appel – pas intéressé" },
];

export const getCallOutcome = (value?: string) => CALL_OUTCOMES.find((o) => o.value === value) ?? CALL_OUTCOMES[0];
