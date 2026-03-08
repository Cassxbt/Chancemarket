import Link from "next/link";
import { WalletConnect } from "@/components/wallet-connect";

const navLinks = [
  { href: "/markets", label: "Markets" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/admin/ai", label: "Create" },
];

interface AppShellProps {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

export function AppShell({ title, subtitle, children }: AppShellProps) {
  return (
    <main>
      <div className="app-shell">
        <header className="top-nav">
          <div className="brand">
            <span className="brand-mark">PP</span>
            <span className="brand-title">PrivatePredict</span>
          </div>

          <nav className="nav-links" aria-label="Primary">
            {navLinks.map((link) => (
              <Link className="nav-link" href={link.href} key={link.href}>
                {link.label}
              </Link>
            ))}
          </nav>

          <WalletConnect />
        </header>

        {title && (
          <section className="page-heading">
            <div>
              <h1 className="page-title">{title}</h1>
              {subtitle && <p className="page-subtitle">{subtitle}</p>}
            </div>
          </section>
        )}

        {children}
      </div>
    </main>
  );
}
