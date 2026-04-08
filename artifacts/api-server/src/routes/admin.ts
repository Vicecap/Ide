import { Router } from "express";
import { db, usersTable, vpsConnectionsTable } from "@workspace/db";
import { eq, desc, count } from "drizzle-orm";

const router = Router();

function checkAdmin(req: any, res: any): boolean {
  const key = (req.query.key as string) || req.headers["x-admin-key"];
  const secret = process.env.ADMIN_SECRET;
  if (!secret || key !== secret) {
    res.status(403).json({ error: "Forbidden" });
    return false;
  }
  return true;
}

// GET /api/admin/users?key=... — list all users with VPS count
router.get("/users", async (req, res) => {
  if (!checkAdmin(req, res)) return;
  try {
    const users = await db
      .select({
        id: usersTable.id,
        email: usersTable.email,
        name: usersTable.name,
        plan: usersTable.plan,
        stripeCustomerId: usersTable.stripeCustomerId,
        stripeSubscriptionId: usersTable.stripeSubscriptionId,
        createdAt: usersTable.createdAt,
        updatedAt: usersTable.updatedAt,
      })
      .from(usersTable)
      .orderBy(desc(usersTable.createdAt));

    // Attach VPS count per user
    const vpsRows = await db
      .select({ userId: vpsConnectionsTable.userId, cnt: count() })
      .from(vpsConnectionsTable)
      .groupBy(vpsConnectionsTable.userId);

    const vpsMap = Object.fromEntries(vpsRows.map((r) => [r.userId, Number(r.cnt)]));

    const result = users.map((u) => ({ ...u, vpsCount: vpsMap[u.id] ?? 0 }));
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: "DB error" });
  }
});

// PATCH /api/admin/users/:id/plan?key=... — set plan: free | pro
router.patch("/users/:id/plan", async (req, res) => {
  if (!checkAdmin(req, res)) return;
  const { id } = req.params;
  const { plan } = req.body as { plan: string };

  if (!plan || !["free", "pro"].includes(plan)) {
    return res.status(400).json({ error: "plan must be 'free' or 'pro'" });
  }
  try {
    const [user] = await db
      .update(usersTable)
      .set({ plan, updatedAt: new Date() })
      .where(eq(usersTable.id, id))
      .returning();

    if (!user) return res.status(404).json({ error: "User not found" });
    return res.json(user);
  } catch (err) {
    return res.status(500).json({ error: "DB error" });
  }
});

// DELETE /api/admin/users/:id?key=... — remove user entirely
router.delete("/users/:id", async (req, res) => {
  if (!checkAdmin(req, res)) return;
  const { id } = req.params;
  try {
    await db.delete(usersTable).where(eq(usersTable.id, id));
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: "DB error" });
  }
});

export default router;
