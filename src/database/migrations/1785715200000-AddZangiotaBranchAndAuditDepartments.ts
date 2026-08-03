import { MigrationInterface, QueryRunner } from 'typeorm';
import { LEGACY_BRANCH_DEPARTMENTS } from '@/features/departments/legacy-departments.constants';

/**
 * Заводит филиал «Зангиота» и добирает участки аудита 5С, которых не было
 * в базе (Аккурган — «Оператор хонаси», Юнусобод — вторая колонка листа,
 * Зангиота — все 25 участков).
 *
 * Миграция строго аддитивная:
 *   - ничего не удаляет и не переименовывает;
 *   - вставляет только те строки, которых нет (WHERE NOT EXISTS);
 *   - отделения привязывает только к уже существующим филиалам, поэтому
 *     опечатка в названии не может создать дубль филиала.
 *
 * Статистика не затрагивается: solutions.departmentName — обычная строка,
 * без внешнего ключа на departments, а существующие названия не меняются.
 */
const NEW_BRANCH_NAME = 'Зангиота';

export class AddZangiotaBranchAndAuditDepartments1785715200000
  implements MigrationInterface
{
  name = 'AddZangiotaBranchAndAuditDepartments1785715200000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `INSERT INTO "branches" ("name")
       SELECT $1::text
       WHERE NOT EXISTS (SELECT 1 FROM "branches" WHERE "name" = $1::text)`,
      [NEW_BRANCH_NAME],
    );

    for (const [branchName, departmentNames] of Object.entries(
      LEGACY_BRANCH_DEPARTMENTS,
    )) {
      await queryRunner.query(
        `INSERT INTO "departments" ("name", "branchId")
         SELECT source."name", b."id"
         FROM unnest($2::text[]) AS source("name")
         JOIN "branches" b ON b."name" = $1::text
         WHERE NOT EXISTS (
           SELECT 1 FROM "departments" d
           WHERE d."branchId" = b."id" AND d."name" = source."name"
         )`,
        [branchName, departmentNames],
      );
    }
  }

  public async down(): Promise<void> {
    // Откат намеренно пустой: удаление участков стёрло бы историю аудитов
    // и сломало бы отчёты по отделениям.
  }
}
