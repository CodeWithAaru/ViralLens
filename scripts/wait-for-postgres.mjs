/**
 * Wait until Postgres accepts connections (docker compose health).
 * Usage: node scripts/wait-for-postgres.mjs [host] [port] [retries]
 */
import net from "net";

const host = process.argv[2] || "127.0.0.1";
const port = Number(process.argv[3] || 5432);
const retries = Number(process.argv[4] || 60);

function tryConnect() {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port }, () => {
      socket.end();
      resolve(true);
    });
    socket.on("error", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

for (let i = 1; i <= retries; i += 1) {
  if (await tryConnect()) {
    console.log(`Postgres is reachable at ${host}:${port}`);
    process.exit(0);
  }
  console.log(`Waiting for Postgres (${i}/${retries})…`);
  await new Promise((r) => setTimeout(r, 1000));
}

console.error("Postgres did not become ready in time");
process.exit(1);
