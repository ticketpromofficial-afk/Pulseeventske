"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { DEFAULT_CMS, type SiteCmsData } from "@/lib/cms";
import BrandLogo from "./BrandLogo";

export default function Footer({ initialCms }: { initialCms?: SiteCmsData }) {
  const [cms, setCms] = useState<SiteCmsData>(initialCms || DEFAULT_CMS);

  useEffect(() => {
    if (initialCms) return;
    fetch("/api/cms")
      .then((r) => r.json())
      .then((d) => {
        if (d?.cms) setCms(d.cms);
      })
      .catch(() => {});
  }, [initialCms]);

  return (
    <footer className="relative z-10 border-t border-[var(--line)] bg-[var(--surface)]/95 backdrop-blur-md no-print">
      <div className="kenya-ribbon" />
      <div className="max-w-[1200px] mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-3 gap-10">
        <div>
          <div className="mb-3">
            <BrandLogo size={30} />
          </div>
          <p className="text-sm text-[var(--mute)] leading-relaxed">
            {cms.footer.tagline}
          </p>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-[var(--ink)] mb-3 uppercase tracking-wider">
            Discover &amp; Host
          </h4>
          <ul className="space-y-2 list-none p-0 text-sm">
            <li>
              <Link href="/events" className="text-[var(--mute)] hover:text-[var(--ink)] no-underline">
                Browse Events
              </Link>
            </li>
            <li>
              <Link href="/my-tickets" className="text-[var(--mute)] hover:text-[var(--ink)] no-underline">
                Find My Tickets
              </Link>
            </li>
            <li>
              <Link href="/login?tab=register" className="text-[var(--mute)] hover:text-[var(--ink)] no-underline">
                Create Organizer Account
              </Link>
            </li>
            <li>
              <Link href="/dashboard?action=create" className="text-[var(--mute)] hover:text-[var(--ink)] no-underline">
                List Your Event
              </Link>
            </li>
            <li>
              <Link href="/#sponsors" className="text-[var(--mute)] hover:text-[var(--ink)] no-underline">
                Get Sponsors
              </Link>
            </li>
            <li>
              <Link href="/dashboard" className="text-[var(--mute)] hover:text-[var(--ink)] no-underline">
                Organizer Hub
              </Link>
            </li>
            <li>
              <Link href="/about" className="text-[var(--mute)] hover:text-[var(--ink)] no-underline">
                About TicketProm
              </Link>
            </li>
          </ul>
        </div>

        <div>
          <h4 className="text-xs font-semibold text-[var(--ink)] mb-3 uppercase tracking-wider">
            Contact
          </h4>
          <p className="text-sm text-[var(--mute)] leading-relaxed">
            {cms.about.contactEmail}
            <br />
            {cms.about.contactPhone}
            <br />
            {cms.about.location}
          </p>
          <div className="flex gap-3 mt-4">
            {cms.footer.socials.map((s) => (
              <a
                key={s.label}
                href={s.url}
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 rounded-full border border-[var(--line)] bg-[var(--bg)] flex items-center justify-center text-xs font-semibold text-[var(--mute)] hover:border-[var(--ink)] hover:text-[var(--ink)] transition-colors no-underline"
              >
                {s.label}
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className="border-t border-[var(--line)] text-center py-5 text-xs text-[var(--mute)]">
        {cms.footer.copyright}
      </div>
    </footer>
  );
}
