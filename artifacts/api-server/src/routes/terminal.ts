import { spawn } from "child_process";
import type { WebSocket } from "ws";
import type { IncomingMessage } from "http";

const MSG_TYPE = {
  DATA: "data",
  RESIZE: "resize",
  SSH_CONNECT: "ssh_connect",
  SSH_DISCONNECT: "ssh_disconnect",
  STATUS: "status",
  ERROR: "error",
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
}

function sendStatus(ws: WebSocket, message: string) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify({ type: MSG_TYPE.STATUS, data: message }));
  }
}

function sendData(ws: WebSocket, data: string) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify({ type: MSG_TYPE.DATA, data }));
  }
}

function sendError(ws: WebSocket, message: string) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify({ type: MSG_TYPE.ERROR, data: message }));
  }
}

function spawnLocalShell(ws: WebSocket) {
  sendStatus(ws, "\r\n\x1b[32m✓ Connected to shell\x1b[0m\r\n");

  const shell = spawn("bash", ["--login"], {
    env: { ...process.env, TERM: "xterm-256color", COLORTERM: "truecolor" },
    stdio: ["pipe", "pipe", "pipe"],
  });

  shell.stdout.on("data", (chunk: Buffer) => {
    sendData(ws, chunk.toString("utf8"));
  });
  shell.stderr.on("data", (chunk: Buffer) => {
    sendData(ws, chunk.toString("utf8"));
  });

  shell.on("exit", (code) => {
    sendStatus(ws, `\r\n\x1b[33mShell exited (code ${code ?? 0})\x1b[0m\r\n`);
    ws.close();
  });
  shell.on("error", (err) => {
    sendError(ws, `Shell error: ${err.message}`);
    ws.close();
  });

  return shell;
}

export function handleTerminalWs(
  ws: WebSocket,
  req: IncomingMessage
) {
  let sshClient: import("ssh2").Client | null = null;
  let sshStream: import("ssh2").ClientChannel | null = null;
  let shellProc: ReturnType<typeof spawn> | null = null;
  let cols = 80;
  let rows = 24;

  sendStatus(ws, "\x1b[?25h\x1b[2J\x1b[H");
  sendStatus(ws, "\x1b[1;35m╔════════════════════════════════════╗\x1b[0m\r\n");
  sendStatus(ws, "\x1b[1;35m║  \x1b[1;37mCodeHub Terminal\x1b[1;35m                  ║\x1b[0m\r\n");
  sendStatus(ws, "\x1b[1;35m║  \x1b[0;90mLocal shell • SSH to VPS via AI\x1b[1;35m   ║\x1b[0m\r\n");
  sendStatus(ws, "\x1b[1;35m╚════════════════════════════════════╝\x1b[0m\r\n\r\n");

  shellProc = spawnLocalShell(ws);

  ws.on("message", (raw) => {
    try {
      const msg: WsMessage = JSON.parse(raw.toString());

      if (msg.type === MSG_TYPE.DATA) {
        const input = msg.data ?? "";
        if (sshStream) {
          sshStream.write(input);
        } else if (shellProc?.stdin) {
          shellProc.stdin.write(input);
        }
      }

      if (msg.type === MSG_TYPE.RESIZE) {
        cols = msg.cols ?? cols;
        rows = msg.rows ?? rows;
        if (sshStream) {
          (sshStream as import("ssh2").ClientChannel).setWindow(rows, cols, 0, 0);
        }
      }

      if (msg.type === MSG_TYPE.SSH_CONNECT) {
        const { host, port: sshPort = 22, username = "root", password, privateKey } = msg;
        if (!host) {
          sendError(ws, "Host is required for SSH connection");
          return;
        }

        // Kill local shell while SSH is active
        if (shellProc) {
          shellProc.kill();
          shellProc = null;
        }

        sendStatus(ws, `\r\n\x1b[36mConnecting to ${username}@${host}:${sshPort}...\x1b[0m\r\n`);

        import("ssh2").then(({ Client }) => {
          sshClient = new Client();

          sshClient.on("ready", () => {
            sendStatus(ws, `\x1b[32m✓ SSH connected to ${host}\x1b[0m\r\n\r\n`);
            sshClient!.shell({ term: "xterm-256color", rows, cols }, (err, stream) => {
              if (err) {
                sendError(ws, `Shell error: ${err.message}`);
                return;
              }
              sshStream = stream;
              stream.on("data", (chunk: Buffer) => sendData(ws, chunk.toString("utf8")));
              stream.stderr.on("data", (chunk: Buffer) => sendData(ws, chunk.toString("utf8")));
              stream.on("close", () => {
                sendStatus(ws, "\r\n\x1b[33mSSH session closed\x1b[0m\r\n");
                sshStream = null;
                sshClient?.end();
                sshClient = null;
                // Restart local shell
                shellProc = spawnLocalShell(ws);
              });
            });
          });

          sshClient.on("error", (err) => {
            sendError(ws, `\x1b[31mSSH error: ${err.message}\x1b[0m`);
            sshClient = null;
            sshStream = null;
            shellProc = spawnLocalShell(ws);
          });

          const connectConfig: import("ssh2").ConnectConfig = {
            host,
            port: sshPort,
            username,
            readyTimeout: 15000,
          };

          if (privateKey) {
            connectConfig.privateKey = privateKey;
          } else if (password) {
            connectConfig.password = password;
          }

          sshClient.connect(connectConfig);
        });
      }

      if (msg.type === MSG_TYPE.SSH_DISCONNECT) {
        sshStream = null;
        sshClient?.end();
        sshClient = null;
        shellProc = spawnLocalShell(ws);
      }
    } catch {
      // ignore parse errors
    }
  });

  ws.on("close", () => {
    shellProc?.kill();
    sshStream?.end();
    sshClient?.end();
  });

  ws.on("error", () => {
    shellProc?.kill();
    sshClient?.end();
  });
}
