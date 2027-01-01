export default function Loading() {
  return (
    <div className="container" role="status">
      <p className="lede">Reading prices, rivals and player numbers from Steam. This can take a few seconds.</p>
      <div className="skeleton" style={{ height: 260 }} />
      <div className="skeleton" style={{ height: 160 }} />
    </div>
  );
}
