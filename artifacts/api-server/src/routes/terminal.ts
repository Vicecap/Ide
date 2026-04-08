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

          const cfg: import("ssh2").ConnectConfig = {
            host, port: p, username, readyTimeout: 25000,
            tryKeyboard: true,
            // Accept any host key — avoids "host key verification failed" on first connect
            hostVerifier: () => true,
            // Support broad range of algorithms for compatibility with all VPS distros
            algorithms: {
              kex: [
                "curve25519-sha256", "curve25519-sha256@libssh.org",
                "ecdh-sha2-nistp256", "ecdh-sha2-nistp384", "ecdh-sha2-nistp521",
                "diffie-hellman-group-exchange-sha256", "diffie-hellman-group14-sha256",
                "diffie-hellman-group14-sha1",
              ],
              cipher: [
                "aes128-gcm@openssh.com", "aes256-gcm@openssh.com",
                "aes256-ctr", "aes192-ctr", "aes128-ctr",
              ],
              serverHostKey: [
                "ssh-ed25519", "ecdsa-sha2-nistp256", "ecdsa-sha2-nistp384",
                "ecdsa-sha2-nistp521", "rsa-sha2-512", "rsa-sha2-256", "ssh-rsa",
              ],
              hmac: ["hmac-sha2-256", "hmac-sha2-512", "hmac-sha1"],
            },
          };
          if (privateKey) cfg.privateKey = privateKey;
          else if (password) cfg.password = password;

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
