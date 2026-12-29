"use client";
import "./giveaway.css";
import { useEffect, useState } from "react";
type Ticket = {
  id: string;
  ticket_number: string;
  participant_name: string;
  whatsapp: string;
  created_at: string;
};
export default function GiveawayPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]),
    [recent, setRecent] = useState<Ticket[]>([]),
    [prizeImages, setPrizeImages] = useState<(string | null)[]>([]),
    [total, setTotal] = useState(0),
    [participants, setParticipants] = useState(0),
    [page, setPage] = useState(1),
    [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(""),
    [matches, setMatches] = useState(0),
    [error, setError] = useState(false);
  const term = search.trim();
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/giveaway/prizes", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((j) => setPrizeImages(j.images || []))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(
      async () => {
        try {
          const res = await fetch(
            "/api/giveaway?" +
              new URLSearchParams({ page: String(page), q: term }),
            { cache: "no-store", signal: controller.signal },
          );
          if (!res.ok) throw new Error();
          const data = await res.json();
          if (controller.signal.aborted) return;
          setTickets(data.tickets);
          setMatches(data.totalTickets);
          if (!term && page === 1) {
            setTotal(data.totalTickets);
            setParticipants(data.totalParticipants);
            setRecent(data.tickets.slice(0, 10));
          }
        } catch {
          if (!controller.signal.aborted) setError(true);
        } finally {
          if (!controller.signal.aborted) setLoading(false);
        }
      },
      term ? 200 : 0,
    );
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [page, term]);
  function navigate(next: number) {
    setPage(next);
    setLoading(true);
    setError(false);
  }
  return (
    <main className="giveaway-page">
      <section className="giveaway-hero">
        <span className="giveaway-kicker">AJRAGAMING PRESENTS</span>
        <h1>
          NEW YEAR
          <br />
          <em>GIVEAWAY</em>
        </h1>
        <p>
          Rayakan akhir tahun bersama AJRAGAMING dan dapatkan kesempatan
          memenangkan hadiah spesial.
        </p>
        <div className="giveaway-prizes">
          <article>
            <strong>5×</strong>
            <span>AKUN LORDS MOBILE</span>
          </article>
          <article>
            <strong>1M</strong>
            <span>GEMS BY GIFT</span>
          </article>
        </div>
        <div className="giveaway-period">PERIODE · 1–31 DESEMBER 2026</div>
        <small>Pengundian malam Tahun Baru · 31 Desember 2026</small>
      </section>
      {
        <section className="giveaway-prize-gallery">
          <div className="giveaway-heading">
            <span>THE PRIZE COLLECTION</span>
            <h2>Hadiah Giveaway</h2>
            <p>Lima kesempatan membawa pulang akun Lords Mobile pilihan.</p>
          </div>
          <div className="giveaway-prize-grid">
            {Array.from({ length: 5 }, (_, i) =>
              prizeImages[i] ? (
                <figure
                  className={`giveaway-prize-card prize-card-${i + 1}`}
                  key={i}
                >
                  <img
                    src={prizeImages[i]!}
                    alt={`Hadiah akun Lords Mobile ${i + 1}`}
                  />
                  <figcaption>
                    PRIZE {String(i + 1).padStart(2, "0")}
                  </figcaption>
                </figure>
              ) : (
                <figure
                  className={`giveaway-prize-card prize-card-${i + 1} prize-placeholder`}
                  key={i}
                >
                  <div className="prize-placeholder-inner">
                    AJRAGAMING
                    <br />
                    ACCOUNT PRIZE
                  </div>
                  <figcaption>
                    PRIZE {String(i + 1).padStart(2, "0")}
                  </figcaption>
                </figure>
              ),
            )}
          </div>
        </section>
      }
      <section className="giveaway-section">
        <div className="giveaway-heading">
          <span>01 / PARTICIPATION</span>
          <h2>Syarat & Ketentuan</h2>
        </div>
        <div className="giveaway-rules">
          <p>
            1. Peserta merupakan customer AJRAGAMING yang memiliki tiket
            giveaway terdaftar.
          </p>
          <p>2. Tiket dicatat secara manual oleh admin AJRAGAMING.</p>
          <p>3. Satu nomor tiket dihitung sebagai satu kesempatan undian.</p>
          <p>
            4. Nama peserta yang sama boleh muncul berkali-kali selama memiliki
            tiket berbeda.
          </p>
          <p>
            5. Tiket tetap menjadi kesempatan undian meskipun peserta pernah
            menang.
          </p>
          <p>
            6. Pengundian dilaksanakan pada malam Tahun Baru, 31 Desember 2026.
          </p>
        </div>
      </section>
      <section className="giveaway-section">
        <div className="giveaway-heading">
          <span>RECENT TICKETS</span>
          <h2>10 Nama Terakhir</h2>
        </div>
        <div className="giveaway-table-wrap">
          <table className="giveaway-table">
            <thead>
              <tr>
                <th>NO. TIKET</th>
                <th>NAMA PESERTA</th>
                <th>WHATSAPP</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((t) => (
                <tr key={t.id}>
                  <td>{t.ticket_number}</td>
                  <td>{t.participant_name}</td>
                  <td>{t.whatsapp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      <section className="giveaway-stats">
        <article>
          <span>TOTAL TIKET</span>
          <strong>{total.toLocaleString("id-ID")}</strong>
        </article>
        <article>
          <span>ENTRI TERCATAT</span>
          <strong>{participants.toLocaleString("id-ID")}</strong>
        </article>
      </section>
      <section className="giveaway-section">
        <div className="giveaway-heading">
          <span>02 / REGISTERED ENTRIES</span>
          <h2>Daftar Tiket Giveaway</h2>
          <p>Nama dan nomor WhatsApp disamarkan untuk menjaga privasi.</p>
        </div>
        <input
          className="giveaway-search"
          type="search"
          disabled={loading && !recent.length && !search && !total}
          aria-label="Cari nomor tiket atau nama peserta"
          placeholder="Cari nomor tiket atau nama peserta..."
          value={search}
          onChange={(e) => {
            const value = e.target.value;
            setSearch(value);
            if (value.trim() !== term) navigate(1);
          }}
        />
        <div className="giveaway-table-wrap">
          <table className="giveaway-table">
            <thead>
              <tr>
                <th>NO. TIKET</th>
                <th>NAMA PESERTA</th>
                <th>WHATSAPP</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={3}>Memuat tiket...</td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={3}>
                    Gagal memuat tiket.{" "}
                    <button onClick={() => location.reload()}>Coba lagi</button>
                  </td>
                </tr>
              ) : tickets.length === 0 ? (
                <tr>
                  <td colSpan={3}>
                    {term
                      ? "Tiket tidak ditemukan."
                      : "Belum ada tiket terdaftar."}
                  </td>
                </tr>
              ) : (
                tickets.map((t) => (
                  <tr key={t.id}>
                    <td>{t.ticket_number}</td>
                    <td>{t.participant_name}</td>
                    <td>{t.whatsapp}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="giveaway-pagination">
          <button
            disabled={loading || page <= 1}
            onClick={() => navigate(page - 1)}
          >
            Sebelumnya
          </button>
          <span>Halaman {page}</span>
          <button
            disabled={loading || page * 50 >= matches}
            onClick={() => navigate(page + 1)}
          >
            Berikutnya
          </button>
        </div>
      </section>
      <footer className="giveaway-footer">
        AJRAGAMING · THANK YOU FOR BEING PART OF OUR JOURNEY
      </footer>
    </main>
  );
}
