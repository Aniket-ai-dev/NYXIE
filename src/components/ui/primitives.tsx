"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowUpRight, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:
    | "primary"
    | "secondary"
    | "ghost"
    | "danger"
    | "outline"
    | "lemon"
    | "blue"
    | "dark";
  size?: "sm" | "md" | "lg";
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary:
        "bg-[#F4D738] text-[#111111] border-2 border-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FFDB58] font-bold brutal-press",
      secondary:
        "bg-[var(--surface-card)] text-[var(--text-primary)] border-2 border-[var(--border-ink)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[var(--bg-cream)] font-semibold brutal-press",
      outline:
        "bg-transparent text-[var(--text-primary)] border-2 border-[var(--border-ink)] hover:bg-[var(--bg-cream)] font-semibold brutal-press",
      ghost:
        "bg-transparent text-[var(--text-primary)] border-2 border-transparent hover:border-[var(--border-ink)] hover:bg-[var(--bg-cream)] font-semibold",
      danger:
        "bg-[#FF6B6B] text-[#111111] border-2 border-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#FF7A5C] font-bold brutal-press",
      lemon:
        "bg-[#FFDB58] text-[#111111] border-2 border-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#F4D738] font-bold brutal-press",
      blue:
        "bg-[#87CEEB] text-[#111111] border-2 border-[#111111] shadow-[3px_3px_0_#111111] hover:bg-[#69D2E7] font-bold brutal-press",
      dark:
        "bg-[#111111] text-[#FFFDF7] border-2 border-[var(--border-ink)] shadow-[3px_3px_0_#F4D738] hover:bg-[#25252B] font-bold brutal-press",
    };

    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      sm: "min-h-[44px] sm:min-h-[38px] px-3.5 py-1.5 text-xs rounded-xl",
      md: "min-h-[44px] px-4.5 py-2 text-sm rounded-xl",
      lg: "min-h-[48px] px-6 py-2.5 text-sm rounded-xl",
    };

    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center gap-2 transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer whitespace-nowrap",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export function EditorialCard({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "editorial-card rounded-[20px] p-4 sm:p-6 text-[var(--text-primary)]",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function DarkBentoCard({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "bento-dark-card rounded-[20px] p-4 sm:p-6",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export type PastelTone =
  | "yellow"
  | "blue"
  | "lavender"
  | "pink"
  | "salmon"
  | "cyan"
  | "mint";

export const PASTEL_TONE_STYLES: Record<
  PastelTone,
  { bg: string; chipBg: string; dot: string; label: string; hex: string }
> = {
  yellow: {
    bg: "bg-[#FFDB58] text-[#111111]",
    chipBg: "bg-[#FFFDF7] text-[#111111]",
    dot: "bg-[#F4D738]",
    label: "Golden Yellow",
    hex: "#FFDB58",
  },
  blue: {
    bg: "bg-[#87CEEB] text-[#111111]",
    chipBg: "bg-[#FFFDF7] text-[#111111]",
    dot: "bg-[#87CEEB]",
    label: "Sky Blue",
    hex: "#87CEEB",
  },
  lavender: {
    bg: "bg-[#C4A1FF] text-[#111111]",
    chipBg: "bg-[#FFFDF7] text-[#111111]",
    dot: "bg-[#C4A1FF]",
    label: "Neo Lavender",
    hex: "#C4A1FF",
  },
  pink: {
    bg: "bg-[#FFB2EF] text-[#111111]",
    chipBg: "bg-[#FFFDF7] text-[#111111]",
    dot: "bg-[#FFB2EF]",
    label: "Bubblegum Pink",
    hex: "#FFB2EF",
  },
  salmon: {
    bg: "bg-[#FFA07A] text-[#111111]",
    chipBg: "bg-[#FFFDF7] text-[#111111]",
    dot: "bg-[#FF7A5C]",
    label: "Coral Salmon",
    hex: "#FFA07A",
  },
  cyan: {
    bg: "bg-[#A7DBD8] text-[#111111]",
    chipBg: "bg-[#FFFDF7] text-[#111111]",
    dot: "bg-[#69D2E7]",
    label: "Mint Cyan",
    hex: "#A7DBD8",
  },
  mint: {
    bg: "bg-[#BAFCA2] text-[#111111]",
    chipBg: "bg-[#FFFDF7] text-[#111111]",
    dot: "bg-[#BAFCA2]",
    label: "Lime Mint",
    hex: "#BAFCA2",
  },
};

