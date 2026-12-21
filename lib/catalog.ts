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
  targetUrl?: string;
  comingSoon?: boolean;
  checkoutType?: "rss-manual" | "bot-help" | "prison-manual" | "kills-manual" | "bot-war";
};

export const catalogProducts: ProductDefinition[] = [
  {
    slug: "rss-otomatis-24-jam",
    name: "RSS OTOMATIS 24 JAM",
    category: "RSS",
    description: "Pemesanan RSS otomatis melalui layanan order AJRAGAMING.",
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
    name: "SEWA 30 AKUN BOT BANYAK FITUR",
    category: "BOT",
    description: "Otomatisasi bantuan guild dan fitur pendukung.",
    image: "/products/game-art-2-2.webp",
    priceLabel: "Rp250.000 / bulan",
    checkoutType: "bot-help",
  },
  {
    slug: "full-prison-manual",
    name: "FULL PRISON — 30 HERO",
    category: "FULL PRISON",
    description: "Layanan Full Prison paket tetap 30 Hero. Pemesanan diproses bersama admin.",
    image: "/products/game-art-1-3.webp",
    priceLabel: "Rp45.000 / 30 Hero",
    checkoutType: "prison-manual",
  },
  {
    slug: "full-prison-auto",
    name: "FULL PRISON — AUTO ATTACK",
    category: "FULL PRISON",
    description: "Layanan Auto Attack akan tersedia pada pembaruan berikutnya.",
    image: "/products/game-art-2-3.webp",
    priceLabel: "Coming Soon",
    comingSoon: true,
  },
  {
    slug: "bot-war",
    name: "BOT WAR",
    category: "BOT",
    description: "Bot War dengan fitur otomatisasi lengkap. Tersedia trial gratis 1 jam, paket 1 minggu, dan 1 bulan.",
    image: "/products/game-art-2-2.webp",
    priceLabel: "Mulai Rp10.000",
    checkoutType: "bot-war",
  },
  {
    slug: "gb-kills-manual",
    name: "GB KILLS",
    category: "JASA GB KILLS",
    description: "Paket 1B dan 10B Kills. Setelah pembayaran, koordinasi Kingdom dan proses dilakukan bersama admin.",
    image: "/products/game-art-2-4.webp",
    priceLabel: "1B Rp40.000 · 10B Rp350.000",
    checkoutType: "kills-manual",
  },
];

export const rssManualPackages: {
  code: string;
  resources: string;
  price: number;
}[] = [];
export const botHelpPackages = [
  { code: "30-bot-help", name: "SEWA 30 AKUN BOT BANYAK FITUR", price: 250000, details: "30 akun • Rp250.000/bulan • KD 1–2012 • maksimal 2 migrasi/bulan" },
];

export const botHelpFeatures = [
  "Auto Send Help", "Auto Send Leader to Castle", "Auto Track Castle All Kingdom via Guild Chat", "Bisa pindah guild", "Maksimal 2 migrasi per bulan",
];

export const botHelpCommands = [
  ["/pos", "Melihat posisi akun bot."],
  ["/find {Kingdom} {Nickname}", "Mencari nickname di Kingdom. Contoh: /find 1834 Ajrastore"],
  ["/bal", "Melihat saldo atau status layanan."],
  ["/relocate 250 400", "Memindahkan akun ke koordinat X dan Y."],
  ["/rand {Nama Bot}", "Mengacak atau memilih nama bot."],
  ["/mig 346 117 255", "Menjalankan perintah migrasi sesuai parameter."],
  ["/leader 250 400", "Mengirim leader ke koordinat."],
  ["/revive {Nama bot}", "Menjalankan perintah revive bot."],
  ["/rss 100M 100M 100M 100M 50M", "Mengatur perintah pengiriman RSS."],
  ["/guild vln", "Mengatur guild tujuan."],
] as const;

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

