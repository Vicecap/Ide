import React, { useState } from "react";
import { useListTables, useExecuteQuery, useGetTableSchema, getGetTableSchemaQueryKey } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Database, Play, Table as TableIcon, LayoutList } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";

export function DatabasePanel() {
  const { data: tables } = useListTables();
  const [activeTable, setActiveTable] = useState<string | null>(null);
  const [query, setQuery] = useState("SELECT * FROM users LIMIT 10;");
  const { mutate: executeQuery, isPending, data: queryResult } = useExecuteQuery();
  const { toast } = useToast();

  const { data: schema } = useGetTableSchema(
    activeTable || "",
    { query: { enabled: !!activeTable, queryKey: getGetTableSchemaQueryKey(activeTable || "") } }
  );

  const handleRunQuery = () => {
    if (!query.trim()) return;
    executeQuery(
      { data: { sql: query } },
      {
        onError: (err: any) => {
          toast({
            title: "Query Error",
            description: err.message || "Failed to execute query",
            variant: "destructive"
          });
        }
      }
    );
  };

  return (
    <div className="flex h-full w-full">
      {/* Sidebar */}
      <div className="w-56 border-r border-border bg-card/50 flex flex-col">
        <div className="p-2 border-b border-border flex items-center gap-2">
          <Database className="w-4 h-4 text-primary" />
          <span className="text-xs font-semibold uppercase tracking-wider">Tables</span>
        </div>
        <ScrollArea className="flex-1">
          <div className="p-2 flex flex-col gap-1">
            {tables?.map((table) => (
              <button
                key={table.name}
                onClick={() => {
                  setActiveTable(table.name);
                  setQuery(`SELECT * FROM ${table.name} LIMIT 50;`);
                }}
                className={`flex items-center gap-2 px-2 py-1.5 text-sm rounded-md transition-colors text-left
                  ${activeTable === table.name ? 'bg-primary/10 text-primary font-medium' : 'text-muted-foreground hover:bg-accent'}
                `}
              >
                <TableIcon className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate flex-1">{table.name}</span>
                {table.rowCount !== undefined && (
                  <span className="text-[10px] opacity-60">{table.rowCount}</span>
                )}
              </button>
            ))}
          </div>
        </ScrollArea>
      </div>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="p-3 border-b border-border bg-background flex gap-2">
          <Textarea 
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="font-mono text-sm h-16 min-h-[64px] resize-none bg-card"
            placeholder="Enter SQL query..."
          />
          <Button 
            className="h-16 shrink-0 gap-2 px-6"
            onClick={handleRunQuery}
            disabled={isPending || !query.trim()}
          >
            <Play className="w-4 h-4" />
            Run
          </Button>
        </div>

        <div className="flex-1 flex min-h-0 bg-card/30">
          <div className="flex-1 flex flex-col min-w-0">
            {queryResult ? (
              <>
                <div className="px-4 py-2 border-b border-border bg-muted/30 text-xs text-muted-foreground flex justify-between">
                  <span>{queryResult.rowCount} rows returned</span>
                  <span>{queryResult.executionTimeMs}ms execution time</span>
                </div>
                <ScrollArea className="flex-1">
                  <div className="p-4">
                    <div className="rounded-md border border-border overflow-hidden">
                      <Table>
                        <TableHeader className="bg-muted/50">
                          <TableRow>
                            {queryResult.columns.map((col) => (
                              <TableHead key={col} className="font-mono text-xs h-8">{col}</TableHead>
                            ))}
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {queryResult.rows.map((row, i) => (
                            <TableRow key={i}>
                              {queryResult.columns.map((col) => (
                                <TableCell key={col} className="font-mono text-xs py-2 max-w-[200px] truncate">
                                  {String(row[col] ?? 'NULL')}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                </ScrollArea>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-muted-foreground">
                Run a query to see results
              </div>
            )}
          </div>

          {/* Schema Panel */}
          {activeTable && schema && (
            <div className="w-64 border-l border-border bg-card flex flex-col">
              <div className="p-2 border-b border-border flex items-center gap-2">
                <LayoutList className="w-4 h-4 text-muted-foreground" />
                <span className="text-xs font-semibold uppercase tracking-wider">{activeTable} Schema</span>
              </div>
              <ScrollArea className="flex-1">
                <div className="p-2">
                  {schema.columns.map((col) => (
                    <div key={col.name} className="flex justify-between items-center py-1.5 px-2 text-xs border-b border-border/50 last:border-0">
                      <span className="font-mono font-medium text-foreground">{col.name}</span>
                      <span className="text-muted-foreground">{col.type}</span>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
