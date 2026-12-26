import type { Express, RequestHandler } from "express"
import jwt from "jsonwebtoken"
import bcrypt from "bcryptjs"
import { z } from "zod"
import { db, Failure, limit } from "./db"

const secret = process.env.JWT_SECRET
if (!secret || secret.length < 32)
  throw Error("Set a random JWT_SECRET of at least 32 characters in backend/.env or run npm run setup.")
const key = secret
const login = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z
    .string()
    .min(8)
    .refine((v) => Buffer.byteLength(v) <= 72, "Use at most 72 bytes."),
})
const signup = login.extend({ name: z.string().trim().min(1).max(48) })
const safe = { id: true, email: true, name: true, role: true } as const
export const requireUser: RequestHandler = async (req, res, next) => {
  const token = req.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1]
  if (!token) throw new Failure(401, "Sign in to continue.")
  let id
  try {
    id = jwt.verify(token, key, { algorithms: ["HS256"], issuer: "krikbuzz" }).sub
  } catch {
    throw new Failure(401, "Session expired. Please sign in.")
  }
  if (typeof id !== "string") throw new Failure(401, "Invalid token")
  const user = await db.user.findUnique({ where: { id }, select: safe })
  if (!user) throw new Failure(401, "Account unavailable")
  res.locals.user = user
  next()
}
export const admin: RequestHandler = (_, res, next) => {
  if (res.locals.user.role !== "ADMIN") throw new Failure(403, "Admin access required")
  next()
}
function session(user: { id: string; email: string; name: string; role: string }) {
  const { id, email, name, role } = user
  return {
    token: jwt.sign({}, key, { subject: id, issuer: "krikbuzz", expiresIn: "12h", algorithm: "HS256" }),
    user: { id, email, name, role },
  }
}
export async function seedAdmin() {
  const { ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env
  if (!email && !password) return
  const info = login.parse({ email, password })
  if (password!.length < 12) throw Error("Admin password must have at least 12 characters")
  const user = await db.user.upsert({
    where: { email: info.email },
    update: {},
    create: {
      name: "Match Admin",
      email: info.email,
      passwordHash: await bcrypt.hash(info.password, 12),
      role: "ADMIN",
    },
  })
  if (user.role !== "ADMIN")
    throw Error("The admin email already belongs to a fan. Choose a new address.")
}
export function auth(app: Express) {
  app.use("/api/auth", async (req, _, next) => {
    await limit("auth:" + req.ip, 40, 60000)
    next()
  })
  app.post("/api/auth/signup", async (req, res) => {
    const { name, email, password } = signup.parse(req.body)
    const user = await db.user.create({
      data: { name, email, passwordHash: await bcrypt.hash(password, 12), role: "FAN" },
      select: safe,
    })
    res.status(201).json(session(user))
  })
  app.post("/api/auth/login", async (req, res) => {
    const { email, password } = login.parse(req.body)
    const user = await db.user.findUnique({ where: { email } })
    if (!user || !(await bcrypt.compare(password, user.passwordHash)))
      throw new Failure(401, "Incorrect email or password")
    res.json(session(user))
  })
  app.get("/api/me", requireUser, (_, res) => res.json(res.locals.user))
}
