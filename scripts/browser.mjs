import { chromium } from "playwright"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
const host = process.env.BASE_URL || "http://localhost:5000"
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const context = await browser.newContext({ viewport: { width: 1360, height: 1000 } })
const page = await context.newPage()
const errors = []
page.on("pageerror", (e) => errors.push(e.message))
const button = (name) => page.getByRole("button", { name, exact: true })
const shot = async (name) => {
  if (process.env.CAPTURE_DIR)
    await page.screenshot({ path: process.env.CAPTURE_DIR + "/" + name + ".png" })
}
try {
  await page.goto(host)
  await page.locator(".live:not(.stale)").waitFor({ timeout: 12000 })
  await page.locator(".delivery").first().waitFor({ timeout: 6000 })
  await shot("desktop")
  await page.setViewportSize({ width: 390, height: 844 })
  await shot("mobile")
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await button("Scorecard").click()
  await page.getByRole("table").first().waitFor()
  await button("Ask AI").click()
  await button("Who is the top scorer?").click()
  await page.locator(".answer").first().waitFor()
  await button("Sign in").click()
  await button("New here? Create an account").click()
  await page.getByLabel("Display name").fill("Score tester")
  await page.getByLabel("Email").fill(randomUUID() + "@example.org")
  await page.locator("input[name=password]").fill(randomUUID())
  await button("Create account").click()
  await button("Sign out").waitFor()
  await button("Predict").click()
  await button("6–10").click()
  await button("Lock prediction").click()
  await page.locator(".saved").waitFor({ timeout: 5000 })
  await button("Fan chat").click()
  await page.getByLabel("Message", { exact: true }).fill("Great over!")
  await button("Send message").click()
  await page
    .locator(".conversation p")
    .filter({ hasText: "Great over!" })
    .first()
    .waitFor({ timeout: 6000 })
  await button("Live").click()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  const last = Number(await page.locator(".delivery").first().getAttribute("data-seq"))
  await context.setOffline(true)
  await page.reload()
  await page.locator(".stale").waitFor({ timeout: 5000 })
  await button("Scorecard").click()
  await page.getByRole("table").first().waitFor()
  await context.setOffline(false)
  await button("Live").click()
  await page.waitForFunction(
    (n) => Number(document.querySelector(".delivery")?.getAttribute("data-seq")) > n,
    last,
    { timeout: 12000 },
  )
  assert.deepEqual(errors, [])
  console.log(
    "PASS • desktop, phone, scorecard, ask, signup, prediction, chat, offline reload, reconnect",
  )
} finally {
  console.log("Page errors", errors)
  await browser.close()
}
