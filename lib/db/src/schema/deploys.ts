import { pgTable, text, serial, timestamp, integer } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const deploysTable = pgTable("deploys", {
  id: serial("id").primaryKey(),
  status: text("status").notNull().default("idle"),
  url: text("url"),
  deployedAt: timestamp("deployed_at").notNull().defaultNow(),
  duration: integer("duration"),
});

export const insertDeploySchema = createInsertSchema(deploysTable).omit({ id: true, deployedAt: true });
export type InsertDeploy = z.infer<typeof insertDeploySchema>;
export type Deploy = typeof deploysTable.$inferSelect;
