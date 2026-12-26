import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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

async function readOrderCodeFromSuccessModal(page) {
  const modal = page.locator("#success-overlay");
  await modal.waitFor({ state: "visible", timeout: 45000 });
  await page.waitForFunction(() => {
    const element = document.querySelector("#success-overlay");
    if (!element) return false;
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    if (!rect.width || !rect.height || style.display === "none" || style.visibility === "hidden") return false;
    const normalizeText = (value) => String(value || "").replace(/\s+/g, " ").trim();
    const visible = (node) => {
      const nodeRect = node.getBoundingClientRect();
      const nodeStyle = window.getComputedStyle(node);
      return nodeRect.width > 0 && nodeRect.height > 0 && nodeStyle.display !== "none" && nodeStyle.visibility !== "hidden";
    };
    const headings = [...element.querySelectorAll("h1,h2,h3,h4,[role='heading']")]
      .filter((node) => visible(node) && /^order placed!?$/i.test(normalizeText(node.textContent)));
    const labels = [...element.querySelectorAll("*")]
      .filter((node) => visible(node) && /^order code:?$/i.test(normalizeText(node.textContent))
        && ![...node.children].some((child) => /^order code:?$/i.test(normalizeText(child.textContent))));
    return headings.length === 1 && labels.length === 1
      && /order code\s*(?:[:\n]\s*|\s+)[A-Z0-9][A-Z0-9_-]{2,79}/i.test(element.innerText || "");
  }, null, { timeout: 45000 });

  const details = await modal.evaluate((element) => {
    const visible = (node) => {
      const rect = node.getBoundingClientRect();
      const style = window.getComputedStyle(node);
      return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden";
    };
    const normalizeText = (value) => String(value || "").replace(/\s+/g, " ").trim();
    const headings = [...element.querySelectorAll("h1,h2,h3,h4,[role='heading']")]
      .filter((node) => visible(node) && /^order placed!?$/i.test(normalizeText(node.textContent)));
    const labels = [...element.querySelectorAll("*")]
      .filter((node) => visible(node) && /^order code:?$/i.test(normalizeText(node.textContent))
        && ![...node.children].some((child) => /^order code:?$/i.test(normalizeText(child.textContent))));

    let code = "";
    if (labels.length === 1) {
      const label = labels[0];
      const candidates = [];
      let parent = label;
      for (let depth = 0; depth < 4 && parent; depth += 1, parent = parent.parentElement) {
        for (const sibling of parent.children) {
          if (sibling === label || sibling.contains(label)) continue;
          candidates.push(normalizeText(sibling.textContent));
        }
        const compact = normalizeText(parent.textContent).replace(/^order code:?\s*/i, "").trim();
        if (compact && compact !== normalizeText(parent.textContent)) candidates.push(compact);
      }
      code = candidates.find((candidate) => /^[A-Z0-9][A-Z0-9_-]{2,79}$/i.test(candidate)) || "";
    }
    return {
      visible: visible(element),
      headingCount: headings.length,
      labelCount: labels.length,
      title: headings[0] ? normalizeText(headings[0].textContent) : "",
      code,
      text: normalizeText(element.innerText).slice(0, 3000),
    };
  });

  if (!details.visible || details.headingCount !== 1 || !/^order placed!?$/i.test(details.title)) {
    throw new Error(`Modal #success-overlay tidak menampilkan satu judul Order Placed! yang terlihat (judul ditemukan: ${details.headingCount}).`);
  }
  if (details.labelCount !== 1) {
    throw new Error(`Bagian ORDER CODE pada modal sukses tidak unik (ditemukan ${details.labelCount}).`);
  }
  if (!details.code) throw new Error("Order Code OldCat kosong atau formatnya tidak valid pada bagian ORDER CODE di modal sukses.");
  return details.code;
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

async function describePlaceControls(page) {
  return page.locator("button,[role='button'],input[type='submit']").evaluateAll((elements) => elements.map((element) => {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    const visible = rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
    return {
      visible,
      text: (element.innerText || element.value || "").trim().replace(/\s+/g, " ").slice(0, 180),
      ariaLabel: element.getAttribute("aria-label"),
      title: element.getAttribute("title"),
      disabled: Boolean(element.disabled) || element.getAttribute("aria-disabled") === "true",
      html: element.outerHTML.slice(0, 1200),
    };
  }));
}

async function getVerifiedPlaceButton(page) {
  // The live OldCat page renders this as #submit-btn with an icon-prefixed label,
  // so an anchored accessible-name match does not resolve it.
  const button = page.locator("#submit-btn");
  const count = await button.count();
  if (count !== 1) {
    const controls = await describePlaceControls(page);
    throw new Error(`DOM #submit-btn tidak unik (ditemukan ${count}). DOM buttons: ${JSON.stringify(controls)}`);
  }
  await button.waitFor({ state: "visible", timeout: 15000 });
  const state = await button.evaluate((element) => ({
    text: (element.innerText || "").trim().replace(/\s+/g, " "),
    disabled: Boolean(element.disabled) || element.getAttribute("aria-disabled") === "true",
    isOpen: typeof isOpen === "boolean" ? isOpen : null,
    html: element.outerHTML,
  }));
  if (!/place\s+order/i.test(state.text)) {
    throw new Error(`Tombol #submit-btn belum berpindah ke Place Order setelah validasi voucher (label: ${state.text || "kosong"}).`);
  }
  if (state.disabled) throw new Error(`Tombol #submit-btn masih disabled (label: ${state.text}, service open: ${state.isOpen}).`);
  return { button, html: state.html, state };
}

async function saveDebugArtifacts(page, orderId) {
  const debugDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "../logs");
  const safeOrderId = String(orderId || "unknown").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80);
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const base = `oldcat-error-${stamp}-${safeOrderId}`;
  const screenshotPath = resolve(debugDirectory, `${base}.png`);
  const htmlPath = resolve(debugDirectory, `${base}.html`);
  await mkdir(debugDirectory, { recursive: true });
  let screenshotSaved = false;
  let htmlSaved = false;
  await page.screenshot({ path: screenshotPath, fullPage: true, timeout: 15000 }).then(() => { screenshotSaved = true; }).catch(() => {});
  await page.content().then((html) => writeFile(htmlPath, html, "utf8")).then(() => { htmlSaved = true; }).catch(() => {});
  return { screenshotPath: screenshotSaved ? screenshotPath : null, htmlPath: htmlSaved ? htmlPath : null };
}

