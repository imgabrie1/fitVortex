import { AppDataSource } from "../../data-source";
import { Exercise } from "../../entities/exercise.entity";
import { MicroCycleItem } from "../../entities/microCycleItem.entity";
import { Set } from "../../entities/set.entity";
import { WorkoutVolume } from "../../entities/workoutVolume.entity";
import { WorkoutVolumeEntry } from "../../entities/workoutVolumeEntry.entity";
import { AppError } from "../../errors";
import { TRecordWorkout } from "../../interfaces/set.interface";
import {
  MuscleGroup,
  getMuscleGroupParents,
} from "../../enum/muscleGroup.enum";
import { Workout } from "../../entities/workout.entity";
import { MicroCycleVolume } from "../../entities/microCycleVolume.entity";
import { Side } from "../../enum/side.enum";
import { WorkoutExercise } from "../../entities/workoutExercise.entity";
import {
  buildNotesMapForMicroCycleItem,
  upsertSingleExerciseNote,
} from "./_shared/exerciseNotes.helper";

export const recordWorkoutService = async (
  microCycleID: string,
  workoutID: string,
  payload: TRecordWorkout,
  secondaryMuscleMultiplier: number = 0.5
): Promise<MicroCycleItem> => {
  const microCycleItemRepo = AppDataSource.getRepository(MicroCycleItem);
  const exerciseRepo = AppDataSource.getRepository(Exercise);
  const setRepo = AppDataSource.getRepository(Set);
  const volumeRepo = AppDataSource.getRepository(WorkoutVolume);
  const volumeEntryRepo = AppDataSource.getRepository(WorkoutVolumeEntry);
  const workoutRepo = AppDataSource.getRepository(Workout);
  const microCycleVolumeRepo = AppDataSource.getRepository(MicroCycleVolume);
  const workoutExerciseRepo = AppDataSource.getRepository(WorkoutExercise);

  const microCycleItem = await microCycleItemRepo.findOne({
    where: {
      microCycle: { id: microCycleID },
      workout: { id: workoutID },
    },
    relations: ["workout", "workout.volume"],
  });

  if (!microCycleItem) {
    throw new AppError("Itens do micro ciclo não encontrados", 404);
  }

  microCycleItem.completedAt = new Date();
  microCycleItem.isSkipped = false;
  await microCycleItemRepo.save(microCycleItem);

  if (!microCycleItem.workout.volume) {
    const newVolume = volumeRepo.create({ workout: microCycleItem.workout });
    await volumeRepo.save(newVolume);
    microCycleItem.workout.volume = newVolume;
  }

  const volumeByMuscleGroup: { [key in MuscleGroup]?: number } = {};
  const setsByPrimaryMuscle: { [key in MuscleGroup]?: number } = {};

  const addVolumeToHierarchy = (muscle: MuscleGroup, volume: number) => {
    volumeByMuscleGroup[muscle] = (volumeByMuscleGroup[muscle] || 0) + volume;
    const parents = getMuscleGroupParents(muscle);
    for (const parent of parents) {
      volumeByMuscleGroup[parent] = (volumeByMuscleGroup[parent] || 0) + volume;
    }
  };

  await Promise.all(
    payload.exercises.map(async (exerciseData) => {
      const exercise = await exerciseRepo.findOneBy({
        id: exerciseData.exerciseID,
      });
      if (!exercise) {
        throw new AppError(
          `Exercício com ID ${exerciseData.exerciseID} não encontrado`,
          404
        );
      }

      const setsToCreate = exerciseData.sets.map((setData, index) => {
        return setRepo.create({
          reps: setData.reps,
          weight: setData.weight,
          side: setData.side || Side.BOTH,
          position: index,
          microCycleItem,
          exercise,
        });
      });

      let isUnilateralForVolume = false;

      const workoutExercise = await workoutExerciseRepo.findOne({
        where: {
          workout: { id: workoutID },
          exercise: { id: exerciseData.exerciseID },
        },
      });

      if (exerciseData.notes !== undefined && exerciseData.notes !== null) {
        await upsertSingleExerciseNote(
          microCycleItem,
          exercise.id,
          exerciseData.notes
        );
      }

      if (workoutExercise) {
        if (exerciseData.is_unilateral !== undefined) {
          workoutExercise.is_unilateral = exerciseData.is_unilateral;
          await workoutExerciseRepo.save(workoutExercise);
        }
        isUnilateralForVolume = workoutExercise.is_unilateral;
      } else {
        isUnilateralForVolume = exerciseData.is_unilateral ?? exercise.default_unilateral ?? false;
      }

      await setRepo.save(setsToCreate);

      if (exercise.primaryMuscle) {
        const setsToAdd = isUnilateralForVolume ? setsToCreate.length / 2 : setsToCreate.length;
        setsByPrimaryMuscle[exercise.primaryMuscle] =
          (setsByPrimaryMuscle[exercise.primaryMuscle] || 0) +
          setsToAdd;
      }

      for (const set of setsToCreate) {
        const setVolume = set.reps * set.weight;

        if (exercise.primaryMuscle) {
          addVolumeToHierarchy(exercise.primaryMuscle, setVolume);
        }
        if (exercise.secondaryMuscle) {
          for (const muscle of exercise.secondaryMuscle) {
            addVolumeToHierarchy(muscle, setVolume * secondaryMuscleMultiplier);
          }
        }
      }
    })
  );

  for (const muscleGroupStr in volumeByMuscleGroup) {
    const muscleGroup = muscleGroupStr as MuscleGroup;
    const calculatedVolume = volumeByMuscleGroup[muscleGroup]!;
    const calculatedSets = setsByPrimaryMuscle[muscleGroup] || 0;

    let volumeEntry = await volumeEntryRepo.findOne({
      where: {
        workoutVolume: { id: microCycleItem.workout.volume.id },
        muscleGroup: muscleGroup,
      },
    });

    if (volumeEntry) {
      volumeEntry.volume = Number(volumeEntry.volume) + calculatedVolume;
      volumeEntry.sets = Number(volumeEntry.sets) + calculatedSets;
    } else {
      volumeEntry = volumeEntryRepo.create({
        muscleGroup: muscleGroup,
        volume: calculatedVolume,
        sets: calculatedSets,
        workoutVolume: microCycleItem.workout.volume,
      });
    }
    await volumeEntryRepo.save(volumeEntry);
  }

  const microCycleItemWithMicroCycle = await microCycleItemRepo.findOne({
    where: { id: microCycleItem.id },
    relations: ["microCycle"],
  });

  if (!microCycleItemWithMicroCycle) {
    throw new AppError(
      "Item do microciclo não encontrado após o registro do treino.",
      500
    );
  }

  for (const muscleGroupStr in volumeByMuscleGroup) {
    const muscleGroup = muscleGroupStr as MuscleGroup;
    const calculatedVolume = volumeByMuscleGroup[muscleGroup]!;

    let microCycleVolume = await microCycleVolumeRepo.findOne({
      where: {
        microCycle: { id: microCycleItemWithMicroCycle.microCycle.id },
        muscleGroup: muscleGroup,
      },
    });

    if (microCycleVolume) {
      microCycleVolume.totalVolume =
        Number(microCycleVolume.totalVolume) + calculatedVolume;
    } else {
      microCycleVolume = microCycleVolumeRepo.create({
        microCycle: microCycleItemWithMicroCycle.microCycle,
        muscleGroup: muscleGroup,
        totalVolume: calculatedVolume,
      });
    }
    await microCycleVolumeRepo.save(microCycleVolume);
  }

  const finalMicroCycleItem = await microCycleItemRepo.findOne({
    where: { id: microCycleItem.id },
    relations: { sets: { exercise: true } },
  });

  if (!finalMicroCycleItem) {
    throw new AppError("Ocorreu um erro ao tentar gravar o treino", 500);
  }

  const finalWorkout = await workoutRepo.findOne({
    where: { id: workoutID },
    relations: [
      "workoutExercises",
      "workoutExercises.exercise",
      "volume",
      "volume.entries",
    ],
  });

  finalMicroCycleItem.workout = finalWorkout!;
  finalMicroCycleItem.notesMap = await buildNotesMapForMicroCycleItem(
    microCycleItem.id
  );

  return finalMicroCycleItem;
};
