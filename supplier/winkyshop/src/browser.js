import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const supplierUrl = "https://winkyshoprssauto.com";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const timeoutMs = Math.max(15000, Number(process.env.WINKYSHOP_TIMEOUT_MS || 60000));

async function getField(page, label, fallbackIndex) {
  const byLabel = page.getByLabel(new RegExp(label, "i")).first();
  if (await byLabel.count().catch(() => 0)) return byLabel;
  const matchingLabel = page.locator("label").filter({ hasText: new RegExp(label, "i") }).first();
  if (await matchingLabel.count().catch(() => 0)) {
    const nested = matchingLabel.locator("input,textarea").first();
    if (await nested.count().catch(() => 0)) return nested;
    const sibling = matchingLabel.locator("xpath=following::input[1] | following::textarea[1]").first();
    if (await sibling.count().catch(() => 0)) return sibling;
  }
  const inputs = page.locator("input:not([type=checkbox]):not([type=hidden]),textarea");
  if (await inputs.count() > fallbackIndex) return inputs.nth(fallbackIndex);
  throw new Error(`Required ${label} field was not found.`);
}

async function fieldValue(page, label, fallbackIndex) {
  const field = await getField(page, label, fallbackIndex);
  return String(await field.inputValue().catch(() => "")).trim();
}

function targetFor(order) {
  if (String(order.target_text || "").trim()) return String(order.target_text).trim();
  const guild = String(order.guild || "").trim();
  const prefix = guild && !guild.startsWith("[") ? `[${guild}]` : guild;
  return `${prefix}${String(order.player_name || "").trim()} K:${Number(order.kingdom)} X:${Number(order.x)} Y:${Number(order.y)}`.trim();
}

async function saveArtifacts(page, orderId) {
  if (!page) return { screenshotPath: null, htmlPath: null };
  const folder = join(process.cwd(), "logs");
  await mkdir(folder, { recursive: true }).catch(() => {});
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = `winkyshop-error-${stamp}-${String(orderId).replace(/[^a-zA-Z0-9-]/g, "_")}`;
  const screenshotPath = join(folder, `${base}.png`);
  const htmlPath = join(folder, `${base}.html`);
  const screenshotSaved = await page.screenshot({ path: screenshotPath, fullPage: true }).then(() => true).catch(() => false);
  const htmlSaved = await page.content().then((html) => writeFile(htmlPath, html, "utf8")).then(() => true).catch(() => false);
  return { screenshotPath: screenshotSaved ? screenshotPath : null, htmlPath: htmlSaved ? htmlPath : null };
}

export async function redeemWinkyshopOrder(order, voucher, { onChromium, onBeforeRedeem, logger }) {
  let browser;
  let page;
  let redeemClicked = false;
  try {
    await onChromium("launching");
    browser = await chromium.launch({ headless: process.env.WINKYSHOP_HEADLESS !== "false", args: ["--no-sandbox", "--disable-setuid-sandbox"] });
    const context = await browser.newContext();
    page = await context.newPage();
    page.setDefaultTimeout(timeoutMs);
    await page.goto(supplierUrl, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    await page.getByRole("heading", { name: /^Redeem Key$/i }).waitFor({ state: "visible", timeout: timeoutMs });
    await onChromium("running");
    await logger.info("Redeem Key page is ready");

    const keyInput = page.getByPlaceholder("XXXX-XXXX-XXXX", { exact: true });
    await keyInput.waitFor({ state: "visible" });
    await keyInput.fill(voucher.code);
    const targetText = targetFor(order);
    const targetInput = await getField(page, "PASTE TARGET", 1);
    await targetInput.fill(targetText);
    await logger.info("Voucher and customer Game Information entered");

    await page.waitForFunction(() => {
      const inputValues = [...document.querySelectorAll('input:not([type="hidden"]),textarea')].map((element) => (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element.value.trim() : ""));
      const text = document.body.innerText.toUpperCase();
      const required = ["KINGDOM", "GUILD TAG", "CASTLE NAME"];
      const hasLabels = required.every((label) => text.includes(label));
      const filledCoordinateFields = inputValues.slice(2, 5).filter(Boolean).length === 3;
      const filledIdentityFields = inputValues.slice(5, 7).every(Boolean);
      return hasLabels && filledCoordinateFields && filledIdentityFields;
    }, null, { timeout: timeoutMs });
    const kingdomValue = await fieldValue(page, "KINGDOM", 2);
    const xValue = await fieldValue(page, "X", 3);
    const yValue = await fieldValue(page, "Y", 4);
    const guildValue = await fieldValue(page, "GUILD TAG", 5);
    const castleValue = await fieldValue(page, "CASTLE NAME", 6);
    if (!kingdomValue || !xValue || !yValue || !guildValue || !castleValue) throw new Error("Supplier auto-fill did not finish; a required delivery field is empty.");
    if (Number(kingdomValue) !== Number(order.kingdom) || Number(xValue) !== Number(order.x) || Number(yValue) !== Number(order.y)) {
      throw new Error("Supplier auto-fill coordinates did not match the customer-provided location; no order was submitted.");
    }
    const expectedGuild = String(order.guild || "").replace(/^\[|\]$/g, "").trim();
    const expectedCastle = String(order.player_name || "").trim();
    if (guildValue.toLowerCase() !== expectedGuild.toLowerCase() || castleValue.toLowerCase() !== expectedCastle.toLowerCase()) {
      throw new Error("Supplier auto-fill identity did not match the customer-provided guild and castle; no order was submitted.");
    }
    await logger.info("Supplier auto-fill completed and required delivery fields were checked");

    const confirmation = page.getByLabel(/I confirm that all delivery details are correct\./i).first();
    if (await confirmation.count().catch(() => 0)) await confirmation.check();
    else {
      const checkbox = page.locator('input[type="checkbox"]').first();
      await checkbox.waitFor({ state: "visible" });
      await checkbox.check();
    }
    const submit = page.getByRole("button", { name: /^Redeem Now$/i });
    await submit.waitFor({ state: "visible" });
    await submit.isEnabled().then((enabled) => { if (!enabled) throw new Error("Redeem Now is disabled after the required fields were filled."); });
    await onBeforeRedeem();
    redeemClicked = true;
    await submit.click();
    await logger.info("Redeem Now was clicked once; waiting for visible supplier confirmation");
    const dispatched = page.getByText(/^Order Dispatched$/i, { exact: true }).first();
    await dispatched.waitFor({ state: "visible", timeout: Math.max(timeoutMs, 90000) });
    const confirmationText = (await dispatched.innerText()).trim();
    const result = { text: confirmationText, url: page.url(), observedAt: new Date().toISOString() };
    await logger.success("Order Dispatched confirmation was visible", result);
    return { confirmation: result, redeemClicked };
  } catch (error) {
    const failure = error instanceof Error ? error : new Error("WinkyShop browser automation failed.");
    const artifacts = page ? await saveArtifacts(page, order.id).catch(() => null) : null;
    if (artifacts?.screenshotPath || artifacts?.htmlPath) failure.message += ` Artifacts saved: ${artifacts.screenshotPath || ""} ${artifacts.htmlPath || ""}`.trimEnd();
    failure.redeemClicked = redeemClicked;
    throw failure;
  } finally {
    if (browser) {
      await browser.close().catch(async (error) => logger.error(`Browser close error: ${error instanceof Error ? error.message : "unknown error"}`));
      await onChromium("closed").catch(() => {});
    } else await onChromium("stopped").catch(() => {});
    await pause(100);
  }
}
