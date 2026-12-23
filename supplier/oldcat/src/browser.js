import { chromium } from "playwright";

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const normalize = (value) => String(value ?? "").trim().replace(/^\[|\]$/g, "").toLowerCase();

function isCaptcha(text) {
  return /captcha|verify (that )?you are human|robot check|security verification|проверка.*человек/i.test(text);
}

function expectedPackageFromVoucherSection(bodyText) {
  const start = bodyText.toLowerCase().indexOf("enter voucher code");
  const end = bodyText.toLowerCase().indexOf("castle location", start + 1);
  return start >= 0 ? bodyText.slice(start, end > start ? end : start + 1200) : "";
}

function readOrderCode(bodyText) {
  const match = bodyText.match(/Order Code\s*[:\n]+\s*([A-Z0-9][A-Z0-9_-]{2,})/i);
  return match?.[1]?.trim() || "";
}

async function readIdentifiedInput(page, placeholder) {
  const input = page.getByPlaceholder(placeholder, { exact: true }).first();
  if (await input.count() === 0) throw new Error(`Kolom hasil Identify tidak ditemukan: ${placeholder}`);
  return (await input.inputValue()).trim();
}

async function waitForIdentifiedTarget(page, order) {
  let values = { kingdom: "", x: "", y: "", player: "", guild: "" };
  for (let attempt = 0; attempt < 75; attempt += 1) {
    values = {
      kingdom: await readIdentifiedInput(page, "850"),
      x: await readIdentifiedInput(page, "271"),
      y: await readIdentifiedInput(page, "395"),
      player: await readIdentifiedInput(page, "Your castle name"),
      guild: await page.getByPlaceholder("ABC", { exact: true }).inputValue(),
    };
    if (Number(values.kingdom) === Number(order.kingdom) && Number(values.x) === Number(order.x)
      && Number(values.y) === Number(order.y) && normalize(values.player) === normalize(order.player_name)
      && normalize(values.guild) === normalize(order.guild)) return values;
    if (isCaptcha(await page.locator("body").innerText())) throw new Error("CAPTCHA atau verifikasi manual OldCat muncul saat Identify.");
    await pause(400);
  }
  throw new Error(`Hasil Identify tidak cocok dengan data pesanan (OldCat: ${values.guild}${values.player} K:${values.kingdom} X:${values.x} Y:${values.y}).`);
}

