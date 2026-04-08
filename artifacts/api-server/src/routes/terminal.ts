import { spawn } from "child_process";
import type { WebSocket } from "ws";
import type { IncomingMessage } from "http";

const MSG = {
  DATA: "data",
  RESIZE: "resize",
  SSH_CONNECT: "ssh_connect",
  SSH_DISCONNECT: "ssh_disconnect",
  STATUS: "status",
  ERROR: "error",
  VPS_FILES: "vps_files",
  VPS_READ_FILE: "vps_read_file",
  VPS_FILE_CONTENT: "vps_file_content",
  VPS_WRITE_FILE: "vps_write_file",
  VPS_WRITE_DONE: "vps_write_done",
  VPS_STATS: "vps_stats",
  VPS_ADVANCED_STATS: "vps_advanced_stats",
  VPS_EXEC_ACTION: "vps_exec_action",
  VPS_ACTION_RESULT: "vps_action_result",
} as const;

interface WsMessage {
  type: string;
  data?: string;
  cols?: number;
  rows?: number;
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  privateKey?: string;
  path?: string;
  content?: string;
  action?: string;
  target?: string;
}

function formatUptime(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
}

function send(ws: WebSocket, payload: object) {
  if (ws.readyState === 1) ws.send(JSON.stringify(payload));
}
const sendData = (ws: WebSocket, data: string) => send(ws, { type: MSG.DATA, data });
const sendStatus = (ws: WebSocket, data: string) => send(ws, { type: MSG.STATUS, data });
const sendError = (ws: WebSocket, data: string) => send(ws, { type: MSG.ERROR, data });

function spawnLocalShell(ws: WebSocket, wasKilledIntentionally: () => boolean) {
  sendStatus(ws, "\r\n\x1b[32m✓ Local shell ready\x1b[0m\r\n");
  // Use `script` to create a real PTY for the shell so keyboard echo works correctly.
  // -q = quiet (no typescript header), -e = exit code passthrough, /dev/null = discard recording.
  const shell = spawn("script", ["-q", "-e", "-c", "bash --login", "/dev/null"], {
    env: { ...process.env, TERM: "xterm-256color", COLORTERM: "truecolor", PS1: "\\u@\\h:\\w\\$ " },
    stdio: ["pipe", "pipe", "pipe"],
  });
  shell.stdout.on("data", (c: Buffer) => sendData(ws, c.toString("utf8")));
  shell.stderr.on("data", (c: Buffer) => sendData(ws, c.toString("utf8")));
  shell.on("exit", (code) => {
    // Don't close the WebSocket when the shell was killed intentionally (e.g. for SSH handoff)
    if (wasKilledIntentionally()) return;
    sendStatus(ws, `\r\n\x1b[33mShell exited (${code ?? 0})\x1b[0m\r\n`);
    ws.close();
  });
  shell.on("error", (err) => {
    if (wasKilledIntentionally()) return;
    sendError(ws, `Shell error: ${err.message}`);
    ws.close();
  });
  return shell;
}

/** Run a command via SSH exec and return stdout as string */
async function sshExec(
  sshClient: import("ssh2").Client,
  cmd: string,
  maxBytes = 2_000_000
): Promise<string> {
  return new Promise((resolve, reject) => {
    sshClient.exec(cmd, (err, stream) => {
      if (err) return reject(err);
      const chunks: Buffer[] = [];
      let total = 0;
      stream.on("data", (chunk: Buffer) => {
        total += chunk.length;
        if (total < maxBytes) chunks.push(chunk);
      });
      stream.stderr.on("data", () => {});
      stream.on("close", () => resolve(Buffer.concat(chunks).toString("utf8")));
      stream.on("error", reject);
    });
  });
}

