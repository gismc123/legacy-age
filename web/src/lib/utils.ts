import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Merge Tailwind classes without conflicts. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Format a number with locale-aware thousands separators. */
export function formatNumber(n: number): string {
  return n.toLocaleString('en-US');
}

/** Format a resource value: abbreviates large numbers (e.g. 1200 → "1.2k"). */
export function formatResource(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return formatNumber(n);
}

/**
 * Convert an ISO 8601 date string to a relative time label.
 * e.g. "in 2m 30s" or "3m ago"
 */
export function relativeTime(iso: string): string {
  const diff = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const abs = Math.abs(diff);
  const sign = diff >= 0 ? 'in ' : '';
  const suffix = diff < 0 ? ' ago' : '';

  if (abs < 60) return `${sign}${abs}s${suffix}`;
  const m = Math.floor(abs / 60);
  const s = abs % 60;
  if (abs < 3600) return `${sign}${m}m ${s}s${suffix}`;
  const h = Math.floor(abs / 3600);
  const rem = Math.floor((abs % 3600) / 60);
  return `${sign}${h}h ${rem}m${suffix}`;
}
