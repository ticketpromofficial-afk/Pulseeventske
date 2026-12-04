import type { Metadata } from "next";
import Navbar from "@/components/ui/Navbar";
import Footer from "@/components/ui/Footer";
import BackButton from "@/components/ui/BackButton";
import { getSiteCms } from "@/lib/cms";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About TicketProm",
  description:
    "Kenya's event ticketing, M-Pesa checkout, and brand sponsorship platform built for organizers and fans.",
  alternates: {
    canonical: "/about",
  },
};

export default async function AboutPage() {
  const cms = await getSiteCms();

  return (
    <>
      <Navbar />
      <main className="pt-24 bg-[var(--bg)] text-[var(--ink)]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 pt-2">
          <BackButton fallbackHref="/" label="Back to home" />
        </div>
        <section className="section">
          <h1
            className="text-3xl md:text-5xl font-extrabold text-center mb-6"
            style={{ fontFamily: "'JetBrains Mono', monospace" }}
          >
            {cms.about.heading}
          </h1>
          <div className="max-w-2xl mx-auto space-y-6 text-[var(--mute)] leading-relaxed">
            <p>{cms.about.subtitle}</p>

            <h2
              className="text-2xl font-bold text-[var(--ink)] pt-4"
              style={{ fontFamily: "'JetBrains Mono', monospace" }}
            >
              {cms.about.missionHeading}
            </h2>
            <p>{cms.about.missionBody}</p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              {cms.about.steps.map((s) => (
                <div key={s.title} className="panel !p-4">
                  <b className="block text-[var(--ink)] text-sm mb-1">{s.title}</b>
                  <span className="text-xs text-[var(--mute)]">{s.body}</span>
                </div>
              ))}
            </div>

            <h2
              className="text-2xl font-bold text-[var(--ink)] pt-4"
              style={{ fontFamily: "'JetBrains Mono', monospace" }}
            >
              Contact Us
            </h2>
            <p>
              📧 {cms.about.contactEmail}
              <br />
              📞 {cms.about.contactPhone}
              <br />
              📍 {cms.about.location}
            </p>
          </div>
        </section>
      </main>
      <Footer initialCms={cms} />
    </>
  );
}
