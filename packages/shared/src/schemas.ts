import { z } from 'zod';

export const supportedCurrencySchema = z.enum(['VND', 'USD']);
export const accountTypeSchema = z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']);
export const entryDirectionSchema = z.enum(['DEBIT', 'CREDIT']);
export const workspaceRoleSchema = z.enum(['OWNER', 'ACCOUNTANT', 'VIEWER']);

/** Positive integer string representing minor units (safe over JSON without BigInt precision loss). */
export const positiveMinorAmountSchema = z
  .string()
  .regex(/^[1-9]\d*$/, 'Amount must be a positive integer string in minor units');

export const createAccountSchema = z.object({
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .regex(/^[A-Z0-9-]+$/, 'Code must contain uppercase letters, digits, or hyphens'),
  name: z.string().trim().min(2).max(120),
  type: accountTypeSchema,
  description: z.string().trim().max(255).optional(),
});

export const journalLineInputSchema = z.object({
  accountId: z.string().uuid(),
  direction: entryDirectionSchema,
  amountMinor: positiveMinorAmountSchema,
  memo: z.string().trim().max(255).optional(),
});

export const createJournalEntrySchema = z
  .object({
    entryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use ISO date YYYY-MM-DD'),
    description: z.string().trim().min(3).max(255),
    referenceCode: z.string().trim().max(80).optional(),
    postImmediately: z.boolean().default(true),
    lines: z.array(journalLineInputSchema).min(2, 'A double-entry journal requires at least 2 lines'),
  })
  .superRefine((val, ctx) => {
    const net = val.lines.reduce((acc, line) => {
      const amount = BigInt(line.amountMinor);
      return line.direction === 'DEBIT' ? acc + amount : acc - amount;
    }, 0n);

    if (net !== 0n) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['lines'],
        message: 'Journal entry must be balanced: SUM(DEBIT) must equal SUM(CREDIT)',
      });
    }
  });

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type CreateJournalEntryInput = z.infer<typeof createJournalEntrySchema>;
