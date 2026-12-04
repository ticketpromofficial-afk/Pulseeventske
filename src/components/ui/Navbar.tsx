"use client";

import { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import ThemeToggle from "./ThemeToggle";
import BrandLogo from "./BrandLogo";

const NAV_LINKS = [
  { label: "Events", href: "/events" },
  { label: "My Tickets", href: "/my-tickets" },
  { label: "Get Sponsors", href: "/#sponsors" },
  { label: "List Event", href: "/dashboard?action=create" },
  { label: "Organizers", href: "/dashboard" },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <nav className="fixed top-0 left-0 right-0 z-40 bg-[var(--bg)]/90 backdrop-blur-md border-b border-[var(--line)] no-print">
      <div className="kenya-ribbon" />
      <div className="max-w-[1200px] mx-auto flex items-center justify-between px-4 sm:px-6 h-16">
        <Link href="/" className="flex items-center gap-2.5 no-underline">
          <BrandLogo size={32} />
        </Link>

        {/* Desktop links (public consumer & organizer only — zero admin/staff exposure) */}
        <div className="hidden md:flex items-center gap-6">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-[var(--mute)] hover:text-[var(--ink)] text-sm font-medium transition-colors no-underline"
            >
              {link.label}
            </Link>
          ))}
          <ThemeToggle />
          <Link href="/login?tab=register" className="btn-primary text-xs !py-2 !px-4 !min-h-0">
            Organizer Sign Up
          </Link>
        </div>

        {/* Mobile actions */}
        <div className="md:hidden flex items-center gap-2">
          <ThemeToggle />
          <button
            className="text-[var(--ink)] w-10 h-10 flex items-center justify-center bg-transparent border border-[var(--line)] cursor-pointer rounded-full hover:bg-[var(--surface)] transition"
            onClick={() => setOpen(!open)}
            aria-label={open ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={open}
          >
            {open ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile menu */}
      {open && (
        <div className="md:hidden border-t border-[var(--line)] bg-[var(--bg)] px-6 pb-6 pt-4 flex flex-col gap-3 shadow-lg">
          {NAV_LINKS.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="text-[var(--mute)] hover:text-[var(--ink)] text-base font-medium py-1.5 no-underline"
              onClick={() => setOpen(false)}
            >
              {link.label}
            </Link>
          ))}
          <Link
            href="/login?tab=register"
            className="btn-primary text-sm text-center py-3 mt-2 justify-center"
            onClick={() => setOpen(false)}
          >
            Create Organizer Account
          </Link>
        </div>
      )}
    </nav>
  );
}
