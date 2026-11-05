import Link from "next/link";
export default function NotFound() {
  return (
    <main className="empty-state">
      <h1>THIS LINK GOES NOWHERE.</h1>
      <p>The page or chain could not be found.</p>
      <Link className="button primary" href="/chains">
        Back to chains
      </Link>
    </main>
  );
}
