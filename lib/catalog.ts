export type ProductCategory =
  | "RSS"
  | "GEMS"
  | "BOT"
  | "FULL PRISON"
  | "JASA GB KILLS";
export type ProductDefinition = {
  slug: string;
  name: string;
  category: ProductCategory;
  description: string;
  image: string;
  priceLabel: string;
  popular?: boolean;
  comingSoon?: boolean;
  checkoutType?: "rss-manual" | "bot-help" | "prison-manual" | "kills-manual";
};

export const catalogProducts: ProductDefinition[] = [
  {
    slug: "rss-otomatis-24-jam",
    name: "RSS OTOMATIS 24 JAM",
    category: "RSS",
    description: "Pemesanan RSS otomatis melalui layanan order AJRASTORE.",
    image: "/products/game-art-1-1.webp",
    priceLabel: "Lihat harga",
    popular: true,
  },
  {
    slug: "bot-bank-farm",
    name: "BOT BANK / FARM",
    category: "BOT",
    description: "Layanan bot Bank/Farm dengan konfigurasi akun.",
    image: "/products/game-art-1-2.webp",
    priceLabel: "Mulai Rp25.000",
    popular: true,
  },
  {
    slug: "bot-help",
    name: "BOT HELP",
    category: "BOT",
    description: "Otomatisasi bantuan guild dan fitur pendukung.",
    image: "/products/game-art-2-2.webp",
    priceLabel: "Mulai Rp75.000",
    checkoutType: "bot-help",
  },
  {
    slug: "full-prison-manual",
    name: "FULL PRISON â€” ATTACK MANUAL",
    category: "FULL PRISON",
    description:
      "Jasa Full In Penjara sesuai target pelanggan agar Altar tetap aktif.",
    image: "/products/game-art-1-3.webp",
    priceLabel: "Rp1.500 / kepala",
    checkoutType: "prison-manual",
  },
  {
    slug: "full-prison-auto",
    name: "FULL PRISON â€” AUTO ATTACK",
    category: "FULL PRISON",
    description: "Layanan Auto Attack akan tersedia pada pembaruan berikutnya.",
    image: "/products/game-art-2-3.webp",
    priceLabel: "Coming Soon",
    comingSoon: true,
  },
  {
    slug: "gb-kills-manual",
    name: "GB KILLS â€” ATTACK SENDIRI",
    category: "JASA GB KILLS",
    description: "Jasa menambah kills secara instan tanpa harus mencari musuh.",
    image: "/products/game-art-1-4.webp",
    priceLabel: "Rp5.000 / 100M",
    checkoutType: "kills-manual",
  },
  {
    slug: "gb-kills-auto",
    name: "GB KILLS â€” ATTACK OTOMATIS",
    category: "JASA GB KILLS",
    description:
      "Layanan Attack Otomatis akan tersedia pada pembaruan berikutnya.",
    image: "/products/game-art-2-4.webp",
    priceLabel: "Coming Soon",
    comingSoon: true,
  },
];

export const rssManualPackages: {
  code: string;
  resources: string;
  price: number;
}[] = [];
export const botHelpPackages = [
  {
    code: "auto-help-only",
    name: "Auto Help Only",
    price: 75000,
    details: "30 Bot â€¢ Semua Kingdom â€¢ Auto Help",
  },
  {
    code: "full-features",
    name: "Full Features",
    price: 150000,
    details: "30 Bot â€¢ Kingdom 1â€“1950 â€¢ Seluruh fitur Bot Help",
  },
];

export function parseTargetLine(input: string) {
  const match = input
    .trim()
    .match(/^(?:\[([^\]]+)\])?\s*(.*?)\s+K:(\d+)\s+X:(\d+)\s+Y:(\d+)$/i);
  if (!match) return null;
  return {
    guild: match[1] ? `[${match[1]}]` : "",
    nickname: match[2].trim(),
    kingdom: Number(match[3]),
    x: Number(match[4]),
    y: Number(match[5]),
  };
}