async function listVpsFiles(
  sshClient: import("ssh2").Client,
  ws: WebSocket
) {
  try {
    // Single-pass: print path + type (f=file, d=dir) tab-separated.
    // Scan from / but prune virtual/system filesystems so we see real project files.
    const raw = await sshExec(
      sshClient,
      [
        "find /",
        "\\( -path /proc -o -path /sys -o -path /dev -o -path /run -o -path /snap -o -path /boot -o -path /lost+found \\)",
        "-prune -o",
        "\\( -type f -o -type d \\)",
        "-maxdepth 8",
        "-printf '%p\\t%y\\n'",
        "2>/dev/null",
        "| head -4000",
      ].join(" "),
      2_000_000
    );

    interface VpsFile { path: string; name: string; isDir: boolean }
    const files: VpsFile[] = [];

    for (const line of raw.trim().split("\n")) {
      if (!line.trim()) continue;
      const tab = line.lastIndexOf("\t");
      if (tab === -1) continue;
      const path = line.slice(0, tab).trim();
      const typ = line.slice(tab + 1).trim();
      if (!path || path === "/") continue;
      const name = path.split("/").pop() || path;
      files.push({ path, name, isDir: typ === "d" });
    }

    send(ws, { type: MSG.VPS_FILES, files });
  } catch (err) {
    sendError(ws, `Failed to list VPS files: ${String(err)}`);
  }
}

