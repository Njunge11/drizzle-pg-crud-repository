import { primaryKey } from "drizzle-orm/gel-core";
import type { PgTable, SelectedFieldsFlat } from "drizzle-orm/pg-core";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";

const idCol = { name: "id", config: { primaryKey: true } };
const emailCol = { name: "email", config: { primaryKey: false } };

export const fakeTable = { id: idCol, email: emailCol } as unknown as PgTable;

export function makeFakeDb(row: any) {
  return {
    insert() {
      return {
        values() {
          return {
            returning(shape?: unknown) {
              return Promise.resolve([row]);
            },
          };
        },
      };
    },
  } as unknown as PostgresJsDatabase;
}
