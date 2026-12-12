#!/usr/bin/env node
/**
 * Upsert vendor rows into public.vendors by slug.
 * Local use only. Reads SUPABASE_SERVICE_ROLE_KEY from the environment.
 * Never prefix that key with PUBLIC_ and never ship it to the browser.
 *
 *   node --env-file=.env scripts/import-vendors.mjs vendors.json
 *   node --env-file=.env scripts/import-vendors.mjs vendors.csv --dry-run
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const COLUMNS = [
  'name',
  'slug',
  'category',
  'subcategory',
  'city',
  'region',
  'province',
  'country',
  'description',
  'services',
  'languages',
  'english_speaking',
  'price_tier',
  'price_notes',
  'website',
  'email',
  'phone',
  'whatsapp',
  'instagram',
  'facebook',
  'address',
  'lat',
  'lng',
  'source_urls',
  'source_notes',
  'verified',
  'last_checked',
  'tags',
];

const ARRAY_FIELDS = new Set(['services', 'languages', 'source_urls', 'tags']);
const BOOLEAN_FIELDS = new Set(['english_speaking', 'verified']);
const NUMBER_FIELDS = new Set(['lat', 'lng']);

export function slugify(name, city) {
  const raw = [name, city].filter(Boolean).join(' ');
  const slug = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
  return slug || 'vendor';
}

export function toArray(value) {
  if (value == null || value === '') return [];
  if (Array.isArray(value)) {
    return value.map((item) => String(item).trim()).filter(Boolean);
  }
  const text = String(value).trim();
  if (!text) return [];
  if (text.startsWith('[')) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return toArray(parsed);
    } catch {
      // Fall through and split the string.
    }
  }
  const separator = text.includes('|') ? '|' : ',';
  return text
    .split(separator)
    .map((item) => item.trim())
    .filter(Boolean);
}

function toBoolean(value, fallback = false) {
  if (typeof value === 'boolean') return value;
  if (value == null || value === '') return fallback;
  const text = String(value).trim().toLowerCase();
  if (['true', 'yes', 'y', '1'].includes(text)) return true;
  if (['false', 'no', 'n', '0'].includes(text)) return false;
  return fallback;
}

function toNumber(value) {
  if (value == null || value === '') return null;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  return Number.isFinite(number) ? number : null;
}

function toDate(value) {
  if (value == null || value === '') return null;
  const text = String(value).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function blankToNull(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text || null;
}

export function normaliseVendor(input, takenSlugs) {
  const source = input && typeof input === 'object' ? input : {};
  const name = blankToNull(source.name);
  if (!name) return { error: 'missing name' };

  let slug = blankToNull(source.slug);
  if (!slug) slug = slugify(name, blankToNull(source.city));
  else slug = slugify(slug, '');
  const base = slug;
  let suffix = 2;
  while (takenSlugs.has(slug)) {
    const extra = `-${suffix}`;
    slug = `${base.slice(0, 80 - extra.length)}${extra}`;
    suffix += 1;
  }
  takenSlugs.add(slug);

  const row = {
    name,
    slug,
    updated_at: new Date().toISOString(),
  };

  for (const column of COLUMNS) {
    if (column === 'name' || column === 'slug') continue;
    if (!(column in source) || source[column] === undefined) continue;
    const value = source[column];
    if (ARRAY_FIELDS.has(column)) row[column] = toArray(value);
    else if (BOOLEAN_FIELDS.has(column)) row[column] = toBoolean(value, column === 'verified' ? false : false);
    else if (NUMBER_FIELDS.has(column)) row[column] = toNumber(value);
    else if (column === 'last_checked') row[column] = toDate(value);
    else if (column === 'country') row.country = blankToNull(value) || 'Vietnam';
    else row[column] = blankToNull(value);
  }

  return { row };
}

function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (inQuotes) {
      if (character === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += character;
      }
    } else if (character === '"') {
      inQuotes = true;
    } else if (character === ',') {
      row.push(field);
      field = '';
    } else if (character === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (character !== '\r') {
      field += character;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''));
}

export function rowsFromFile(text, filename) {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return [];
  const lower = filename.toLowerCase();
  const asJson = lower.endsWith('.json') || trimmed.startsWith('[') || trimmed.startsWith('{');
  if (asJson) {
    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.vendors)) return parsed.vendors;
    throw new Error('JSON must be an array of vendors, or an object with a vendors array.');
  }

  const table = parseCsv(trimmed);
  if (table.length < 2) return [];
  const headers = table[0].map((header) => header.trim().toLowerCase().replace(/\s+/g, '_'));
  return table.slice(1).map((cells) => {
    const record = {};
    headers.forEach((header, index) => {
      if (header) record[header] = cells[index] ?? '';
    });
    return record;
  });
}

function assertServiceRole(key) {
  const parts = key.split('.');
  if (parts.length < 2) return;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (payload.role && payload.role !== 'service_role') {
      console.error(`This script needs the service role key (the key role is "${payload.role}").`);
      process.exit(1);
    }
  } catch {
    // Newer secret keys are not JWTs. Let Supabase reject a bad key.
  }
}

async function main() {
  const args = process.argv.slice(2).filter((arg) => arg !== '--');
  const dryRun = args.includes('--dry-run');
  const fileArg = args.find((arg) => !arg.startsWith('--'));
  if (!fileArg) {
    console.error('Usage: node --env-file=.env scripts/import-vendors.mjs <file.json|file.csv> [--dry-run]');
    process.exit(1);
  }

  const filename = path.resolve(fileArg);
  const text = await readFile(filename, 'utf8');
  const inputs = rowsFromFile(text, filename);
  const taken = new Set();
  const rows = [];
  const skipped = [];
  inputs.forEach((input, index) => {
    const result = normaliseVendor(input, taken);
    if (result.error) skipped.push({ line: index + 1, error: result.error });
    else rows.push(result.row);
  });

  console.log(`${dryRun ? 'Would upsert' : 'Upserting'} ${rows.length} vendor${rows.length === 1 ? '' : 's'} by slug.`);
  if (skipped.length) {
    console.log(`Skipped ${skipped.length} row${skipped.length === 1 ? '' : 's'} without a name.`);
  }
  if (dryRun) {
    for (const row of rows) console.log(`  ${row.slug}  ${row.name}`);
    return;
  }
  if (rows.length === 0) return;

  const supabaseUrl = process.env.SUPABASE_URL || process.env.PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error('Set SUPABASE_URL (or PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY in the environment. Run this on your machine only.');
    process.exit(1);
  }
  assertServiceRole(serviceKey);

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const chunkSize = 100;
  for (let start = 0; start < rows.length; start += chunkSize) {
    const chunk = rows.slice(start, start + chunkSize);
    const { error } = await supabase.from('vendors').upsert(chunk, { onConflict: 'slug' });
    if (error) {
      console.error(`Upsert failed at row ${start + 1}: ${error.message}`);
      process.exit(1);
    }
  }
  console.log(`Upserted ${rows.length} vendor${rows.length === 1 ? '' : 's'}.`);
}

const entry = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : '';
if (import.meta.url === entry) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : 'Import failed.');
    process.exit(1);
  });
}
