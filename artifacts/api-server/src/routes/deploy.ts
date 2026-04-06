import { Router, type IRouter } from "express";
import { desc } from "drizzle-orm";
import { db, deploysTable } from "@workspace/db";
import {
  GetDeployStatusResponse,
  GetDeployHistoryResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/deploy/status", async (req, res): Promise<void> => {
  const [latest] = await db
    .select()
    .from(deploysTable)
    .orderBy(desc(deploysTable.deployedAt))
    .limit(1);

  const domains = process.env.REPLIT_DOMAINS?.split(",") ?? [];
  const primaryUrl = domains[0] ? `https://${domains[0]}` : undefined;

  res.json(GetDeployStatusResponse.parse({
    status: latest?.status ?? "idle",
    url: primaryUrl,
    lastDeployedAt: latest?.deployedAt.toISOString(),
    buildLogs: [
      "CodeHub is running in development mode.",
      "Use the Deploy button to publish your app to production.",
      "Your app will be available at a .replit.app domain.",
    ],
  }));
});

router.get("/deploy/history", async (req, res): Promise<void> => {
  const deploys = await db
    .select()
    .from(deploysTable)
    .orderBy(desc(deploysTable.deployedAt))
    .limit(20);

  res.json(GetDeployHistoryResponse.parse(
    deploys.map(d => ({
      id: String(d.id),
      status: d.status,
      url: d.url ?? undefined,
      deployedAt: d.deployedAt.toISOString(),
      duration: d.duration ?? undefined,
    }))
  ));
});

export default router;
