import Link from "next/link";
import { botHelpCommands } from "@/lib/catalog";

export const metadata = { title: "Bot Help — List Command | AJRAGAMING" };

export default function BotHelpCommandsPage() {
  return <main className="commerce-page"><div className="commerce-shell">
    <Link href="/produk/bot-help" className="commerce-back">← Kembali ke Bot Help</Link>
    <header className="commerce-heading"><span className="commerce-kicker">PANDUAN PENGGUNAAN</span><h1>LIST COMMAND BOT HELP</h1><p>Gunakan format command sesuai contoh. Pastikan nama bot, Kingdom, dan koordinat sudah benar.</p></header>
    <section className="commerce-panel"><div className="overflow-x-auto"><table className="w-full text-left"><thead><tr><th className="p-3">Command</th><th className="p-3">Keterangan</th></tr></thead><tbody>{botHelpCommands.map(([command, description]) => <tr className="border-t border-slate-700" key={command}><td className="p-3 font-mono font-semibold text-sky-300">{command}</td><td className="p-3">{description}</td></tr>)}</tbody></table></div></section>
  </div></main>;
}
