"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getSupabaseBrowser } from "@/lib/supabase-browser";

import {
  LayoutDashboard,
  ShoppingBag,
  CreditCard,
  Users,
  LogOut,
  RefreshCw,
  Menu,
  X,
  Search,
  ChevronRight,
  PackageCheck,
  Package,
  TicketPercent,
  Wrench,
  ShieldCheck,
  AlertTriangle,
  Save,
  Activity,
  Wallet,
  Settings,
  TicketCheck,
} from "lucide-react";

// Dashboard rows are heterogeneous Supabase records; keep the dynamic row shape localized.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const money = (value: unknown) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));

const date = (value: unknown) => {
  if (!value) return "-";

  const parsed = new Date(String(value));

  if (Number.isNaN(parsed.getTime())) return "-";

  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(parsed);
};

const nav = [
  { href: "/qolbiajra", label: "Overview", icon: LayoutDashboard },
  { href: "/qolbiajra/orders", label: "Pesanan", icon: ShoppingBag },
  { href: "/qolbiajra/payments", label: "Pembayaran", icon: CreditCard },
  { href: "/qolbiajra/customers", label: "Pelanggan", icon: Users },
  { href: "/qolbiajra/products", label: "Produk & Harga", icon: Package },
  { href: "/qolbiajra/homepage-products", label: "Pengaturan Produk Populer", icon: Package },
  { href: "/qolbiajra/flash-sale", label: "Flash Sale", icon: TicketCheck },
  { href: "/qolbiajra/promos", label: "Kode Diskon", icon: TicketPercent },
  { href: "/qolbiajra/rss-suppliers", label: "RSS Suppliers", icon: PackageCheck },
  { href: "/qolbiajra/maintenance", label: "Maintenance Mode", icon: Wrench },
  { href: "/qolbiajra/worker", label: "Worker Monitor", icon: Activity },
  { href: "/qolbiajra/finance", label: "Keuangan", icon: Wallet },
  { href: "/qolbiajra/settings", label: "Pengaturan", icon: Settings },
];


