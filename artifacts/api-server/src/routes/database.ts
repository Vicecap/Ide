import { Router, type IRouter } from "express";
import { pool } from "@workspace/db";
import {
  ExecuteQueryBody,
  ExecuteQueryResponse,
  GetTableSchemaParams,
  GetTableSchemaResponse,
  ListTablesResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();

router.get("/database/tables", async (req, res): Promise<void> => {
  const result = await pool.query<{ table_name: string; row_count: string; size_bytes: string }>(`
    SELECT
      t.table_name,
      COALESCE(s.n_live_tup, 0)::text as row_count,
      COALESCE(pg_total_relation_size(quote_ident(t.table_name)::regclass), 0)::text as size_bytes
    FROM information_schema.tables t
    LEFT JOIN pg_stat_user_tables s ON s.relname = t.table_name
    WHERE t.table_schema = 'public'
    ORDER BY t.table_name
  `);

  res.json(ListTablesResponse.parse(
    result.rows.map(r => ({
      name: r.table_name,
      rowCount: parseInt(r.row_count, 10),
      sizeBytes: parseInt(r.size_bytes, 10),
    }))
  ));
});

router.post("/database/query", async (req, res): Promise<void> => {
  const parsed = ExecuteQueryBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const { sql: sqlQuery, limit } = parsed.data;
  const safeLimit = Math.min(limit ?? 100, 1000);

  const sqlLower = sqlQuery.trim().toLowerCase();
  const isDangerous = /^\s*(drop|truncate|delete\s+from\s+\w+\s*;|alter\s+table\s+\w+\s+drop)/i.test(sqlQuery);
  if (isDangerous) {
    res.status(400).json({ error: "Dangerous query blocked. Use SELECT, INSERT, UPDATE, or safe DDL." });
    return;
  }

  const start = Date.now();

  try {
    const isSelect = sqlLower.startsWith("select") || sqlLower.startsWith("with") || sqlLower.startsWith("explain");
    let querySql = sqlQuery;
    if (isSelect && !sqlLower.includes("limit")) {
      querySql = `${sqlQuery.replace(/;?\s*$/, "")} LIMIT ${safeLimit}`;
    }

    const result = await pool.query(querySql);
    const executionTimeMs = Date.now() - start;

    const columns: string[] = result.fields ? result.fields.map((f: { name: string }) => f.name) : [];
    const rows = result.rows ?? [];

    res.json(ExecuteQueryResponse.parse({
      columns,
      rows,
      rowCount: result.rowCount ?? rows.length,
      executionTimeMs,
    }));
  } catch (err) {
    const executionTimeMs = Date.now() - start;
    const errorMessage = err instanceof Error ? err.message : String(err);
    req.log.warn({ err }, "Query execution failed");
    res.json(ExecuteQueryResponse.parse({
      columns: [],
      rows: [],
      rowCount: 0,
      executionTimeMs,
      error: errorMessage,
    }));
  }
});

router.get("/database/schema/:table", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.table) ? req.params.table[0] : req.params.table;
  const params = GetTableSchemaParams.safeParse({ table: raw });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const result = await pool.query<{
    column_name: string;
    data_type: string;
    is_nullable: string;
    column_default: string | null;
  }>(`
    SELECT
      c.column_name,
      c.data_type,
      c.is_nullable,
      c.column_default
    FROM information_schema.columns c
    WHERE c.table_schema = 'public'
      AND c.table_name = $1
    ORDER BY c.ordinal_position
  `, [params.data.table]);

  const pkResult = await pool.query<{ column_name: string }>(`
    SELECT kcu.column_name
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
    WHERE tc.constraint_type = 'PRIMARY KEY'
      AND tc.table_name = $1
  `, [params.data.table]);

  const pkCols = new Set(pkResult.rows.map(r => r.column_name));

  res.json(GetTableSchemaResponse.parse({
    tableName: params.data.table,
    columns: result.rows.map(r => ({
      name: r.column_name,
      type: r.data_type,
      nullable: r.is_nullable === "YES",
      isPrimary: pkCols.has(r.column_name),
      defaultValue: r.column_default ?? undefined,
    })),
  }));
});

export default router;
