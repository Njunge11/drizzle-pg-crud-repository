import { describe, it, expect } from "bun:test";
import { CrudRepository } from "../src";
import {
  ValidationError,
  ConstraintError,
  NotFoundError,
  UknownDbError,
} from "../src/errors";
import { users } from "./tableStub";
import { makeFakeDb } from "./fakeDb";

const insertData = {
  id: 1,
  email: "test@example.com",
  password: "password",
  name: "test",
};

const dbRow = {
  id: 1,
  ...(insertData as Omit<typeof insertData, "id">),
} as const;
const repo = CrudRepository.init(makeFakeDb(insertData), users);
describe("CrudRepository.create - unit", () => {
  it("returns PK only when no opts passed", async () => {
    const row = await repo.create(insertData);
    expect(row).toEqual({ id: 1 });
  });

  it("returns all cols with {returnAll:true}", async () => {
    const row = await repo.create(insertData, {
      returnAll: true,
    });
    expect(row).toEqual(dbRow);
  });

  it("omits specified cols with {omitCols:true}", async () => {
    const row = await repo.create(insertData, {
      omitCols: ["password"],
    });
    expect(row).toEqual({
      id: 1,
      email: "test@example.com",
      name: "test",
    });
  });

  it("returns specified cols with {returningCols:true}", async () => {
    const row = await repo.create(insertData, {
      returningCols: ["name"],
    });
    expect(row).toEqual({
      name: "test",
    });
  });

  it("throws ValidationError on bad paylpad", async () => {
    await expect(repo.create({ email: 123 } as any)).rejects.toBeInstanceOf(
      ValidationError
    );
  });

  it("maps driver duplicate-key error -> ConstraintError", async () => {
    const dupDb = makeFakeDb(null);

    (dupDb.insert as any) = () => ({
      values: () => ({
        returning() {
          const err: any = new Error("duplicate");
          err.code = "23505";
          return Promise.reject(err);
        },
      }),
    });
    const dupRep = CrudRepository.init(dupDb, users);
    await expect(dupRep.create(insertData)).rejects.toMatchObject({
      code: "23505",
    } as ConstraintError);
  });

  it("throws NotFoundError when DB returns zero rows", async () => {
    const emptyDb = makeFakeDb(null);
    (emptyDb.insert as any) = () => ({
      values: () => ({
        returning() {
          return Promise.resolve([]);
        },
      }),
    });
    const emptyRepo = CrudRepository.init(emptyDb, users);
    await expect(emptyRepo.create(insertData)).rejects.toBeInstanceOf(
      NotFoundError
    );
  });

  it("wraps unexpected driver errors into UnknownDbError", async () => {
    const badDb = makeFakeDb(null);

    (badDb.insert as any) = () => ({
      values: () => ({
        returning() {
          return Promise.reject(new Error("socket hang-up"));
        },
      }),
    });
    const badRepo = CrudRepository.init(badDb, users);
    await expect(badRepo.create(insertData)).rejects.toBeInstanceOf(
      UknownDbError
    );
  });
});
