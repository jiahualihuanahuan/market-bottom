import { createFileRoute } from "@tanstack/react-router";
import { Desk } from "@/components/desk";
import { getMarketSnapshot } from "@/lib/market/snapshot";

export const Route = createFileRoute("/")({
  loader: () => getMarketSnapshot(),
  component: Home,
  pendingComponent: Pending,
});

function Home() {
  const snapshot = Route.useLoaderData();
  return <Desk initial={snapshot} />;
}

function Pending() {
  return (
    <main className="min-h-screen bg-canvas px-4 py-8 text-ink md:px-6">
      <p className="text-xs tracking-widest text-bronze uppercase">Indicator</p>
      <h1 className="mt-2 font-display text-5xl">Market Bottom</h1>
      <p className="mt-4 max-w-md text-sm text-muted">Pulling Yahoo Finance. The page loads from that pull, not on a timer.</p>
      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <div className="h-40 border border-line" />
        <div className="h-40 border border-line" />
        <div className="h-40 border border-line" />
        <div className="h-40 border border-line" />
      </div>
    </main>
  );
}
