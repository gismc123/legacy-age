/** Phase 7.3 — Battle Report: detailed round-by-round battle replay. */
import { useParams } from 'react-router-dom';

export default function BattleReportPage() {
  const { id } = useParams<{ id: string }>();

  return (
    <div>
      <h1 className="mb-4 text-xl font-bold">Battle Report</h1>
      <p className="text-[var(--color-muted-foreground)]">
        Battle <code className="font-mono text-xs">{id}</code> — detailed replay
        implemented in Phase 7.3.
      </p>
    </div>
  );
}
