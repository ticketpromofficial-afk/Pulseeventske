import PulseExactApp from "@/components/PulseExactApp";
import { getSiteCms } from "@/lib/cms";
import { getPublishedEvents } from "@/lib/events-data";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [cms, { events }] = await Promise.all([
    getSiteCms(),
    getPublishedEvents().catch(() => ({ events: [] })),
  ]);
  return <PulseExactApp cms={cms} initialEvents={events} />;
}
