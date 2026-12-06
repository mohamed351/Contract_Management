import "server-only";
import { db } from "@/lib/db";
import { CrudError, ValidationError } from "../errors";
import type { ModelHooks } from "../types";

/**
 * Currency rules:
 * - exactly one default currency per tenant; its rate is 1 and it must stay active;
 *   making another one the default moves the flag and updates Company.defaultCurrency;
 * - a currency used by contracts or cost requests cannot be deleted (deactivate it instead).
 */
export const currencyHooks: ModelHooks = {
  async beforeWrite(ctx, data, existing) {
    const merged = { ...existing, ...data };
    if (existing?.isDefault && data.isDefault === false) {
      throw new ValidationError({ isDefault: "Make another currency the default instead" });
    }
    if (!existing) {
      // The first currency of a tenant becomes the default.
      const any = await db.currency.count({ where: { companyId: ctx.companyId } });
      if (any === 0) data.isDefault = true;
    }
    if (merged.isDefault || data.isDefault) {
      if (merged.isActive === false) throw new ValidationError({ isActive: "The default currency must be active" });
      data.exchangeRate = 1;
    }
  },

  async afterWrite(tx, ctx, id, data) {
    if (data.isDefault !== true) return;
    const row = await tx.currency.findUniqueOrThrow({ where: { id }, select: { code: true } });
    await tx.currency.updateMany({ where: { companyId: ctx.companyId, id: { not: id } }, data: { isDefault: false } });
    await tx.company.update({ where: { id: ctx.companyId }, data: { defaultCurrency: row.code } });
  },

  async beforeDelete(ctx, id) {
    const cur = await db.currency.findFirst({ where: { id, companyId: ctx.companyId }, select: { code: true, isDefault: true } });
    if (!cur) return; // 404 from the generic delete
    if (cur.isDefault) throw new CrudError(409, "The default currency cannot be deleted");
    const [contracts, costs] = await Promise.all([
      db.contract.count({ where: { companyId: ctx.companyId, currency: cur.code } }),
      db.costRequest.count({ where: { companyId: ctx.companyId, currency: cur.code } }),
    ]);
    if (contracts + costs > 0) {
      const parts = [contracts && `${contracts} contract${contracts === 1 ? "" : "s"}`, costs && `${costs} cost request${costs === 1 ? "" : "s"}`].filter(Boolean);
      throw new CrudError(409, `${cur.code} is used by ${parts.join(" and ")}. Deactivate it instead.`);
    }
  },
};