export default function QolbiAjraDashboard({
  section = "overview",
}: {
  section?: string;
}) {
  const router = useRouter();

  const [data, setData] = useState<Row[]>([]);
  const [stats, setStats] = useState<Row>({});
  const [loading, setLoading] = useState(true);
  const [clockNow, setClockNow] = useState(0);
  useEffect(() => { const timer = window.setInterval(() => setClockNow(Date.now()), 30000); return () => window.clearInterval(timer); }, []);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [busyId, setBusyId] = useState("");

  const [maintenance, setMaintenance] = useState({
    enabled: false,
    title: "Kami Sedang Melakukan Pemeliharaan",
    message:
      "AJRAGAMING sedang menjalani pemeliharaan sistem. Silakan kembali beberapa saat lagi.",
    estimated: "Kami akan segera kembali.",
  });

  const [maintenanceSaving, setMaintenanceSaving] = useState(false);

  // SUPPLIER KEYS
  const [supplierKeys, setSupplierKeys] = useState<Row[]>([]);
  const [supplierInputs, setSupplierInputs] = useState<Record<string, string>>(
    {},
  );
  const [supplierSaving, setSupplierSaving] = useState("");
  const [supplierMessage, setSupplierMessage] = useState("");
  const [supplierLoading, setSupplierLoading] = useState(false);
  const [heartbeats, setHeartbeats] = useState<Row[]>([]);
  const [workerLogs, setWorkerLogs] = useState<Row[]>([]);
  const [financeTransactions, setFinanceTransactions] = useState<Row[]>([]);
  const [generalSettings, setGeneralSettings] = useState({ store_name: "AJRAGAMING", support_whatsapp: "", max_kingdom: 2011, bot_help_max_kingdom: 2012, bot_help_monthly_price: 250000, bot_war_price_week: 10000, bot_war_price_month: 30000, bot_war_trial_duration_minutes: 60, member_enabled: true, member_registration_enabled: true, member_discount_percent: 15, deposit_cashback_percent: 10, minimum_deposit: 20000, member_popup_enabled: true, member_popup_title: "Gabung Member AJRAGAMING", member_popup_message: "Saldo JraPay Rp250.000 membuka diskon RSS Platinum 15%. Cashback deposit 10%.", site_logo_url: "/optimized/ajra-mark.webp", site_favicon_url: "/ajra-favicon.png", site_description: "Solusi kebutuhan Lords Mobile dalam satu tempat.", site_hero_title: "AJRAGAMING", site_hero_subtitle: "Layanan Lords Mobile dalam satu ekosistem.", site_owner_image_url: "/optimized/owner-ajra.webp", site_cs_image_url: "/art-cs.jpg", site_footer_text: "Layanan RSS, bot, jual beli akun, dan dukungan pelanggan.", site_instagram_url: "https://www.instagram.com/ajrastoree/", site_tiktok_url: "https://www.tiktok.com/@ajramarketlm/" });
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [mediaAssets, setMediaAssets] = useState<Row[]>([]);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [siteBanners, setSiteBanners] = useState<Row[]>([]);
  const [sitePromotions, setSitePromotions] = useState<Row[]>([]);
  const [promotionDraft, setPromotionDraft] = useState({ title: "", image_url: "", target_url: "" });
  const [bannerDraft, setBannerDraft] = useState({ title: "", image_url: "", target_url: "", sort_order: 0 });
  const [expenseForm, setExpenseForm] = useState({ category: "Server", amount: "", note: "", spent_at: new Date().toISOString().slice(0, 10) });
  const [expenseSaving, setExpenseSaving] = useState(false);

  // LOAD DATA DASHBOARD
  const load = useCallback(async () => {
    if (section === "supplier-keys") {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch(
        `/api/qolbiajra/data?section=${section === "overview" ? "overview" : section}`,
        { cache: "no-store" },
      );

      if (res.status === 403) {
        router.replace("/qolbiajra/login");
        return;
      }

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || "Gagal memuat data.");
      }

      setData(json.data || json.recent || []);
      setStats(json.stats || {});
      setHeartbeats(json.heartbeats || []);
      setWorkerLogs(json.logs || []);
      setFinanceTransactions(json.transactions || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }, [section, router]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // MAINTENANCE
  useEffect(() => {
    if (section !== "maintenance") return;

    fetch("/api/qolbiajra/maintenance", { cache: "no-store" })
      .then(async (res) => {
        const json = await res.json();

        if (!res.ok) {
          throw new Error(json.error || "Gagal memuat pengaturan.");
        }

        setMaintenance(json.maintenance);
      })
      .catch((e) =>
        setError(e instanceof Error ? e.message : "Gagal memuat pengaturan."),
      );
  }, [section]);

  async function saveMaintenance() {
    setMaintenanceSaving(true);
    setError("");

    try {
      const res = await fetch("/api/qolbiajra/maintenance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(maintenance),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan.");
      }

      setMaintenance(json.maintenance);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal menyimpan.");
    } finally {
      setMaintenanceSaving(false);
    }
  }

  useEffect(() => {
    if (section !== "settings") return;
    fetch("/api/qolbiajra/settings", { cache: "no-store" })
      .then(async (res) => { const json = await res.json(); if (!res.ok) throw new Error(json.error || "Gagal memuat pengaturan."); setGeneralSettings(json.settings); })
      .catch((e) => setError(e instanceof Error ? e.message : "Gagal memuat pengaturan."));
    fetch("/api/admin/media", { cache: "no-store" }).then(r=>r.json()).then(j=>{if(j.success)setMediaAssets(j.data||[]);}).catch(()=>{});
    fetch("/api/admin/homepage-content", { cache: "no-store" }).then(r=>r.json()).then(j=>{if(j.success){setSiteBanners(j.banners||[]);setSitePromotions(j.promotions||[]);}}).catch(()=>{});
  }, [section]);

  async function uploadWebsiteAsset(file?: File) {
    if (!file) return;
    setMediaBusy(true); setError("");
    try {
      const form = new FormData(); form.set("file", file); form.set("alt_text", file.name);
      const response = await fetch("/api/admin/media", { method: "POST", body: form });
      const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.error || "Upload aset gagal.");
      setMediaAssets((old)=>[result.data,...old]);
    } catch (e) { setError(e instanceof Error ? e.message : "Upload aset gagal."); }
    finally { setMediaBusy(false); }
  }

  async function addSiteBanner() {
    setMediaBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/homepage-content", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "banner", ...bannerDraft, is_active: true }) });
      const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.error || "Gagal menyimpan banner.");
      setSiteBanners((old)=>[...old,result.data]); setBannerDraft({title:"",image_url:"",target_url:"",sort_order:siteBanners.length});
    } catch(e) { setError(e instanceof Error ? e.message : "Gagal menyimpan banner."); }
    finally { setMediaBusy(false); }
  }

  async function addSitePromotion() {
    setMediaBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/homepage-content", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "promotion", ...promotionDraft, is_active: true, show_on_first_visit: true }) });
      const result = await response.json(); if (!response.ok || !result.success) throw new Error(result.error || "Gagal menyimpan promosi.");
      setSitePromotions((old)=>[result.data,...old]); setPromotionDraft({title:"",image_url:"",target_url:""});
    } catch(e) { setError(e instanceof Error ? e.message : "Gagal menyimpan promosi."); }
    finally { setMediaBusy(false); }
  }

  async function deleteSitePromotion(id: string) {
    if (!window.confirm("Hapus promosi ini?")) return;
    const response = await fetch("/api/admin/homepage-content", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "promotion", id }) });
    const result = await response.json(); if (!response.ok || !result.success) { setError(result.error || "Gagal menghapus promosi."); return; }
    setSitePromotions((old)=>old.filter((item)=>item.id!==id));
  }

  async function deleteSiteBanner(id: string) {
    if (!window.confirm("Hapus banner ini?")) return;
    const response = await fetch("/api/admin/homepage-content", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "banner", id }) });
    const result = await response.json(); if (!response.ok || !result.success) { setError(result.error || "Gagal menghapus banner."); return; }
    setSiteBanners((old)=>old.filter((item)=>item.id!==id));
  }

  // LOAD SUPPLIER KEYS
  const loadSupplierKeys = useCallback(async () => {
    setSupplierLoading(true);
    setSupplierMessage("");

    try {
      const res = await fetch("/api/qolbiajra/supplier-keys", {
        cache: "no-store",
      });

      if (res.status === 403) {
        router.replace("/qolbiajra/login");
        return;
      }

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || "Gagal mengambil redeem codes.");
      }

      setSupplierKeys(json.data || []);
    } catch (e) {
      setSupplierMessage(
        e instanceof Error ? e.message : "Gagal mengambil redeem codes.",
      );
    } finally {
      setSupplierLoading(false);
    }
  }, [router]);

  useEffect(() => {
    if (section !== "supplier-keys") return;

    const timer = window.setTimeout(() => { void loadSupplierKeys(); }, 0);
    return () => window.clearTimeout(timer);
  }, [section, loadSupplierKeys]);

  // SAVE SUPPLIER KEY
  async function saveSupplierKey(productCode: string) {
    const key = supplierInputs[productCode]?.trim();

    if (!key) {
      setSupplierMessage("Masukkan redeem code terlebih dahulu.");
      return;
    }

    if (
      !window.confirm(
        `Simpan atau ganti redeem code untuk produk ${productCode}?`,
      )
    ) {
      return;
    }

    setSupplierSaving(productCode);
    setSupplierMessage("");

    try {
      const res = await fetch("/api/qolbiajra/supplier-keys", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          product_code: productCode,
          key,
        }),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan key.");
      }

      setSupplierInputs((old) => ({
        ...old,
        [productCode]: "",
      }));

      setSupplierMessage(
        json.warning || `Redeem code produk ${productCode} berhasil disimpan.`,
      );

      await loadSupplierKeys();
    } catch (e) {
      setSupplierMessage(
        e instanceof Error ? e.message : "Gagal menyimpan redeem code.",
      );
    } finally {
      setSupplierSaving("");
    }
  }

  async function saveGeneralSettings() {
    setSettingsSaving(true); setError("");
    try {
      const res = await fetch("/api/qolbiajra/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(generalSettings) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan pengaturan.");
      setGeneralSettings(json.settings);
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal menyimpan pengaturan."); }
    finally { setSettingsSaving(false); }
  }

  async function addExpense() {
    setExpenseSaving(true); setError("");
    try {
      const res = await fetch("/api/qolbiajra/expenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...expenseForm, amount: Number(expenseForm.amount) }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan pengeluaran.");
      setExpenseForm((old) => ({ ...old, amount: "", note: "" }));
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal menyimpan pengeluaran."); }
    finally { setExpenseSaving(false); }
  }

  async function updatePaymentStatus(id: string, status: string) {
    if (status === "paid" && !window.confirm("Konfirmasi bahwa pembayaran benar-benar sudah diterima? Tindakan ini akan memasukkan order ke antrean pengiriman.")) return;
    setBusyId(id); setError("");
    try {
      const res = await fetch("/api/qolbiajra/payments/status", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, status }) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memperbarui pembayaran.");
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal memperbarui pembayaran."); }
    finally { setBusyId(""); }
  }

  // LOGOUT
  async function logout() {
    await getSupabaseBrowser().auth.signOut();

    router.replace("/qolbiajra/login");
    router.refresh();
  }

  // UPDATE ORDER STATUS
  async function updateStatus(id: string, status: string) {
    setBusyId(id);

    try {
      const res = await fetch("/api/qolbiajra/orders/status", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id, status }),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || "Gagal memperbarui status.");
      }

      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memperbarui status.");
    } finally {
      setBusyId("");
    }
  }

  const filtered = data.filter((row) =>
    JSON.stringify(row).toLowerCase().includes(search.toLowerCase()),
  );

  const title =
    section === "orders"
      ? "Manajemen Pesanan"
      : section === "payments"
        ? "Riwayat Pembayaran"
        : section === "customers"
          ? "Data Pelanggan"
          : section === "products"
            ? "Manajemen Produk & Harga"
            : section === "promos"
              ? "Manajemen Kode Diskon"
              : section === "maintenance"
                ? "Maintenance Mode"
                : section === "supplier-keys"
                  ? "Supplier Keys"
                  : section === "worker"
                    ? "Worker Monitoring"
                    : section === "finance"
                      ? "Keuangan AJRAGAMING"
                      : section === "settings"
                        ? "Pengaturan Toko & Member"
                        : "Dashboard Overview";

  const isActive = (href: string) => {
    const currentSection =
      href === "/qolbiajra" ? "overview" : href.split("/").pop();

    return currentSection === section;
  };

  const supplierReady = supplierKeys.filter(
    (item) => item.status === "SIAP",
  ).length;

  return (
    <div className="min-h-screen bg-[#07111f] text-slate-100 md:flex">
      {mobileOpen && (
        <button
          aria-label="Tutup menu"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
        />
      )}

      {/* SIDEBAR */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-800 bg-[#0b1728] p-5 transition-transform md:static md:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs font-bold tracking-[.28em] text-cyan-300">
              AJRAGAMING
            </p>

            <h2 className="mt-1 text-xl font-bold">Control Center</h2>
          </div>

          <button
            onClick={() => setMobileOpen(false)}
            className="md:hidden"
            aria-label="Tutup sidebar"
          >
            <X />
          </button>
        </div>

        <div className="mt-7 grid grid-cols-2 gap-2">
          <Link href="/calonpengusahasuksessebelum20tahun" className="rounded-lg border border-slate-700 px-3 py-2 text-center text-xs text-slate-300 hover:bg-slate-800">Admin Utama</Link>
          <Link href="/calonpengusahasuksessebelum20tahun/giveaway" className="rounded-lg border border-cyan-700 px-3 py-2 text-center text-xs text-cyan-200 hover:bg-slate-800">Giveaway</Link>
        </div>
        <div className="mt-5 space-y-2">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium transition ${
                isActive(item.href)
                  ? "bg-cyan-400 text-slate-950"
                  : "text-slate-400 hover:bg-slate-800 hover:text-white"
              }`}
            >
              <item.icon size={18} />
              {item.label}
              <ChevronRight className="ml-auto" size={15} />
            </Link>
          ))}
        </div>

        <div className="mt-auto rounded-2xl border border-cyan-900/60 bg-cyan-950/30 p-4">
          <p className="text-sm font-semibold text-cyan-200">Panel Pengelola</p>

          <p className="mt-1 text-xs leading-5 text-slate-400">
            Area khusus pengelolaan pesanan AJRAGAMING.
          </p>

          <button
            onClick={logout}
            className="mt-4 flex items-center gap-2 text-sm text-slate-300 hover:text-white"
          >
            <LogOut size={16} />
            Keluar
          </button>
        </div>
      </aside>

      {/* MAIN */}
      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-800 bg-[#07111f]/90 px-4 py-4 backdrop-blur md:px-8">
          <div className="flex items-center gap-3">
            <button
              className="md:hidden"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu"
            >
              <Menu />
            </button>

            <div>
              <p className="text-xs text-slate-500">AJRAGAMING / PANEL</p>
              <h1 className="text-lg font-bold md:text-xl">{title}</h1>
            </div>
          </div>

          <button
            onClick={() => {
              if (section === "supplier-keys") {
                const timer = window.setTimeout(() => { void loadSupplierKeys(); }, 0);
    return () => window.clearTimeout(timer);
              } else {
                void load();
              }
            }}
            className="flex items-center gap-2 rounded-xl border border-slate-700 px-3 py-2 text-sm text-slate-300 hover:border-cyan-500"
          >
            <RefreshCw size={15} />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        </header>

        <div className="p-4 md:p-8">
          {error && (
            <div className="mb-5 rounded-xl border border-red-900 bg-red-950/40 p-3 text-sm text-red-300">
              {error}
            </div>
          )}

          {/* SUPPLIER KEYS */}
          {section === "supplier-keys" ? (
            <section>
              <div className="mb-6 rounded-2xl border border-cyan-900/60 bg-cyan-950/20 p-5">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="text-cyan-300" size={28} />

                  <div>
                    <h2 className="text-lg font-bold">
                      Pengelolaan Supplier Case
                    </h2>

                    <p className="text-sm text-slate-400">
                      Daftar produk diambil otomatis dari Master Produk. Setiap produk memiliki satu redeem code JualanRSS yang berlaku untuk semua Kingdom.
                    </p>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl bg-slate-900/70 p-4">
                    <p className="text-xs text-slate-400">Total Produk</p>
                    <p className="mt-2 text-2xl font-bold">{supplierKeys.length}</p>
                  </div>

                  <div className="rounded-xl bg-slate-900/70 p-4">
                    <p className="text-xs text-slate-400">Key Aktif</p>

                    <p className="mt-2 text-2xl font-bold text-emerald-300">
                      {supplierReady}
                    </p>
                  </div>

                  <div className="col-span-2 rounded-xl bg-slate-900/70 p-4 sm:col-span-1">
                    <p className="text-xs text-slate-400">Batas Penggunaan</p>

                    <p className="mt-2 text-2xl font-bold text-cyan-300">
                      20x / Key
                    </p>
                  </div>
                </div>
              </div>

              <div className="mb-5 rounded-xl border border-amber-900/60 bg-amber-950/20 p-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    size={20}
                    className="mt-0.5 shrink-0 text-amber-300"
                  />

                  <div>
                    <p className="text-sm font-bold text-amber-200">
                      Informasi keamanan
                    </p>

                    <p className="mt-1 text-xs leading-5 text-slate-400">
                      Key dienkripsi sebelum disimpan. Key yang sudah disimpan
                      tidak akan ditampilkan kembali. Penggantian key akan
                      mengatur ulang kuota menjadi 20 penggunaan.
                    </p>
                  </div>
                </div>
              </div>

              {supplierMessage && (
                <div className="mb-5 rounded-xl border border-cyan-900 bg-cyan-950/30 p-4 text-sm text-cyan-200">
                  {supplierMessage}
                </div>
              )}

              {supplierLoading ? (
                <div className="rounded-2xl border border-slate-800 bg-[#0d1b2d] p-10 text-center text-slate-400">
                  Memuat redeem codes...
                </div>
              ) : (
                <div className="grid gap-4 lg:grid-cols-2">
                  {supplierKeys.map((item) => {
                    const code = String(item.product_code);

                    const used = Number(item?.used_uses || 0);
                    const max = Number(item?.max_uses || 20);
                    const remaining = Math.max(0, max - used);

                    const status = item?.status || "BELUM ADA KEY";

                    const statusColor =
                      status === "SIAP"
                        ? "border-emerald-900 bg-emerald-950/30 text-emerald-300"
                        : status === "HABIS"
                          ? "border-red-900 bg-red-950/30 text-red-300"
                          : "border-amber-900 bg-amber-950/30 text-amber-300";

                    return (
                      <div
                        key={code}
                        className="rounded-2xl border border-slate-800 bg-[#0d1b2d] p-5"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-bold tracking-wider text-slate-500">
                              PRODUK {code}
                            </p>

                            <h3 className="mt-1 text-lg font-bold">
                              {item.product_name || `Produk ${code}`}
                            </h3>
                          </div>

                          <span
                            className={`rounded-full border px-3 py-1 text-xs font-bold ${statusColor}`}
                          >
                            {status}
                          </span>
                        </div>

                        <div className="mt-5">
                          <div className="flex justify-between text-sm">
                            <span className="text-slate-400">
                              Penggunaan key
                            </span>

                            <span className="font-bold">
                              {used}/{max}
                            </span>
                          </div>

                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-800">
                            <div
                              className={`h-full rounded-full ${
                                remaining === 0 ? "bg-red-400" : "bg-cyan-400"
                              }`}
                              style={{
                                width: `${Math.min(
                                  100,
                                  max > 0 ? (used / max) * 100 : 0,
                                )}%`,
                              }}
                            />
                          </div>

                          <p className="mt-2 text-xs text-slate-400">
                            Sisa penggunaan:{" "}
                            <span className="font-bold text-cyan-300">
                              {remaining} kali
                            </span>
                          </p>
                        </div>

                        <div className="mt-5">
                          <label
                            htmlFor={`supplier-key-${code}`}
                            className="text-sm font-semibold"
                          >
                            {status === "BELUM ADA KEY"
                              ? "Masukkan Redeem Code"
                              : "Masukkan Redeem Code Pengganti"}
                          </label>

                          <input
                            id={`supplier-key-${code}`}
                            type="password"
                            autoComplete="new-password"
                            value={supplierInputs[code] || ""}
                            onChange={(e) =>
                              setSupplierInputs((old) => ({
                                ...old,
                                [code]: e.target.value,
                              }))
                            }
                            placeholder="Masukkan redeem code JualanRSS..."
                            className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none focus:border-cyan-500"
                          />

                          <button
                            onClick={() => void saveSupplierKey(code)}
                            disabled={
                              supplierSaving === code ||
                              !supplierInputs[code]?.trim()
                            }
                            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-400 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Save size={16} />

                            {supplierSaving === code
                              ? "Menyimpan..."
                              : status === "BELUM ADA KEY"
                                ? "Simpan Redeem Code"
                                : "Ganti Redeem Code"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ) : section === "maintenance" ? (
            /* MAINTENANCE SETTINGS */
            <section className="max-w-3xl rounded-2xl border border-slate-800 bg-[#0d1b2d] p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-bold">Mode Pemeliharaan Toko</h2>

                  <p className="mt-1 text-sm text-slate-400">
                    Saat aktif, pengunjung melihat halaman pemeliharaan dan
                    checkout baru ditolak.
                  </p>
                </div>

                <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-700 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={maintenance.enabled}
                    onChange={(e) =>
                      setMaintenance({
                        ...maintenance,
                        enabled: e.target.checked,
                      })
                    }
                    className="h-5 w-5 accent-cyan-400"
                  />

                  <span
                    className={
                      maintenance.enabled
                        ? "font-bold text-amber-300"
                        : "font-bold text-emerald-300"
                    }
                  >
                    {maintenance.enabled ? "AKTIF" : "NONAKTIF"}
                  </span>
                </label>
              </div>

              <label className="mt-6 block text-sm font-semibold">
                Judul halaman
              </label>

              <input
                value={maintenance.title}
                onChange={(e) =>
                  setMaintenance({ ...maintenance, title: e.target.value })
                }
                maxLength={100}
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none focus:border-cyan-500"
              />

              <label className="mt-5 block text-sm font-semibold">
                Pesan untuk pengunjung
              </label>

              <textarea
                value={maintenance.message}
                onChange={(e) =>
                  setMaintenance({ ...maintenance, message: e.target.value })
                }
                maxLength={500}
                rows={4}
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none focus:border-cyan-500"
              />

              <label className="mt-5 block text-sm font-semibold">
                Informasi perkiraan / keterangan tambahan
              </label>

              <input
                value={maintenance.estimated}
                onChange={(e) =>
                  setMaintenance({
                    ...maintenance,
                    estimated: e.target.value,
                  })
                }
                maxLength={100}
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm outline-none focus:border-cyan-500"
              />

              <div className="mt-6 rounded-xl border border-cyan-900/60 bg-cyan-950/20 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  Preview pesan
                </p>

                <h3 className="mt-2 font-bold text-white">
                  {maintenance.title}
                </h3>

                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">
                  {maintenance.message}
                </p>

                <p className="mt-3 text-sm text-cyan-200">
                  {maintenance.estimated}
                </p>
              </div>

              <button
                onClick={() => void saveMaintenance()}
                disabled={maintenanceSaving}
                className="mt-6 rounded-xl bg-cyan-400 px-5 py-3 text-sm font-bold text-slate-950 disabled:opacity-50"
              >
                {maintenanceSaving ? "Menyimpan..." : "Simpan Pengaturan"}
              </button>
            </section>
          ) : section === "settings" ? (
            <section className="max-w-3xl rounded-2xl border border-slate-800 bg-[#0d1b2d] p-6">
              <h2 className="text-xl font-bold">Pengaturan Toko</h2>
              <p className="mt-1 text-sm text-slate-400">Konfigurasi publik AJRAGAMING. Batas Kingdom dikunci sesuai kebijakan layanan.</p>
              <label className="mt-6 block text-sm font-semibold">Nama toko</label>
              <input value={generalSettings.store_name} onChange={(e) => setGeneralSettings({ ...generalSettings, store_name: e.target.value })} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" />
              <label className="mt-4 block text-sm font-semibold">WhatsApp support</label>
              <input value={generalSettings.support_whatsapp} onChange={(e) => setGeneralSettings({ ...generalSettings, support_whatsapp: e.target.value })} placeholder="628xxxxxxxxxx" className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" />
              <label className="mt-4 block text-sm font-semibold">Rentang Kingdom RSS</label>
              <input value="KD 1–1959 · 1960–1999 · 2001–2011 (KD 2000 tidak tersedia)" disabled className="mt-2 w-full rounded-xl border border-slate-800 bg-slate-900 px-4 py-3 text-slate-400" />
              <div className="mt-8 border-t border-slate-700 pt-6">
                <h3 className="text-lg font-extrabold text-cyan-200">Bot Help Settings</h3>
                <p className="mt-1 text-sm text-slate-400">Harga bulanan dan batas Kingdom dapat diubah tanpa mengedit source code.</p>
                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <label className="text-sm">Maksimum Kingdom Bot Help<input type="number" min="1" max="2012" value={generalSettings.bot_help_max_kingdom} onChange={e=>setGeneralSettings({...generalSettings,bot_help_max_kingdom:Number(e.target.value)})} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
                  <label className="text-sm">Harga Bot Help / bulan (Rp)<input type="number" min="1000" value={generalSettings.bot_help_monthly_price} onChange={e=>setGeneralSettings({...generalSettings,bot_help_monthly_price:Number(e.target.value)})} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
                </div>
              </div>
              <div className="mt-8 border-t border-slate-700 pt-6">
                <h3 className="text-lg font-extrabold text-cyan-200">Bot War Settings</h3>
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <label className="text-sm">Harga 1 minggu (Rp)<input type="number" min="1000" value={generalSettings.bot_war_price_week} onChange={e=>setGeneralSettings({...generalSettings,bot_war_price_week:Number(e.target.value)})} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
                  <label className="text-sm">Harga 1 bulan (Rp)<input type="number" min="1000" value={generalSettings.bot_war_price_month} onChange={e=>setGeneralSettings({...generalSettings,bot_war_price_month:Number(e.target.value)})} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
                  <label className="text-sm">Durasi trial (menit)<input type="number" min="15" max="180" value={generalSettings.bot_war_trial_duration_minutes} onChange={e=>setGeneralSettings({...generalSettings,bot_war_trial_duration_minutes:Number(e.target.value)})} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
                </div>
              </div>
              <div className="mt-8 border-t border-slate-700 pt-6">
                <h3 className="text-lg font-extrabold text-cyan-200">Member Management</h3>
                <p className="mt-1 text-sm text-slate-400">Atur benefit dan popup promosi member. Perubahan disimpan ke Supabase.</p>
                {[ ["Sistem member aktif", "member_enabled"], ["Pendaftaran member dibuka", "member_registration_enabled"], ["Tampilkan popup saat kunjungan pertama", "member_popup_enabled"] ].map(([label,key]) => <label key={key} className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-slate-700 bg-slate-900/60 p-4 text-sm"><span>{label}</span><input type="checkbox" checked={Boolean((generalSettings as Record<string, boolean | string | number | null>)[key])} onChange={e=>setGeneralSettings({...generalSettings,[key]:e.target.checked})} className="h-5 w-5 accent-cyan-400" /></label>)}
                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <label className="text-sm">Diskon RSS Member Platinum (tetap 15%)<input type="number" value={15} readOnly aria-readonly="true" className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 opacity-70" /></label>
                  <label className="text-sm">Cashback deposit member (tetap 10%)<input type="number" value={10} readOnly aria-readonly="true" className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 opacity-70" /></label>
                  <label className="text-sm">Minimum deposit (Rp)<input type="number" min="1000" value={generalSettings.minimum_deposit} onChange={e=>setGeneralSettings({...generalSettings,minimum_deposit:Number(e.target.value)})} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
                </div>
                <label className="mt-4 block text-sm">Judul popup<input value={generalSettings.member_popup_title} onChange={e=>setGeneralSettings({...generalSettings,member_popup_title:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
                <label className="mt-4 block text-sm">Pesan popup<textarea value={generalSettings.member_popup_message} onChange={e=>setGeneralSettings({...generalSettings,member_popup_message:e.target.value})} className="mt-2 min-h-24 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
              </div>
              <div className="mt-8 border-t border-slate-700 pt-6">
                <h3 className="text-lg font-extrabold text-cyan-200">Konten & Aset Website</h3>
                <p className="mt-1 text-sm text-slate-400">Kelola identitas, gambar, deskripsi, dan tautan publik dari satu tempat. Gunakan URL gambar dari Media Library atau path file publik.</p>
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {([["Logo website", "site_logo_url"], ["Favicon", "site_favicon_url"], ["Foto owner", "site_owner_image_url"], ["Foto customer service", "site_cs_image_url"], ["URL Instagram", "site_instagram_url"], ["URL TikTok", "site_tiktok_url"]] as const).map(([label,key]) => <label key={key} className="text-sm">{label}<input value={String(generalSettings[key])} onChange={e=>setGeneralSettings({...generalSettings,[key]:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>)}
                </div>
                <label className="mt-4 block text-sm">Judul utama website<input value={generalSettings.site_hero_title} onChange={e=>setGeneralSettings({...generalSettings,site_hero_title:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
                <label className="mt-4 block text-sm">Subjudul / deskripsi utama<textarea value={generalSettings.site_hero_subtitle} onChange={e=>setGeneralSettings({...generalSettings,site_hero_subtitle:e.target.value})} className="mt-2 min-h-20 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
                <label className="mt-4 block text-sm">Deskripsi website<textarea value={generalSettings.site_description} onChange={e=>setGeneralSettings({...generalSettings,site_description:e.target.value})} className="mt-2 min-h-20 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
                <label className="mt-4 block text-sm">Teks footer<textarea value={generalSettings.site_footer_text} onChange={e=>setGeneralSettings({...generalSettings,site_footer_text:e.target.value})} className="mt-2 min-h-20 w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3" /></label>
              </div>
              <div className="mt-8 border-t border-slate-700 pt-6">
                <h3 className="text-lg font-extrabold text-cyan-200">Media Library</h3>
                <p className="mt-1 text-sm text-slate-400">Upload logo, banner, foto CS, dan aset lainnya. URL aset bisa disalin ke kolom konten di atas.</p>
                <label className="mt-4 inline-flex cursor-pointer items-center rounded-xl border border-blue-400/40 bg-blue-500/15 px-4 py-3 text-sm font-bold text-blue-100">{mediaBusy ? "Memproses..." : "Upload aset gambar"}<input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="sr-only" disabled={mediaBusy} onChange={e=>{void uploadWebsiteAsset(e.target.files?.[0]);e.currentTarget.value="";}} /></label>
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {mediaAssets.slice(0,12).map(asset=><div key={asset.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3"><img src={asset.public_url} alt={asset.alt_text||asset.name} className="h-14 w-14 rounded-lg object-cover"/><div className="min-w-0 flex-1"><b className="block truncate text-sm">{asset.name}</b><input readOnly value={asset.public_url} onFocus={e=>e.currentTarget.select()} className="mt-1 w-full truncate rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-xs" /></div></div>)}
                </div>
              </div>
              <div className="mt-8 border-t border-slate-700 pt-6">
                <h3 className="text-lg font-extrabold text-cyan-200">Banner Homepage</h3>
                <div className="mt-4 grid gap-3 md:grid-cols-2"><input value={bannerDraft.title} onChange={e=>setBannerDraft({...bannerDraft,title:e.target.value})} placeholder="Judul banner" className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3"/><input value={bannerDraft.image_url} onChange={e=>setBannerDraft({...bannerDraft,image_url:e.target.value})} placeholder="URL gambar" className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3"/><input value={bannerDraft.target_url} onChange={e=>setBannerDraft({...bannerDraft,target_url:e.target.value})} placeholder="URL tujuan (opsional)" className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3"/><input type="number" value={bannerDraft.sort_order} onChange={e=>setBannerDraft({...bannerDraft,sort_order:Number(e.target.value)})} placeholder="Urutan" className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3"/></div>
                <button onClick={()=>void addSiteBanner()} disabled={mediaBusy||!bannerDraft.title.trim()||!bannerDraft.image_url.trim()} className="mt-3 rounded-xl bg-blue-500 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">Tambah banner</button>
                <div className="mt-4 space-y-2">{siteBanners.map(banner=><div key={banner.id} className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3"><img src={String(banner.image_url)} alt="" className="h-12 w-20 rounded-lg object-cover"/><div className="min-w-0 flex-1"><b className="block truncate text-sm">{String(banner.title)}</b><small className="text-slate-400">{banner.is_active?"Aktif":"Nonaktif"} · Urutan {String(banner.sort_order??0)}</small></div><button onClick={()=>void deleteSiteBanner(String(banner.id))} className="rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300">Hapus</button></div>)}</div>
              </div>
              <div className="mt-8 border-t border-slate-700 pt-6">
                <h3 className="text-lg font-extrabold text-cyan-200">Popup Promosi Homepage</h3>
                <div className="mt-4 grid gap-3 md:grid-cols-2"><input value={promotionDraft.title} onChange={e=>setPromotionDraft({...promotionDraft,title:e.target.value})} placeholder="Judul promosi" className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3"/><input value={promotionDraft.image_url} onChange={e=>setPromotionDraft({...promotionDraft,image_url:e.target.value})} placeholder="URL gambar promosi" className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3"/><input value={promotionDraft.target_url} onChange={e=>setPromotionDraft({...promotionDraft,target_url:e.target.value})} placeholder="URL tujuan" className="rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 md:col-span-2"/></div>
                <button onClick={()=>void addSitePromotion()} disabled={mediaBusy||!promotionDraft.title.trim()||!promotionDraft.image_url.trim()} className="mt-3 rounded-xl bg-blue-500 px-4 py-3 text-sm font-bold text-white disabled:opacity-50">Tambah popup promosi</button>
                <div className="mt-4 space-y-2">{sitePromotions.map(promo=><div key={promo.id} className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3"><img src={String(promo.image_url)} alt="" className="h-12 w-20 rounded-lg object-cover"/><div className="min-w-0 flex-1"><b className="block truncate text-sm">{String(promo.title)}</b><small className="text-slate-400">{promo.is_active?"Aktif":"Nonaktif"} · {promo.show_on_first_visit?"Popup kunjungan pertama":"Tidak otomatis"}</small></div><button onClick={()=>void deleteSitePromotion(String(promo.id))} className="rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300">Hapus</button></div>)}</div>
              </div>
              <button onClick={() => void saveGeneralSettings()} disabled={settingsSaving} className="mt-6 rounded-xl bg-cyan-400 px-5 py-3 font-bold text-slate-950 disabled:opacity-50">{settingsSaving ? "Menyimpan..." : "Simpan Pengaturan"}</button>
            </section>
          ) : section === "finance" ? (
            <section>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
                {[["Omzet dibayar", money(stats.revenue)], ["HPP / Modal", money(stats.cogs)], ["Laba kotor", money(stats.grossProfit)], ["Biaya operasional", money(stats.expenses)], ["Laba bersih", money(stats.net)]].map(([label, value]) => <div key={label} className="rounded-2xl border border-slate-800 bg-[#0d1b2d] p-5"><p className="text-sm text-slate-400">{label}</p><p className="mt-3 text-2xl font-bold text-cyan-200">{value}</p></div>)}
              </div>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button onClick={() => {
                  const rows = [["Tanggal","Kategori","Catatan","Nominal"], ...data.map((row) => [row.spent_at, row.category, row.note || "", row.amount])];
                  const csv = rows.map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"','""')}"`).join(",")).join("\n");
                  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
                  const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `ajrastore-expenses-${new Date().toISOString().slice(0,10)}.csv`; a.click(); URL.revokeObjectURL(url);
                }} className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:border-cyan-500">Export Pengeluaran</button>
                <button onClick={() => {
                  const rows = [["Tanggal","Nomor Pesanan","Total","Status","Dibayar"], ...financeTransactions.map((row) => [row.created_at, row.order_number, row.total, row.payment_status, row.paid_at || ""])];
                  const csv = rows.map((row) => row.map((value) => `"${String(value ?? "").replaceAll('"','""')}"`).join(",")).join("\n");
                  const blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
                  const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = `ajrastore-transactions-${new Date().toISOString().slice(0,10)}.csv`; a.click(); URL.revokeObjectURL(url);
                }} className="rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:border-cyan-500">Export Transaksi</button>
              </div>
              <div className="mt-6 rounded-2xl border border-slate-800 bg-[#0d1b2d] p-5">
                <h3 className="font-bold">Catat pengeluaran</h3>
                <div className="mt-4 grid gap-3 md:grid-cols-4">
                  <input value={expenseForm.category} onChange={(e) => setExpenseForm({ ...expenseForm, category: e.target.value })} placeholder="Kategori" className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2" />
                  <input value={expenseForm.amount} onChange={(e) => setExpenseForm({ ...expenseForm, amount: e.target.value })} type="number" min="1" placeholder="Nominal Rp" className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2" />
                  <input value={expenseForm.spent_at} onChange={(e) => setExpenseForm({ ...expenseForm, spent_at: e.target.value })} type="date" className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2" />
                  <button onClick={() => void addExpense()} disabled={expenseSaving || !expenseForm.amount} className="rounded-xl bg-cyan-400 px-4 py-2 font-bold text-slate-950 disabled:opacity-50">{expenseSaving ? "Menyimpan..." : "Tambah"}</button>
                </div>
                <input value={expenseForm.note} onChange={(e) => setExpenseForm({ ...expenseForm, note: e.target.value })} placeholder="Catatan (opsional)" className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2" />
              </div>
              <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-800 bg-[#0d1b2d]"><table className="w-full min-w-[600px] text-left text-sm"><thead className="bg-slate-900/70 text-slate-400"><tr><th className="p-4">Tanggal</th><th className="p-4">Kategori</th><th className="p-4">Catatan</th><th className="p-4">Nominal</th></tr></thead><tbody>{filtered.map((row) => <tr key={row.id} className="border-t border-slate-800"><td className="p-4">{row.spent_at}</td><td className="p-4">{row.category}</td><td className="p-4">{row.note || "-"}</td><td className="p-4">{money(row.amount)}</td></tr>)}</tbody></table></div>
            </section>
          ) : section === "worker" ? (
            <section>
              <div className="grid gap-4 md:grid-cols-2">{heartbeats.map((row) => <div key={row.worker_id} className="rounded-2xl border border-slate-800 bg-[#0d1b2d] p-5"><div className="flex items-center justify-between"><h3 className="font-bold">{row.worker_id}</h3><Status value={clockNow > 0 && new Date(row.last_seen_at).getTime() > clockNow - 60000 ? "online" : "offline"} /></div><p className="mt-2 text-sm text-slate-400">Heartbeat: {date(row.last_seen_at)}</p><p className="mt-1 text-sm text-slate-400">Order aktif: {row.current_order_id || "-"}</p></div>)}{heartbeats.length === 0 && <div className="rounded-2xl border border-amber-900/60 bg-amber-950/20 p-5 text-amber-200">Belum ada heartbeat worker. Pastikan migration dan worker sudah dijalankan.</div>}</div>
              <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-800 bg-[#0d1b2d]"><h3 className="p-5 font-bold">Antrean supplier</h3><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-900/70 text-slate-400"><tr><th className="p-4">Job</th><th className="p-4">Order</th><th className="p-4">Status</th><th className="p-4">Dibuat</th><th className="p-4">Error</th></tr></thead><tbody>{data.map((row) => <tr key={row.id} className="border-t border-slate-800"><td className="p-4">{row.id}</td><td className="p-4">{row.order_id}</td><td className="p-4"><Status value={row.state} /></td><td className="p-4">{date(row.created_at)}</td><td className="p-4 text-amber-200">{row.error_message || "-"}</td></tr>)}</tbody></table></div>
              <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-800 bg-[#0d1b2d]"><h3 className="p-5 font-bold">Log supplier terbaru</h3><table className="w-full min-w-[650px] text-left text-sm"><thead className="bg-slate-900/70 text-slate-400"><tr><th className="p-4">Waktu</th><th className="p-4">Order</th><th className="p-4">Event</th><th className="p-4">Detail</th></tr></thead><tbody>{workerLogs.map((row) => <tr key={row.id} className="border-t border-slate-800"><td className="p-4">{date(row.created_at)}</td><td className="p-4">{row.order_id || "-"}</td><td className="p-4">{row.event_type}</td><td className="max-w-md truncate p-4">{JSON.stringify(row.response || {})}</td></tr>)}</tbody></table></div>
            </section>
          ) : section === "overview" ? (
            /* OVERVIEW */
            <>
              <div className="mb-6">
                <p className="text-sm text-slate-400">
                  Ringkasan aktivitas toko
                </p>

                <h2 className="mt-1 text-2xl font-bold">Selamat datang </h2>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  ["Omzet dibayar", money(stats.revenue), "text-cyan-300"],
                  ["Total transaksi", stats.transactions ?? 0, "text-white"],
                  ["Pembayaran berhasil", stats.paid ?? 0, "text-emerald-300"],
                  ["Menunggu pembayaran", stats.pending ?? 0, "text-amber-300"],
                  ["Total pesanan", stats.orders ?? 0, "text-white"],
                  ["Pelanggan", stats.customers ?? 0, "text-white"],
                ].map(([label, value, color]) => (
                  <div
                    key={String(label)}
                    className="rounded-2xl border border-slate-800 bg-[#0d1b2d] p-5"
                  >
                    <p className="text-sm text-slate-400">{label}</p>

                    <p className={`mt-3 text-2xl font-bold ${color}`}>
                      {loading ? "..." : value}
                    </p>
                  </div>
                ))}
              </div>

              <section className="mt-8 overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1b2d]">
                <div className="border-b border-slate-800 p-5">
                  <h3 className="font-bold">Transaksi terbaru</h3>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full min-w-[650px] text-left text-sm">
                    <thead className="bg-slate-900/70 text-slate-400">
                      <tr>
                        <th className="p-4">Nomor</th>
                        <th className="p-4">Pelanggan</th>
                        <th className="p-4">Total</th>
                        <th className="p-4">Status</th>
                        <th className="p-4">Tanggal</th>
                      </tr>
                    </thead>

                    <tbody>
                      {data.map((row) => (
                        <tr key={row.id} className="border-t border-slate-800">
                          <td className="p-4 font-semibold">
                            {row.order_number || row.id}
                          </td>

                          <td className="p-4">{row.customer?.name || "-"}</td>

                          <td className="p-4">{money(row.total)}</td>

                          <td className="p-4">
                            <Status value={row.payment_status} />
                          </td>

                          <td className="p-4 text-slate-400">
                            {date(row.created_at)}
                          </td>
                        </tr>
                      ))}

                      {!loading && data.length === 0 && (
                        <tr>
                          <td
                            colSpan={5}
                            className="p-8 text-center text-slate-500"
                          >
                            Belum ada transaksi.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          ) : (
            /* DATA TABLE */
            <>
              <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm text-slate-400">
                    Data dari database Supabase
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    Menampilkan maksimal 500 data terbaru.
                  </p>
                </div>

                <div className="relative">
                  <Search
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"
                    size={17}
                  />

                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Cari data..."
                    className="w-full rounded-xl border border-slate-700 bg-[#0d1b2d] py-2.5 pl-10 pr-4 text-sm outline-none focus:border-cyan-500 sm:w-72"
                  />
                </div>
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0d1b2d]">
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                    <thead className="bg-slate-900/70 text-slate-400">
                      <tr>
                        {(section === "customers"
                          ? ["Nama", "WhatsApp", "Total Order", "Total Belanja", "Dibuat"]
                          : section === "payments"
                            ? [
                                "Nomor transaksi",
                                "Pelanggan",
                                "WhatsApp",
                                "Total",
                                "Status",
                                "Aksi",
                                "Dibayar",
                                "Dibuat",
                              ]
                            : [
                                "Pesanan",
                                "Pemain",
                                "Kingdom",
                                "Pelanggan",
                                "WhatsApp",
                                "Pembayaran",
                                "Pengiriman",
                                "Dibuat",
                              ]
                        ).map((x) => (
                          <th className="p-4" key={x}>
                            {x}
                          </th>
                        ))}
                      </tr>
                    </thead>

                    <tbody>
                      {filtered.map((row) => (
                        <tr
                          key={row.id}
                          className="border-t border-slate-800 hover:bg-slate-800/30"
                        >
                          {section === "customers" ? (
                            <>
                              <td className="p-4 font-semibold">
                                {row.name || "-"}
                              </td>

                              <td className="p-4">{row.whatsapp || "-"}</td>
                              <td className="p-4">{row.total_orders || 0}</td>
                              <td className="p-4">{money(row.total_spent)}</td>
                              <td className="p-4 text-slate-400">{date(row.created_at)}</td>
                            </>
                          ) : section === "payments" ? (
                            <>
                              <td className="p-4 font-semibold">
                                {row.order_number || row.id}
                              </td>

                              <td className="p-4">
                                {row.customer?.name || "-"}
                              </td>

                              <td className="p-4">
                                {row.customer?.whatsapp || "-"}
                              </td>

                              <td className="p-4">{money(row.total)}</td>

                              <td className="p-4">
                                <Status value={row.payment_status} />
                              </td>
                              <td className="p-4">
                                <select aria-label="Ubah status pembayaran" disabled={busyId === row.id || row.payment_status !== "waiting_payment"} value={row.payment_status} onChange={(e) => void updatePaymentStatus(row.id, e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs">
                                  <option value="waiting_payment">Menunggu</option><option value="paid">Tandai Paid</option><option value="failed">Failed</option><option value="expired">Expired</option>
                                </select>
                              </td>
                              <td className="p-4">{date(row.paid_at)}</td>

                              <td className="p-4 text-slate-400">
                                {date(row.created_at)}
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="p-4 font-semibold">
                                {row.transaction?.order_number || row.id}
                              </td>

                              <td className="p-4">{row.player_name || "-"}</td>

                              <td className="p-4">{row.kingdom || "-"}</td>

                              <td className="p-4">
                                {row.transaction?.customer?.name || "-"}
                              </td>

                              <td className="p-4">
                                {row.transaction?.customer?.whatsapp || "-"}
                              </td>

                              <td className="p-4">
                                <Status
                                  value={row.transaction?.payment_status}
                                />
                              </td>

                              <td className="p-4">
                                <div className="flex items-center gap-2">
                                  <Status value={row.delivery_status} />

                                  <select
                                    aria-label="Ubah status pengiriman"
                                    disabled={busyId === row.id}
                                    value={row.delivery_status || ""}
                                    onChange={(e) =>
                                      void updateStatus(row.id, e.target.value)
                                    }
                                    className="max-w-32 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs"
                                  >
                                    <option value="" disabled>
                                      Ubah...
                                    </option>

                                    <option value="queued">Queued</option>

                                    <option value="processing">
                                      Processing
                                    </option>

                                    <option value="submitted">Submitted</option>

                                    <option value="manual_review">Manual Review</option>

                                    <option value="cancelled">Cancelled</option>
                                  </select>
                                </div>
                              </td>

                              <td className="p-4 text-slate-400">
                                {date(row.created_at)}
                              </td>
                            </>
                          )}
                        </tr>
                      ))}

                      {!loading && filtered.length === 0 && (
                        <tr>
                          <td
                            colSpan={8}
                            className="p-10 text-center text-slate-500"
                          >
                            Tidak ada data yang cocok.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {loading && section !== "supplier-keys" && (
            <p className="mt-4 text-center text-xs text-slate-500">
              Memuat data...
            </p>
          )}

          <div className="mt-6 flex items-center gap-2 text-xs text-slate-500">
            <PackageCheck size={14} />
            Data panel diperbarui saat tombol Refresh ditekan atau halaman
            dibuka.
          </div>
        </div>
      </main>
    </div>
  );
}

function Status({ value }: { value?: unknown }) {
  const status = String(value || "unknown").toLowerCase();

  const color =
    status === "paid" || status === "submitted" || status === "completed" || status === "online" || status === "siap"
      ? "bg-emerald-400/10 text-emerald-300"
      : status === "waiting_payment" || status === "queued"
        ? "bg-amber-400/10 text-amber-300"
        : status === "processing"
          ? "bg-cyan-400/10 text-cyan-300"
          : status === "failed" || status === "expired" || status === "manual_review" || status === "offline" || status === "habis"
            ? "bg-red-400/10 text-red-300"
            : "bg-slate-700 text-slate-300";

  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}
