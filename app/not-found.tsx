import Link from "next/link";

export default function NotFound() {
  return (
    <div className="container prose">
      <h1>Page not found</h1>
      <p>
        That page doesn&apos;t exist. <Link href="/">Check a game</Link> or see the{" "}
        <Link href="/steam-sale-dates">Steam sale dates</Link>.
      </p>
    </div>
  );
}
