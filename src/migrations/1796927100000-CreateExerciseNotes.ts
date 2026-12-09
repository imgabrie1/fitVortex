import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateExerciseNotes1796927100000 implements MigrationInterface {
    name = 'CreateExerciseNotes1796927100000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`
            CREATE TABLE "exercise_notes" (
                "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
                "notes" text NOT NULL,
                "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
                "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
                "microCycleItemId" uuid,
                "exerciseId" uuid,
                CONSTRAINT "UQ_exercise_notes_item_exercise" UNIQUE ("microCycleItemId", "exerciseId"),
                CONSTRAINT "PK_exercise_notes_id" PRIMARY KEY ("id")
            )
        `);
        await queryRunner.query(`
            ALTER TABLE "exercise_notes"
            ADD CONSTRAINT "FK_exercise_notes_micro_cycle_item"
            FOREIGN KEY ("microCycleItemId") REFERENCES "micro_cycle_item"("id")
            ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`
            ALTER TABLE "exercise_notes"
            ADD CONSTRAINT "FK_exercise_notes_exercise"
            FOREIGN KEY ("exerciseId") REFERENCES "exercise"("id")
            ON DELETE CASCADE ON UPDATE NO ACTION
        `);
        await queryRunner.query(`ALTER TABLE "workout_exercises" DROP COLUMN "notes"`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "workout_exercises" ADD "notes" character varying(255)`);
        await queryRunner.query(`ALTER TABLE "exercise_notes" DROP CONSTRAINT "FK_exercise_notes_exercise"`);
        await queryRunner.query(`ALTER TABLE "exercise_notes" DROP CONSTRAINT "FK_exercise_notes_micro_cycle_item"`);
        await queryRunner.query(`DROP TABLE "exercise_notes"`);
    }
}