export function PastelCard({
  tone = "lavender",
  href,
  actionLabel,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  tone?: PastelTone;
  href?: string;
  actionLabel?: string;
}) {
  const palette = PASTEL_TONE_STYLES[tone];
  return (
    <div
      className={cn(
        "relative rounded-[20px] border-2 border-[#111111] p-4 sm:p-5 shadow-[3px_3px_0_#111111] transition-transform duration-150",
        palette.bg,
        className
      )}
      {...props}
    >
      {href ? (
        <Link
          href={href}
          aria-label={actionLabel ?? "Open details"}
          className="absolute right-3.5 top-3.5 inline-flex h-9 w-9 items-center justify-center rounded-full border-2 border-[#111111] bg-[#FFFDF7] text-[#111111] shadow-[2px_2px_0_#111111] hover:bg-[#F4D738] transition-colors"
        >
          <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      ) : null}
      {children}
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel = "View mode",
  className,
}: {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
  ariaLabel?: string;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex items-center rounded-xl border-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-1 text-xs font-bold shadow-[2px_2px_0_var(--shadow-ink)]",
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              "min-h-[34px] rounded-lg px-3 py-1 transition-colors cursor-pointer whitespace-nowrap",
              active
                ? "bg-[#F4D738] text-[#111111] border border-[#111111]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            )}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function StripedProgressBar({
  valuePct,
  showLabel = true,
  className,
}: {
  valuePct: number;
  showLabel?: boolean;
  className?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(valuePct)));
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
        className="striped-progress-track h-3 flex-1 overflow-hidden rounded-full"
      >
        <div
          className="striped-progress-fill h-full rounded-full transition-all duration-300"
          style={{ width: `${clamped}%` }}
        />
      </div>
      {showLabel ? (
        <span className="text-xs font-extrabold tabular-nums text-[#111111]">
          {clamped}%
        </span>
      ) : null}
    </div>
  );
}

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "w-full min-h-[44px] rounded-xl border-2 border-[var(--border-ink)] bg-[var(--input-bg)] px-3.5 py-2 text-base sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:bg-[var(--surface-elevated)] focus:shadow-[2px_2px_0_var(--shadow-ink)] focus:outline-none transition-all",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "w-full min-h-[44px] rounded-xl border-2 border-[var(--border-ink)] bg-[var(--input-bg)] px-3.5 py-2 text-base sm:text-sm text-[var(--text-primary)] focus:shadow-[2px_2px_0_var(--shadow-ink)] focus:outline-none transition-all",
      className
    )}
    {...props}
  >
    {children}
  </select>
));
Select.displayName = "Select";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "w-full min-h-[96px] rounded-xl border-2 border-[var(--border-ink)] bg-[var(--input-bg)] p-3.5 text-base sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:shadow-[2px_2px_0_var(--shadow-ink)] focus:outline-none transition-all",
      className
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export function Label({
  className,
  children,
  ...props
}: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return (
    <label
      className={cn(
        "block text-xs font-bold tracking-wide uppercase text-[var(--text-primary)] mb-1.5",
        className
      )}
      {...props}
    >
      {children}
    </label>
  );
}

export function Badge({
  children,
  tone = "neutral",
  className,
}: {
  children: React.ReactNode;
  tone?:
    | "neutral"
    | "brand"
    | "olive"
    | "gold"
    | "danger"
    | "lemon"
    | "lavender"
    | "mint"
    | "salmon"
    | "cyan"
    | "pink"
    | "sky"
    | "dark";
  className?: string;
}) {
  const tones = {
    neutral: "bg-[#F3EDE0] text-[#111111] border-[#111111]",
    brand: "bg-[#111111] text-[#FFFDF7] border-[#111111]",
    olive: "bg-[#BAFCA2] text-[#111111] border-[#111111]",
    gold: "bg-[#FDFD96] text-[#111111] border-[#111111]",
    danger: "bg-[#FF7A5C] text-[#111111] border-[#111111]",
    lemon: "bg-[#F4D738] text-[#111111] border-[#111111]",
    lavender: "bg-[#E3DFF2] text-[#111111] border-[#111111]",
    mint: "bg-[#BAFCA2] text-[#111111] border-[#111111]",
    salmon: "bg-[#FFA07A] text-[#111111] border-[#111111]",
    cyan: "bg-[#A7DBD8] text-[#111111] border-[#111111]",
    pink: "bg-[#FCDFFF] text-[#111111] border-[#111111]",
    sky: "bg-[#87CEEB] text-[#111111] border-[#111111]",
    dark: "bg-[#111111] text-[#FFFDF7] border-[#111111]",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border-[1.5px] px-2.5 py-0.5 text-xs font-bold",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function StatusBanner({
  tone,
  message,
}: {
  tone: "error" | "success" | "info";
  message: string;
}) {
  const styles = {
    error: "border-[#111111] bg-[#FFB2EF] text-[#111111] shadow-[2px_2px_0_#111111]",
    success: "border-[#111111] bg-[#BAFCA2] text-[#111111] shadow-[2px_2px_0_#111111]",
    info: "border-[#111111] bg-[#FDFD96] text-[#111111] shadow-[2px_2px_0_#111111]",
  };
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn("rounded-xl border-2 px-4 py-3 text-sm font-semibold", styles[tone])}
    >
      {message}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="editorial-card rounded-[20px] p-6 sm:p-8 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border-2 border-[#111111] bg-[#FDFD96] shadow-[2px_2px_0_#111111]">
        <span className="h-3.5 w-3.5 rounded-full border-2 border-[#111111] bg-[#FF7A5C]" />
      </div>
      <h3 className="text-base font-bold text-[var(--text-primary)]">
        {title}
      </h3>
      <p className="mt-1.5 text-sm text-[var(--text-secondary)] max-w-md mx-auto">
        {description}
      </p>
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

