/**
 * Live workout: the plan as an ordered list of sets to do. A superset is done in rounds
 * (A1, A2, A1, A2…) with no rest between its exercises; the rest comes after each round.
 */
import type { PlanExercise } from "@/lib/domain";
import { groupExercises } from "@/lib/supersets";

export interface SessionStep {
  /** Index into plan.exercises. */
  exerciseIndex: number;
  /** 1-based set (round for supersets). */
  set: number;
  totalSets: number;
  /** Seconds of rest after this step (0 inside a superset round and after the last step). */
  restAfter: number;
  /** "A1", "A2"… for supersets, null otherwise. */
  supersetTag: string | null;
}

export function buildSteps(exercises: PlanExercise[]): SessionStep[] {
  const steps: SessionStep[] = [];
  for (const block of groupExercises(exercises)) {
    const rounds = Math.max(1, block.items[0].exercise.sets);
    for (let set = 1; set <= rounds; set++) {
      block.items.forEach(({ exercise, index }, n) => {
        const lastInRound = n === block.items.length - 1;
        steps.push({
          exerciseIndex: index,
          set,
          totalSets: rounds,
          restAfter: lastInRound ? Math.max(0, exercise.rest || 0) : 0,
          supersetTag: block.label ? `${block.label}${n + 1}` : null,
        });
      });
    }
  }
  if (steps.length) steps[steps.length - 1].restAfter = 0;
  return steps;
}

export type ExerciseState = "done" | "current" | "upcoming";

/** Where each exercise is, given how many steps are done. */
export function exerciseStates(exercises: PlanExercise[], steps: SessionStep[], doneSteps: number): ExerciseState[] {
  const current = steps[doneSteps];
  return exercises.map((_, i) => {
    const mine = steps.map((s, k) => ({ s, k })).filter(({ s }) => s.exerciseIndex === i);
    if (mine.length && mine.every(({ k }) => k < doneSteps)) return "done";
    if (current && (current.exerciseIndex === i || (current.supersetTag && exercises[i].supersetId &&
      exercises[i].supersetId === exercises[current.exerciseIndex].supersetId))) return "current";
    return "upcoming";
  });
}

/** Sets of one exercise: done / current / pending, for the set chips. */
export function setStates(steps: SessionStep[], doneSteps: number, exerciseIndex: number) {
  return steps
    .map((s, k) => ({ s, k }))
    .filter(({ s }) => s.exerciseIndex === exerciseIndex)
    .map(({ s, k }) => ({ set: s.set, state: k < doneSteps ? "done" : k === doneSteps ? "current" : "pending" } as const));
}
