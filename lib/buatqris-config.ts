/** Shared BuatQRIS configuration. Prefer canonical BUATQRIS_* names; retain BQ_* aliases for existing deployments. */
export function getBuatQrisConfig() {
  const accountId = process.env.BUATQRIS_ACCOUNT_ID || process.env.BQ_ACCOUNT_ID;
  const secretToken = process.env.BUATQRIS_SECRET_TOKEN || process.env.BQ_SECRET_TOKEN;
  const baseUrl = process.env.BUATQRIS_BASE_URL || "https://api.buatqris.site";
  if (!accountId || !secretToken) throw new Error("Konfigurasi BuatQRIS belum lengkap. Periksa BUATQRIS_ACCOUNT_ID dan BUATQRIS_SECRET_TOKEN.");
  return { accountId, secretToken, baseUrl };
}
