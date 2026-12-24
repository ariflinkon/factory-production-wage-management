/** এর বাইরে কোনো অবস্থা বদল সার্ভার নেয় না */
const flows = {
  work: { submitted: ["approved", "returned", "review", "corrected"], review: ["approved", "returned", "corrected"], returned: ["submitted", "corrected"], approved: ["in_wage", "corrected", "review"], in_wage: ["approved", "locked"], locked: ["corrected"], corrected: [] },
  wage: { draft: ["checked", "cancelled"], checked: ["draft", "approved"], approved: ["part_paid", "paid"], part_paid: ["paid", "locked"], paid: ["locked"], locked: [], cancelled: [] },
  order: { quotation: ["confirmed", "cancelled"], confirmed: ["production", "cancelled"], production: ["part_delivered", "done", "cancelled"], part_delivered: ["done", "cancelled"], done: [], cancelled: [] },
  lot: { created: ["running", "paused", "cancelled"], running: ["paused", "done"], paused: ["running"], done: ["running"], cancelled: [] },
} as const satisfies Record<string, Record<string, readonly string[]>>;
export type Flow = keyof typeof flows;
export const canMove = (flow: Flow, from: string, to: string): boolean => ((flows[flow] as Record<string, readonly string[]>)[from] ?? []).includes(to);
export const flowStates = (flow: Flow) => Object.keys(flows[flow]);
