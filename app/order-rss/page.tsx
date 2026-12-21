"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ShoppingCart,
  X,
  Sparkles,
  Clock,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";

type Product = {
  id: string;
  code: string;
  name: string;
  price: number;
  price_kd_1?: number | null;
  price_kd_2?: number | null;
  price_kd_3?: number | null;
  description: string;
  is_active: boolean;
};

type GameData = {
  player: string;
  guild: string;
  kingdom: string;
  x: string;
  y: string;
};

type CartItem = {
  id: string;
  data: GameData;
  productCode: string;
};

type PaymentData = {
  providerTransactionId: string;
  amount: number;
  totalAmount: number;
  adminFee: number;
  qrImage: string | null;
  paymentUrl: string | null;
  expiresAt: string | null;
};

type PaymentStatus = "waiting_payment" | "paid" | "expired" | "failed";

type SavedPaymentSession = {
  transactionId: string;
  orderNumber: string;
  total: number;
  payment: PaymentData;
  paymentStatus: PaymentStatus;
};

const PAYMENT_STORAGE_KEY = "ajra-payment-session-v1";

const blank: GameData = {
  player: "",
  guild: "",
  kingdom: "",
  x: "",
  y: "",
};

function priceForKingdom(product: Product, kingdom: string | number): number {
  const kd = Number(kingdom);
  const tier =
    kd >= 1 && kd <= 1959
      ? 1
      : kd >= 1960 && kd <= 1999
        ? 2
        : kd >= 2001 && kd <= 2011
          ? 3
          : 0;
  const tierPrice =
    tier === 1
      ? product.price_kd_1
      : tier === 2
        ? product.price_kd_2
        : tier === 3
          ? product.price_kd_3
          : null;
  return Number(tierPrice ?? product.price ?? 0);
}

function formatIDR(value: number): string {
  const amount = Math.round(Number(value) || 0);
  const formatted = String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  return `Rp ${formatted}`;
}

function isValidPaymentStatus(value: unknown): value is PaymentStatus {
  return (
    value === "waiting_payment" ||
    value === "paid" ||
    value === "expired" ||
    value === "failed"
  );
}

