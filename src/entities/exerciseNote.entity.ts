import {
  Column,
  CreateDateColumn,
  Entity,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from "typeorm";
import { MicroCycleItem } from "./microCycleItem.entity";
import { Exercise } from "./exercise.entity";

@Entity("exercise_notes")
@Unique(["microCycleItem", "exercise"])
export class ExerciseNote {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "text" })
  notes: string;

  @ManyToOne(
    () => MicroCycleItem,
    (microCycleItem: MicroCycleItem) => microCycleItem.exerciseNotes,
    { onDelete: "CASCADE" }
  )
  microCycleItem: MicroCycleItem;

  @ManyToOne(() => Exercise, (exercise: Exercise) => exercise.exerciseNotes, {
    eager: true,
    onDelete: "CASCADE",
  })
  exercise: Exercise;

  @CreateDateColumn()
  createdAt: Date;

  @UpdateDateColumn()
  updatedAt: Date;
}
