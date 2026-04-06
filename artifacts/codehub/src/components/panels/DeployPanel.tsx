import React from "react";
import { useGetDeployStatus, useGetDeployHistory } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Card, CardContent } from "@/components/ui/card";
import { Rocket, CheckCircle2, XCircle, Clock, ExternalLink } from "lucide-react";

export function DeployPanel() {
  const { data: status } = useGetDeployStatus();
  const { data: history } = useGetDeployHistory();

  const getStatusColor = (s: string) => {
    switch (s) {
      case 'live': return 'text-green-500 bg-green-500/10 border-green-500/20';
      case 'deploying':
      case 'building': return 'text-blue-500 bg-blue-500/10 border-blue-500/20';
      case 'failed': return 'text-red-500 bg-red-500/10 border-red-500/20';
      default: return 'text-muted-foreground bg-muted border-border';
    }
  };

  const isDeploying = status?.status === 'deploying' || status?.status === 'building';

  return (
    <div className="flex h-full w-full">
      <div className="w-1/3 border-r border-border p-4 flex flex-col gap-6 bg-card/30 overflow-y-auto">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-4">Current Status</h3>
          <Card className="bg-card">
            <CardContent className="p-4 flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">Environment</span>
                <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${getStatusColor(status?.status || 'idle')}`}>
                  {status?.status || 'idle'}
                </span>
              </div>
              {status?.url && (
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-muted-foreground">URL:</span>
                  <a href={status.url} target="_blank" rel="noreferrer" className="text-primary hover:underline flex items-center gap-1">
                    {status.url} <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Button 
          size="lg" 
          className={`w-full gap-2 relative overflow-hidden ${isDeploying ? 'animate-pulse' : ''}`}
          disabled={isDeploying}
        >
          <Rocket className="w-5 h-5" />
          {isDeploying ? 'Deploying...' : 'Deploy Now'}
          {isDeploying && (
            <div className="absolute inset-0 bg-white/20 animate-pulse" />
          )}
        </Button>

        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground mb-3">Recent Deploys</h3>
          <div className="flex flex-col gap-2">
            {history?.map((record) => (
              <div key={record.id} className="flex items-center justify-between p-3 rounded-lg border border-border bg-card text-sm">
                <div className="flex items-center gap-3">
                  {record.status === 'live' ? <CheckCircle2 className="w-4 h-4 text-green-500" /> :
                   record.status === 'failed' ? <XCircle className="w-4 h-4 text-red-500" /> :
                   <Clock className="w-4 h-4 text-muted-foreground" />}
                  <div className="flex flex-col">
                    <span className="font-medium">{new Date(record.deployedAt).toLocaleDateString()}</span>
                    {record.duration && <span className="text-xs text-muted-foreground">{record.duration}s</span>}
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded text-[10px] uppercase font-bold ${getStatusColor(record.status)}`}>
                  {record.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 bg-[#0d1117] flex flex-col min-w-0">
        <div className="h-9 border-b border-border/10 flex items-center px-4 bg-black/20 text-xs font-mono text-muted-foreground">
          Build Logs
        </div>
        <ScrollArea className="flex-1 p-4 font-mono text-sm">
          {status?.buildLogs?.length ? (
            <div className="flex flex-col gap-1">
              {status.buildLogs.map((log, i) => (
                <div key={i} className={`${log.includes('error') ? 'text-red-400' : log.includes('success') ? 'text-green-400' : 'text-gray-300'}`}>
                  {log}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-muted-foreground/50">Waiting for logs...</div>
          )}
        </ScrollArea>
      </div>
    </div>
  );
}
