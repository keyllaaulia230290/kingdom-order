"use client";

import { useEffect, useRef } from "react";

type Drop = { x: number; y: number; size: number; speed: number; drift: number; alpha: number; sway: number };

/** A small, continuous viewport rain overlay. Drops recycle forever without growing the DOM. */
export default function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !ctx) return;

    let width = 0;
    let height = 0;
    let frame = 0;
    let last = 0;
    let drops: Drop[] = [];
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const random = (min: number, max: number) => min + Math.random() * (max - min);

    const makeDrop = (initial = false): Drop => ({
      x: random(0, width),
      y: initial ? random(-height, height) : random(-90, -18),
      size: random(8, 13),
      speed: random(250, 390),
      drift: random(-22, 18),
      alpha: random(0.34, 0.62),
      sway: random(0, Math.PI * 2),
    });

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      const count = Math.max(12, Math.min(24, Math.round(width / 65)));
      drops = Array.from({ length: count }, () => makeDrop(true));
    };

    const draw = (drop: Drop) => {
      const s = drop.size;
      ctx.save();
      ctx.translate(drop.x, drop.y);
      ctx.rotate(-0.18);
      ctx.globalAlpha = drop.alpha;
      const gradient = ctx.createRadialGradient(-s * 0.2, -s * 0.22, 1, 0, 0, s * 0.78);
      gradient.addColorStop(0, "rgba(255,255,255,.98)");
      gradient.addColorStop(0.28, "rgba(207,245,255,.96)");
      gradient.addColorStop(0.72, "rgba(91,190,247,.88)");
      gradient.addColorStop(1, "rgba(40,125,218,.2)");
      ctx.fillStyle = gradient;
      ctx.strokeStyle = "rgba(255,255,255,.72)";
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.9);
      ctx.bezierCurveTo(s * 0.85, -s * 0.05, s * 0.72, s * 0.72, 0, s);
      ctx.bezierCurveTo(-s * 0.72, s * 0.72, -s * 0.85, -s * 0.05, 0, -s * 0.9);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const animate = (time: number) => {
      const dt = last ? Math.min((time - last) / 1000, 0.04) : 0.016;
      last = time;
      ctx.clearRect(0, 0, width, height);
      for (const drop of drops) {
        drop.y += drop.speed * dt;
        drop.x += (drop.drift + Math.sin(time / 650 + drop.sway) * 10) * dt;
        draw(drop);
        if (drop.y > height + 24 || drop.x < -30 || drop.x > width + 30) {
          Object.assign(drop, makeDrop(false));
        }
      }
      frame = window.requestAnimationFrame(animate);
    };

    resize();
    if (!reducedMotion) frame = window.requestAnimationFrame(animate);
    else drops.slice(0, 8).forEach(draw);
    window.addEventListener("resize", resize);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="global-rain-canvas" aria-hidden="true" />;
}
