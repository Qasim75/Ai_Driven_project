import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { env } from "../config/env";

/** Engine-free Prisma client over node-postgres (driver adapter). */
export const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });
export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
