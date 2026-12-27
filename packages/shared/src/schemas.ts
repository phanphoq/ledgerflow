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

export const registerSchema = z.object({
  email: z.string().trim().email().max(160),
  fullName: z.string().trim().min(2).max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  workspaceName: z.string().trim().min(2).max(120).optional(),
  baseCurrency: supportedCurrencySchema.default('VND'),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1, 'Password is required'),
});

export const refreshTokenSchema = z.object({
  refreshToken: z.string().min(10, 'Refresh token is required'),
});

export const updateAccountSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(255).optional(),
  isActive: z.boolean().optional(),
});

export const reverseEntrySchema = z.object({
  reason: z.string().trim().min(3).max(255),
});

export const createBudgetSchema = z.object({
  accountId: z.string().uuid(),
  period: z.enum(['MONTHLY', 'QUARTERLY']).default('MONTHLY'),
  periodStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use ISO date YYYY-MM-DD'),
  limitAmountMinor: positiveMinorAmountSchema,
  alertThresholdPct: z.number().int().min(1).max(100).default(80),
});

export const confirmMatchSchema = z.object({
  entryId: z.string().uuid(),
  notes: z.string().trim().max(255).optional(),
});

export const quickBookStatementLineSchema = z.object({
  offsetAccountId: z.string().uuid(),
  bankAccountId: z.string().uuid(),
  description: z.string().trim().min(3).max(255).optional(),
});

export const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(120),
});

export const addWorkspaceMemberSchema = z.object({
  email: z.string().trim().email().max(160),
  role: workspaceRoleSchema,
});

export const updateWorkspaceMemberRoleSchema = z.object({
  role: workspaceRoleSchema,
});

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
export type CreateJournalEntryInput = z.infer<typeof createJournalEntrySchema>;
export type ReverseEntryInput = z.infer<typeof reverseEntrySchema>;
export type CreateBudgetInput = z.infer<typeof createBudgetSchema>;
export type ConfirmMatchInput = z.infer<typeof confirmMatchSchema>;
export type QuickBookStatementLineInput = z.infer<typeof quickBookStatementLineSchema>;
export type UpdateWorkspaceInput = z.infer<typeof updateWorkspaceSchema>;
export type AddWorkspaceMemberInput = z.infer<typeof addWorkspaceMemberSchema>;
export type UpdateWorkspaceMemberRoleInput = z.infer<typeof updateWorkspaceMemberRoleSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type RefreshTokenInput = z.infer<typeof refreshTokenSchema>;
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  baseCurrency: 'VND' | 'USD';
  isDemo: boolean;
  role: WorkspaceRole;
}

export interface AuthUserProfile {
  id: string;
  email: string;
  fullName: string;
  isDemo: boolean;
  workspaces: WorkspaceSummary[];
}

export interface AuthTokenResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  user: AuthUserProfile;
}
