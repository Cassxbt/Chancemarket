import { notFound } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { MarketDetailClient } from "@/components/market-detail-client";
import { getMarketByAddress } from "@/lib/market-data";

export const revalidate = 15;

interface MarketPageProps {
  params: Promise<{ id: string }>;
}

export default async function MarketPage({ params }: MarketPageProps) {
  const { id } = await params;

  // id is the contract address (0x...)
  const address = (id.startsWith("0x") ? id : `0x${id}`) as `0x${string}`;
  const market = await getMarketByAddress(address);

  if (!market) {
    notFound();
  }

  return (
    <AppShell subtitle="" title="">
      <MarketDetailClient market={market} />
    </AppShell>
  );
}
