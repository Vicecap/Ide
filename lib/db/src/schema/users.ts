import { pgTable, text, timestamp } from "drizzle-orm/pg-core";

export const usersTable = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email"),
  name: text("name"),
  plan: text("plan").notNull().default("free"),
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const vpsConnectionsTable = pgTable("vps_connections", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => usersTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  host: text("host").notNull(),
  port: text("port").notNull().default("22"),
  username: text("username").notNull().default("root"),
  password: text("password"),
  privateKey: text("private_key"),
  deployGitDir: text("deploy_git_dir"),
  deployBuildCmd: text("deploy_build_cmd"),
  deployRestartCmd: text("deploy_restart_cmd"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type User = typeof usersTable.$inferSelect;
export type VpsConnection = typeof vpsConnectionsTable.$inferSelect;
export type InsertVpsConnection = typeof vpsConnectionsTable.$inferInsert;
