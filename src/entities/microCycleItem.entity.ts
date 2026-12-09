import {
  Entity,
  PrimaryGeneratedColumn,
  ManyToOne,
  CreateDateColumn,
  OneToMany,
  Column,
} from "typeorm";
import { MicroCycle } from "./microCycle.entity";
import { Workout } from "./workout.entity";
import { Set } from "./set.entity";
import { ExerciseNote } from "./exerciseNote.entity";

@Entity()
export class MicroCycleItem {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @ManyToOne(() => MicroCycle, (mc: MicroCycle) => mc.cycleItems, {
    onDelete: "CASCADE",
  })
  microCycle: MicroCycle;

  @ManyToOne(() => Workout, (w: Workout) => w.cycleItems, {
    eager: true,
    onDelete: "CASCADE",
  })
  workout: Workout;

  @OneToMany(() => Set, (set: Set) => set.microCycleItem)
  sets: Set[];

  @OneToMany(() => ExerciseNote, (note: ExerciseNote) => note.microCycleItem, {
    cascade: true,
  })
  exerciseNotes: ExerciseNote[];

  notesMap?: Record<string, string>;

  previousNotesMap?: Record<
    string,
    {
      microCycleId: string;
      microCycleName: string;
      workoutName: string;
      notes: string;
      createdAt: string;
    }[]
  >;

  @Column({ type: "int" })
  position: number;

  @Column({ type: "boolean", default: false })
  isSkipped: boolean;

  @Column({ type: "timestamp", nullable: true })
  completedAt: Date | null;

  @CreateDateColumn()
  createdAt: Date;
}
