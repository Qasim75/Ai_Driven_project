import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

export const makePrisma = (url: string) => new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
export type Db = ReturnType<typeof makePrisma>;
export type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
