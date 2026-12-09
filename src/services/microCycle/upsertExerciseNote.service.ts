import { AppDataSource } from "../../data-source";
import { Exercise } from "../../entities/exercise.entity";
import { MicroCycleItem } from "../../entities/microCycleItem.entity";
import { AppError } from "../../errors";
import {
  buildNotesMapForMicroCycleItem,
  upsertSingleExerciseNote,
} from "./_shared/exerciseNotes.helper";

export const upsertExerciseNoteService = async (
  microCycleID: string,
  workoutID: string,
  userID: string,
  exerciseId: string,
  notes: string | null
): Promise<{ notesMap: Record<string, string> }> => {
  const microCycleItemRepo = AppDataSource.getRepository(MicroCycleItem);
  const exerciseRepo = AppDataSource.getRepository(Exercise);

  const microCycleItem = await microCycleItemRepo.findOne({
    where: {
      microCycle: { id: microCycleID },
      workout: { id: workoutID },
    },
    relations: ["microCycle", "microCycle.user", "workout"],
  });

  if (!microCycleItem) {
    throw new AppError("Treino não encontrado neste microciclo", 404);
  }

  if (microCycleItem.microCycle.user.id !== userID) {
    throw new AppError("Não autorizado", 403);
  }

  const exercise = await exerciseRepo.findOneBy({ id: exerciseId });
  if (!exercise) {
    throw new AppError("Exercício não encontrado", 404);
  }

  await upsertSingleExerciseNote(microCycleItem, exerciseId, notes);
  const notesMap = await buildNotesMapForMicroCycleItem(microCycleItem.id);

  return { notesMap };
};
