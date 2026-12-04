import PulseExactApp from "@/components/PulseExactApp";
import { getSiteCms } from "@/lib/cms";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const cms = await getSiteCms();
  return <PulseExactApp cms={cms} />;
}
