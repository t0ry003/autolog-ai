"use client";

import { useEffect, useState } from "react";

interface AnimatedSheetProps {
  open: boolean;
  onClose: () => void;
  /** Desktop max-width class (e.g. "max-w-md", "max-w-2xl", "max-w-3xl") */
  maxWidthClass?: string;
  /** Mobile-only drawer (like account menu) */
  mobileOnly?: boolean;
  children: (closeWithAnim: () => void) => React.ReactNode;
}

/**
 * Reusable accessible modal / bottom sheet with smooth enter & exit animations,
 * click-outside backdrop dismissal, Escape key handling, and body scroll lock.
 */
export function AnimatedSheet({
  open,
  onClose,
  maxWidthClass = "max-w-md",
  mobileOnly = false,
  children,
}: AnimatedSheetProps) {
  const [rendered, setRendered] = useState(open);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setClosing(false);
    } else if (rendered) {
      setClosing(true);
      const t = window.setTimeout(() => {
        setRendered(false);
        setClosing(false);
      }, 210);
      return () => window.clearTimeout(t);
    }
  }, [open, rendered]);

  const requestClose = () => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(() => {
      setRendered(false);
      setClosing(false);
      onClose();
    }, 200);
  };

  useEffect(() => {
    if (!rendered || closing) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rendered, closing]);

  if (!rendered) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className={`fixed inset-0 z-[70] backdrop-blur-sm flex items-end ${
        mobileOnly ? "sm:hidden" : "sm:items-center sm:p-4"
      } justify-center p-0 overflow-y-auto ${
        closing ? "anim-backdrop-out" : "anim-backdrop"
      }`}
      style={{ backgroundColor: "var(--scrim)" }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <div
        className={`w-full ${
          mobileOnly ? "" : maxWidthClass
        } rounded-t-[28px] ${
          mobileOnly ? "rounded-b-none" : "sm:rounded-[24px] max-h-[92vh]"
        } flex flex-col overflow-hidden safe-pb ${
          closing ? "anim-sheet-out" : "anim-sheet"
        }`}
        style={{
          backgroundColor: "var(--surface)",
          color: "var(--label)",
          boxShadow: "var(--shadow-elevated)",
        }}
      >
        {children(requestClose)}
      </div>
    </div>
  );
}
