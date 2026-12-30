const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const rootDir = path.resolve(__dirname, "..");

function parseDatabaseTarget() {
  let rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    const envPath = path.join(rootDir, "backend", ".env");
    if (fs.existsSync(envPath)) {
      const content = fs.readFileSync(envPath, "utf8");
      const match = content.match(/^DATABASE_URL=["']?([^"'\r\n]+)["']?/m);
      if (match) {
        rawUrl = match[1];
      }
    }
  }

  if (!rawUrl) return null;

  try {
    const parsed = new URL(rawUrl);
    return {
      host: parsed.hostname || "127.0.0.1",
      port: Number(parsed.port) || 5432
    };
  } catch {
    return null;
  }
}

function getDockerComposePort() {
  const envPort = Number(process.env.POSTGRES_PORT);
  if (Number.isInteger(envPort) && envPort > 0) return envPort;

  const envPath = path.join(rootDir, ".env");
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, "utf8");
    const match = content.match(/^POSTGRES_PORT=["']?(\d+)["']?/m);
    if (match) return Number(match[1]);
  }

  return 5433;
}

function isLocalHost(host) {
  return host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
}

function checkTcpPort(host, port, timeoutMs = 1500) {
  const connectHost = host === "[::1]" ? "::1" : host;
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: connectHost, port });
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once("connect", () => finish(true));
    socket.once("timeout", () => finish(false));
    socket.once("error", () => finish(false));
  });
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isDockerDaemonReady(dockerCmd) {
  const res = spawnSync(dockerCmd, ["info", "--format", "{{.ServerVersion}}"], {
    cwd: rootDir,
    stdio: "ignore",
    timeout: 5000
  });
  return res.status === 0;
}

