import type { db } from "@/lib/db";
import type { TenantContext } from "@/lib/tenant";

export type Data = Record<string, unknown>;

/** The app client or a transaction client. */
export type DbClient = Omit<typeof db, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">;

/**
 * Persistence for entity sets that are not one table (e.g. Users = User + CompanyMember + UserRole).
 * The generic layer still validates the body against the form definition, writes the audit
 * log and returns readOne(); the store only reads and writes.
 */
export interface CustomStore {
  /** Record in form-value shape ({ id, updatedAt, ...fields }), or null when not in this tenant. */
  read(ctx: TenantContext, id: string): Promise<Data | null>;
  /** Returns the new id. */
  create(ctx: TenantContext, data: Data): Promise<string>;
  update(ctx: TenantContext, id: string, data: Data, existing: Data): Promise<void>;
  remove(ctx: TenantContext, id: string): Promise<void>;
}

/** Extra rules for a table-backed entity set. */
export interface ModelHooks {
  /** After validation, before the write. May change `data`. `existing` is null on create. */
  beforeWrite?(ctx: TenantContext, data: Data, existing: Data | null): Promise<void>;
  /** In the same transaction as the write. */
  afterWrite?(tx: DbClient, ctx: TenantContext, id: string, data: Data, existing: Data | null): Promise<void>;
  beforeDelete?(ctx: TenantContext, id: string): Promise<void>;
}
