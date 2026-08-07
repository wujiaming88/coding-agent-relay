import { randomBytes } from 'node:crypto';

export interface Runtime { now(): Date; id(prefix: string): string }

export const runtime: Runtime = {
  now: () => new Date(),
  id: (prefix) => `${prefix}_${randomBytes(10).toString('hex')}`,
};

export function slugify(value: string): string {
  const slug = value.normalize('NFKD').toLowerCase().replace(/[^\p{Letter}\p{Number}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 48);
  return slug || 'task';
}

export function timestampId(date: Date, suffix: string): string {
  return `${date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}-${slugify(suffix)}`;
}
