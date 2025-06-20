import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";

export function makeFakeDb(row: any) {
  return {
    insert() {
      return {
        values() {
          return {
            returning(shape?: unknown) {
              if (!shape) return Promise.resolve([row]);
              const wanted = Object.keys(shape as object);
              const subset = Object.fromEntries(wanted.map((k) => [k, row[k]]));
              return Promise.resolve([subset]);
            },
          };
        },
      };
    },
  } as unknown as PostgresJsDatabase;
}
