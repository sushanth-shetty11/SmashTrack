/** Shimmering placeholders shaped like real rows, shown instead of spinners while data loads. */
export function Skeleton({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return <span aria-hidden="true" className={`skeleton ${className}`.trim()} style={style} />;
}

export function ListRowSkeleton() {
  return (
    <div aria-hidden="true" className="skeleton-row">
      <Skeleton className="skeleton-avatar" />
      <div className="skeleton-lines">
        <Skeleton style={{ width: "46%" }} />
        <Skeleton style={{ width: "28%" }} />
      </div>
      <Skeleton className="skeleton-amount" />
    </div>
  );
}

export function SessionCardSkeleton() {
  return (
    <div aria-hidden="true" className="skeleton-card">
      <div className="skeleton-card-head">
        <Skeleton style={{ width: "52%", height: 18 }} />
        <Skeleton className="skeleton-pill" />
      </div>
      <Skeleton style={{ width: "70%" }} />
      <div className="skeleton-card-foot">
        <Skeleton style={{ width: "30%" }} />
        <Skeleton style={{ width: "22%" }} />
      </div>
    </div>
  );
}

export function SkeletonList({ count = 3, kind = "row" }: { count?: number; kind?: "row" | "card" }) {
  const Item = kind === "card" ? SessionCardSkeleton : ListRowSkeleton;
  return (
    <div aria-busy="true" aria-label="Loading" className="skeleton-list" role="status">
      {Array.from({ length: count }, (_, index) => <Item key={index} />)}
    </div>
  );
}
