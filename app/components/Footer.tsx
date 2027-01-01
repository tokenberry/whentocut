import Link from "next/link";

export default function Footer() {
  return (
    <footer className="site-footer">
      <nav aria-label="Footer">
        <Link href="/">Check a game</Link>
        <Link href="/steam-sale-dates">Steam sale dates</Link>
        <Link href="/steam-discount-rules">Steam discount rules</Link>
        <Link href="/steam-discount-backtest">Our back-test</Link>
      </nav>
      <p>
        WhenToCut gives advice only. You set the discount yourself in Steamworks. Not affiliated with Valve or
        Steam.
      </p>
    </footer>
  );
}
