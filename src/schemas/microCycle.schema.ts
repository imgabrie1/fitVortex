import { string, z } from "zod";
import { returnWorkoutSchema } from "./workout.schema";

export const createMicroCycleSchema = z.object({
  microCycleName: z.string(),
  trainingDays: z.number().int().positive(),
});

export const returnMicroCycleSchema = z.object({
  id: z.string().uuid(),
  microCycleName: z.string(),
  createdAt: z.date().or(string()),
  trainingDays: z.number().int().positive(),
  user: z.object({
    id: z.string().uuid(),
    name: z.string(),
    email: z.string().email(),
  }),
});

export const patchMicroCycleSchema = createMicroCycleSchema.partial();

export const returnMicroCycleNoRelationsSchema = returnMicroCycleSchema
  .omit({
    user: true,
  })
  .extend({
    workouts: z.array(returnWorkoutSchema).optional(),
  });

export const reorderWorkoutsSchema = z.object({
  orderedIds: z.array(z.string().uuid()),
});

export const upsertExerciseNoteSchema = z.object({
  exerciseId: z.string().uuid(),
  notes: z.string().nullable(),
});
