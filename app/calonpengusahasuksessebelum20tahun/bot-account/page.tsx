"use client";

import { supabase } from "@/lib/supabase";
import { useEffect, useState } from "react";

type BotAccount = {
  id: string;
  customer_id: string;
  nickname: string;
  bot_code: string;
  package: string;
  started_at: string;
  expired_at: string;
  status: string;
  created_at: string;
};

type Customer = {
  id: string;
  name: string;
  phone: string;
};

export default function BotAccountPage() {
  const [bots, setBots] = useState<BotAccount[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [noticeLogs, setNoticeLogs] = useState<{bot_account_id:string;event_key:string;status:string;sent_at:string|null;error:string|null}[]>([]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [iggSort, setIggSort] = useState("none");

  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const [customerId, setCustomerId] = useState("");
  const [nickname, setNickname] = useState("");
  const [botCode, setBotCode] = useState("");
  const [packageName, setPackageName] = useState("1 Bulan");
  const [expiredAt, setExpiredAt] = useState("");

  const [editingBot, setEditingBot] = useState<BotAccount | null>(null);

  async function loadData() {
    setLoading(true);

    const [botResult, customerResult] = await Promise.all([
      supabase
        .from("bot_accounts")
        .select(
          "id, customer_id, nickname, bot_code, package, started_at, expired_at, status, created_at",
        )
        .order("created_at", { ascending: false }),

      supabase
        .from("bot_customers")
        .select("id, name, phone")
        .order("name", { ascending: true }),
    ]);

    if (botResult.error) {
      console.error("BOT ERROR:", botResult.error);
      setBots([]);
    } else {
      setBots(botResult.data ?? []);
    }

    if (customerResult.error) {
      console.error("CUSTOMER ERROR:", customerResult.error);
      setCustomers([]);
    } else {
      setCustomers(customerResult.data ?? []);
    }

    const session = await fetch("/api/admin/bot-notifications", { credentials: "same-origin", cache: "no-store" });
    const sessionJson = await session.json().catch(() => null);
    if (session.ok && sessionJson?.success) setNoticeLogs(sessionJson.data || []);
    setLoading(false);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadData(); }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function resetForm() {
    setCustomerId("");
    setNickname("");
    setBotCode("");
    setPackageName("1 Bulan");
    setExpiredAt("");
    setEditingBot(null);
  }

  function openAddForm() {
    resetForm();
    setShowForm(true);
  }

  function openEditForm(bot: BotAccount) {
    setEditingBot(bot);

    setCustomerId(bot.customer_id);
    setNickname(bot.nickname || "");
    setBotCode(bot.bot_code || "");
    setPackageName(bot.package || "1 Bulan");

    if (bot.expired_at) {
      const date = new Date(bot.expired_at);

      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, "0");
      const day = String(date.getDate()).padStart(2, "0");

      setExpiredAt(`${year}-${month}-${day}`);
    } else {
      setExpiredAt("");
    }

    setShowForm(true);
  }

  async function saveBot(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!customerId) {
      alert("Pilih customer terlebih dahulu.");
      return;
    }

    if (!nickname.trim()) {
      alert("Nama bot wajib diisi.");
      return;
    }

    if (!botCode.trim()) {
      alert("IGG ID wajib diisi.");
      return;
    }

    if (!expiredAt) {
      alert("Tanggal expired wajib diisi.");
      return;
    }

    setSaving(true);

    const expiredDate = new Date(`${expiredAt}T23:59:59`).toISOString();

    // EDIT BOT
    if (editingBot) {
      const { error } = await supabase
        .from("bot_accounts")
        .update({
          customer_id: customerId,
          nickname: nickname.trim(),
          bot_code: botCode.trim(),
          package: packageName,
          expired_at: expiredDate,
        })
        .eq("id", editingBot.id);

      if (error) {
        console.error("EDIT BOT ERROR:", error);
        alert(`Gagal mengedit bot: ${error.message}`);
        setSaving(false);
        return;
      }

      alert("Data bot berhasil diperbarui.");

      resetForm();
      setShowForm(false);
      setSaving(false);

      await loadData();
      return;
    }

    // TAMBAH BOT
    const { error } = await supabase.from("bot_accounts").insert({
      customer_id: customerId,
      nickname: nickname.trim(),
      bot_code: botCode.trim(),
      package: packageName,
      started_at: new Date().toISOString(),
      expired_at: expiredDate,
      status: "active",
    });

    if (error) {
      console.error("ADD BOT ERROR:", error);
      alert(`Gagal menambahkan bot: ${error.message}`);
      setSaving(false);
      return;
    }

    alert("Bot berhasil ditambahkan.");

    resetForm();
    setShowForm(false);
    setSaving(false);

    await loadData();
  }

  function getCustomerPhone(customerId: string) {
    return customers.find((item) => item.id === customerId)?.phone || "Nomor belum tersedia";
  }

  async function sendBotNotice(bot: BotAccount, action: "INFO" | "REMINDER_MANUAL" | "EXPIRED_MANUAL") {
    const label = action === "INFO" ? "informasi bot" : action === "REMINDER_MANUAL" ? "pengingat" : "notifikasi expired";
    if (!confirm(`Kirim ${label} ke ${getCustomerName(bot.customer_id)} (${getCustomerPhone(bot.customer_id)})?`)) return;
    const response = await fetch("/api/admin/bot-notifications", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ botId: bot.id, action }) });
    const result = await response.json();
    alert(response.ok && result.success ? result.message : (result.error || "Gagal mengirim notifikasi."));
    if (response.ok) { const refreshed = await fetch("/api/admin/bot-notifications", { credentials: "same-origin", cache: "no-store" }); const data = await refreshed.json().catch(() => null); if (data?.success) setNoticeLogs(data.data || []); }
  }

  function getCustomerName(customerId: string) {
    const customer = customers.find((item) => item.id === customerId);

    return customer?.name || "Customer tidak ditemukan";
  }

  function getDaysLeft(expiredAt: string) {
    if (!expiredAt) return 0;

    const now = new Date();
    const expired = new Date(expiredAt);

    const diff = expired.getTime() - now.getTime();

    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }

  function getStatus(bot: BotAccount) {
    const days = getDaysLeft(bot.expired_at);

    if (days <= 0) {
      return {
        text: "EXPIRED",
        className: "expired",
      };
    }

    if (days <= 3) {
      return {
        text: `H-${days}`,
        className: "warning",
      };
    }

    if (bot.status === "suspended") {
      return {
        text: "SUSPEND",
        className: "suspended",
      };
    }

    return {
      text: "AKTIF",
      className: "active",
    };
  }

  function formatDate(date: string) {
    if (!date) return "-";

    return new Date(date).toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }

  async function extendBot(bot: BotAccount) {
    const confirmed = confirm(
      `Perpanjang bot "${bot.nickname}" selama 30 hari dari tanggal expired saat ini?\n\nExpired sekarang: ${formatDate(
        bot.expired_at,
      )}`,
    );

    if (!confirmed) return;

    // SELALU HITUNG DARI EXPIRED LAMA
    const currentExpired = new Date(bot.expired_at);

    if (isNaN(currentExpired.getTime())) {
      alert("Tanggal expired bot tidak valid.");
      return;
    }

    const newExpired = new Date(currentExpired);

    newExpired.setDate(newExpired.getDate() + 30);

    const { error } = await supabase
      .from("bot_accounts")
      .update({
        expired_at: newExpired.toISOString(),
        status: "active",
      })
      .eq("id", bot.id);

    if (error) {
      console.error("EXTEND BOT ERROR:", error);
      alert(`Gagal memperpanjang bot: ${error.message}`);
      return;
    }

    alert(
      `Bot berhasil diperpanjang 30 hari.\n\nExpired baru: ${formatDate(
        newExpired.toISOString(),
      )}`,
    );

    await loadData();
  }

  async function deleteBot(bot: BotAccount) {
    const confirmed = confirm(
      `Hapus bot "${bot.nickname}"?\n\nData bot akan dihapus permanen.`,
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("bot_accounts")
      .delete()
      .eq("id", bot.id);

    if (error) {
      console.error("DELETE BOT ERROR:", error);
      alert(`Gagal menghapus bot: ${error.message}`);
      return;
    }

    alert("Bot berhasil dihapus.");

    await loadData();
  }

  // SEARCH + FILTER
  const filteredBots = bots.filter((bot) => {
    const keyword = search.trim().toLowerCase();

    const customerName = getCustomerName(bot.customer_id).toLowerCase();

    const matchesSearch =
      !keyword ||
      bot.nickname?.toLowerCase().includes(keyword) ||
      bot.bot_code?.toLowerCase().includes(keyword) ||
      customerName.includes(keyword);

    const daysLeft = getDaysLeft(bot.expired_at);

    let matchesStatus = true;

    if (statusFilter === "active") {
      matchesStatus = daysLeft > 3 && bot.status !== "suspended";
    }

    if (statusFilter === "warning") {
      matchesStatus = daysLeft > 0 && daysLeft <= 3;
    }

    if (statusFilter === "expired") {
      matchesStatus = daysLeft <= 0;
    }

    if (statusFilter === "suspended") {
      matchesStatus = bot.status === "suspended";
    }

    return matchesSearch && matchesStatus;
  });

  const sortedBots = [...filteredBots].sort((a, b) => {
    if (iggSort === "none") return 0;

    const left = (a.bot_code || "").trim();
    const right = (b.bot_code || "").trim();
    const leftIsNumeric = /^\d+$/.test(left);
    const rightIsNumeric = /^\d+$/.test(right);

    let comparison = 0;
    if (leftIsNumeric && rightIsNumeric) {
      const leftValue = BigInt(left || "0");
      const rightValue = BigInt(right || "0");
      comparison = leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0;
    } else {
      comparison = left.localeCompare(right, "en", { numeric: true });
    }

    return iggSort === "asc" ? comparison : -comparison;
  });

  return (
    <main className="admin-page bot-account-page">
      <div className="admin-container">
        {/* HEADER */}

        <header className="admin-header">
          <div>
            <span className="admin-brand">AJRAGAMING</span>

            <h1>Bot Account</h1>

            <p>Kelola bot, customer, IGG ID, paket dan masa aktif.</p>
          </div>

          <div className="flex flex-wrap gap-2">
            <a href="/calonpengusahasuksessebelum20tahun/bot-renewals" className="admin-back">
              PAKET PERPANJANGAN
            </a>
            <a href="/calonpengusahasuksessebelum20tahun" className="admin-back">
              ADMIN
            </a>
          </div>
        </header>

        {/* BOT MANAGEMENT */}

        <section className="admin-card">
          <div className="admin-card-header">
            <div>
              <span>BOT MANAGEMENT</span>

              <h2>Daftar Bot Account</h2>
            </div>

            <button
              type="button"
              className="admin-primary-button"
              onClick={openAddForm}
            >
              + TAMBAH BOT
            </button>
          </div>

          {/* SEARCH + FILTER */}

          {!loading && bots.length > 0 && (
            <div className="bot-search-filter">
              <div className="bot-search-box">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder=" Cari Nama Bot, IGG ID, atau Customer..."
                />

                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    className="bot-search-clear"
                  >
                    
                  </button>
                )}
              </div>

              <div className="bot-filter-box">
                <select
                  aria-label="Urutkan IGG ID"
                  value={iggSort}
                  onChange={(e) => setIggSort(e.target.value)}
                >
                  <option value="none">Urutan IGG ID</option>
                  <option value="asc">IGG ID: Terkecil ke Terbesar</option>
                  <option value="desc">IGG ID: Terbesar ke Terkecil</option>
                </select>
              </div>

              <div className="bot-filter-box">
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">Semua Bot</option>
                  <option value="active"> Aktif</option>
                  <option value="warning"> H-3 / Warning</option>
                  <option value="expired"> Expired</option>
                  <option value="suspended"> Suspend</option>
                </select>
              </div>
            </div>
          )}

          {/* FORM */}

          {showForm && (
            <div className="bot-form-box">
              <div className="bot-form-title">
                <span>{editingBot ? "" : ""}</span>

                <div>
                  <strong>
                    {editingBot ? "Edit Bot Account" : "Tambah Bot Account"}
                  </strong>

                  <small>
                    {editingBot
                      ? "Perbarui data bot."
                      : "Masukkan data bot baru."}
                  </small>
                </div>
              </div>

              <form onSubmit={saveBot}>
                <div className="bot-form-grid">
                  {/* CUSTOMER */}

                  <div className="bot-input-group">
                    <label>Customer</label>

                    <select
                      value={customerId}
                      onChange={(e) => setCustomerId(e.target.value)}
                      required
                    >
                      <option value="">Pilih customer</option>

                      {customers.map((customer) => (
                        <option key={customer.id} value={customer.id}>
                          {customer.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* NAMA BOT */}

                  <div className="bot-input-group">
                    <label>Nama Bot</label>

                    <input
                      type="text"
                      placeholder="Contoh: AJRA BOT 01"
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      required
                    />
                  </div>

                  {/* IGG ID */}

                  <div className="bot-input-group">
                    <label>IGG ID</label>

                    <input
                      type="text"
                      placeholder="Contoh: 123456789"
                      value={botCode}
                      onChange={(e) => setBotCode(e.target.value)}
                      required
                    />
                  </div>

                  {/* PACKAGE */}

                  <div className="bot-input-group">
                    <label>Package</label>

                    <select
                      value={packageName}
                      onChange={(e) => setPackageName(e.target.value)}
                    >
                      <option value="1 Bulan">1 Bulan</option>
                      <option value="3 Bulan">3 Bulan</option>
                      <option value="6 Bulan">6 Bulan</option>
                      <option value="1 Tahun">1 Tahun</option>
                      <option value="Permanent">Permanent</option>
                    </select>
                  </div>

                  {/* EXPIRED */}

                  <div className="bot-input-group">
                    <label>Tanggal Expired</label>

                    <input
                      type="date"
                      value={expiredAt}
                      onChange={(e) => setExpiredAt(e.target.value)}
                      required
                    />
                  </div>
                </div>

                {/* ACTION */}

                <div className="bot-form-actions">
                  <button
                    type="button"
                    className="bot-cancel-button"
                    onClick={() => {
                      resetForm();
                      setShowForm(false);
                    }}
                  >
                    BATAL
                  </button>

                  <button
                    type="submit"
                    className="admin-primary-button"
                    disabled={saving}
                  >
                    {saving
                      ? "MENYIMPAN..."
                      : editingBot
                        ? " SIMPAN PERUBAHAN"
                        : " SIMPAN BOT"}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TABLE */}

          {loading ? (
            <div className="admin-empty">
              <span></span>

              <strong>Memuat bot...</strong>

              <p>Mengambil data dari database.</p>
            </div>
          ) : bots.length === 0 ? (
            <div className="admin-empty">
              <span className="text-icon">INFO</span>

              <strong>Belum ada bot</strong>

              <p>Klik tombol + TAMBAH BOT untuk membuat bot.</p>
            </div>
          ) : filteredBots.length === 0 ? (
            <div className="admin-empty">
              <span className="text-icon">INFO</span>

              <strong>Bot tidak ditemukan</strong>

              <p>
                Tidak ada bot yang cocok dengan pencarian atau filter saat ini.
              </p>
            </div>
          ) : (
            <div className="customer-table-wrapper">
              <table className="customer-table bot-table">
                <thead>
                  <tr>
                    <th>BOT</th>
                    <th>IGG ID</th>
                    <th>CUSTOMER / WHATSAPP</th>
                    <th>PACKAGE</th>
                    <th>STATUS</th>
                    <th>MULAI</th>
                    <th>EXPIRED</th>
                    <th>SISA</th>
                    <th>ACTION</th>
                  </tr>
                </thead>

                <tbody>
                  {sortedBots.map((bot) => {
                    const status = getStatus(bot);
                    const daysLeft = getDaysLeft(bot.expired_at);

                    return (
                      <tr key={bot.id}>
                        {/* BOT */}

                        <td>
                          <div className="bot-name-cell">
                            <strong>{bot.nickname}</strong>

                            <small>IGG ID: {bot.bot_code}</small>
                          </div>
                        </td>

                        {/* IGG ID */}

                        <td>
                          <strong>{bot.bot_code || "-"}</strong>
                        </td>

                        {/* CUSTOMER */}

                        <td><strong>{getCustomerName(bot.customer_id)}</strong><br /><small>{getCustomerPhone(bot.customer_id)}</small><br /><small>{(() => { const latest=noticeLogs.find((log)=>log.bot_account_id===bot.id); return latest ? `WA ${latest.status.toUpperCase()} · ${latest.event_key}` : "WA belum dikirim"; })()}</small></td>

                        {/* PACKAGE */}

                        <td>
                          <span className="package-badge">
                            {bot.package || "-"}
                          </span>
                        </td>

                        {/* STATUS */}

                        <td>
                          <span
                            className={`customer-status ${status.className}`}
                          >
                            {status.text}
                          </span>
                        </td>

                        {/* MULAI */}

                        <td>{formatDate(bot.started_at)}</td>

                        {/* EXPIRED */}

                        <td>{formatDate(bot.expired_at)}</td>

                        {/* SISA */}

                        <td>
                          <strong
                            className={
                              daysLeft <= 3 ? "days-danger" : "days-normal"
                            }
                          >
                            {daysLeft <= 0 ? "Expired" : `${daysLeft} hari`}
                          </strong>
                        </td>

                        {/* ACTION */}

                        <td>
                          <div className="bot-actions">
                            <button type="button" className="bot-action-extend" onClick={() => sendBotNotice(bot, "INFO")}>KIRIM INFO</button>
                            <button type="button" className="bot-action-extend" onClick={() => sendBotNotice(bot, "REMINDER_MANUAL")}>REMINDER</button>
                            <button type="button" className="bot-action-extend" onClick={() => sendBotNotice(bot, "EXPIRED_MANUAL")}>EXPIRED</button>
                            <button
                              type="button"
                              className="bot-action-extend"
                              onClick={() => extendBot(bot)}
                            >
                              +30 HARI
                            </button>

                            <button
                              type="button"
                              className="admin-primary-button"
                              onClick={() => openEditForm(bot)}
                            >
                              EDIT
                            </button>

                            <button
                              type="button"
                              className="bot-action-delete"
                              onClick={() => deleteBot(bot)}
                            >
                              HAPUS
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