export default function Home() {
  const [products, setProducts] = useState<Product[]>([]);
  const [supportNumber, setSupportNumber] = useState(
    process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || "",
  );
  const [supportImage, setSupportImage] = useState("/images/cs-leader-face.png");
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState("");

  const [rulesOpen, setRulesOpen] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [ready, setReady] = useState(false);
  const [maintenance, setMaintenance] = useState<{
    enabled: boolean;
    title?: string;
    message?: string;
    estimated?: string;
  } | null>(null);

  const [step, setStep] = useState<"upload" | "confirm" | "packages">("upload");

  const [data, setData] = useState<GameData>(blank);

  const [targetText, setTargetText] = useState("");
  const [targetRead, setTargetRead] = useState(false);
  const [busy, setBusy] = useState(false);

  const [items, setItems] = useState<CartItem[]>([]);

  const [buyer, setBuyer] = useState({ name: "", whatsapp: "" });
  const [memberProfileLoaded, setMemberProfileLoaded] = useState(false);

  const [promo, setPromo] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [checkoutDiscount, setCheckoutDiscount] = useState(0);
  const [checkoutMemberDiscount, setCheckoutMemberDiscount] = useState(0);
  const [checkoutPromoDiscount, setCheckoutPromoDiscount] = useState(0);
  const [checkoutTotal, setCheckoutTotal] = useState<number | null>(null);
  const [checkoutSubtotal, setCheckoutSubtotal] = useState<number | null>(null);
  const [checkoutTax, setCheckoutTax] = useState<number | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"qris" | "jrapay">("qris");
  const [walletBalance, setWalletBalance] = useState(0);
  const [isMember, setIsMember] = useState(false);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState("");

  const [notice, setNotice] = useState("");

  const [payment, setPayment] = useState<PaymentData | null>(null);

  const [orderNumber, setOrderNumber] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [paymentCreated, setPaymentCreated] = useState(false);

  const [paymentStatus, setPaymentStatus] =
    useState<PaymentStatus>("waiting_payment");

  const [checkingPayment, setCheckingPayment] = useState(false);
  const [paymentTotal, setPaymentTotal] = useState(0);

  // Memuat produk aktif dari database.
  async function loadProducts(kingdom?: string) {
    try {
      setProductsLoading(true);
      setProductsError("");

      const response = await fetch(
        `/api/products${kingdom ? `?kd=${encodeURIComponent(kingdom)}` : ""}`,
        {
          method: "GET",
          cache: "no-store",
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Gagal mengambil daftar produk.");
      }

      const activeProducts: Product[] = (
        Array.isArray(result.data) ? result.data : []
      )
        .filter((product: Product) => product.is_active === true)
        .map((product: Product) => ({
          ...product,
          price: Number(product.price) || 0,
        }));

      setProducts(activeProducts);
    } catch (error) {
      setProductsError(
        error instanceof Error ? error.message : "Gagal memuat produk.",
      );
    } finally {
      setProductsLoading(false);
    }
  }

  // Memuat produk ketika halaman dibuka.
  useEffect(() => {
    let active = true;
    const initialTimer = window.setTimeout(() => {
      void loadProducts();
    }, 0);
    fetch("/api/member/overview", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json();
      })
      .then((result) => {
        if (!active) return;
        if (!result) { setMemberProfileLoaded(true); return; }
        setIsMember(true);
        setWalletBalance(Number(result.balance) || 0);
        setBuyer({ name: String(result.profile?.display_name || ""), whatsapp: String(result.profile?.whatsapp || "") });
        setMemberProfileLoaded(true);
      })
      .catch(() => { if (active) setMemberProfileLoaded(true); });
    return () => {
      active = false;
      window.clearTimeout(initialTimer);
    };
  }, []);

  // Memuat aturan dan transaksi tersimpan setelah halaman siap.
  useEffect(() => {
    const restoreTimer = window.setTimeout(() => {
      // Ketentuan ditampilkan setelah pelanggan mengonfirmasi data lokasi.
      setAccepted(false);

      try {
        const saved = localStorage.getItem(PAYMENT_STORAGE_KEY);

        if (saved) {
          const session = JSON.parse(saved) as SavedPaymentSession;

          if (
            session.transactionId &&
            session.orderNumber &&
            session.payment &&
            isValidPaymentStatus(session.paymentStatus)
          ) {
            setTransactionId(session.transactionId);
            setOrderNumber(session.orderNumber);
            setPayment(session.payment);
            setPaymentStatus(session.paymentStatus);
            setPaymentTotal(Number(session.total) || 0);
            setCheckoutTotal(Number(session.total) || 0);
            setPaymentCreated(true);
          }
        }
      } catch (error) {
        console.error("Gagal memulihkan sesi pembayaran:", error);

        localStorage.removeItem(PAYMENT_STORAGE_KEY);
      }

      setReady(true);
    }, 0);
    return () => window.clearTimeout(restoreTimer);
  }, []);

  // Menyimpan informasi pembayaran agar tidak hilang saat refresh.
  useEffect(() => {
    if (!ready || !transactionId || !payment || !orderNumber) {
      return;
    }

    const session: SavedPaymentSession = {
      transactionId,
      orderNumber,
      total: paymentTotal,
      payment,
      paymentStatus,
    };

    localStorage.setItem(PAYMENT_STORAGE_KEY, JSON.stringify(session));
  }, [ready, transactionId, orderNumber, payment, paymentStatus, paymentTotal]);

  // Memeriksa status pembayaran setiap 5 detik.
  useEffect(() => {
    if (!ready || !transactionId || !payment) return;

    if (
      paymentStatus === "paid" ||
      paymentStatus === "expired" ||
      paymentStatus === "failed"
    ) {
      return;
    }

    const currentPayment = payment;
    let active = true;

    async function checkPayment() {
      if (!active) return;

      try {
        setCheckingPayment(true);

        const response = await fetch(
          `/api/payment-status?transactionId=${encodeURIComponent(
            transactionId,
          )}`,
          {
            method: "GET",
            cache: "no-store",
          },
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
          throw new Error(
            result.message || "Gagal memeriksa status pembayaran.",
          );
        }

        if (!active) return;

        if (isValidPaymentStatus(result.paymentStatus)) {
          setPaymentStatus(result.paymentStatus);

          if (result.paymentStatus === "paid") {
            setNotice("Pembayaran berhasil diverifikasi!");

            const session: SavedPaymentSession = {
              transactionId,
              orderNumber: result.orderNumber || orderNumber,
              total: Number(result.total) || paymentTotal,
              payment: currentPayment,
              paymentStatus: "paid",
            };

            localStorage.setItem(PAYMENT_STORAGE_KEY, JSON.stringify(session));
          }

          if (result.paymentStatus === "expired") {
            setNotice("Waktu pembayaran telah berakhir.");
          }

          if (result.paymentStatus === "failed") {
            setNotice("Pembayaran gagal. Silakan hubungi CS.");
          }
        }
      } catch (error) {
        console.error("PAYMENT STATUS CHECK:", error);
      } finally {
        if (active) {
          setCheckingPayment(false);
        }
      }
    }

    void checkPayment();

    const interval = window.setInterval(() => {
      void checkPayment();
    }, 5000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [ready, transactionId, payment, paymentStatus, orderNumber, paymentTotal]);

  // Menghitung subtotal menggunakan harga produk dari database.
  const subtotal = useMemo(
    () =>
      items.reduce((sum, item) => {
        const product = products.find((p) => p.code === item.productCode);

        return (
          sum + (product ? priceForKingdom(product, item.data.kingdom) : 0)
        );
      }, 0),
    [items, products],
  );

  const tax = Math.round(subtotal * 0.02);
  const total = subtotal - checkoutDiscount + tax;

  // Validasi promo, diskon member, saldo JraPay, dan total final dari server
  // sebelum pelanggan menekan tombol checkout / membuat QRIS.
  useEffect(() => {
    if (!items.length || paymentCreated) {
      if (!items.length) {
        const resetTimer = window.setTimeout(() => {
          setCheckoutDiscount(0);
          setCheckoutMemberDiscount(0);
          setCheckoutPromoDiscount(0);
          setCheckoutTotal(null);
          setCheckoutSubtotal(null);
          setCheckoutTax(null);
          setQuoteError("");
          setAppliedPromo("");
          setQuoteLoading(false);
        }, 0);
        return () => window.clearTimeout(resetTimer);
      }
      return;
    }
    let active = true;
    const timer = window.setTimeout(async () => {
      setQuoteLoading(true);
      setQuoteError("");
      try {
        const response = await fetch("/api/checkout/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            items: items.map((item) => ({
              productCode: item.productCode,
              kingdom: Number(item.data.kingdom),
            })),
            promo: promo.trim().toUpperCase(),
          }),
          cache: "no-store",
        });
        const result = await response.json();
        if (!response.ok)
          throw new Error(result.error || "Gagal menghitung diskon.");
        if (!active) return;
        setCheckoutDiscount(Number(result.discount) || 0);
        setCheckoutMemberDiscount(Number(result.memberDiscount) || 0);
        setCheckoutPromoDiscount(Number(result.promoDiscount) || 0);
        setCheckoutSubtotal(Number(result.subtotal) || 0);
        setCheckoutTax(Number(result.tax) || 0);
        setCheckoutTotal(Number(result.total) || 0);
        setWalletBalance(Number(result.balance) || 0);
        setIsMember(Boolean(result.isMember));
        setAppliedPromo(result.promoCode || "");
      } catch (error) {
        if (!active) return;
        setQuoteError(
          error instanceof Error ? error.message : "Gagal menghitung diskon.",
        );
        setCheckoutDiscount(0);
        setCheckoutMemberDiscount(0);
        setCheckoutPromoDiscount(0);
        setCheckoutTotal(null);
        setCheckoutSubtotal(null);
        setCheckoutTax(null);
        setAppliedPromo("");
      } finally {
        if (active) setQuoteLoading(false);
      }
    }, 350);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [items, promo, paymentCreated]);

  function parseTarget() {
    const raw = targetText.trim();
    const match = raw.match(
      /^\s*\[([^\]]{1,30})\]\s*(.+?)\s+K\s*:\s*(\d{1,4})\s+X\s*:\s*(\d{1,3})\s+Y\s*:\s*(\d{1,3})\s*$/i,
    );
    if (!match) {
      setNotice(
        "Format target tidak sesuai. Contoh: [Jra]Aicnelav K:1725 X:165 Y:715",
      );
      return;
    }
    const [, guild, player, kingdom, x, y] = match;
    const kd = Number(kingdom);
    if (kd < 1 || kd > 2011 || kd === 2000) {
      setNotice(`KD ${kd} tidak termasuk rentang layanan.`);
      return;
    }
    setData({
      guild: guild.trim(),
      player: player.trim(),
      kingdom: String(kd),
      x,
      y,
    });
    setTargetRead(true);
    void loadProducts(String(kd));
    setNotice(
      `Target berhasil dibaca. Harga akan mengikuti kelompok KD ${kd}.`,
    );
  }

  function add(code: string) {
    const product = products.find((p) => p.code === code);

    if (!product || !product.is_active) {
      setNotice("Produk tidak tersedia. Silakan muat ulang daftar produk.");
      return;
    }

    const kd = Number(data.kingdom);
    const x = Number(data.x);
    const y = Number(data.y);

    if (
      !data.player.trim() ||
      !data.guild.trim() ||
      !Number.isInteger(kd) ||
      !Number.isInteger(x) ||
      !Number.isInteger(y)
    ) {
      setNotice("Lengkapi semua data akun dengan benar.");
      return;
    }

    if (kd < 1 || kd > 2011 || kd === 2000) {
      setNotice("KD yang dilayani: 1–1959, 1960–1999, dan 2001–2011.");
      return;
    }

    if (x < 0 || y < 0) {
      setNotice("Koordinat X dan Y tidak valid.");
      return;
    }

    setItems((old) => [
      ...old,
      {
        id: crypto.randomUUID(),
        data: { ...data },
        productCode: code,
      },
    ]);

    setData(blank);
    setTargetRead(false);
    setStep("upload");

    setNotice("Paket berhasil ditambahkan. Kamu bisa menambahkan akun lain.");
  }

  async function pay() {
    if (paymentCreated || busy) return;

    if (!isMember || !buyer.name.trim() || !buyer.whatsapp.trim()) {
      setNotice("Login sebagai member dan lengkapi nama serta WhatsApp pada profil sebelum checkout.");
      return;
    }

    if (!items.length) {
      setNotice("Keranjang masih kosong.");
      return;
    }

    if (paymentMethod === "jrapay" && !isMember) {
      setNotice("Login sebagai member untuk menggunakan JraPay.");
      return;
    }
    setBusy(true);
    setNotice(
      paymentMethod === "jrapay"
        ? "Memproses pembayaran JraPay..."
        : "Menghitung total akhir dan membuat QRIS...",
    );

    try {
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          buyer,
          promo: promo.trim().toUpperCase(),
          paymentMethod,
          termsAccepted: accepted,
          items: items.map((item) => ({
            productCode: item.productCode,
            data: item.data,
          })),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        const details = result.details?.fieldErrors;
        const detailText = details
          ? Object.entries(details)
              .map(
                ([field, errors]) =>
                  `${field}: ${(errors as string[]).join(", ")}`,
              )
              .join(" | ")
          : "";

        throw new Error(
          detailText || result.error || result.message || "Checkout gagal.",
        );
      }

      if (!result.paymentReady || !result.transactionId) {
        throw new Error(result.message || "Data transaksi tidak lengkap.");
      }

      const newPayment: PaymentData = result.payment || {
        providerTransactionId: "JRAPAY",
        amount: Number(result.total) || 0,
        totalAmount: Number(result.total) || 0,
        adminFee: 0,
        qrImage: null,
        paymentUrl: null,
        expiresAt: null,
      };

      const serverDiscount = Number(result.discount) || 0;

      const serverTotal = Number(result.total) || 0;

      setCheckoutDiscount(serverDiscount);
      setCheckoutMemberDiscount(Number(result.memberDiscount) || 0);
      setCheckoutPromoDiscount(Number(result.promoDiscount) || 0);
      setCheckoutSubtotal(Number(result.subtotal) || subtotal);
      setCheckoutTax(Number(result.tax) || tax);
      setCheckoutTotal(serverTotal);
      setAppliedPromo(result.promoCode || "");

      const newSession: SavedPaymentSession = {
        transactionId: result.transactionId,
        orderNumber: result.orderNumber,
        total: serverTotal,
        payment: newPayment,
        paymentStatus:
          result.paymentStatus === "paid" ? "paid" : "waiting_payment",
      };

      localStorage.setItem(PAYMENT_STORAGE_KEY, JSON.stringify(newSession));

      setTransactionId(result.transactionId);
      setOrderNumber(result.orderNumber);
      setPaymentTotal(serverTotal);
      setPayment(newPayment);
      setPaymentStatus(
        result.paymentStatus === "paid" ? "paid" : "waiting_payment",
      );
      if (result.paymentMethod === "jrapay")
        setWalletBalance(Number(result.balance) || 0);
      setPaymentCreated(true);

      setNotice(
        result.paymentMethod === "jrapay"
          ? "Pembayaran JraPay berhasil. Pesanan masuk antrean pengiriman."
          : "QRIS berhasil dibuat. Silakan selesaikan pembayaran.",
      );
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat checkout.",
      );
    } finally {
      setBusy(false);
    }
  }

  function closePayment() {
    setPayment(null);

    setNotice(
      paymentStatus === "paid"
        ? "Pembayaran berhasil. Terima kasih telah memesan di AJRAGAMING!"
        : "Pembayaran menunggu konfirmasi. Informasi transaksi tetap tersimpan.",
    );
  }

  function reopenPayment() {
    if (payment) {
      setPayment(payment);
    }
  }

  function newOrder() {
    localStorage.removeItem(PAYMENT_STORAGE_KEY);

    setPayment(null);
    setTransactionId("");
    setOrderNumber("");
    setPaymentTotal(0);
    setPaymentStatus("waiting_payment");
    setPaymentMethod("qris");
    setPaymentCreated(false);
    setItems([]);

    setPromo("");
    setAppliedPromo("");
    setCheckoutDiscount(0);
    setCheckoutTotal(null);

    setData(blank);
    setTargetRead(false);
    setStep("upload");

    setNotice("Siap membuat pesanan baru.");
  }

  useEffect(() => {
    let active = true;
    fetch("/api/public-settings", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (active && json.support_whatsapp)
          setSupportNumber(String(json.support_whatsapp).replace(/\D/g, ""));
        if (active && json.site_cs_image_url) setSupportImage(String(json.site_cs_image_url));
      })
      .catch(() => {});
    fetch("/api/maintenance", { cache: "no-store" })
      .then((res) => res.json())
      .then((json) => {
        if (active) setMaintenance(json.maintenance || { enabled: false });
      })
      .catch(() => {
        if (active) setMaintenance({ enabled: false });
      });
    return () => {
      active = false;
    };
  }, []);

  if (maintenance?.enabled) {
    return (
      <main className="site-shell flex min-h-screen items-center justify-center px-5 py-12">
        <section className="mx-auto w-full max-w-xl rounded-3xl border border-cyan-400/20 bg-slate-950/80 p-8 text-center shadow-2xl">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-cyan-400/10 text-3xl">
            ️
          </div>
          <p className="text-xs font-bold tracking-[.3em] text-cyan-300">
            AJRAGAMING
          </p>
          <h1 className="mt-4 text-2xl font-black text-white">
            {maintenance.title || "Kami Sedang Melakukan Pemeliharaan"}
          </h1>
          <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-300">
            {maintenance.message ||
              "AJRAGAMING sedang menjalani pemeliharaan sistem. Silakan kembali beberapa saat lagi."}
          </p>
          {maintenance.estimated && (
            <p className="mt-5 rounded-xl border border-slate-700 bg-slate-900/70 px-4 py-3 text-sm text-cyan-200">
              {maintenance.estimated}
            </p>
          )}
          <p className="mt-7 text-xs text-slate-500">
            Terima kasih atas pengertian Anda.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main className="site-shell order-rss-page">
      <header className="topbar">
        <div className="brand">
          <div className="brand-lockup">
            <img
              className="brand-emblem"
              src="/images/ajrastore-emblem-bright.jpg"
              alt="AJRAGAMING"
            />

            <div className="brand-copy">
              <span className="brand-name">
                AJRA<span>STORE</span>
              </span>

              <small className="brand-sub">LORDS MOBILE RESOURCE</small>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <a className="top-link" href="/member">
            Portal Member
          </a>
          <a className="top-link" href="/track">
            Lacak Pesanan
          </a>
          <a className="top-link" href="#checkout">
            Keranjang · {items.length}
          </a>
        </div>
      </header>

      <div className="ambient-art" aria-hidden="true" />

      <section className="hero">
        <div className="hero-kicker">
          <Sparkles size={14} />
          Lords Mobile Resource Delivery
        </div>

        <h1>
          Resource masuk,
          <br />
          <em>tanpa ribet.</em>
        </h1>

        <p>
          Tempel data target Castle Lords Mobile. Sistem membaca guild, nama
          pemain, Kingdom, dan koordinat sebelum memilih paket RSS.
        </p>

        <div className="hero-badges">
          <span className="hero-badge">✦ Tanpa login</span>
          <span className="hero-badge">✦ KD 1–2011 (sesuai kategori)</span>
          <span className="hero-badge">✦ Paste Target</span>
        </div>
        <a href="/member/register" className="member-promo-cta">
          <span className="member-promo-icon">✦</span>
          <span>
            <b>Gabung Member AJRAGAMING</b>
            <small>Diskon Platinum 15% mulai saldo Rp250.000 · Cashback JraPay 10%</small>
          </span>
          <strong>Daftar Gratis </strong>
        </a>
      </section>

      <div className="main-grid main-grid-stacked">
        <section className="panel panel-pad">
          <div className="step-label">Langkah pemesanan</div>

          {(step === "upload" || step === "confirm") && (
            <>
              <h2 className="panel-title mt-2">1. Paste Target</h2>
              <p className="panel-desc">
                Salin lokasi Castle dari Lords Mobile, lalu tempel dengan format
                berikut:
              </p>
              <div className="example-location">
                <div className="example-heading">
                  <b>FORMAT TARGET</b>
                  <span className="example-tag">CONTOH</span>
                </div>
                <code>[Jra]Aicnelav K:1725 X:165 Y:715</code>
              </div>
              <textarea
                value={targetText}
                onChange={(e) => setTargetText(e.target.value)}
                rows={3}
                placeholder="[Guild]Nama K:1725 X:165 Y:715"
                className="w-full rounded-xl border border-slate-600 bg-slate-900 p-4 text-white"
              />
              <button
                type="button"
                className="primary mt-3 w-full"
                onClick={parseTarget}
              >
                Baca Target
              </button>
              {targetRead && (
                <div className="mt-4 rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-200">
                  Target terbaca: [{data.guild}]{data.player} · K:{data.kingdom}{" "}
                  X:{data.x} Y:{data.y}
                </div>
              )}
              <button
                type="button"
                className="secondary mt-3 w-full"
                onClick={() => {
                  if (targetRead) {
                    setAccepted(false);
                    setRulesOpen(true);
                  } else {
                    setNotice("Tempel dan baca target terlebih dahulu.");
                  }
                }}
              >
                Lanjut Pilih Paket
              </button>
            </>
          )}

          {step === "packages" && (
            <>
              <h2 className="panel-title mt-2">3. Pilih paket RSS</h2>

              <p className="panel-desc">
                Tujuan: [{data.guild}]{data.player} · K:{data.kingdom} X:
                {data.x} Y:{data.y}
              </p>

              <div className="product-grid">
                {productsLoading ? (
                  <div className="col-span-full rounded-xl border border-slate-700 p-5 text-center">
                    <Loader2 className="mx-auto mb-2 animate-spin" />
                    <p className="muted text-sm">Memuat daftar produk...</p>
                  </div>
                ) : productsError ? (
                  <div className="col-span-full rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-200">
                    {productsError}

                    <button
                      type="button"
                      onClick={() => void loadProducts(data.kingdom)}
                      className="mt-3 block font-bold underline"
                    >
                      Coba lagi
                    </button>
                  </div>
                ) : products.length === 0 ? (
                  <div className="col-span-full rounded-xl border border-slate-700 p-5 text-center">
                    <p className="muted text-sm">
                      Belum ada produk yang tersedia.
                    </p>
                  </div>
                ) : (
                  products.map((product) => (
                    <button
                      type="button"
                      className="product-card"
                      key={product.code}
                      onClick={() => add(product.code)}
                    >
                      <div className="flex items-center justify-between">
                        <b>{product.name}</b>

                        <ShoppingCart size={17} className="text-emerald-300" />
                      </div>

                      <p className="muted mt-2 text-xs leading-relaxed">
                        {product.description}
                      </p>

                      <div className="product-price">
                        {formatIDR(priceForKingdom(product, data.kingdom))}
                      </div>
                    </button>
                  ))
                )}
              </div>

              <button
                type="button"
                className="secondary mt-3 w-full"
                onClick={() => {
                  setStep("upload");
                  setData(blank);
                  setTargetRead(false);
                }}
              >
                Tambah akun lain
              </button>
            </>
          )}

          {notice && (
            <div className="notice flex items-start gap-2">
              <AlertCircle size={18} className="mt-0.5 shrink-0" />

              <span>{notice}</span>
            </div>
          )}
        </section>

        <aside id="checkout" className="panel panel-pad">
          <div className="flex items-center justify-between">
            <h2 className="panel-title flex items-center gap-2">
              <ShoppingCart className="text-emerald-300" />
              Checkout
            </h2>

            <span className="rounded-full bg-emerald-300/10 px-3 py-1 text-xs font-bold text-emerald-200">
              {items.length} paket
            </span>
          </div>

          <p className="panel-desc">
            Setiap paket dapat memiliki akun tujuan berbeda.
          </p>

          <div className="mt-4 space-y-3">
            {items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-600 p-5 text-center text-sm muted">
                Keranjang masih kosong.
              </div>
            ) : (
              items.map((item, index) => {
                const product = products.find(
                  (p) => p.code === item.productCode,
                );

                if (!product) return null;

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-700 bg-slate-950/35 p-3 text-sm"
                  >
                    <div className="flex justify-between gap-2">
                      <b>
                        #{index + 1} {product.name}
                      </b>

                      {!paymentCreated && (
                        <button
                          type="button"
                          className="text-rose-300"
                          onClick={() =>
                            setItems((old) =>
                              old.filter((x) => x.id !== item.id),
                            )
                          }
                        >
                          Hapus
                        </button>
                      )}
                    </div>

                    <p className="muted mt-1 text-xs">
                      [{item.data.guild}]{item.data.player} · K:
                      {item.data.kingdom} X:{item.data.x} Y:
                      {item.data.y}
                    </p>

                    <b className="mt-2 block text-emerald-300">
                      {formatIDR(priceForKingdom(product, item.data.kingdom))}
                    </b>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-4 space-y-3">
            {!memberProfileLoaded ? <p className="muted text-sm">Memeriksa akun member...</p> : isMember ? <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/5 p-4 text-sm"><strong>Data akun member</strong><p className="mt-1">{buyer.name || "Nama belum diatur"}</p><p>{buyer.whatsapp || "WhatsApp belum diatur"}</p><a className="mt-2 inline-block text-cyan-300 underline" href="/member/profile">Kelola profil</a></div> : <div className="rounded-xl border border-amber-400/30 bg-amber-400/5 p-4 text-sm"><strong>Login diperlukan untuk checkout</strong><p className="mt-1">Kamu tetap bisa memilih paket dan mengisi lokasi. Login member diperlukan sebelum membuat pembayaran.</p><a className="mt-3 inline-block rounded-lg bg-cyan-400 px-4 py-2 font-bold text-slate-950" href="/member/login">Login Member</a></div>}

            <label className="field-label">
              Kode promo (opsional)
              <input
                className="field mt-2 uppercase"
                value={promo}
                disabled={paymentCreated}
                onChange={(e) => {
                  setPromo(e.target.value);
                  setCheckoutDiscount(0);
                  setCheckoutTotal(null);
                  setCheckoutSubtotal(null);
                  setCheckoutTax(null);
                  setAppliedPromo("");
                }}
                placeholder="Masukkan kode promo"
              />
            </label>

            <p className="text-xs text-slate-400">
              {quoteLoading
                ? "Menghitung diskon dan total akhir..."
                : quoteError
                  ? quoteError
                  : "Diskon dan total akhir sudah dihitung sebelum checkout."}
            </p>
          </div>

          <div className="mt-5 rounded-2xl border border-slate-700 bg-slate-950/40 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-extrabold text-white">
                 Metode Pembayaran
              </h3>
              <span className="text-[11px] text-slate-400">
                Pilih sebelum checkout
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={paymentCreated}
                onClick={() => setPaymentMethod("qris")}
                className={`rounded-xl border p-3 text-left transition ${paymentMethod === "qris" ? "border-cyan-300 bg-cyan-300/10" : "border-slate-700 bg-slate-900/60"}`}
              >
                <div className="text-sm font-black text-white">▦ QRIS</div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Scan semua aplikasi
                </div>
              </button>
              <button
                type="button"
                disabled={paymentCreated || !isMember}
                onClick={() => setPaymentMethod("jrapay")}
                className={`rounded-xl border p-3 text-left transition ${paymentMethod === "jrapay" ? "border-emerald-300 bg-emerald-300/10" : "border-slate-700 bg-slate-900/60"} ${!isMember ? "cursor-not-allowed opacity-60" : ""}`}
              >
                <div className="text-sm font-black text-white"> JraPay</div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Saldo: {formatIDR(walletBalance)}
                </div>
                {!isMember && (
                  <div className="mt-1 text-[10px] text-amber-300">
                    Login member untuk memakai
                  </div>
                )}
              </button>
            </div>
            {paymentMethod === "jrapay" && isMember && (
              <div className="mt-3 rounded-lg bg-emerald-300/10 px-3 py-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-emerald-100">
                    Saldo JraPay tersedia
                  </span>
                  <b className="text-emerald-300">{formatIDR(walletBalance)}</b>
                </div>
                {checkoutTotal !== null && walletBalance < checkoutTotal && (
                  <p className="mt-2 text-amber-300">
                    Saldo kurang {formatIDR(checkoutTotal - walletBalance)}.
                    Silakan deposit atau pilih QRIS.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="mt-5 border-t border-slate-700 pt-3">
            <div className="summary-line">
              <span>Subtotal</span>
              <b>{formatIDR(checkoutSubtotal ?? subtotal)}</b>
            </div>

            {checkoutMemberDiscount > 0 && (
              <div className="summary-line text-emerald-300">
                <span>Diskon Member Platinum 15%</span>
                <b>- {formatIDR(checkoutMemberDiscount)}</b>
              </div>
            )}
            {checkoutPromoDiscount > 0 && (
              <div className="summary-line text-emerald-300">
                <span>Diskon promo {appliedPromo}</span>
                <b>- {formatIDR(checkoutPromoDiscount)}</b>
              </div>
            )}

            <div className="summary-line">
              <span>Pajak 2%</span>
              <b>{formatIDR(checkoutTax ?? tax)}</b>
            </div>

            <div className="summary-line border-t border-slate-700 pt-3 text-base text-white">
              <b>Total</b>

              <b className="text-emerald-300">
                {formatIDR(checkoutTotal ?? total)}
              </b>
            </div>
          </div>

          <button
            type="button"
            className="primary mt-4 w-full"
            disabled={
              !items.length ||
              !isMember ||
              busy ||
              paymentCreated ||
              productsLoading ||
              quoteLoading ||
              Boolean(quoteError) ||
              checkoutTotal === null ||
              (paymentMethod === "jrapay" &&
                (!isMember || walletBalance < checkoutTotal))
            }
            onClick={pay}
          >
            {busy
              ? "Memproses..."
              : paymentCreated
                ? "Pesanan Sudah Dibuat"
                : paymentMethod === "jrapay"
                  ? "Bayar dengan JraPay"
                  : "Buat Pesanan & QRIS"}
          </button>

          {paymentCreated && payment && (
            <button
              type="button"
              className="secondary mt-3 w-full"
              onClick={reopenPayment}
            >
              Lihat Status Pembayaran
            </button>
          )}

          <p className="muted mt-3 text-center text-[11px] leading-relaxed">
            {paymentMethod === "jrapay"
              ? "Saldo JraPay dipotong setelah pembayaran berhasil. Pesanan langsung masuk antrean pengiriman."
              : "QRIS dibuat berdasarkan total akhir setelah diskon. Pesanan diteruskan setelah pembayaran terverifikasi."}
          </p>
        </aside>
      </div>

      <div className="cs-widget">
        <div className="cs-bubble">Tanya CS kami aja</div>

        <a
          aria-label="Hubungi CS AJRAGAMING"
          href={
            supportNumber
              ? `https://wa.me/${supportNumber}?text=${encodeURIComponent(
                  "Halo CS AJRAGAMING, saya ingin bertanya tentang pemesanan RSS.",
                )}`
              : "#support"
          }
          target="_blank"
          rel="noreferrer"
          className="leader-avatar"
        >
          <img
            src={supportImage}
            alt="Wajah karakter pemimpin Lords Mobile"
          />

          <span className="online-dot" />
        </a>
      </div>

      {payment && (
        <div className="modal-backdrop">
          <div className="modal">
            {paymentStatus === "paid" ? (
              <>
                <div className="py-5 text-center">
                  <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-emerald-300/30 bg-emerald-300/10">
                    <CheckCircle2 size={48} className="text-emerald-300" />
                  </div>

                  <div className="mt-5 text-sm font-bold uppercase tracking-widest text-emerald-300">
                    Pembayaran terverifikasi
                  </div>

                  <h2 className="mt-2 text-3xl font-black">
                    Pembayaran Berhasil!
                  </h2>

                  <p className="muted mt-3 text-sm">
                    Terima kasih. Pembayaran pesanan kamu sudah kami terima.
                  </p>
                </div>

                <div className="rounded-xl border border-emerald-300/20 bg-emerald-300/5 p-4">
                  <div className="summary-line">
                    <span>Nomor pesanan</span>
                    <b className="text-white">{orderNumber}</b>
                  </div>

                  <div className="summary-line">
                    <span>Total dibayar</span>
                    <b className="text-emerald-300">
                      {formatIDR(payment.totalAmount)}
                    </b>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-blue-300/20 bg-blue-300/5 p-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-blue-200">
                    <Clock size={17} />
                    Status pengiriman
                  </div>

                  <p className="mt-2 text-sm text-white">
                    Pesanan sudah masuk ke antrean pengiriman AJRAGAMING.
                  </p>

                  <p className="muted mt-1 text-xs">
                    Proses pengiriman mengikuti antrean operasional.
                  </p>
                </div>

                <button
                  type="button"
                  className="primary mt-5 w-full"
                  onClick={closePayment}
                >
                  Selesai
                </button>

                <button
                  type="button"
                  className="secondary mt-3 w-full"
                  onClick={newOrder}
                >
                  Buat Pesanan Baru
                </button>
              </>
            ) : paymentStatus === "expired" || paymentStatus === "failed" ? (
              <>
                <div className="py-5 text-center">
                  <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border border-rose-300/30 bg-rose-300/10">
                    <AlertCircle size={46} className="text-rose-300" />
                  </div>

                  <h2 className="mt-5 text-2xl font-black">
                    {paymentStatus === "expired"
                      ? "Pembayaran Kedaluwarsa"
                      : "Pembayaran Gagal"}
                  </h2>

                  <p className="muted mt-3 text-sm">
                    {paymentStatus === "expired"
                      ? "Waktu pembayaran untuk pesanan ini sudah berakhir."
                      : "Pembayaran untuk pesanan ini gagal diproses."}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-600 p-4">
                  <div className="summary-line">
                    <span>Nomor pesanan</span>
                    <b>{orderNumber}</b>
                  </div>

                  <div className="summary-line">
                    <span>Total</span>
                    <b>{formatIDR(payment.totalAmount)}</b>
                  </div>
                </div>

                <a
                  href={
                    supportNumber
                      ? `https://wa.me/${supportNumber}?text=${encodeURIComponent(
                          `Halo CS AJRAGAMING, saya ingin menanyakan pesanan ${orderNumber}. Status pembayaran: ${paymentStatus}.`,
                        )}`
                      : "#support"
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="primary mt-4 block w-full text-center"
                >
                  Hubungi CS
                </a>

                <button
                  type="button"
                  className="secondary mt-3 w-full"
                  onClick={newOrder}
                >
                  Buat Pesanan Baru
                </button>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <div>
                    <div className="step-label">Pembayaran AJRAGAMING</div>

                    <h2 className="mt-1 text-2xl font-black">Scan QRIS</h2>
                  </div>

                  <button
                    type="button"
                    className="secondary !p-2"
                    onClick={closePayment}
                  >
                    <X />
                  </button>
                </div>

                <p className="muted mt-3 text-sm">
                  Nomor pesanan: {orderNumber}
                </p>

                {payment.qrImage ? (
                  <div className="mt-5 rounded-2xl border border-slate-700 bg-slate-900 p-4">
                    <img
                      src={payment.qrImage}
                      alt="QRIS AJRAGAMING"
                      className="mx-auto w-full max-w-[280px]"
                    />
                  </div>
                ) : (
                  <div className="mt-5 rounded-xl border border-slate-600 p-5 text-center">
                    <p className="muted text-sm">Gambar QR tidak tersedia.</p>
                  </div>
                )}

                <div className="mt-5 rounded-xl border border-slate-600 p-4 text-center">
                  <p className="muted text-sm">Total pembayaran</p>

                  <h2 className="mt-1 text-3xl font-black text-emerald-300">
                    {formatIDR(payment.totalAmount)}
                  </h2>
                </div>

                <div className="mt-4 rounded-xl bg-slate-950/40 p-3">
                  <div className="flex items-center gap-2 text-sm">
                    <Clock size={16} />
                    <span>Batas pembayaran:</span>
                  </div>

                  <b className="mt-1 block text-sm text-emerald-300">
                    {payment.expiresAt
                      ? new Date(payment.expiresAt).toLocaleString("id-ID")
                      : "Ikuti waktu pada halaman pembayaran"}
                  </b>
                </div>

                <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-sm text-amber-200">
                  {checkingPayment ? (
                    <Loader2 size={17} className="animate-spin" />
                  ) : (
                    <Clock size={17} />
                  )}

                  <span>
                    {checkingPayment
                      ? "Memeriksa pembayaran..."
                      : "Menunggu konfirmasi pembayaran otomatis."}
                  </span>
                </div>

                {payment.paymentUrl && (
                  <a
                    href={payment.paymentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="primary mt-4 block w-full text-center"
                  >
                    Buka Halaman Pembayaran
                  </a>
                )}

                <button
                  type="button"
                  className="secondary mt-3 w-full"
                  onClick={closePayment}
                >
                  Tutup QRIS
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {ready && rulesOpen && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="flex items-center justify-between">
              <div>
                <div className="step-label">Mohon dibaca</div>

                <h2 className="mt-1 text-2xl font-black">Aturan Pengiriman</h2>
              </div>
            </div>

            <div className="my-5 rounded-2xl border border-amber-400/25 bg-gradient-to-br from-amber-400/10 via-slate-950 to-slate-900 p-4">
              <div className="mb-3 text-center text-3xl">⚠️</div>
              <h3 className="text-center text-lg font-black tracking-wide text-amber-200">
                PENTING! BACA SEBELUM MELANJUTKAN
              </h3>
              <div className="mt-4 space-y-4">
                <section className="overflow-hidden rounded-xl border border-amber-300/20 bg-black/25">
                  <img
                    src="/images/rules-guild-public.jpg"
                    alt="Contoh guild dengan status Public"
                    className="block max-h-52 w-full object-contain bg-black"
                  />
                  <div className="p-3 text-sm leading-relaxed text-slate-200">
                    <strong className="text-amber-200">
                      1. Guild wajib Public.
                    </strong>{" "}
                    Guild harus terbuka (Public), tanpa Application, dan tidak
                    ada batas minimum Might. Pemain harus bisa langsung
                    bergabung.
                  </div>
                </section>
                <section className="overflow-hidden rounded-xl border border-amber-300/20 bg-black/25">
                  <img
                    src="/images/rules-castle-clear.jpg"
                    alt="Contoh area sekitar Castle yang bersih"
                    className="block max-h-52 w-full object-contain bg-black"
                  />
                  <div className="p-3 text-sm leading-relaxed text-slate-200">
                    <strong className="text-amber-200">
                      2. Area sekitar Castle harus bersih.
                    </strong>{" "}
                    Jangan ada bangunan atau objek yang menghalangi area sekitar
                    Castle agar pengiriman dapat dilakukan.
                  </div>
                </section>
                <div className="rule-row">
                  <span className="rule-num">3</span>
                  <span>
                    Dilarang mengganti nama pemain selama proses pengiriman
                    berlangsung.
                  </span>
                </div>
                <div className="rule-row">
                  <span className="rule-num">4</span>
                  <span>
                    Bot RSS dilarang dijadikan R5 sebelum proses pengiriman
                    selesai.
                  </span>
                </div>
                <div className="rule-row">
                  <span className="rule-num">5</span>
                  <span>
                    Jika RSS kurang, jangan keluar dari guild atau pindah
                    lokasi. Screenshot kondisi RSS saat itu dan kirimkan kepada
                    tim AJRAGAMING.
                  </span>
                </div>
                <div className="rule-row">
                  <span className="rule-num">6</span>
                  <span>
                    Pastikan Kingdom dan koordinat X/Y benar sebelum mengirim
                    pesanan. AJRAGAMING melayani KD 1–1959, 1960–1999, dan
                    2001–2011.
                  </span>
                </div>
              </div>
            </div>

            <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-600 bg-slate-950/35 p-3 text-sm leading-relaxed">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-emerald-400"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
              />

              <span>
                Saya telah membaca dan menyetujui seluruh aturan pengiriman
                AJRAGAMING.
              </span>
            </label>

            <button
              type="button"
              disabled={!accepted}
              className="primary mt-4 w-full"
              onClick={() => {
                setRulesOpen(false);
                setStep("packages");
              }}
            >
              SAYA MENGERTI & SETUJU
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
