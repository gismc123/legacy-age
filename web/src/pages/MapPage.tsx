import { useRef, useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMap, useCities, useCell } from '@/hooks/api.hooks';
import { cn } from '@/lib/utils';
import type { CellDetail } from '@/types/api';
import { MapSearchPanel } from '@/components/game/MapSearchPanel';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CELL_SIZE = 8;
const VIEWPORT_CELLS = 100;
const CANVAS_SIZE = CELL_SIZE * VIEWPORT_CELLS; // 800px

const TERRAIN_COLORS: Record<string, string> = {
  plains: '#c8e6a0',
  forest: '#4a7c4e',
  hills: '#b5956e',
  mountains: '#808080',
  fertile: '#6dbf67',
  lake: '#5b9bd5',
  ruins: '#7b4d2e',
};

// ---------------------------------------------------------------------------
// Canvas renderer
// ---------------------------------------------------------------------------

function drawMap(
  canvas: HTMLCanvasElement,
  cells: CellDetail[],
  viewport: { x1: number; y1: number },
  selectedCell: { x: number; y: number } | null,
  ownCityId: string | null,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Background
  ctx.fillStyle = '#1a1a2e';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (const cell of cells) {
    const px = (cell.x - viewport.x1) * CELL_SIZE;
    const py = (cell.y - viewport.y1) * CELL_SIZE;

    // Skip cells outside canvas
    if (px < -CELL_SIZE || py < -CELL_SIZE || px > canvas.width || py > canvas.height) continue;

    // Terrain fill
    ctx.fillStyle = TERRAIN_COLORS[cell.terrain] ?? '#888888';
    ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);

    // Occupant indicators
    if (cell.occupant) {
      if (cell.occupant.cityId === ownCityId) {
        // Own city: yellow border
        ctx.strokeStyle = '#ffff00';
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 1, py + 1, CELL_SIZE - 2, CELL_SIZE - 2);
      } else {
        // Enemy city: red dot
        ctx.fillStyle = '#ff4444';
        ctx.beginPath();
        ctx.arc(px + CELL_SIZE / 2, py + CELL_SIZE / 2, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Barbarian camp: orange dot
    if (cell.barbarianCamp) {
      ctx.fillStyle = '#ff8800';
      ctx.beginPath();
      ctx.arc(px + CELL_SIZE / 2, py + CELL_SIZE / 2, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Selected cell: white border
    if (selectedCell && selectedCell.x === cell.x && selectedCell.y === cell.y) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, py + 1, CELL_SIZE - 2, CELL_SIZE - 2);
    }
  }
}

// ---------------------------------------------------------------------------
// CellTooltip
// ---------------------------------------------------------------------------

interface CellTooltipProps {
  cell: CellDetail;
  ownCityId: string | null;
  onMarchHere: (x: number, y: number) => void;
}

function CellTooltip({ cell, ownCityId, onMarchHere }: CellTooltipProps) {
  const terrainLabel = cell.terrain.charAt(0).toUpperCase() + cell.terrain.slice(1);
  const bonusLabel = cell.resourceBonus
    ? ` (+${cell.resourceBonus.pct}% ${cell.resourceBonus.type})`
    : '';
  const isOwn = cell.occupant?.cityId === ownCityId;

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3 text-sm shadow-xl">
      <p className="font-medium text-[var(--color-foreground)]">
        ({cell.x}, {cell.y}) — {terrainLabel}{bonusLabel}
      </p>
      <p className="mt-1 flex items-center gap-1.5">
        <span
          className={cn(
            'rounded px-1.5 py-0.5 text-xs font-medium',
            cell.isBuildable
              ? 'bg-green-900/50 text-green-300'
              : 'bg-[var(--color-muted)] text-[var(--color-muted-foreground)]',
          )}
        >
          {cell.isBuildable ? 'Buildable' : 'Not buildable'}
        </span>
      </p>
      {cell.occupant ? (
        <p className="mt-1 text-[var(--color-muted-foreground)]">
          <span className="font-medium text-[var(--color-foreground)]">{cell.occupant.cityName}</span>
          {' '}— owned by{' '}
          <span className="font-medium text-[var(--color-foreground)]">{cell.occupant.ownerUsername}</span>
          {isOwn && <span className="ml-1 text-yellow-400">(yours)</span>}
        </p>
      ) : (
        <p className="mt-1 text-[var(--color-muted-foreground)]">Unoccupied</p>
      )}
      {cell.barbarianCamp && (
        <p className="mt-1 text-orange-400">Barbarian Camp (Lv{cell.barbarianCamp.level})</p>
      )}
      {cell.occupant && !isOwn && (
        <button
          type="button"
          onClick={() => { onMarchHere(cell.x, cell.y); }}
          className="mt-2 rounded bg-[var(--color-primary)] px-3 py-1 text-xs text-[var(--color-primary-foreground)] hover:opacity-90"
        >
          March Here
        </button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Terrain legend
// ---------------------------------------------------------------------------

function TerrainLegend() {
  return (
    <div className="flex flex-wrap gap-2">
      {Object.entries(TERRAIN_COLORS).map(([terrain, color]) => (
        <div key={terrain} className="flex items-center gap-1.5 text-xs text-[var(--color-muted-foreground)]">
          <span
            className="inline-block h-3 w-3 rounded-sm"
            style={{ backgroundColor: color }}
          />
          <span className="capitalize">{terrain}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// MapPage
// ---------------------------------------------------------------------------

export default function MapPage() {
  const navigate = useNavigate();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const { data: cities } = useCities();
  const city = cities?.[0];
  const ownCityId = city?.id ?? null;

  // Viewport state (top-left cell coordinates)
  const [viewport, setViewport] = useState({ x1: 0, y1: 0 });
  const x2 = Math.min(799, viewport.x1 + VIEWPORT_CELLS - 1);
  const y2 = Math.min(799, viewport.y1 + VIEWPORT_CELLS - 1);

  const { data: mapCells, isLoading, isError, refetch } = useMap(viewport.x1, viewport.y1, x2, y2);

  // Selected cell state
  const [selectedCell, setSelectedCell] = useState<{ x: number; y: number } | null>(null);

  // On-demand cell detail query
  const { data: cellDetail, isFetching: cellFetching } = useCell(
    selectedCell?.x ?? null,
    selectedCell?.y ?? null,
  );

  // Drag state
  const dragRef = useRef<{
    startMx: number;
    startMy: number;
    startX1: number;
    startY1: number;
    dragged: boolean;
  } | null>(null);

  // Center on own city when cities load
  useEffect(() => {
    if (city) {
      const cx = Math.max(0, Math.min(799 - VIEWPORT_CELLS + 1, city.coordX - Math.floor(VIEWPORT_CELLS / 2)));
      const cy = Math.max(0, Math.min(799 - VIEWPORT_CELLS + 1, city.coordY - Math.floor(VIEWPORT_CELLS / 2)));
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setViewport({ x1: cx, y1: cy });
    }
  }, [city]);

  // Redraw canvas when data or selection changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !mapCells) return;
    drawMap(canvas, mapCells, viewport, selectedCell, ownCityId);
  }, [mapCells, viewport, selectedCell, ownCityId]);

  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    dragRef.current = {
      startMx: e.clientX,
      startMy: e.clientY,
      startX1: viewport.x1,
      startY1: viewport.y1,
      dragged: false,
    };
  }, [viewport]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = Math.abs(e.clientX - d.startMx);
    const dy = Math.abs(e.clientY - d.startMy);
    if (dx > 3 || dy > 3) d.dragged = true;
  }, []);

  const handleMouseUp = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const d = dragRef.current;
    if (!d) return;
    dragRef.current = null;

    if (d.dragged) {
      // Pan: shift viewport by cell-delta
      const deltaCellX = Math.round((d.startMx - e.clientX) / CELL_SIZE);
      const deltaCellY = Math.round((d.startMy - e.clientY) / CELL_SIZE);
      const newX1 = Math.max(0, Math.min(800 - VIEWPORT_CELLS, d.startX1 + deltaCellX));
      const newY1 = Math.max(0, Math.min(800 - VIEWPORT_CELLS, d.startY1 + deltaCellY));
      setViewport({ x1: newX1, y1: newY1 });
    } else {
      // Click: select cell
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const cellX = viewport.x1 + Math.floor(px / CELL_SIZE);
      const cellY = viewport.y1 + Math.floor(py / CELL_SIZE);
      setSelectedCell({ x: cellX, y: cellY });
    }
  }, [viewport]);

  function handleMarchHere(x: number, y: number) {
    void navigate('/army', { state: { targetX: x, targetY: y } });
  }

  function handleJumpTo(x: number, y: number) {
    const nx = Math.max(0, Math.min(800 - VIEWPORT_CELLS, x - Math.floor(VIEWPORT_CELLS / 2)));
    const ny = Math.max(0, Math.min(800 - VIEWPORT_CELLS, y - Math.floor(VIEWPORT_CELLS / 2)));
    setViewport({ x1: nx, y1: ny });
    setSelectedCell({ x, y });
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-[var(--color-foreground)]">World Map</h1>
        <p className="text-xs text-[var(--color-muted-foreground)]">
          800 × 800 grid · Click to inspect · Drag to pan
        </p>
      </div>

      <div className="flex flex-wrap items-start gap-4">
        {/* Canvas — horizontally scrollable on small screens */}
        <div className="min-w-0 flex-1 overflow-x-auto">
          <div className="relative inline-block">
            {isLoading && (
              <div className="absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-black/60 text-sm text-white">
                Loading map…
              </div>
            )}
            {isError && !isLoading && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-lg bg-black/70 text-sm text-white">
                <p>Could not load map. Check your connection.</p>
                <button
                  type="button"
                  onClick={() => { void refetch(); }}
                  className="rounded-md border border-white/40 px-4 py-1.5 text-sm hover:bg-white/10"
                >
                  Retry
                </button>
              </div>
            )}
            {!isLoading && !isError && mapCells && mapCells.length === 0 && (
              <div className="absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-black/60 text-sm text-white">
                No terrain data for this area
              </div>
            )}
            <canvas
              ref={canvasRef}
              width={CANVAS_SIZE}
              height={CANVAS_SIZE}
              className="cursor-grab rounded-lg border border-[var(--color-border)] active:cursor-grabbing"
              style={{ maxWidth: '100%', height: 'auto', display: 'block' }}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseUp}
            />
            <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
              Viewport: ({viewport.x1}, {viewport.y1}) — ({x2}, {y2})
            </p>
          </div>
        </div>

        {/* Side panel */}
        <div className="flex min-w-[220px] flex-col gap-3">
          {/* Cell tooltip */}
          {selectedCell && (
            <div>
              {cellFetching ? (
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3 text-xs text-[var(--color-muted-foreground)]">
                  Loading cell ({selectedCell.x}, {selectedCell.y})…
                </div>
              ) : cellDetail ? (
                <CellTooltip
                  cell={cellDetail}
                  ownCityId={ownCityId}
                  onMarchHere={handleMarchHere}
                />
              ) : null}
            </div>
          )}

          {/* Legend */}
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3">
            <p className="mb-2 text-xs font-semibold text-[var(--color-muted-foreground)]">Terrain</p>
            <TerrainLegend />
            <div className="mt-3 space-y-1 text-xs text-[var(--color-muted-foreground)]">
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded-full border-2 border-yellow-400" />
                Your city
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded-full bg-red-500" />
                Enemy city
              </div>
              <div className="flex items-center gap-1.5">
                <span className="inline-block h-3 w-3 rounded-full bg-orange-500" />
                Barbarian camp
              </div>
            </div>
          </div>

          {/* Jump to city */}
          {city && (
            <button
              type="button"
              onClick={() => {
                const cx = Math.max(0, Math.min(800 - VIEWPORT_CELLS, city.coordX - Math.floor(VIEWPORT_CELLS / 2)));
                const cy = Math.max(0, Math.min(800 - VIEWPORT_CELLS, city.coordY - Math.floor(VIEWPORT_CELLS / 2)));
                setViewport({ x1: cx, y1: cy });
              }}
              className={cn(
                'rounded-md border border-[var(--color-border)] px-3 py-1.5 text-xs',
                'text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)] transition-colors',
              )}
            >
              Jump to my city ({city.coordX}, {city.coordY})
            </button>
          )}

          {/* Find Cell search panel */}
          <MapSearchPanel
            defaultCx={city?.coordX ?? 400}
            defaultCy={city?.coordY ?? 400}
            onJumpTo={handleJumpTo}
          />
        </div>
      </div>
    </div>
  );
}
