import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, Prisma } from "./generated/client.ts";
import { TENANT_TABLES } from "./tables.ts";
export { Prisma, TENANT_TABLES };
export { PLATFORM_TABLES } from "./tables.ts";

(BigInt.prototype as unknown as { toJSON(): number }).toJSON = function (this: bigint) { return Number(this); };

const TENANT = new Set<string>(TENANT_TABLES);
/** API স্তরের আলাদা চেক: প্রতি query-তে factoryId বসে, RLS-এর ওপর ভরসা না করে */
const scoped = (base: PrismaClient, factoryId: string) => base.$extends({
  query: { $allModels: { $allOperations({ model, operation, args, query }) {
    if (!TENANT.has(model)) return query(args);
    const a = { ...(args as Record<string, any>) };
    if (operation === "create") a.data = { ...a.data, factoryId };
    else if (operation === "createMany" || operation === "createManyAndReturn") a.data = [a.data].flat().map((d: object) => ({ ...d, factoryId }));
    else {
      a.where = { ...a.where, factoryId };
      if (operation === "upsert") a.create = { ...a.create, factoryId };
      if (a.data && "factoryId" in a.data) delete a.data.factoryId;
    }
    return query(a as typeof args);
  } } },
});
type Scoped = ReturnType<typeof scoped>;
/** এক কারখানার transaction। factoryId নিজে বসে, তাই create-এ দিতে হয় না। */
export type Tx = Omit<Scoped, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">;

export function createDb(urls: { app: string; platform: string; poolSize?: number }) {
  const make = (connectionString: string) => new PrismaClient({ adapter: new PrismaPg({ connectionString, max: urls.poolSize ?? 10 }) });
  const app = make(urls.app), platform = make(urls.platform);
  return {
    platform,
    app,
    async tenant<T>(factoryId: string, fn: (tx: Tx) => Promise<T>, opt: { timeout?: number } = {}): Promise<T> {
      if (!/^[0-9a-f-]{36}$/.test(factoryId)) throw new Error("bad factory id");
      return scoped(app, factoryId).$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.factory_id', ${factoryId}, true)`;
        return fn(tx as unknown as Tx);
      }, { timeout: opt.timeout ?? 30_000, maxWait: 10_000 });
    },
    close: () => Promise.all([app.$disconnect(), platform.$disconnect()]),
  };
}
export type Db = ReturnType<typeof createDb>;
