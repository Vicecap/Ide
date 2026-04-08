import { Router } from "express";
import { getAuth } from "@clerk/express";
import { db, usersTable, vpsConnectionsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { requireAuth } from "../middlewares/requireAuth";
import { randomUUID } from "crypto";

const router = Router();

const FREE_VPS_LIMIT = 2;

// Upsert user on sign-in (called from client after auth)
router.post("/users/sync", async (req, res) => {
  try {
    const auth = getAuth(req);
    const userId = (auth?.sessionClaims?.userId as string | undefined) || auth?.userId;
    if (!userId) return res.status(401).json({ error: "Unauthorized" });

    const { email, name } = req.body as { email?: string; name?: string };

    await db
      .insert(usersTable)
      .values({ id: userId, email: email ?? null, name: name ?? null, plan: "free" })
      .onConflictDoUpdate({
        target: usersTable.id,
        set: { email: email ?? undefined, name: name ?? undefined, updatedAt: new Date() },
      });

    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    return res.json(user);
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
});

// Get current user plan
router.get("/users/me", requireAuth, async (req, res) => {
  try {
    const [user] = await db.select().from(usersTable).where(eq(usersTable.id, req.userId!)).limit(1);
    return res.json(user ?? { id: req.userId, plan: "free" });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
});

// List VPS connections for current user
router.get("/vps/connections", requireAuth, async (req, res) => {
  try {
    const conns = await db
      .select()
      .from(vpsConnectionsTable)
      .where(eq(vpsConnectionsTable.userId, req.userId!));
    // Mask passwords/keys in list response
    return res.json(conns.map(c => ({ ...c, password: c.password ? "••••••" : null, privateKey: c.privateKey ? "••••••" : null })));
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
});

// Create VPS connection
router.post("/vps/connections", requireAuth, async (req, res) => {
  try {
    const existing = await db
      .select({ id: vpsConnectionsTable.id })
      .from(vpsConnectionsTable)
      .where(eq(vpsConnectionsTable.userId, req.userId!));

    if (req.userPlan === "free" && existing.length >= FREE_VPS_LIMIT) {
      return res.status(403).json({
        error: "Free plan limit reached",
        code: "PLAN_LIMIT",
        limit: FREE_VPS_LIMIT,
        upgrade: true,
      });
    }

    const body = req.body as {
      name?: string; host?: string; port?: string; username?: string;
      password?: string; privateKey?: string;
      deployGitDir?: string; deployBuildCmd?: string; deployRestartCmd?: string;
    };

    if (!body.host) return res.status(400).json({ error: "host is required" });

    const id = randomUUID();
    const [conn] = await db
      .insert(vpsConnectionsTable)
      .values({
        id,
        userId: req.userId!,
        name: body.name || `${body.username ?? "root"}@${body.host}`,
        host: body.host,
        port: body.port ?? "22",
        username: body.username ?? "root",
        password: body.password ?? null,
        privateKey: body.privateKey ?? null,
        deployGitDir: body.deployGitDir ?? null,
        deployBuildCmd: body.deployBuildCmd ?? null,
        deployRestartCmd: body.deployRestartCmd ?? null,
      })
      .returning();

    return res.json({ ...conn, password: conn.password ? "••••••" : null, privateKey: conn.privateKey ? "••••••" : null });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
});

// Update VPS connection (e.g. deploy config)
router.put("/vps/connections/:id", requireAuth, async (req, res) => {
  try {
    const body = req.body as {
      name?: string; password?: string; privateKey?: string;
      deployGitDir?: string; deployBuildCmd?: string; deployRestartCmd?: string;
    };

    const [conn] = await db
      .update(vpsConnectionsTable)
      .set({
        ...(body.name !== undefined && { name: body.name }),
        ...(body.password !== undefined && { password: body.password }),
        ...(body.privateKey !== undefined && { privateKey: body.privateKey }),
        ...(body.deployGitDir !== undefined && { deployGitDir: body.deployGitDir }),
        ...(body.deployBuildCmd !== undefined && { deployBuildCmd: body.deployBuildCmd }),
        ...(body.deployRestartCmd !== undefined && { deployRestartCmd: body.deployRestartCmd }),
        updatedAt: new Date(),
      })
      .where(and(eq(vpsConnectionsTable.id, req.params.id), eq(vpsConnectionsTable.userId, req.userId!)))
      .returning();

    if (!conn) return res.status(404).json({ error: "Not found" });
    return res.json({ ...conn, password: conn.password ? "••••••" : null, privateKey: conn.privateKey ? "••••••" : null });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
});

// Get full connection (unmasked) for connecting to VPS
router.get("/vps/connections/:id/credentials", requireAuth, async (req, res) => {
  try {
    const [conn] = await db
      .select()
      .from(vpsConnectionsTable)
      .where(and(eq(vpsConnectionsTable.id, req.params.id), eq(vpsConnectionsTable.userId, req.userId!)))
      .limit(1);

    if (!conn) return res.status(404).json({ error: "Not found" });
    return res.json(conn);
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
});

// Delete VPS connection
router.delete("/vps/connections/:id", requireAuth, async (req, res) => {
  try {
    await db
      .delete(vpsConnectionsTable)
      .where(and(eq(vpsConnectionsTable.id, req.params.id), eq(vpsConnectionsTable.userId, req.userId!)));
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
});

export default router;
