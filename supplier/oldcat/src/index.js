import "dotenv/config";
import { runWorker, requestStop } from "./worker.js";

let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    if (stopping) return;
    stopping = true;
    requestStop();
  });
}

runWorker().catch((error) => {
  console.error(`[${new Date().toISOString()}] ERROR ${error instanceof Error ? error.message : "Worker gagal dijalankan."}`);
  process.exitCode = 1;
});