export function BrutalPromoBanner({
  title,
  subtitle,
  action,
  tone = "mint",
  className,
}: {
  title: string;
  subtitle?: string;
  action: React.ReactNode;
  tone?: PastelTone;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-[18px] border-2 border-[#111111] p-4 shadow-[3px_3px_0_#111111] sm:flex-row sm:items-center sm:justify-between",
        PASTEL_TONE_STYLES[tone].bg,
        className
      )}
    >
      <div className="min-w-0">
        <p className="text-sm font-extrabold leading-snug text-[#111111]">
          {title}
        </p>
        {subtitle ? (
          <p className="mt-0.5 text-xs font-medium text-[#111111]/80">
            {subtitle}
          </p>
        ) : null}
      </div>
      <div className="shrink-0">{action}</div>
    </div>
  );
}

export function BrutalBottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const previousFocusRef = React.useRef<HTMLElement | null>(null);
  const onCloseRef = React.useRef(onClose);
  React.useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  React.useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const getFocusable = () => {
      const root = panelRef.current;
      if (!root) return [] as HTMLElement[];
      return Array.from(
        root.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
    };

    const rafId = window.requestAnimationFrame(() => {
      const focusable = getFocusable();
      (focusable[0] ?? panelRef.current)?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key === "Tab") {
        const focusable = getFocusable();
        if (!focusable.length) {
          e.preventDefault();
          return;
        }
        const first = focusable[0]!;
        const last = focusable[focusable.length - 1]!;
        if (e.shiftKey) {
          if (
            document.activeElement === first ||
            !panelRef.current?.contains(document.activeElement)
          ) {
            e.preventDefault();
            last.focus();
          }
        } else if (
          document.activeElement === last ||
          !panelRef.current?.contains(document.activeElement)
        ) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
      if (previousFocusRef.current?.isConnected) {
        previousFocusRef.current.focus();
      }
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-[#111111]/55"
        onClick={onClose}
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="relative z-10 w-full max-h-[85vh] overflow-y-auto rounded-t-[24px] border-t-2 border-x-2 border-[var(--border-ink)] bg-[var(--surface-card)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-[var(--text-primary)] shadow-[0_-4px_0_var(--shadow-ink)] md:max-w-lg md:rounded-[24px] md:border-2 md:pb-5 md:shadow-[5px_5px_0_var(--shadow-ink)] focus:outline-none"
      >
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[var(--text-muted)]/40 md:hidden" />
        <div className="mb-4 flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold tracking-tight">{title}</h2>
          <button
            type="button"
            aria-label={`Close ${title}`}
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-[var(--border-ink)] bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-[2px_2px_0_var(--shadow-ink)] hover:bg-[#F4D738] hover:text-[#111111] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmButton({
  label = "Delete",
  confirmLabel = "Confirm",
  ariaLabel,
  busy = false,
  onConfirm,
}: {
  label?: string;
  confirmLabel?: string;
  ariaLabel?: string;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  const [armed, setArmed] = React.useState(false);

  if (!armed) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={busy}
        aria-label={ariaLabel ?? label}
        onClick={() => setArmed(true)}
      >
        {label}
      </Button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <Button
        type="button"
        variant="danger"
        size="sm"
        disabled={busy}
        aria-label={`Confirm ${ariaLabel ?? label}`}
        onClick={async () => {
          await onConfirm();
          setArmed(false);
        }}
      >
        {busy ? "Working..." : confirmLabel}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={busy}
        aria-label={`Cancel ${ariaLabel ?? label}`}
        onClick={() => setArmed(false)}
      >
        Cancel
      </Button>
    </span>
  );
}
