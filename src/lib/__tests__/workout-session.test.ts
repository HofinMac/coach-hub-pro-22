import { describe, expect, it } from "vitest";
import type { PlanExercise } from "@/lib/domain";
import { buildSteps, exerciseStates, setStates } from "@/lib/workout-session";

const ex = (name: string, sets: number, rest: number, supersetId?: string): PlanExercise =>
  ({ exerciseId: name, exerciseName: name, sets, reps: "10", rpe: 8, rest, supersetId });

const plan = [ex("squat", 2, 120), ex("rdl", 2, 90, "s"), ex("plank", 2, 30, "s"), ex("lunge", 1, 60)];

describe("buildSteps", () => {
  const steps = buildSteps(plan);

  it("does supersets in rounds with rest only after each round", () => {
    expect(steps.map(s => `${plan[s.exerciseIndex].exerciseName}${s.set}:${s.restAfter}`)).toEqual([
      "squat1:120", "squat2:120", "rdl1:0", "plank1:30", "rdl2:0", "plank2:30", "lunge1:0",
    ]);
  });

  it("tags superset exercises A1/A2", () => {
    expect(steps.filter(s => s.supersetTag).map(s => s.supersetTag)).toEqual(["A1", "A2", "A1", "A2"]);
  });

  it("never rests after the very last set", () => {
    expect(buildSteps([ex("a", 3, 60)]).at(-1)!.restAfter).toBe(0);
  });
});

describe("states", () => {
  const steps = buildSteps(plan);

  it("marks the whole superset as current", () => {
    expect(exerciseStates(plan, steps, 3)).toEqual(["done", "current", "current", "upcoming"]);
  });

  it("tracks sets of the current exercise", () => {
    expect(setStates(steps, 1, 0).map(s => s.state)).toEqual(["done", "current"]);
  });

  it("is all done at the end", () => {
    expect(exerciseStates(plan, steps, steps.length)).toEqual(["done", "done", "done", "done"]);
  });
});
