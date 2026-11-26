export interface ChildOutcome {
  childSessionId: string;
  status: 'completed' | 'failed' | 'cancelled';
  result?: unknown;
  error?: string;
}

export interface ChildAggregate {
  status: 'completed' | 'partial' | 'failed';
  outcomes: ChildOutcome[];
}

/** Aggregate child outcomes without losing sibling results (partial failure is first-class). */
export function aggregateOutcomes(outcomes: readonly ChildOutcome[]): ChildAggregate {
  const failed = outcomes.filter((outcome) => outcome.status === 'failed').length;
  const status =
    outcomes.length === 0
      ? 'completed'
      : failed === 0
        ? 'completed'
        : failed === outcomes.length
          ? 'failed'
          : 'partial';
  return { status, outcomes: [...outcomes] };
}
