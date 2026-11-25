import { ConduitError, ERROR_CODES } from '@conduit/shared';
import { eq, type AnyColumn, type InferInsertModel, type InferSelectModel } from 'drizzle-orm';
import type { SQLiteTable } from 'drizzle-orm/sqlite-core';
import type { ConduitDatabase } from '../db/connection.js';

export interface ListOptions {
  limit?: number;
  offset?: number;
}

export interface CrudRepository<Row, Insert> {
  create(input: Insert): Promise<Row>;
  findById(id: string): Promise<Row | undefined>;
  list(options?: ListOptions): Promise<Row[]>;
  listBy(column: AnyColumn, value: unknown, options?: ListOptions): Promise<Row[]>;
  update(id: string, patch: Partial<Insert>): Promise<Row | undefined>;
  remove(id: string): Promise<boolean>;
}

export interface RepositoryOptions<Row> {
  /** Append-only tables reject updates and deletes at the repository boundary (AGENTS.md §8). */
  appendOnly?: boolean;
  /** Soft-delete instead of a hard delete when execution history references the row. */
  softDelete?: { field: keyof Row; value: unknown };
}

/**
 * Typed CRUD over one Drizzle table. Query-builder generics are narrowed once here so every
 * aggregate repository gets a clean, typed surface.
 */
export function createCrudRepository<TTable extends SQLiteTable>(
  db: ConduitDatabase,
  table: TTable,
  idColumn: AnyColumn,
  options: RepositoryOptions<InferSelectModel<TTable>> = {},
): CrudRepository<InferSelectModel<TTable>, InferInsertModel<TTable>> {
  type Row = InferSelectModel<TTable>;
  type Insert = InferInsertModel<TTable>;

  const stamp = (): string => new Date().toISOString();
  const asRows = (value: unknown): Row[] => value as Row[];
  const assertMutable = (): void => {
    if (options.appendOnly) {
      throw new ConduitError(ERROR_CODES.DOMAIN, 'table is append-only');
    }
  };

  return {
    async create(input: Insert): Promise<Row> {
      const now = stamp();
      const values = { createdAt: now, updatedAt: now, ...input } as Insert;
      const rows = asRows(
        await db
          .insert(table)
          .values(values as never)
          .returning(),
      );
      return rows[0] as Row;
    },

    async findById(id: string): Promise<Row | undefined> {
      const rows = asRows(await db.select().from(table).where(eq(idColumn, id)).limit(1));
      return rows[0];
    },

    async list(listOptions: ListOptions = {}): Promise<Row[]> {
      return asRows(
        await db
          .select()
          .from(table)
          .limit(listOptions.limit ?? 100)
          .offset(listOptions.offset ?? 0),
      );
    },

    async listBy(column: AnyColumn, value: unknown, listOptions: ListOptions = {}): Promise<Row[]> {
      return asRows(
        await db
          .select()
          .from(table)
          .where(eq(column, value))
          .limit(listOptions.limit ?? 100)
          .offset(listOptions.offset ?? 0),
      );
    },

    async update(id: string, patch: Partial<Insert>): Promise<Row | undefined> {
      assertMutable();
      const rows = asRows(
        await db
          .update(table)
          .set({ ...patch, updatedAt: stamp() } as never)
          .where(eq(idColumn, id))
          .returning(),
      );
      return rows[0];
    },

    async remove(id: string): Promise<boolean> {
      assertMutable();
      if (options.softDelete !== undefined) {
        const { field, value } = options.softDelete;
        const rows = asRows(
          await db
            .update(table)
            .set({ [field]: value, updatedAt: stamp() } as never)
            .where(eq(idColumn, id))
            .returning(),
        );
        return rows.length > 0;
      }
      const rows = asRows(await db.delete(table).where(eq(idColumn, id)).returning());
      return rows.length > 0;
    },
  };
}
