import { AppShell } from "@/components/app-shell";
import { MarketsBoard } from "@/components/markets-board";
import { listMarkets } from "@/lib/market-data";

export const revalidate = 30;

export default async function MarketsPage() {
  const markets = await listMarkets();

  return (
    <AppShell title="Markets" subtitle="">
      <MarketsBoard markets={markets} />
    </AppShell>
  );
}
