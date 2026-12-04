import { NextRequest, NextResponse } from "next/server";
import { getPublishedEventByIdOrSlug } from "@/lib/events-data";

function formatIcsUtc(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function escapeIcs(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const event = await getPublishedEventByIdOrSlug(id);
  if (!event) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }

  const startStr = formatIcsUtc(event.startsAt);
  const endFallback = new Date(
    new Date(event.startsAt).getTime() + 4 * 3600_000
  ).toISOString();
  const endStr = formatIcsUtc(event.endsAt || endFallback);
  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL || "https://ticketprom.co.ke";

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TicketProm//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${event.id}@ticketprom.co.ke`,
    `DTSTAMP:${formatIcsUtc(new Date().toISOString())}`,
    `DTSTART:${startStr}`,
    `DTEND:${endStr}`,
    `SUMMARY:${escapeIcs(event.title)}`,
    `LOCATION:${escapeIcs(event.venue)}`,
    `DESCRIPTION:${escapeIcs(event.desc || "")}\\nTickets: ${baseUrl}/events/${event.slug || event.id}`,
    `URL:${baseUrl}/events/${event.slug || event.id}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  return new NextResponse(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${event.slug || event.id}.ics"`,
    },
  });
}
