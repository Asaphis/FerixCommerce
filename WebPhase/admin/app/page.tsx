export default function Rebuild() {
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24 }}>
      <div style={{ maxWidth: 520, textAlign: "center" }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>Console rebuild in progress</h1>
        <p style={{ opacity: 0.7, lineHeight: 1.6, marginTop: 10 }}>
          The previous admin panel has been removed. The replacement is being built against the
          approved specification, starting with Customers.
        </p>
      </div>
    </main>
  );
}
