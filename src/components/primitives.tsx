import { useState, useEffect, useRef } from "react";
import { CURRENCIES, type Trip, type State } from "@/lib/store";

export type TripUpd = (fn: (t: Trip) => Trip) => void;
export type StateUpd = (fn: (s: State) => State) => void;

export type ThemeVariant = { primary: string; foreground: string };
export const THEMES: Record<string, { label: string; dark: ThemeVariant; light: ThemeVariant }> = {
  green: {
    label: "Green",
    dark: { primary: "oklch(0.82 0.2 150)", foreground: "oklch(0.13 0 0)" },
    light: { primary: "oklch(0.50 0.2 150)", foreground: "oklch(0.97 0 0)" },
  },
  blue: {
    label: "Blue",
    dark: { primary: "oklch(0.72 0.18 240)", foreground: "oklch(0.13 0 0)" },
    light: { primary: "oklch(0.45 0.18 240)", foreground: "oklch(0.97 0 0)" },
  },
  purple: {
    label: "Purple",
    dark: { primary: "oklch(0.72 0.2 300)", foreground: "oklch(0.13 0 0)" },
    light: { primary: "oklch(0.48 0.2 300)", foreground: "oklch(0.97 0 0)" },
  },
  pink: {
    label: "Pink",
    dark: { primary: "oklch(0.88 0.07 5)", foreground: "oklch(0.13 0 0)" },
    light: { primary: "oklch(0.72 0.12 5)", foreground: "oklch(0.97 0 0)" },
  },
  gold: {
    label: "Gold",
    dark: { primary: "oklch(0.82 0.18 80)", foreground: "oklch(0.13 0 0)" },
    light: { primary: "oklch(0.55 0.18 80)", foreground: "oklch(0.97 0 0)" },
  },
};

export const CHART = [
  "var(--primary)",
  "var(--accent)",
  "oklch(0.65 0.14 200)",
  "oklch(0.75 0.15 30)",
  "oklch(0.68 0.16 50)",
  "oklch(0.65 0.18 260)",
  "oklch(0.7 0.15 80)",
  "oklch(0.55 0.2 320)",
  "oklch(0.5 0.18 20)",
  "oklch(0.7 0 0)",
];

export function SwipeRow({
  onDelete,
  children,
}: {
  onDelete: () => void;
  children: React.ReactNode;
}) {
  const [dx, setDx] = useState(0);
  const startX = useRef(0);
  const dragging = useRef(false);
  const THRESHOLD = 80;

  const onDown = (e: React.PointerEvent) => {
    startX.current = e.clientX;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    setDx(Math.min(0, e.clientX - startX.current));
  };
  const onUp = () => {
    dragging.current = false;
    if (dx < -THRESHOLD) onDelete();
    setDx(0);
  };

  return (
    <div className="relative overflow-hidden rounded-xl">
      <div className="absolute inset-y-0 right-0 flex items-center bg-accent px-5">
        <span className="text-xs font-bold uppercase tracking-widest text-white">Delete</span>
      </div>
      <div
        className={dx === 0 ? "transition-transform duration-200" : ""}
        style={{ transform: `translateX(${dx}px)` }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        {children}
      </div>
    </div>
  );
}

export function useCurrencyRate(currency: string, baseCurrency: string, baseRate: number) {
  const [rate, setRate] = useState<number | null>(null);
  const [fetching, setFetching] = useState(false);

  useEffect(() => {
    if (currency === baseCurrency && baseRate > 0) {
      setRate(null);
      return;
    }
    if (currency === "SGD") {
      setRate(1);
      return;
    }
    setRate(null);
    setFetching(true);
    const cur = currency.toLowerCase();
    const primary = `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${cur}.json`;
    const fallback = `https://latest.currency-api.pages.dev/v1/currencies/${cur}.json`;
    fetch(primary)
      .catch(() => fetch(fallback))
      .then((r) => r.json())
      .then((data: Record<string, Record<string, number>>) => {
        const r = data[cur]?.["sgd"];
        setRate(r ? Math.round(r * 10000) / 10000 : null);
      })
      .catch(() => setRate(null))
      .finally(() => setFetching(false));
  }, [currency, baseCurrency, baseRate]);

  const effectiveRate =
    currency === "SGD" ? 1 : currency === baseCurrency && baseRate > 0 ? baseRate : (rate ?? 0);
  return { fetchedRate: rate, fetching, effectiveRate };
}

export function Input({
  value,
  onChange,
  onBlur,
  placeholder,
  type = "text",
  className = "",
}: {
  value: string | number;
  onChange: (v: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  type?: string;
  className?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      placeholder={placeholder}
      className={`w-full min-w-0 rounded-xl border bg-muted px-3 py-2.5 text-sm outline-none focus:border-primary ${className}`}
    />
  );
}

export function Sheet({
  onClose,
  children,
  className = "p-5 pb-8",
  style,
  z = "z-40",
}: {
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  z?: string;
}) {
  return (
    <div
      className={`fixed inset-0 ${z} flex items-end bg-background/70 backdrop-blur-sm animate-in fade-in`}
      onClick={onClose}
    >
      <div
        className={`mx-auto w-full max-w-md rounded-t-[2rem] border-t bg-background animate-in slide-in-from-bottom duration-300 ${className}`}
        style={style}
        onClick={(e) => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

export function RateHint({
  fetching,
  rate,
  currency,
}: {
  fetching: boolean;
  rate: number | null;
  currency: string;
}) {
  if (currency === "SGD") return null;
  return (
    <p className="font-mono text-xs text-muted-foreground">
      {fetching ? "fetching rate..." : rate ? `1 ${currency} = ${rate} SGD` : "rate unavailable"}
    </p>
  );
}

export function CurrencySelect({
  value,
  onChange,
  className = "rounded-xl border bg-muted px-2 text-sm outline-none focus:border-primary",
}: {
  value: string;
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={className}>
      {CURRENCIES.map((c) => (
        <option key={c} className="bg-background">
          {c}
        </option>
      ))}
    </select>
  );
}
