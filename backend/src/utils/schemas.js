import { z } from 'zod';

export const id = z.string().regex(/^[0-9a-f]{24}$/i, 'Invalid id');
export const ref = z.string().trim().min(3).max(40).regex(/^[A-Za-z0-9-]+$/, 'Invalid reference');
export const refParams = z.object({ id: ref });
export const idParams = z.object({ id });
export const pageQuery = {
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
};
export const search = z.string().trim().max(80).optional();
export const districtCode = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, 'Unknown district');
export const email = z.string().trim().toLowerCase().max(160).pipe(z.email('Enter a valid email address.'));
export const password = z.string().min(12, 'Use at least 12 characters.').max(128)
  .refine((v) => new Set(v).size >= 6, 'Use a less repetitive password.');
export const personName = z.string().trim().min(2, 'Enter your name.').max(80);
export const dateRange = {
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  district: districtCode.optional(),
};
