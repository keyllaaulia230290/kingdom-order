"use client";

import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { useEffect, useState } from "react";

type RecentOrder = {
  id: string;
  order_key: string;
  package: string;
  amount: number;
  status: string;
  created_at: string;
};

export default function AdminPage() {
  const [totalCustomer, setTotalCustomer] = useState(0);
  const [totalOrder, setTotalOrder] = useState(0);
  const [activeBots, setActiveBots] = useState(0);
  const [expiringBots, setExpiringBots] = useState(0);

  const [recentOrders, setRecentOrders] = useState<RecentOrder[]>([]);
  const [loadingOrders, setLoadingOrders] = useState(true);

  useEffect(() => {
    async function loadStats() {
      const [customerResult, orderResult, activeBotResult, expiringBotResult] =
        await Promise.all([
          supabase.from("bot_customers").select("*", {
            count: "exact",
            head: true,
          }),

          supabase.from("bot_orders").select("*", {
            count: "exact",
            head: true,
          }),

          supabase
            .from("bot_accounts")
            .select("*", {
              count: "exact",
              head: true,
            })
            .eq("status", "active"),

          supabase
            .from("bot_accounts")
            .select("*", {
              count: "exact",
              head: true,
            })
            .eq("status", "active")
            .gte("expired_at", new Date().toISOString())
            .lte(
              "expired_at",
              new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString(),
            ),
        ]);

      if (customerResult.error) {
        console.error("CUSTOMER ERROR:", customerResult.error);
      }

      if (orderResult.error) {
        console.error("ORDER ERROR:", orderResult.error);
      }

      if (activeBotResult.error) {
        console.error("ACTIVE BOT ERROR:", activeBotResult.error);
      }

      if (expiringBotResult.error) {
        console.error("EXPIRING BOT ERROR:", expiringBotResult.error);
      }

      setTotalCustomer(customerResult.count ?? 0);
      setTotalOrder(orderResult.count ?? 0);
      setActiveBots(activeBotResult.count ?? 0);
      setExpiringBots(expiringBotResult.count ?? 0);
    }

    async function loadRecentOrders() {
      setLoadingOrders(true);

      const { data, error } = await supabase
        .from("bot_orders")
        .select("id, order_key, package, amount, status, created_at")
        .order("created_at", {
          ascending: false,
        })
        .limit(5);

      if (error) {
        console.error("RECENT ORDER ERROR:", error);
        setRecentOrders([]);
      } else {
        setRecentOrders(data ?? []);
      }

      setLoadingOrders(false);
    }

    loadStats();
    loadRecentOrders();
  }, []);

  function formatAmount(amount: number) {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(amount || 0);
  }

  function formatDate(date: string) {
    if (!date) return "-";

    return new Date(date).toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  function getStatus(status: string) {
    if (status === "paid") {
      return {
        text: "PAID",
        className: "active",
      };
    }

    if (status === "pending") {
      return {
        text: "PENDING",
        className: "warning",
      };
    }

    if (
      status === "cancelled" ||
      status === "canceled" ||
      status === "failed"
    ) {
      return {
        text: status.toUpperCase(),
        className: "expired",
      };
    }

    return {
      text: status.toUpperCase(),
      className: "suspended",
    };
  }

  return (
    <main className="admin-page"><div style={{display:"flex",gap:10,flexWrap:"wrap",margin:"12px"}}><a href="/calonpengusahasuksessebelum20tahun/accounts" className="admin-card">ACCOUNT MARKETPLACE</a></div>
      <div className="admin-container">
        {/* HEADER */}
        <header className="admin-header">
          <div>
            <span className="admin-brand">AJRAGAMING</span>

            <h1>Admin Panel</h1>

            <p>Kelola layanan bot dan customer.</p>
          </div>

          <Link href="/"  className="admin-back">
             HOME
          </Link>
        </header>

        {/* STATS */}
        <section className="admin-stats">
          <div className="admin-stat">
            <span className="text-icon">CUST</span>

            <small>TOTAL CUSTOMER</small>

            <strong>{totalCustomer}</strong>
          </div>

          <div className="admin-stat">
            <span className="text-icon">BOT</span>

            <small>BOT AKTIF</small>

            <strong>{activeBots}</strong>
          </div>

          <div className="admin-stat">
            <span></span>

            <small>EXPIRED H-3</small>

            <strong>{expiringBots}</strong>
          </div>

          <div className="admin-stat">
            <span className="text-icon">ORD</span>

            <small>TOTAL ORDER</small>

            <strong>{totalOrder}</strong>
          </div>
        </section>

        {/* MANAGEMENT */}
        <section className="admin-card">
          <div className="admin-card-header">
            <div>
              <span>MANAGEMENT</span>

              <h2>Menu Admin</h2>
            </div>
          </div>

          <div className="admin-menu-grid">
            <Link href="/calonpengusahasuksessebelum20tahun/giveaway" className="admin-menu-item"><span className="text-icon">GW</span><strong>Giveaway</strong><small>Kelola tiket Tahun Baru</small></Link>
            <Link href="/qolbiajra" className="admin-menu-item"><span className="text-icon">RSS</span><strong>Order RSS Admin</strong><small>Kelola member, pesanan dan JraPay</small></Link>
            <Link href="/calonpengusahasuksessebelum20tahun/suppliers" className="admin-menu-item"><span className="text-icon">SUP</span><strong>Supplier & OldCat</strong><small>Supplier settings, voucher dan worker</small></Link>
            <Link href="/calonpengusahasuksessebelum20tahun/whatsapp" className="admin-menu-item"><span className="text-icon">WA</span><strong>WhatsApp Auto Order</strong><small>Percakapan RSS dan handoff admin</small></Link>
            <Link href="/calonpengusahasuksessebelum20tahun/bot-war-trials" className="admin-menu-item"><span className="text-icon">BW</span><strong>Bot War Trial</strong><small>Aktifkan trial gratis 1 jam</small></Link>
            <a
              href="/calonpengusahasuksessebelum20tahun/customer"
              className="admin-menu-item"
            >
              <span className="text-icon">01</span>

              <strong>Customer</strong>

              <small>Data customer & WhatsApp</small>
            </a>

            <a
              href="/calonpengusahasuksessebelum20tahun/bot-account"
              className="admin-menu-item"
            >
              <span className="text-icon">02</span>

              <strong>Bot Account</strong>

              <small>Masa aktif & status bot</small>
            </a>

            <a href="/calonpengusahasuksessebelum20tahun/manual-orders" className="admin-menu-item">
              <span className="text-icon">04</span><strong>Pesanan Manual</strong><small>Checkout dan status pengerjaan</small>
            </a>
            <a href="/calonpengusahasuksessebelum20tahun/all-orders" className="admin-menu-item">
              <span className="text-icon">08</span><strong>Semua Pesanan</strong><small>Gabungan order lama dan baru</small>
            </a>
            <a href="/calonpengusahasuksessebelum20tahun/products" className="admin-menu-item">
              <span className="text-icon">05</span><strong>Product Management</strong><small>Kelola katalog dan status produk</small>
            </a>
            <a href="/calonpengusahasuksessebelum20tahun/media" className="admin-menu-item">
              <span className="text-icon">06</span><strong>Media Manager</strong><small>Upload dan kelola gambar website</small>
            </a>
            <a href="/calonpengusahasuksessebelum20tahun/homepage-content" className="admin-menu-item">
              <span className="text-icon">07</span><strong>Homepage Content</strong><small>Banner slider dan popup promosi</small>
            </a>
            <a
              href="/calonpengusahasuksessebelum20tahun/order"
              className="admin-menu-item"
            >
              <span className="text-icon">03</span>

              <strong>Order</strong>

              <small>Pesanan & pembayaran</small>
            </a>

          </div>
        </section>

        {/* RECENT ORDER */}
        <section className="admin-card">
          <div className="admin-card-header">
            <div>
              <span>RECENT ORDER</span>

              <h2>Order Terbaru</h2>
            </div>

            <a
              href="/calonpengusahasuksessebelum20tahun/order"
              className="admin-back"
            >
              LIHAT SEMUA
            </a>
          </div>

          {loadingOrders ? (
            <div className="admin-empty">
              <span></span>

              <strong>Memuat order...</strong>

              <p>Mengambil order terbaru.</p>
            </div>
          ) : recentOrders.length === 0 ? (
            <div className="admin-empty">
              <span className="text-icon">INFO</span>

              <strong>Belum ada order</strong>

              <p>Order customer akan muncul di sini.</p>
            </div>
          ) : (
            <div className="customer-table-wrapper">
              <table className="customer-table bot-table">
                <thead>
                  <tr>
                    <th>ORDER</th>
                    <th>PACKAGE</th>
                    <th>AMOUNT</th>
                    <th>STATUS</th>
                    <th>TANGGAL</th>
                  </tr>
                </thead>

                <tbody>
                  {recentOrders.map((order) => {
                    const status = getStatus(order.status);

                    return (
                      <tr key={order.id}>
                        <td>
                          <div className="bot-name-cell">
                            <strong>{order.order_key}</strong>

                            <small>{order.id.slice(0, 8)}...</small>
                          </div>
                        </td>

                        <td>
                          <span className="package-badge">
                            {order.package || "-"}
                          </span>
                        </td>

                        <td>
                          <strong>{formatAmount(order.amount)}</strong>
                        </td>

                        <td>
                          <span
                            className={`customer-status ${status.className}`}
                          >
                            {status.text}
                          </span>
                        </td>

                        <td>{formatDate(order.created_at)}</td>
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
