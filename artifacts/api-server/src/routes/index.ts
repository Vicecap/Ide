import { Router, type IRouter } from "express";
import healthRouter from "./health";
import modelsRouter from "./models";
import chatRouter from "./chat";
import filesRouter from "./files";
import databaseRouter from "./database";
import deployRouter from "./deploy";
import githubRouter from "./github";
import generateRouter from "./generate";
import vpsRouter from "./vps";
import adminRouter from "./admin";

const router: IRouter = Router();

router.use(healthRouter);
router.use(modelsRouter);
router.use(chatRouter);
router.use(filesRouter);
router.use(databaseRouter);
router.use(deployRouter);
router.use(githubRouter);
router.use(generateRouter);
router.use(vpsRouter);
router.use("/admin", adminRouter);

export default router;
