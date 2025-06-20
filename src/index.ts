/**
 * @fileoverview CRUD repository class for Drizzle ORM with PostgreSQL support.
 * Provides type-safe database operations with flexible return column options.
 *
 * @author njungedev@gmail.com
 */

import {
  getTableColumns,
  type InferInsertModel,
  type InferSelectModel,
} from "drizzle-orm";
import type { PgTable, SelectedFieldsFlat } from "drizzle-orm/pg-core";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import {
  ValidationError,
  NotFoundError,
  ConstraintError,
  UknownDbError,
  BaseError,
} from "./errors";
import { createInsertSchema } from "drizzle-zod";

/* ─── utility aliases ─────────────────────────────────────────────── */

/** Type alias for selected fields from Drizzle ORM. */
type Cols = SelectedFieldsFlat;

/** Extract column keys from a PostgreSQL table type. */
type Keys<T extends PgTable> = keyof InferSelectModel<T>;

/**
 * Configuration options for specifying which columns to return from operations.
 * @template K - The column key type
 */
type ReturningOpts<K extends string> =
  | { returnAll: true } // Return all columns (SELECT *)
  | { returningCols: K[] } // Return specific columns
  | { omitCols: K[] } // Return all except specified columns
  | {}; // Default: return only primary keys

/* ─── class ───────────────────────────────────────────────────────── */

/**
 * Generic CRUD utility class for type-safe database operations with Drizzle ORM.
 * Provides insert operations with flexible column return options and validation.
 *
 * @template T - The PostgreSQL table type extending PgTable
 *
 * @example
 * ```typescript
 * const userCrud = CrudUtil.init(db, usersTable);
 * const newUser = await userCrud.create(
 *   { name: "John", email: "john@example.com" },
 *   { returningCols: ["id", "name"] }
 * );
 * ```
 */
export class CrudRepository<T extends PgTable> {
  /** Cached table column definitions for efficient access. */
  private readonly cols: Cols;

  /** Cached array of table column keys. */
  private readonly keys: Keys<T>[];

  /** Zod schema for validating insert operations. */
  private readonly insertSchema: ReturnType<typeof createInsertSchema<T>>;

  /**
   * Private constructor to enforce factory pattern usage.
   * Initializes cached column information and validation schema.
   *
   * @param db - The PostgreSQL database connection instance
   * @param table - The Drizzle table definition
   */
  private constructor(
    private readonly db: PostgresJsDatabase,
    private readonly table: T
  ) {
    this.cols = getTableColumns(table); // cached 🔒
    this.keys = Object.keys(table); // cached 🔒
    this.insertSchema = createInsertSchema(this.table);
  }

  /**
   * Factory method to create a new CrudUtil instance.
   * Preferred over direct constructor usage for better type inference.
   *
   * @template U - The table type extending PgTable
   * @param db - The PostgreSQL database connection
   * @param table - The table definition
   * @returns A new CrudUtil instance for the specified table
   */
  static init<U extends PgTable>(db: PostgresJsDatabase, table: U) {
    return new CrudRepository(db, table);
  }

  /* ── public create() ────────────────────────────────────────────── */

  /**
   * Creates a new record in the database with type-safe validation.
   * Supports flexible return column configuration for optimized I/O.
   *
   * @param data - The data to insert, must match the table's insert model
   * @param opts - Options controlling which columns to return
   * @returns Promise resolving to the inserted record with specified columns
   *
   * @throws {ValidationError} When the input data fails schema validation
   * @throws {NotFoundError} When the insert operation returns no rows
   * @throws {ConstraintError} When database constraints are violated
   * @throws {UknownDbError} For other database-related errors
   *
   * @example
   * ```typescript
   * // Return all columns
   * const user1 = await crud.create(userData, { returnAll: true });
   *
   * // Return specific columns
   * const user2 = await crud.create(userData, { returningCols: ["id", "email"] });
   *
   * // Return all except specified columns
   * const user3 = await crud.create(userData, { omitCols: ["createdAt"] });
   *
   * // Default: return only primary keys
   * const user4 = await crud.create(userData);
   * ```
   */
  async create(data: InferInsertModel<T>, opts: ReturningOpts<Keys<T>> = {}) {
    // Validate input data against schema before database operation
    this.guardPayload(data);

    /* build the RETURNING shape ------------------------------------ */
    let shape: Cols | undefined;

    if ("returnAll" in opts) {
      // Return all columns (equivalent to RETURNING *)
      shape = undefined;
    } else if ("returningCols" in opts) {
      // Build shape object from specified column names
      shape = Object.fromEntries(
        opts.returningCols.map((k: Keys<T>) => this.pair(k))
      );
    } else if ("omitCols" in opts) {
      // Build shape object excluding specified columns
      shape = Object.fromEntries(
        Object.entries(this.cols).filter(([k]) => !opts.omitCols.includes(k))
      );
    } else {
      // Default behavior: return only primary keys for leaner I/O
      const pks = this.primaryKeys();
      shape = Object.fromEntries(pks.map((k) => this.pair(k)));
    }

    /* run the insert ------------------------------------------------ */
    try {
      const query = this.db.insert(this.table).values(data);

      // Execute query with appropriate RETURNING clause
      const [row] =
        shape === undefined
          ? await query.returning() // RETURNING *
          : await query.returning(shape); // RETURNING specified columns

      if (!row) throw new NotFoundError(`Insert return zero rows`);
      return row; // Return typed single row result
    } catch (err) {
      // Re-throw known error types without modification
      if (err instanceof BaseError) throw err;

      // Handle database constraint violations
      const code = (err as any)?.code as string | undefined;
      if (code) throw new ConstraintError(`DB constraint failed`, code);

      // Wrap unknown errors
      throw new UknownDbError((err as Error).message);
    }
  }

  /* ── helpers ------------------------------------------------------ */

  /**
   * Creates a key-value pair for column selection in RETURNING clauses.
   *
   * @param key - The column key to create a pair for
   * @returns Tuple of [key, column_definition] for object construction
   */
  private pair(key: Keys<T>) {
    return [key, this.cols[key]];
  }

  /**
   * Extracts primary key column names from the table definition.
   * Uses Drizzle's column configuration to identify primary key columns.
   *
   * @returns Array of primary key column names
   */
  private primaryKeys() {
    // Drizzle surfaces PK info on column config
    return Object.values(this.table)
      .filter((c: any) => c.config?.primaryKey)
      .map((c: any) => c.name);
  }

  /**
   * Validates payload data against the table's insert schema.
   * Uses Zod validation to ensure type safety before database operations.
   *
   * @param data - The data to validate
   * @throws {ValidationError} When validation fails
   */
  private guardPayload(data: unknown) {
    try {
      this.insertSchema.parse(data);
    } catch (e) {
      throw new ValidationError((e as Error).message, "ZXVAL");
    }
  }
}
