import { In } from "typeorm";
import { AppDataSource } from "../../../data-source";
import { Exercise } from "../../../entities/exercise.entity";
import { ExerciseNote } from "../../../entities/exerciseNote.entity";
import { MicroCycle } from "../../../entities/microCycle.entity";
import { MicroCycleItem } from "../../../entities/microCycleItem.entity";

export interface IPreviousExerciseNote {
  microCycleId: string;
  microCycleName: string;
  workoutName: string;
  notes: string;
  createdAt: string;
}

const extractTrailingNumber = (name: string): number | null => {
  const match = name.match(/(\d+)\s*$/);
  return match ? Number(match[1]) : null;
};

const compareMicroCyclesChronologically = (
  a: MicroCycle,
  b: MicroCycle
): number => {
  const dateA = String(a.createdAt).slice(0, 10);
  const dateB = String(b.createdAt).slice(0, 10);
  if (dateA !== dateB) {
    return dateA < dateB ? -1 : 1;
  }

  const numA = extractTrailingNumber(a.microCycleName || "");
  const numB = extractTrailingNumber(b.microCycleName || "");
  if (numA !== null && numB !== null && numA !== numB) {
    return numA - numB;
  }

  return a.id.localeCompare(b.id);
};

const isAnteriorMicroCycleItem = (
  candidate: MicroCycleItem,
  current: MicroCycleItem,
  candidateMicro: MicroCycle,
  currentMicro: MicroCycle
): boolean => {
  if (candidate.id === current.id || candidateMicro.id === currentMicro.id) {
    return false;
  }

  const dateA = String(candidateMicro.createdAt).slice(0, 10);
  const dateB = String(currentMicro.createdAt).slice(0, 10);
  if (dateA !== dateB) {
    return dateA < dateB;
  }

  const numA = extractTrailingNumber(candidateMicro.microCycleName || "");
  const numB = extractTrailingNumber(currentMicro.microCycleName || "");
  if (numA !== null && numB !== null && numA !== numB) {
    return numA < numB;
  }

  if (candidate.completedAt && !current.completedAt) {
    return true;
  }

  return new Date(candidate.createdAt).getTime() < new Date(current.createdAt).getTime();
};

export const upsertSingleExerciseNote = async (
  microCycleItem: MicroCycleItem,
  exerciseId: string,
  notes: string | null | undefined
): Promise<void> => {
  const noteRepo = AppDataSource.getRepository(ExerciseNote);
  const trimmed = notes?.trim() ?? "";

  const existing = await noteRepo.findOne({
    where: {
      microCycleItem: { id: microCycleItem.id },
      exercise: { id: exerciseId },
    },
  });

  if (!trimmed) {
    if (existing) {
      await noteRepo.remove(existing);
    }
    return;
  }

  if (existing) {
    existing.notes = trimmed;
    await noteRepo.save(existing);
  } else {
    const created = noteRepo.create({
      microCycleItem,
      exercise: { id: exerciseId } as Exercise,
      notes: trimmed,
    });
    await noteRepo.save(created);
  }
};

export const buildNotesMapForMicroCycleItem = async (
  microCycleItemId: string
): Promise<Record<string, string>> => {
  const noteRepo = AppDataSource.getRepository(ExerciseNote);
  const notes = await noteRepo.find({
    where: { microCycleItem: { id: microCycleItemId } },
    relations: ["exercise"],
  });

  const notesMap: Record<string, string> = {};
  for (const n of notes) {
    if (n.exercise?.id && n.notes?.trim()) {
      notesMap[n.exercise.id] = n.notes.trim();
    }
  }
  return notesMap;
};

export const attachNotesToMicroCycleItems = async (
  cycleItems: MicroCycleItem[],
  currentMicroCycle: MicroCycle,
  userId: string,
  includePreviousNotes: boolean = true
): Promise<void> => {
  if (!cycleItems || cycleItems.length === 0) return;

  const noteRepo = AppDataSource.getRepository(ExerciseNote);

  const exerciseIdsSet = new Set<string>();
  for (const item of cycleItems) {
    for (const we of item.workout?.workoutExercises || []) {
      if (we.exercise?.id) exerciseIdsSet.add(we.exercise.id);
    }
    for (const set of item.sets || []) {
      if (set.exercise?.id) exerciseIdsSet.add(set.exercise.id);
    }
  }

  const currentItemIds = cycleItems.map((ci) => ci.id);

  const currentNotes = await noteRepo.find({
    where: { microCycleItem: { id: In(currentItemIds) } },
    relations: ["microCycleItem", "exercise"],
  });

  const currentNotesByItem: Record<string, Record<string, string>> = {};
  for (const note of currentNotes) {
    const itemId = note.microCycleItem?.id;
    const exId = note.exercise?.id;
    if (itemId && exId && note.notes?.trim()) {
      if (!currentNotesByItem[itemId]) currentNotesByItem[itemId] = {};
      currentNotesByItem[itemId][exId] = note.notes.trim();
    }
  }

  let allUserExerciseNotes: ExerciseNote[] = [];
  if (includePreviousNotes && exerciseIdsSet.size > 0) {
    allUserExerciseNotes = await noteRepo
      .createQueryBuilder("note")
      .innerJoinAndSelect("note.exercise", "exercise")
      .innerJoinAndSelect("note.microCycleItem", "item")
      .innerJoinAndSelect("item.microCycle", "micro")
      .innerJoin("micro.user", "user")
      .leftJoinAndSelect("item.workout", "workout")
      .where("user.id = :userId", { userId })
      .andWhere("exercise.id IN (:...exerciseIds)", {
        exerciseIds: Array.from(exerciseIdsSet),
      })
      .getMany();
  }

  for (const item of cycleItems) {
    item.notesMap = currentNotesByItem[item.id] ?? {};

    if (!includePreviousNotes) continue;

    const prevMap: Record<string, IPreviousExerciseNote[]> = {};
    const currentWorkoutId = item.workout?.id;
    const currentWorkoutName = item.workout?.name?.trim().toLowerCase();

    const matchingNotes = allUserExerciseNotes.filter((note) => {
      if (!note.notes?.trim()) return false;
      const candItem = note.microCycleItem;
      const candMicro = candItem?.microCycle;
      if (!candItem || !candMicro) return false;

      if (!isAnteriorMicroCycleItem(candItem, item, candMicro, currentMicroCycle)) {
        return false;
      }

      const candWorkoutId = candItem.workout?.id;
      const candWorkoutName = candItem.workout?.name?.trim().toLowerCase();

      const sameWorkout =
        (currentWorkoutId && candWorkoutId === currentWorkoutId) ||
        (currentWorkoutName && candWorkoutName === currentWorkoutName);

      return Boolean(sameWorkout);
    });

    matchingNotes.sort((a, b) =>
      compareMicroCyclesChronologically(
        a.microCycleItem.microCycle,
        b.microCycleItem.microCycle
      )
    );

    for (const note of matchingNotes) {
      const exId = note.exercise.id;
      if (!prevMap[exId]) prevMap[exId] = [];
      prevMap[exId].push({
        microCycleId: note.microCycleItem.microCycle.id,
        microCycleName: note.microCycleItem.microCycle.microCycleName,
        workoutName: note.microCycleItem.workout?.name ?? "",
        notes: note.notes.trim(),
        createdAt: String(note.microCycleItem.microCycle.createdAt),
      });
    }

    item.previousNotesMap = prevMap;
  }
};