export async function placeOldcatOrder(order, voucher, { onBeforePlace, onChromium, onConfirmed, logger }) {
  let browser;
  let page;
  let placementStarted = false;
  const rawGuild = String(order.guild || "").trim();
  const guildTag = rawGuild && !rawGuild.startsWith("[") ? `[${rawGuild}]` : rawGuild;
  const details = `${guildTag}${order.player_name} K:${order.kingdom} X:${order.x} Y:${order.y}`;
  try {
    await onChromium("launching");
    browser = await chromium.launch({
      headless: process.env.OLDCAT_HEADLESS !== "false",
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    await logger.info("Chromium launched");
    const context = await browser.newContext();
    page = await context.newPage();
    page.setDefaultTimeout(30000);

    await page.goto("https://oldcat.tech", { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.waitForLoadState("load", { timeout: 30000 }).catch(() => {});
    await page.waitForLoadState("networkidle", { timeout: 12000 }).catch(() => {});
    await pause(1800);
    await logger.info("OldCat homepage opened");
    if (isCaptcha(await page.locator("body").innerText())) {
      throw new Error("CAPTCHA atau verifikasi manual OldCat muncul; worker berhenti untuk pesanan ini.");
    }

    const voucherTab = page.getByRole("button", { name: /I Have a Voucher/i }).first();
    await voucherTab.waitFor({ state: "visible" });
    await voucherTab.click();
    await page.getByText(/Enter Voucher Code/i, { exact: true }).waitFor({ state: "visible" });

    const codeInput = page.getByPlaceholder("LM-XXXX-XXXX", { exact: true });
    await codeInput.waitFor({ state: "visible" });
    await codeInput.fill(voucher.code);
    await logger.info("Voucher entered");
    await page.getByRole("button", { name: /^Validate$/i }).click();
    await page.waitForFunction((expectedPackage) => {
      const text = document.body.innerText;
      if (/invalid voucher|voucher.*(expired|used|not found)|enter a valid voucher code first/i.test(text)) return true;
      const start = text.toLowerCase().indexOf("enter voucher code");
      const end = text.toLowerCase().indexOf("castle location", start + 1);
      const section = start >= 0 ? text.slice(start, end > start ? end : start + 1200) : "";
      return (section.match(/\b\d{5}\b/g) || []).includes(String(expectedPackage));
    }, String(order.product_code), { timeout: 30000 });
    await pause(500);

    let pageText = await page.locator("body").innerText();
    if (isCaptcha(pageText)) throw new Error("CAPTCHA atau verifikasi manual OldCat muncul; worker berhenti untuk pesanan ini.");
    if (/invalid voucher|voucher.*(expired|used|not found)|enter a valid voucher code first/i.test(pageText)) {
      throw new Error("OldCat menolak voucher atau belum mengonfirmasi hasil validasi.");
    }
    const voucherSection = expectedPackageFromVoucherSection(pageText);
    const packageCodes = voucherSection.match(/\b\d{5}\b/g) || [];
    if (!packageCodes.includes(String(order.product_code))) {
      throw new Error(`Paket voucher belum dikonfirmasi OldCat sebagai ${order.product_code}.`);
    }
    await logger.info("Voucher validated; OldCat package matches the order");

    const autofill = page.getByPlaceholder("example: [ABC]PlayerName K:850 X:271 Y:395", { exact: true });
    await autofill.waitFor({ state: "visible" });
    await autofill.fill(details);
    await logger.info("Game information entered");
    await page.getByRole("button", { name: /^Identify$/i }).click();
    await waitForIdentifiedTarget(page, order);
    pageText = await page.locator("body").innerText();
    if (isCaptcha(pageText)) throw new Error("CAPTCHA atau verifikasi manual OldCat muncul saat Identify.");
    await logger.info("Game information identified and matched");

    const placeButton = page.getByRole("button", { name: /^PLACE ORDER$/i });
    await placeButton.waitFor({ state: "visible" });
    if (!(await placeButton.isEnabled())) throw new Error("Tombol PLACE ORDER belum aktif setelah Identify.");
    await logger.info("OldCat order submission started; no automatic retry will be made if confirmation is unclear");
    await onBeforePlace();
    placementStarted = true;
    await placeButton.click();

    await page.getByText(/Order Placed!/i, { exact: true }).waitFor({ state: "visible", timeout: 45000 });
    await pause(700);
    pageText = await page.locator("body").innerText();
    const orderCode = readOrderCode(pageText);
    if (!orderCode) throw new Error("OldCat menampilkan ORDER PLACED tetapi Order Code tidak terbaca; pemeriksaan manual diperlukan.");
    await logger.success("Order confirmed by OldCat", orderCode);
    await onConfirmed(orderCode);
    return { orderCode, placementStarted };
  } catch (error) {
    const original = error instanceof Error ? error : new Error("OldCat browser automation gagal.");
    const bodyText = page ? await page.locator("body").innerText().catch(() => "") : "";
    const failure = isCaptcha(bodyText)
      ? new Error("CAPTCHA atau verifikasi manual OldCat muncul; worker berhenti untuk penanganan admin.")
      : original;
    failure.placementStarted = placementStarted;
    throw failure;
  } finally {
    if (browser) {
      try {
        await browser.close();
        await onChromium("closed");
        await logger.info("Browser closed");
      } catch (error) {
        await logger.error(`Browser close error: ${error instanceof Error ? error.message : "unknown error"}`);
      }
    } else {
      await onChromium("stopped");
    }
  }
}
