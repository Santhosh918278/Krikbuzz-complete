import { readFileSync, existsSync, writeFileSync } from "node:fs"
import { randomBytes } from "node:crypto"
import { spawnSync } from "node:child_process"
const file = "backend/.env"
if (!existsSync(file)) {
  const pass = randomBytes(24).toString("hex")
  const template = readFileSync(file + ".example", "utf8")
  const text = template
    .replace("CHANGE_ME", pass)
    .replace("POSTGRES_PASSWORD=", "POSTGRES_PASSWORD=" + pass)
    .replace("ADMIN_EMAIL=", "ADMIN_EMAIL=scorer-" + randomBytes(5).toString("hex") + "@example.org")
    .replace("ADMIN_PASSWORD=", "ADMIN_PASSWORD=" + randomBytes(18).toString("base64url"))
    .replace("JWT_SECRET=", "JWT_SECRET=" + randomBytes(48).toString("hex"))
  writeFileSync(file, text, { flag: "wx", mode: 0o600 })
  console.log("Created backend/.env with fresh local credentials.")
} else console.log("Keeping existing backend/.env.")
if (process.argv.includes("--docker")) {
  const extra = process.argv.includes("--pair") ? ["--profile", "pair"] : []
  const result = spawnSync(
    "docker",
    ["compose", "--env-file", file, ...extra, "up", "--build", "-d", "--wait"],
    { stdio: "inherit" },
  )
  if (result.status !== 0) {
    console.error("Check Docker Desktop, the Compose logs and the ports listed in README.md.")
    process.exit(1)
  }
  console.log(
    "Automatic demo: http://localhost:5000" + (extra.length ? " or http://localhost:5001" : ""),
  )
  console.log("Manual match: http://localhost:5000/scorer")
  console.log("Scorer login: see ADMIN_EMAIL and ADMIN_PASSWORD in your private backend/.env.")
  if (!/^(GEMINI_API_KEY|GROQ_API_KEY|OPENROUTER_API_KEY)=\S+/m.test(readFileSync(file, "utf8")))
    console.log("Local AI fallback active. Configure a provider in backend/.env before evaluation.")
}
