"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

export default function CustomerChrome() {
  const pathname = usePathname();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const admin = pathname.startsWith("/calonpengusahasuksessebelum20tahun");

  useEffect(() => {
    const saved = localStorage.getItem("ajra-theme") === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = saved;
    if (buttonRef.current) buttonRef.current.textContent = saved === "light" ? "🌙 Dark" : "☀ Light";
  }, []);

  function toggle() {
    const current = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const next = current === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("ajra-theme", next);
    if (buttonRef.current) buttonRef.current.textContent = next === "light" ? "🌙 Dark" : "☀ Light";
  }

  if (admin) return null;
  return <button ref={buttonRef} className="ajra-theme-toggle" onClick={toggle} aria-label="Ganti tema">🌙 Dark</button>;
}
