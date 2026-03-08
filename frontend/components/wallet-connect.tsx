"use client";

import { ConnectButton, useActiveAccount } from "thirdweb/react";
import { shortHash } from "@/lib/format";
import { activeChain, thirdwebClient } from "@/lib/onchain";

export function WalletConnect() {
  const activeAccount = useActiveAccount();

  if (!thirdwebClient) {
    return <span className="status-chip">Wallet: config missing</span>;
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
      {activeAccount ? (
        <span className="status-chip">{shortHash(activeAccount.address)}</span>
      ) : null}

      <ConnectButton
        appMetadata={{
          name: "PrivatePredict",
          description: "Confidential macro prediction market",
          url: "https://privatepredict.local",
        }}
        chain={activeChain}
        client={thirdwebClient}
        connectButton={{
          label: "Connect Wallet",
        }}
      />
    </div>
  );
}
