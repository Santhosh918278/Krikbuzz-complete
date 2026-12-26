import "dotenv/config"
import { createApp } from "./app"
import { db } from "./db"
async function main() {
  const app = await createApp()
  const port = Number(process.env.PORT || 5000)
  app.server.listen(port, "0.0.0.0", () =>
    console.log(`Krikbuzz Live • http://localhost:${port} • /api/health`),
  )
  let closing = false
  async function close() {
    if (closing) return
    closing = true
    await app.close()
    await db.$disconnect()
    process.exit(0)
  }
  process.on("SIGTERM", close)
  process.on("SIGINT", close)
}
main().catch((e) => {
  console.error("Startup failed:", e.code || e.message)
  process.exit(1)
})