function findDockerDesktopExe() {
  const candidates = [
    path.join(process.env.LOCALAPPDATA || "", "Programs", "DockerDesktop", "Docker Desktop.exe"),
    path.join(process.env.ProgramFiles || "C:\\Program Files", "Docker", "Docker", "Docker Desktop.exe")
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || null;
}

function findDockerCli() {
  const onPath = spawnSync(process.platform === "win32" ? "where.exe" : "which", ["docker"], {
    stdio: "ignore"
  });
  if (onPath.status === 0) return "docker";

  if (process.platform === "win32") {
    const candidates = [
      path.join(
        process.env.LOCALAPPDATA || "",
        "Programs",
        "DockerDesktop",
        "resources",
        "bin",
        "docker.exe"
      ),
      path.join(
        process.env.ProgramFiles || "C:\\Program Files",
        "Docker",
        "Docker",
        "resources",
        "bin",
        "docker.exe"
      )
    ];
    return candidates.find((p) => p && fs.existsSync(p)) || null;
  }

  return null;
}

async function ensureDatabaseReady() {
  const target = parseDatabaseTarget();
  if (!target) {
    process.stdout.write("[db] DATABASE_URL not found in backend/.env; skipping DB startup check.\n");
    return true;
  }

  if (await checkTcpPort(target.host, target.port)) {
    process.stdout.write(`[db] PostgreSQL is reachable at ${target.host}:${target.port}.\n`);
    return true;
  }

  const composeFile = path.join(rootDir, "docker-compose.yml");
  const composePort = getDockerComposePort();

  if (!isLocalHost(target.host) || !fs.existsSync(composeFile) || target.port !== composePort) {
    process.stderr.write(
      `[db] ERROR: PostgreSQL is not reachable at ${target.host}:${target.port}.\n` +
        `[db] Start your PostgreSQL server on ${target.host}:${target.port} (or update backend/.env DATABASE_URL to port ${composePort} to use docker-compose.yml).\n`
    );
    return false;
  }

  const dockerCmd = findDockerCli();
  if (!dockerCmd) {
    process.stderr.write(
      `[db] ERROR: PostgreSQL is not reachable at ${target.host}:${target.port}, and Docker CLI was not found.\n` +
        "[db] Install/start Docker Desktop or start PostgreSQL manually before running 'npm run dev'.\n"
    );
    return false;
  }

  if (!isDockerDaemonReady(dockerCmd)) {
    if (process.platform === "win32") {
      const dockerDesktopExe = findDockerDesktopExe();
      if (!dockerDesktopExe) {
        process.stderr.write(
          "[db] ERROR: Docker daemon is not running and Docker Desktop executable was not found.\n"
        );
        return false;
      }
      process.stdout.write("[db] Docker daemon is stopped. Starting Docker Desktop...\n");
      const proc = spawn(dockerDesktopExe, [], {
        detached: true,
        stdio: "ignore"
      });
      proc.unref();
    } else {
      process.stdout.write("[db] Docker daemon is not running. Waiting up to 90s for Docker...\n");
    }

    let dockerReady = false;
    for (let attempt = 0; attempt < 45; attempt++) {
      await delay(2000);
      if (isDockerDaemonReady(dockerCmd)) {
        dockerReady = true;
        process.stdout.write(`[db] Docker daemon ready after ${(attempt + 1) * 2}s.\n`);
        break;
      }
    }

    if (!dockerReady) {
      process.stderr.write(
        "[db] ERROR: Timed out waiting for Docker daemon. Open Docker Desktop manually and re-run 'npm run dev'.\n"
      );
      return false;
    }
  }

  process.stdout.write("[db] Starting PostgreSQL container via docker compose...\n");
  const composeRes = spawnSync(dockerCmd, ["compose", "up", "-d", "--wait"], {
    cwd: rootDir,
    stdio: "inherit"
  });
  if (composeRes.status !== 0) {
    process.stderr.write(
      `[db] ERROR: 'docker compose up -d --wait' failed with exit code ${composeRes.status}.\n`
    );
    return false;
  }

  for (let attempt = 0; attempt < 15; attempt++) {
    if (await checkTcpPort(target.host, target.port)) {
      process.stdout.write(`[db] PostgreSQL is ready at ${target.host}:${target.port}.\n`);
      return true;
    }
    await delay(1000);
  }

  process.stderr.write(
    `[db] ERROR: PostgreSQL container started, but ${target.host}:${target.port} is still unreachable.\n`
  );
  return false;
}

function prefixStream(stream, label, target) {
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.length > 0) {
        target.write(`[${label}] ${line}\n`);
      }
    }
  });
  stream.on("end", () => {
    if (buffer.length > 0) {
      target.write(`[${label}] ${buffer}\n`);
    }
  });
}

function startService(label, prefixDir) {
  const args = ["--prefix", prefixDir, "run", "dev"];
  const child =
    process.platform === "win32"
      ? spawn("cmd.exe", ["/d", "/s", "/c", "npm", ...args], {
          cwd: rootDir,
          stdio: ["ignore", "pipe", "pipe"]
        })
      : spawn("npm", args, {
          cwd: rootDir,
          stdio: ["ignore", "pipe", "pipe"]
        });

  prefixStream(child.stdout, label, process.stdout);
  prefixStream(child.stderr, label, process.stderr);
  return child;
}

async function main() {
  const dbReady = await ensureDatabaseReady();
  if (!dbReady) {
    process.exit(1);
  }

  const backend = startService("backend", "backend");
  const frontend = startService("frontend", "frontend");
  const children = [backend, frontend];
  let shuttingDown = false;

  function stopAll(exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;

    for (const child of children) {
      if (!child.pid || child.killed) continue;
      if (process.platform === "win32") {
        spawn("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
      } else {
        child.kill("SIGTERM");
      }
    }

    setTimeout(() => process.exit(exitCode), 250);
  }

  for (const child of children) {
    child.on("exit", (code) => {
      if (!shuttingDown) {
        stopAll(code ?? 0);
      }
    });
  }

  process.on("SIGINT", () => stopAll(0));
  process.on("SIGTERM", () => stopAll(0));
}

main().catch((err) => {
  process.stderr.write(`[dev] Fatal startup error: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
