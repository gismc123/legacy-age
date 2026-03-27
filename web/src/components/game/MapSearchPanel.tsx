import { useState } from 'react';
import { useMapSearch } from '@/hooks/api.hooks';
import { ApiError } from '@/api/client';

const TERRAIN_OPTIONS = [
  { value: '', label: 'Any' },
  { value: 'plains', label: 'Plains' },
  { value: 'forest', label: 'Forest' },
  { value: 'hills', label: 'Hills' },
  { value: 'mountains', label: 'Mountains' },
  { value: 'fertile', label: 'Fertile' },
];

interface MapSearchPanelProps {
  defaultCx?: number;
  defaultCy?: number;
  onJumpTo: (x: number, y: number) => void;
}

export function MapSearchPanel({ defaultCx = 400, defaultCy = 400, onJumpTo }: MapSearchPanelProps) {
  const [open, setOpen] = useState(false);
  const [cx, setCx] = useState(String(defaultCx));
  const [cy, setCy] = useState(String(defaultCy));
  const [terrain, setTerrain] = useState('');
  const [searchParams, setSearchParams] = useState<{ cx: number; cy: number; terrain: string } | null>(null);

  const { data, isLoading, isError, error } = useMapSearch(searchParams);

  const noResults = isError && error instanceof ApiError && error.status === 404;

  function handleSearch() {
    const x = parseInt(cx, 10);
    const y = parseInt(cy, 10);
    if (!isNaN(x) && !isNaN(y)) {
      setSearchParams({ cx: x, cy: y, terrain });
    }
  }

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3">
      <button
        type="button"
        onClick={() => { setOpen((v) => !v); }}
        className="flex w-full items-center justify-between text-xs font-semibold text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]"
      >
        <span>Find Cell</span>
        <span className="ml-2">{open ? '▲' : '▼'}</span>
      </button>

      {open && (
        <div className="mt-3 space-y-2">
          <div>
            <label className="mb-1 block text-xs text-[var(--color-muted-foreground)]">Terrain</label>
            <select
              value={terrain}
              onChange={(e) => { setTerrain(e.target.value); }}
              className="w-full rounded border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1 text-xs text-[var(--color-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
            >
              {TERRAIN_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-xs text-[var(--color-muted-foreground)]">Center X</label>
              <input
                type="number"
                value={cx}
                onChange={(e) => { setCx(e.target.value); }}
                className="w-full rounded border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1 text-xs text-[var(--color-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
              />
            </div>
            <div className="flex-1">
              <label className="mb-1 block text-xs text-[var(--color-muted-foreground)]">Center Y</label>
              <input
                type="number"
                value={cy}
                onChange={(e) => { setCy(e.target.value); }}
                className="w-full rounded border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1 text-xs text-[var(--color-foreground)] focus:border-[var(--color-primary)] focus:outline-none"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleSearch}
            disabled={isLoading}
            className="w-full rounded-md bg-[var(--color-primary)] px-3 py-1.5 text-xs font-medium text-[var(--color-primary-foreground)] hover:opacity-90 disabled:opacity-50"
          >
            {isLoading ? 'Searching…' : 'Search'}
          </button>

          {data && (
            <div className="rounded-md border border-[var(--color-border)] px-3 py-2 text-xs">
              <p className="font-medium text-[var(--color-foreground)]">
                Found: ({data.x}, {data.y})
                {terrain && (
                  <span className="ml-1 capitalize text-[var(--color-muted-foreground)]">
                    — {terrain}
                  </span>
                )}
              </p>
              <button
                type="button"
                onClick={() => { onJumpTo(data.x, data.y); }}
                className="mt-1.5 rounded bg-[var(--color-primary)] px-2 py-0.5 text-[var(--color-primary-foreground)] hover:opacity-90"
              >
                Jump to
              </button>
            </div>
          )}

          {noResults && (
            <p className="text-xs text-[var(--color-muted-foreground)]">
              No empty {terrain ? terrain : ''} cells found near ({cx}, {cy})
            </p>
          )}

          {isError && !noResults && (
            <p className="text-xs text-[var(--color-destructive)]">Search failed. Try again.</p>
          )}
        </div>
      )}
    </div>
  );
}
