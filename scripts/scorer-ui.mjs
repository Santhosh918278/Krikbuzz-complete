import { chromium } from "playwright"
import { config } from "dotenv"
import assert from "node:assert/strict"
config({ path: "backend/.env" })
const host = process.env.BASE_URL || "http://localhost:5000"
assert(["127.0.0.1", "localhost"].includes(new URL(host).hostname), "Use a disposable local demo.")
assert(
  process.env.TEST_SCORER === "yes",
  "This test creates a new manual match. Set TEST_SCORER=yes on a disposable instance.",
)
assert(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD, "Configure the local scorer first.")
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH })
const admin = await browser.newPage({ viewport: { width: 390, height: 844 } })
const fan = await browser.newPage({ viewport: { width: 1100, height: 900 } })
const errors = []
for (const page of [admin, fan]) {
  page.setDefaultTimeout(12000)
  page.on("pageerror", (e) => errors.push(e.message))
}
const button = (name) => admin.getByRole("button", { name, exact: true })
const expectScore = async (page, value) => {
  await page.locator(".score strong").filter({ hasText: value }).waitFor()
}
try {
  await admin.goto(host + "/scorer")
  await button("Sign in").click()
  await admin.getByLabel("Email").fill(process.env.ADMIN_EMAIL)
  await admin.locator("input[name=password]").fill(process.env.ADMIN_PASSWORD)
  await admin.getByRole("dialog").getByRole("button", { name: "Sign in", exact: true }).click()
  await admin.locator(".scoring").waitFor()
  if (await button("New match").count()) await button("New match").click()
  admin.on("dialog", (d) => d.accept())
  await admin.getByLabel("Team 1", { exact: true }).fill("Hyderabad")
  await admin.getByLabel("Team 2", { exact: true }).fill("Jabalpur")
  await admin.getByLabel("Venue").fill("Campus Oval")
  await admin.getByLabel("Overs per innings").fill("1")
  await button("Start match").click()
  await expectScore(admin, "0/0")
  await fan.goto(host + "/scorer")
  await expectScore(fan, "0/0")
  assert.equal(await fan.locator(".scoring").count(), 0)
  await button("Swap ends").click()
  await button("Apply players").click()
  await admin.locator(".players>span").first().filter({ hasText: "R. Dev" }).waitFor()
  await button("6 batter runs").click()
  await button("Save delivery · +6").click()
  await expectScore(fan, "6/0")
  await expectScore(admin, "6/0")
  if (process.env.CAPTURE_DIR)
    await admin.screenshot({ path: process.env.CAPTURE_DIR + "/manual.png", fullPage: true })
  await button("Undo last delivery").click()
  await expectScore(admin, "0/0")
  await expectScore(fan, "0/0")
  assert(await admin.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await admin.getByLabel("Extra", { exact: true }).selectOption("wide")
  await button("Save delivery · +1").click()
  await expectScore(fan, "1/0")
  await admin.getByLabel("Wicket", { exact: true }).selectOption("caught")
  await button("Save delivery · +0 and wicket").click()
  await expectScore(fan, "1/1")
  for (let i = 1; i <= 5; i++) {
    await button("Save delivery · +0").click()
    await fan
      .locator(".score div b")
      .filter({ hasText: i === 5 ? "1.0" : "0." + (i + 1) })
      .waitFor()
  }
  await button("Start second innings").click()
  await expectScore(admin, "0/0")
  await button("4 batter runs").click()
  await button("Save delivery · +4").click()
  await fan
    .getByText(/Jabalpur won by 10 wickets/)
    .first()
    .waitFor()
  await fan.getByRole("button", { name: "Scorecard", exact: true }).click()
  await fan.getByText("Innings highlights").first().waitFor()
  assert.equal(await fan.getByRole("table").count(), 4)
  assert.deepEqual(errors, [])
  console.log(
    "PASS • scorer login, setup, swaps, two browsers, undo, wide, catch, innings, result and highlights",
  )
} catch (error) {
  console.error("Scorer UI errors", errors)
  if (process.env.CAPTURE_DIR)
    await admin.screenshot({ path: process.env.CAPTURE_DIR + "/failure.png", fullPage: true })
  throw error
} finally {
  await browser.close()
}