export function handleTerminalWs(ws: WebSocket, _req: IncomingMessage) {
  let sshClient: import("ssh2").Client | null = null;
  let sshStream: import("ssh2").ClientChannel | null = null;
  let shellProc: ReturnType<typeof spawn> | null = null;
  let cols = 80;
  let rows = 24;
  // Flag: true while we are intentionally killing the local shell to hand off to SSH.
  // Prevents the exit handler from closing the WebSocket mid-handshake.
  let killedForSsh = false;

  // Welcome banner
  sendStatus(ws, "\x1b[?25h\x1b[2J\x1b[H");
  sendStatus(ws, "\x1b[1;35m╔══════════════════════════════════════╗\x1b[0m\r\n");
  sendStatus(ws, "\x1b[1;35m║  \x1b[1;37mCodeHub Terminal\x1b[1;35m                    ║\x1b[0m\r\n");
  sendStatus(ws, "\x1b[1;35m║  \x1b[0;90mLocal bash • SSH to VPS\x1b[1;35m             ║\x1b[0m\r\n");
  sendStatus(ws, "\x1b[1;35m╚══════════════════════════════════════╝\x1b[0m\r\n\r\n");

  killedForSsh = false;
  shellProc = spawnLocalShell(ws, () => killedForSsh);

  ws.on("message", (raw) => {
    try {
      const msg: WsMessage = JSON.parse(raw.toString());

      // ── Terminal I/O ──────────────────────────────────────────────────────
      if (msg.type === MSG.DATA) {
        const input = msg.data ?? "";
        if (sshStream) sshStream.write(input);
        else shellProc?.stdin?.write(input);
      }

      if (msg.type === MSG.RESIZE) {
        cols = msg.cols ?? cols;
        rows = msg.rows ?? rows;
        if (sshStream) (sshStream as import("ssh2").ClientChannel).setWindow(rows, cols, 0, 0);
      }

      // ── SSH connect ───────────────────────────────────────────────────────
      if (msg.type === MSG.SSH_CONNECT) {
        const { host, port: p = 22, username = "root", password, privateKey } = msg;
        if (!host) { sendError(ws, "Host required"); return; }

        killedForSsh = true;
        shellProc?.kill();
        shellProc = null;

        sendStatus(ws, `\r\n\x1b[36mConnecting ${username}@${host}:${p}…\x1b[0m\r\n`);

        import("ssh2").then(({ Client }) => {
          sshClient = new Client();

          sshClient.on("ready", async () => {
            sendStatus(ws, `\x1b[32m✓ SSH connected to ${host}\x1b[0m\r\n\r\n`);

            // Start interactive shell
            sshClient!.shell({ term: "xterm-256color", rows, cols }, (err, stream) => {
              if (err) { sendError(ws, `Shell error: ${err.message}`); return; }
              sshStream = stream;
              stream.on("data", (c: Buffer) => sendData(ws, c.toString("utf8")));
              stream.stderr.on("data", (c: Buffer) => sendData(ws, c.toString("utf8")));
              stream.on("close", () => {
                sendStatus(ws, "\r\n\x1b[33mSSH session closed\x1b[0m\r\n");
                sshStream = null;
                sshClient?.end();
                sshClient = null;
                killedForSsh = false;
  shellProc = spawnLocalShell(ws, () => killedForSsh);
              });
            });

            // List VPS files asynchronously (don't block the shell)
            await listVpsFiles(sshClient!, ws);
          });

          sshClient.on("error", (err) => {
            sendError(ws, `\x1b[31mSSH error: ${err.message}\x1b[0m`);
            sshClient = null; sshStream = null;
            killedForSsh = false;
  shellProc = spawnLocalShell(ws, () => killedForSsh);
          });

          // Auto-respond to keyboard-interactive challenges (e.g. password prompt via PAM)
          sshClient.on("keyboard-interactive", (_name, _instr, _lang, prompts, finish) => {
            finish(prompts.map(() => password ?? ""));
          });

          // Build auth methods list — try all available methods in sequence
          const authMethods: string[] = [];
          if (privateKey) authMethods.push("publickey");
          if (password) {
            authMethods.push("password");
            authMethods.push("keyboard-interactive");
          }
          if (authMethods.length === 0) authMethods.push("keyboard-interactive");

          const cfg: import("ssh2").ConnectConfig = {
            host, port: p, username, readyTimeout: 30000,
            tryKeyboard: true,
            // Accept any host key — avoids "host key verification failed" on first connect
            hostVerifier: () => true,
            // Try all methods in explicit order for maximum VPS compatibility
            authHandler: authMethods,
            // Support broad range of algorithms for compatibility with all VPS distros
            algorithms: {
              kex: [
                "curve25519-sha256", "curve25519-sha256@libssh.org",
                "ecdh-sha2-nistp256", "ecdh-sha2-nistp384", "ecdh-sha2-nistp521",
                "diffie-hellman-group-exchange-sha256", "diffie-hellman-group14-sha256",
                "diffie-hellman-group14-sha1", "diffie-hellman-group-exchange-sha1",
                "diffie-hellman-group1-sha1",
              ],
              cipher: [
                "aes128-gcm@openssh.com", "aes256-gcm@openssh.com",
                "aes256-ctr", "aes192-ctr", "aes128-ctr",
                "aes256-cbc", "aes192-cbc", "aes128-cbc",
                "3des-cbc",
              ],
              serverHostKey: [
                "ssh-ed25519", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384",
                "ecdsa-sha2-nistp521", "rsa-sha2-512", "rsa-sha2-256", "ssh-rsa",
                "ssh-dss",
              ],
              hmac: [
                "hmac-sha2-256", "hmac-sha2-512", "hmac-sha1",
                "hmac-sha2-256-etm@openssh.com", "hmac-sha2-512-etm@openssh.com",
                "hmac-sha1-etm@openssh.com",
              ],
            },
          };
          // Set credentials — both can coexist; ssh2 tries them in authHandler order
          if (password) cfg.password = password;
          if (privateKey) cfg.privateKey = privateKey;

          sshClient.connect(cfg);
        });
      }

      // ── SSH disconnect ────────────────────────────────────────────────────
      if (msg.type === MSG.SSH_DISCONNECT) {
        sshStream = null;
        sshClient?.end();
        sshClient = null;
        killedForSsh = false;
  shellProc = spawnLocalShell(ws, () => killedForSsh);
      }

      // ── VPS: (re)list files ───────────────────────────────────────────────
      if (msg.type === "vps_list_files" && sshClient) {
        listVpsFiles(sshClient, ws).catch(() => {});
      }

      // ── VPS: read a file ──────────────────────────────────────────────────
      if (msg.type === MSG.VPS_READ_FILE && sshClient) {
        const filePath = msg.path;
        if (!filePath) return;
        sshExec(sshClient, `cat ${JSON.stringify(filePath)}`, 2_000_000)
          .then((content) => {
            send(ws, { type: MSG.VPS_FILE_CONTENT, path: filePath, content });
          })
          .catch((err) => {
            sendError(ws, `Read error: ${String(err)}`);
          });
      }

      // ── VPS: server stats ─────────────────────────────────────────────────
      if (msg.type === MSG.VPS_STATS && sshClient) {
        sshExec(
          sshClient,
          "cat /proc/loadavg && grep -E 'MemTotal|MemAvailable' /proc/meminfo",
          16_000
        ).then((out) => {
          const lines = out.trim().split("\n");
          const loadLine = lines[0] ?? "";
          const cpu = Math.min(100, Math.round(parseFloat(loadLine.split(" ")[0] ?? "0") * 100));
          let memTotal = 0, memAvailable = 0;
          for (const l of lines) {
            const m = l.match(/^(\w+):\s+(\d+)/);
            if (!m) continue;
            if (m[1] === "MemTotal") memTotal = parseInt(m[2]);
            if (m[1] === "MemAvailable") memAvailable = parseInt(m[2]);
          }
          const ramTotal = Math.round(memTotal / 1024);
          const ramUsed = Math.round((memTotal - memAvailable) / 1024);
          send(ws, { type: MSG.VPS_STATS, cpu, ramUsed, ramTotal });
        }).catch(() => {});
      }

      // ── VPS: advanced monitor stats ───────────────────────────────────────
      if (msg.type === MSG.VPS_ADVANCED_STATS && sshClient) {
        const client = sshClient;
        Promise.all([
          // CPU + RAM
          sshExec(client, "cat /proc/loadavg && grep -E 'MemTotal|MemAvailable' /proc/meminfo", 8_000),
          // Disk usage for /
          sshExec(client, "df -BM / 2>/dev/null | awk 'NR==2{print $3,$2,$5}'", 2_000),
          // PM2 process list
          sshExec(client, "pm2 jlist 2>/dev/null || echo '[]'", 256_000),
          // Docker containers
          sshExec(client, "docker ps -a --format '{\"id\":\"{{.ID}}\",\"name\":\"{{.Names}}\",\"image\":\"{{.Image}}\",\"status\":\"{{.Status}}\",\"ports\":\"{{.Ports}}\"}' 2>/dev/null || echo ''", 64_000),
          // Recent error logs (journalctl or dmesg fallback)
          sshExec(client, "journalctl -p err -n 15 --no-pager --output=short 2>/dev/null || dmesg --level=err -T 2>/dev/null | tail -15 || echo ''", 16_000),
        ]).then(([sysOut, diskOut, pm2Out, dockerOut, crashOut]) => {
          // ─ CPU & RAM ─
          const sysLines = sysOut.trim().split("\n");
          const cpu = Math.min(100, Math.round(parseFloat(sysLines[0]?.split(" ")[0] ?? "0") * 100));
          let memTotal = 0, memAvail = 0;
          for (const l of sysLines) {
            const m = l.match(/^(\w+):\s+(\d+)/);
            if (m?.[1] === "MemTotal") memTotal = parseInt(m[2]);
            if (m?.[1] === "MemAvailable") memAvail = parseInt(m[2]);
          }
          const ramTotal = Math.round(memTotal / 1024);
          const ramUsed = Math.round((memTotal - memAvail) / 1024);

          // ─ Disk ─
          const diskParts = diskOut.trim().split(/\s+/);
          const diskUsed = (diskParts[0] ?? "?").replace("M", "");
          const diskTotal = (diskParts[1] ?? "?").replace("M", "");
          const diskPercent = parseInt((diskParts[2] ?? "0%").replace("%", "")) || 0;

          // ─ PM2 ─
          interface Pm2Raw { pm_id: number; name: string; pm2_env?: { status?: string; restart_time?: number; pm_uptime?: number }; monit?: { cpu?: number; memory?: number } }
          let pm2: object[] = [];
          try {
            const raw: Pm2Raw[] = JSON.parse(pm2Out.trim() || "[]");
            pm2 = raw.map((p) => ({
              id: p.pm_id,
              name: p.name,
              status: p.pm2_env?.status ?? "unknown",
              cpu: p.monit?.cpu ?? 0,
              mem: Math.round((p.monit?.memory ?? 0) / 1024 / 1024),
              restarts: p.pm2_env?.restart_time ?? 0,
              uptime: p.pm2_env?.pm_uptime ? formatUptime(Date.now() - p.pm2_env.pm_uptime) : "-",
            }));
          } catch { pm2 = []; }

          // ─ Docker ─
          const docker: object[] = [];
          for (const line of dockerOut.trim().split("\n")) {
            if (!line.trim()) continue;
            try { docker.push(JSON.parse(line)); } catch { /* skip bad lines */ }
          }

          // ─ Crashes ─
          const crashes: object[] = [];
          for (const line of crashOut.trim().split("\n")) {
            if (!line.trim() || line.startsWith("--")) continue;
            // journalctl format: "Apr 08 10:23:45 hostname unit[pid]: message"
            const m = line.match(/^(\w{3}\s+\d+\s+\S+)\s+\S+\s+(\S+?)(?:\[\d+\])?:\s+(.+)$/);
            if (m) crashes.push({ time: m[1], unit: m[2], message: m[3].slice(0, 120) });
            else if (line.length > 10) crashes.push({ time: "", unit: "kernel", message: line.slice(0, 120) });
          }

          send(ws, {
            type: MSG.VPS_ADVANCED_STATS,
            cpu, ramUsed, ramTotal,
            diskUsed, diskTotal, diskPercent,
            pm2, docker,
            crashes: crashes.slice(0, 15),
          });
        }).catch(() => {
          send(ws, { type: MSG.VPS_ADVANCED_STATS, error: "Failed to fetch stats" });
        });
      }

      // ── VPS: execute a fix/action command ─────────────────────────────────
      if (msg.type === MSG.VPS_EXEC_ACTION && sshClient) {
        const { action, target } = msg as WsMessage & { action?: string; target?: string };
        if (!action) return;
        const ACTIONS: Record<string, (t: string) => string> = {
          pm2_restart:       (t) => `pm2 restart ${t} 2>&1`,
          pm2_stop:          (t) => `pm2 stop ${t} 2>&1`,
          pm2_start:         (t) => `pm2 start ${t} 2>&1`,
          pm2_delete:        (t) => `pm2 delete ${t} 2>&1`,
          pm2_logs:          (t) => `pm2 logs ${t} --lines 30 --nostream 2>&1`,
          pm2_flush:         (t) => `pm2 flush ${t} 2>&1`,
          docker_start:      (t) => `docker start ${t} 2>&1`,
          docker_stop:       (t) => `docker stop ${t} 2>&1`,
          docker_restart:    (t) => `docker restart ${t} 2>&1`,
          docker_remove:     (t) => `docker rm -f ${t} 2>&1`,
          docker_logs:       (t) => `docker logs --tail 40 ${t} 2>&1`,
          systemctl_restart: (t) => `systemctl restart ${t} 2>&1`,
          systemctl_stop:    (t) => `systemctl stop ${t} 2>&1`,
          systemctl_status:  (t) => `systemctl status ${t} --no-pager 2>&1`,
          systemctl_start:   (t) => `systemctl start ${t} 2>&1`,
          journalctl_view:   (t) => `journalctl -u ${t} -n 40 --no-pager 2>&1`,
          df_h:              ()  => "df -h 2>&1",
          free_m:            ()  => "free -m 2>&1",
          uptime:            ()  => "uptime 2>&1",
          exec:              (t) => `${t} 2>&1`,
        };
        const cmdFn = ACTIONS[action];
        if (!cmdFn) { send(ws, { type: MSG.VPS_ACTION_RESULT, action, target, success: false, output: `Unknown action: ${action}` }); return; }
        const cmd = cmdFn(target ?? "");
        sshExec(sshClient, cmd, 128_000)
          .then((output) => send(ws, { type: MSG.VPS_ACTION_RESULT, action, target, success: true, output }))
          .catch((err) => send(ws, { type: MSG.VPS_ACTION_RESULT, action, target, success: false, output: String(err) }));
      }

      // ── VPS: write a file ─────────────────────────────────────────────────
      if (msg.type === MSG.VPS_WRITE_FILE && sshClient) {
        const { path: filePath, content } = msg;
        if (!filePath || content === undefined) return;
        // Escape for heredoc — replace any occurrence of END in content
        const boundary = `CODEHUB_EOF_${Date.now()}`;
        const cmd = `cat > ${JSON.stringify(filePath)} << '${boundary}'\n${content}\n${boundary}`;
        sshExec(sshClient, cmd)
          .then(() => {
            send(ws, { type: MSG.VPS_WRITE_DONE, path: filePath });
          })
          .catch((err) => {
            sendError(ws, `Write error: ${String(err)}`);
          });
      }
    } catch {
      // ignore parse errors
    }
  });

  ws.on("close", () => { shellProc?.kill(); sshStream?.end(); sshClient?.end(); });
  ws.on("error", () => { shellProc?.kill(); sshClient?.end(); });
}