export async function placeOldcatOrder(order, voucher, { onBeforePlace, onChromium, onConfirmed, logger, stopBeforePlace = false }) {
  let browser;
  let page;
  let placementStarted = false;
  const rawGuild = String(order.guild || "").trim();
  const guildTag = rawGuild && !rawGuild.startsWith("[") ? `[${rawGuild}]` : rawGuild;
  const details = String(order.target_text || `${guildTag}${order.player_name} K:${order.kingdom} X:${order.x} Y:${order.y}`).trim();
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

    await page.waitForLoadState("networkidle", { timeout: 7000 }).catch(() => {});
    const { button: placeButton, html: placeButtonHtml, state: placeState } = await getVerifiedPlaceButton(page);
    if (stopBeforePlace) {
      await logger.info(`Pre-PLACE ORDER check complete; button visible, enabled=${!placeState.disabled}, serviceOpen=${placeState.isOpen}. No order was submitted.`);
      return { readyToPlace: placeState.isOpen === true, placementStarted: false, placeButtonHtml, placeState };
    }
    if (placeState.isOpen !== true) throw new Error("OldCat belum membuka layanan order (status open tidak terkonfirmasi); Place Order tidak dijalankan.");
    await logger.info("OldCat order submission started; no automatic retry will be made if confirmation is unclear");
    await onBeforePlace();
    placementStarted = true;
    await placeButton.click();

    await pause(5000);
    const orderCode = await readOrderCodeFromSuccessModal(page);
    // Allow the modal's remaining order summary fields and loading transitions to settle
    // before committing the confirmation to Kingdom Order.
    await pause(500);
    await logger.success("Order confirmed by OldCat", orderCode);
    await onConfirmed(orderCode);
    return { orderCode, placementStarted };
  } catch (error) {
    const original = error instanceof Error ? error : new Error("OldCat browser automation gagal.");
    const bodyText = page ? await page.locator("body").innerText().catch(() => "") : "";
    const failure = isCaptcha(bodyText)
      ? new Error("CAPTCHA atau verifikasi manual OldCat muncul; worker berhenti untuk penanganan admin.")
      : original;
    const artifacts = page ? await saveDebugArtifacts(page, order.id).catch(() => null) : null;
    if (artifacts?.screenshotPath || artifacts?.htmlPath) {
      failure.message += ` Debug artifacts: ${artifacts.screenshotPath || ""} ${artifacts.htmlPath || ""}`.trimEnd();
    }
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
