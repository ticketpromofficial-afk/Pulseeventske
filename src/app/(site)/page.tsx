import PulseExactApp from "@/components/PulseExactApp";
import { getSiteCms } from "@/lib/cms";
import { getPublishedEvents } from "@/lib/events-data";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [cms, { events, source }] = await Promise.all([
    getSiteCms(),
    getPublishedEvents().catch(() => ({ events: [], source: "memory" as const })),
  ]);
  return <PulseExactApp cms={cms} initialEvents={events} dataSource={source} />;
}
