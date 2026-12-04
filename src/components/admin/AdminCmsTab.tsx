"use client";

import { useState, useEffect } from "react";
import type { SiteCmsData } from "@/lib/cms";

export default function AdminCmsTab({
  cms,
  events,
  onSave,
}: {
  cms: SiteCmsData;
  events: Array<{ id: string; title: string }>;
  onSave: (updated: SiteCmsData) => Promise<void>;
}) {
  const [draft, setDraft] = useState<SiteCmsData>(cms);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(cms);
  }, [cms]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave(draft);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            Site CMS &amp; Platform Configuration
          </h2>
          <p className="text-xs text-[var(--mute)]">
            Control homepage hero, announcement banner, sponsorship copy, partner marquee brands, promotion pricing, FAQs, and platform rules.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="btn text-sm font-bold"
        >
          {saving ? "Publishing Changes…" : "Save & Publish CMS"}
        </button>
      </div>

      {/* Hero & Announcement */}
      <div className="panel !p-5 space-y-4">
        <h3 className="text-base font-bold text-[var(--a)]" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
          1. Hero Section &amp; Announcement Banner
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs text-[var(--mute)] mb-1">Eyebrow Badge</label>
            <input
              value={draft.hero.eyebrow}
              onChange={(e) =>
                setDraft({ ...draft, hero: { ...draft.hero, eyebrow: e.target.value } })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Headline Prefix</label>
            <input
              value={draft.hero.headlinePrefix}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  hero: { ...draft.hero, headlinePrefix: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Headline Gradient Highlight</label>
            <input
              value={draft.hero.headlineHighlight}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  hero: { ...draft.hero, headlineHighlight: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Headline Suffix</label>
            <input
              value={draft.hero.headlineSuffix}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  hero: { ...draft.hero, headlineSuffix: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Featured Takeover Event Override</label>
            <select
              value={draft.hero.takeoverEventId || ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  hero: { ...draft.hero, takeoverEventId: e.target.value },
                })
              }
            >
              <option value="">Auto (highest promo level)</option>
              {events.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.title}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-[var(--mute)] mb-1">Hero Subtitle</label>
            <textarea
              rows={2}
              value={draft.hero.subtitle}
              onChange={(e) =>
                setDraft({ ...draft, hero: { ...draft.hero, subtitle: e.target.value } })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Primary CTA Label</label>
            <input
              value={draft.hero.primaryCta}
              onChange={(e) =>
                setDraft({ ...draft, hero: { ...draft.hero, primaryCta: e.target.value } })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Secondary CTA Label</label>
            <input
              value={draft.hero.secondaryCta}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  hero: { ...draft.hero, secondaryCta: e.target.value },
                })
              }
            />
          </div>
        </div>

        <div className="pt-3 border-t border-[var(--line)] grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
            <input
              type="checkbox"
              className="!w-4 !h-4"
              checked={draft.hero.announcementActive}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  hero: { ...draft.hero, announcementActive: e.target.checked },
                })
              }
            />
            Show Top Announcement Banner
          </label>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Banner Text</label>
            <input
              value={draft.hero.announcementText}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  hero: { ...draft.hero, announcementText: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Banner Link</label>
            <input
              value={draft.hero.announcementHref}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  hero: { ...draft.hero, announcementHref: e.target.value },
                })
              }
            />
          </div>
        </div>
      </div>

      {/* About, Contact & Footer */}
      <div className="panel !p-5 space-y-4">
        <h3 className="text-base font-bold text-[var(--a)]" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
          2. About, Contact &amp; Footer
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">About Heading</label>
            <input
              value={draft.about.heading}
              onChange={(e) =>
                setDraft({ ...draft, about: { ...draft.about, heading: e.target.value } })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Contact Email</label>
            <input
              value={draft.about.contactEmail}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  about: { ...draft.about, contactEmail: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Contact Phone</label>
            <input
              value={draft.about.contactPhone}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  about: { ...draft.about, contactPhone: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Location</label>
            <input
              value={draft.about.location}
              onChange={(e) =>
                setDraft({ ...draft, about: { ...draft.about, location: e.target.value } })
              }
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-[var(--mute)] mb-1">About Description</label>
            <textarea
              rows={2}
              value={draft.about.subtitle}
              onChange={(e) =>
                setDraft({ ...draft, about: { ...draft.about, subtitle: e.target.value } })
              }
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-[var(--mute)] mb-1">Mission Statement</label>
            <textarea
              rows={2}
              value={draft.about.missionBody}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  about: { ...draft.about, missionBody: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Footer Tagline</label>
            <input
              value={draft.footer.tagline}
              onChange={(e) =>
                setDraft({ ...draft, footer: { ...draft.footer, tagline: e.target.value } })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Copyright Line</label>
            <input
              value={draft.footer.copyright}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  footer: { ...draft.footer, copyright: e.target.value },
                })
              }
            />
          </div>
        </div>
      </div>

      {/* Promotion Packages Pricing */}
      <div className="panel !p-5 space-y-4">
        <h3 className="text-base font-bold text-[var(--a)]" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
          3. Promotion Packages (KES)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {draft.promo_packages.map((pkg, idx) => (
            <div key={pkg.id} className="p-4 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm">{pkg.name}</span>
                <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    className="!w-4 !h-4"
                    checked={pkg.active}
                    onChange={(e) => {
                      const next = [...draft.promo_packages];
                      next[idx] = { ...pkg, active: e.target.checked };
                      setDraft({ ...draft, promo_packages: next });
                    }}
                  />
                  Active
                </label>
              </div>
              <div>
                <label className="block text-[11px] text-[var(--mute)] mb-1">Price (KES)</label>
                <input
                  type="number"
                  min={0}
                  value={pkg.price_kes}
                  onChange={(e) => {
                    const next = [...draft.promo_packages];
                    next[idx] = { ...pkg, price_kes: Number(e.target.value) || 0 };
                    setDraft({ ...draft, promo_packages: next });
                  }}
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--mute)] mb-1">Duration (Days)</label>
                <input
                  type="number"
                  min={1}
                  value={pkg.duration_days}
                  onChange={(e) => {
                    const next = [...draft.promo_packages];
                    next[idx] = { ...pkg, duration_days: Number(e.target.value) || 1 };
                    setDraft({ ...draft, promo_packages: next });
                  }}
                />
              </div>
              <div>
                <label className="block text-[11px] text-[var(--mute)] mb-1">
                  Features (one per line)
                </label>
                <textarea
                  rows={3}
                  value={pkg.features.join("\n")}
                  onChange={(e) => {
                    const next = [...draft.promo_packages];
                    next[idx] = {
                      ...pkg,
                      features: e.target.value.split("\n").filter(Boolean),
                    };
                    setDraft({ ...draft, promo_packages: next });
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* FAQs & Platform Operations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="panel !p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[var(--a)]" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
              4. Global FAQs
            </h3>
            <button
              type="button"
              onClick={() =>
                setDraft({
                  ...draft,
                  faqs: [...draft.faqs, { question: "New question?", answer: "Answer here." }],
                })
              }
              className="btn ghost text-xs !py-1.5 !px-3"
            >
              + Add FAQ
            </button>
          </div>
          <div className="space-y-3">
            {draft.faqs.map((faq, idx) => (
              <div key={idx} className="p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] space-y-2">
                <div className="flex gap-2">
                  <input
                    value={faq.question}
                    onChange={(e) => {
                      const next = [...draft.faqs];
                      next[idx] = { ...faq, question: e.target.value };
                      setDraft({ ...draft, faqs: next });
                    }}
                    placeholder="Question"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        faqs: draft.faqs.filter((_, i) => i !== idx),
                      })
                    }
                    className="px-3 rounded-lg bg-red-950/60 text-red-300 border border-red-500/30 text-xs cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={faq.answer}
                  onChange={(e) => {
                    const next = [...draft.faqs];
                    next[idx] = { ...faq, answer: e.target.value };
                    setDraft({ ...draft, faqs: next });
                  }}
                  placeholder="Answer"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="panel !p-5 space-y-4">
          <h3 className="text-base font-bold text-[var(--a)]" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
            5. Platform Controls &amp; Checkout Rules
          </h3>
          <div className="space-y-4">
            <label className="flex items-start gap-3 p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] cursor-pointer">
              <input
                type="checkbox"
                className="!w-4 !h-4 mt-1"
                checked={draft.platform.autoPublishSubmissions}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    platform: { ...draft.platform, autoPublishSubmissions: e.target.checked },
                  })
                }
              />
              <div>
                <div className="text-sm font-semibold">Auto-Publish Public Event Submissions</div>
                <div className="text-xs text-[var(--mute)]">
                  When unchecked, public event submissions enter &ldquo;Pending Review&rdquo; until approved by an Admin.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] cursor-pointer">
              <input
                type="checkbox"
                className="!w-4 !h-4 mt-1"
                checked={draft.platform.allowDemoCheckout}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    platform: { ...draft.platform, allowDemoCheckout: e.target.checked },
                  })
                }
              />
              <div>
                <div className="text-sm font-semibold">Allow Simulated Demo M-Pesa (When Daraja Unset)</div>
                <div className="text-xs text-[var(--mute)]">
                  Disable in strict production to require live Safaricom Daraja credentials.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] cursor-pointer">
              <input
                type="checkbox"
                className="!w-4 !h-4 mt-1"
                checked={draft.platform.enableAbandonedRecovery !== false}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    platform: { ...draft.platform, enableAbandonedRecovery: e.target.checked },
                  })
                }
              />
              <div>
                <div className="text-sm font-semibold">Abandoned Checkout Recovery Nudges</div>
                <div className="text-xs text-[var(--mute)]">
                  Sends a 1-time SMS/email checkout reminder when an unpaid M-Pesa order expires.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-xl bg-[var(--bg)] border border-[var(--line)] cursor-pointer">
              <input
                type="checkbox"
                className="!w-4 !h-4 mt-1"
                checked={draft.platform.maintenanceMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    platform: { ...draft.platform, maintenanceMode: e.target.checked },
                  })
                }
              />
              <div>
                <div className="text-sm font-semibold">Maintenance Banner Mode</div>
                <div className="text-xs text-[var(--mute)]">
                  Displays a maintenance notice across public pages while keeping Admin accessible.
                </div>
              </div>
            </label>

            <div>
              <label className="block text-xs text-[var(--mute)] mb-1">
                Platform Service Fee (%)
              </label>
              <input
                type="number"
                min={0}
                max={25}
                step={0.5}
                value={draft.platform.serviceFeePct}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    platform: {
                      ...draft.platform,
                      serviceFeePct: Math.max(0, Math.min(25, Number(e.target.value) || 0)),
                    },
                  })
                }
              />
            </div>
          </div>
        </div>
      </div>

      {/* Sponsorships & Partners */}
      <div className="panel !p-5 space-y-4">
        <h3 className="text-base font-bold text-[var(--a)]" style={{ fontFamily: "'JetBrains Mono', monospace" }}>
          6. Get Sponsors Copy &amp; Partner Brands Marquee
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Sponsorship Heading</label>
            <input
              value={draft.sponsorship?.heading || ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  sponsorship: { ...draft.sponsorship, heading: e.target.value },
                })
              }
            />
          </div>
          <div>
            <label className="block text-xs text-[var(--mute)] mb-1">Sponsorship CTA Label</label>
            <input
              value={draft.sponsorship?.ctaLabel || ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  sponsorship: { ...draft.sponsorship, ctaLabel: e.target.value },
                })
              }
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs text-[var(--mute)] mb-1">Sponsorship Subtitle</label>
            <textarea
              rows={2}
              value={draft.sponsorship?.subtitle || ""}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  sponsorship: { ...draft.sponsorship, subtitle: e.target.value },
                })
              }
            />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2 border-t border-[var(--line)]">
          {(draft.partners || []).map((partner, idx) => (
            <label
              key={partner.id}
              className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--bg)] border border-[var(--line)] text-xs cursor-pointer"
            >
              <input
                type="checkbox"
                className="!w-4 !h-4"
                checked={partner.active}
                onChange={(e) => {
                  const next = [...(draft.partners || [])];
                  next[idx] = { ...partner, active: e.target.checked };
                  setDraft({ ...draft, partners: next });
                }}
              />
              <span className="font-semibold truncate">{partner.name}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
