import { readFileSync, writeFileSync } from "node:fs"
import webpush from "web-push"
import dotenv from "dotenv"
const config = "backend/.env"
const text = readFileSync(config, "utf8")
const current = dotenv.parse(text)
const subject = process.argv[2]
if (current.VAPID_PRIVATE_KEY || current.VAPID_PUBLIC_KEY)
  throw Error("Existing keys preserved. Set VAPID_SUBJECT manually if necessary.")
if (!/^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/.test(subject || ""))
  throw Error("Pass your own mailto contact as documented in README.md.")
const { publicKey, privateKey } = webpush.generateVAPIDKeys()
const next = text.replace(/^VAPID_(PRIVATE_KEY|PUBLIC_KEY|SUBJECT)=.*$/gm, "")
writeFileSync(
  config,
  next +
    "\nVAPID_SUBJECT=" +
    subject +
    "\nVAPID_PUBLIC_KEY=" +
    publicKey +
    "\nVAPID_PRIVATE_KEY=" +
    privateKey +
    "\n",
)
console.log("Push keys saved to backend/.env. Restart the API before subscribing.")
