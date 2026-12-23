import { createDb } from "@k/db";
import { config } from "./config.ts";
export const db = createDb({ app: config.dbApp, platform: config.dbPlatform });
