import { AccountType, EntryDirection, PrismaClient, WorkspaceRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

interface SeedLine {
  accountCode: string;
  direction: EntryDirection;
  amountMinor: bigint;
  memo?: string;
}

interface SeedEntryInput {
  entryNumber: string;
  entryDate: Date;
  description: string;
  referenceCode?: string;
  lines: SeedLine[];
}

function normalSign(type: AccountType, direction: EntryDirection): bigint {
  // Assets & Expenses increase on DEBIT; Liabilities, Equity & Revenue increase on CREDIT
  const debitNormal = type === AccountType.ASSET || type === AccountType.EXPENSE;
  if (debitNormal) {
    return direction === EntryDirection.DEBIT ? 1n : -1n;
  }
  return direction === EntryDirection.CREDIT ? 1n : -1n;
}

function toUtcDate(year: number, monthIndex0: number, day: number): Date {
  return new Date(Date.UTC(year, monthIndex0, day));
}

async function main() {
  const demoEmail = process.env.DEMO_USER_EMAIL ?? 'demo@ledgerflow.app';
  const demoPassword = process.env.DEMO_USER_PASSWORD ?? 'DemoUser!2026';
  const workspaceSlug = process.env.DEMO_WORKSPACE_SLUG ?? 'acme-studio-demo';

  const existing = await prisma.workspace.findUnique({ where: { slug: workspaceSlug } });
  if (existing) {
    console.log(`[seed] Demo workspace "${workspaceSlug}" already exists. Skipping.`);
    return;
  }

  console.log('[seed] Creating demo user and workspace...');
  const passwordHash = await bcrypt.hash(demoPassword, 10);

  const demoUser = await prisma.user.upsert({
    where: { email: demoEmail },
    update: {},
    create: {
      email: demoEmail,
      fullName: 'Nguyen Minh Demo',
      passwordHash,
      isDemo: true,
    },
  });

  const workspace = await prisma.workspace.create({
    data: {
      name: 'Acme Studio Demo',
      slug: workspaceSlug,
      baseCurrency: 'VND',
      isDemo: true,
      members: {
        create: {
          userId: demoUser.id,
          role: WorkspaceRole.OWNER,
        },
      },
    },
  });

  const chartOfAccounts: Array<{
    code: string;
    name: string;
    type: AccountType;
    description: string;
  }> = [
    { code: '1110', name: 'Tiền mặt quỹ', type: AccountType.ASSET, description: 'Quỹ tiền mặt văn phòng' },
    { code: '1120', name: 'Ngân hàng Vietcombank', type: AccountType.ASSET, description: 'Tài khoản thanh toán chính' },
    { code: '1210', name: 'Phải thu khách hàng (AR)', type: AccountType.ASSET, description: 'Hóa đơn chưa thu tiền' },
    { code: '2110', name: 'Phải trả nhà cung cấp (AP)', type: AccountType.LIABILITY, description: 'Công nợ ngắn hạn' },
    { code: '2210', name: 'Thuế GTGT phải nộp', type: AccountType.LIABILITY, description: 'Thuế đầu ra tạm giữ' },
    { code: '3110', name: 'Vốn góp chủ sở hữu', type: AccountType.EQUITY, description: 'Vốn điều lệ ban đầu' },
    { code: '4110', name: 'Doanh thu SaaS Subscription', type: AccountType.REVENUE, description: 'Thu định kỳ hàng tháng' },
    { code: '4120', name: 'Doanh thu Tư vấn kỹ thuật', type: AccountType.REVENUE, description: 'Dự án triển khai theo hợp đồng' },
    { code: '5110', name: 'Chi phí Lương & Nhân sự', type: AccountType.EXPENSE, description: 'Lương, BHXH, thưởng' },
    { code: '5120', name: 'Chi phí Cloud & Hạ tầng', type: AccountType.EXPENSE, description: 'AWS, GCP, domain, SaaS tools' },
    { code: '5130', name: 'Chi phí Marketing & Ads', type: AccountType.EXPENSE, description: 'Quảng cáo & nội dung' },
    { code: '5140', name: 'Chi phí Văn phòng & Thuê chỗ', type: AccountType.EXPENSE, description: 'Coworking, điện nước' },
    { code: '5150', name: 'Phí giao dịch ngân hàng', type: AccountType.EXPENSE, description: 'Phí chuyển khoản & duy trì TK' },
  ];

  const accountsByCode = new Map<string, { id: string; type: AccountType }>();
  for (const acc of chartOfAccounts) {
    const created = await prisma.account.create({
      data: {
        workspaceId: workspace.id,
        code: acc.code,
        name: acc.name,
        type: acc.type,
        currency: 'VND',
        description: acc.description,
      },
    });
    accountsByCode.set(acc.code, { id: created.id, type: created.type });
  }

  // Generate 6 full months ending in the previous calendar month
  const now = new Date();
  const entries: SeedEntryInput[] = [];
  let seq = 1;
  const nextNumber = (date: Date) => {
    const ym = `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
    return `JE-${ym}-${String(seq++).padStart(4, '0')}`;
  };

  // Opening capital injection (6 months ago)
  const openingDate = toUtcDate(now.getUTCFullYear(), now.getUTCMonth() - 5, 1);
  entries.push({
    entryNumber: nextNumber(openingDate),
    entryDate: openingDate,
    description: 'Góp vốn điều lệ ban đầu vào tài khoản Vietcombank',
    referenceCode: 'VCB-CAP-0001',
    lines: [
      { accountCode: '1120', direction: EntryDirection.DEBIT, amountMinor: 500_000_000n },
      { accountCode: '3110', direction: EntryDirection.CREDIT, amountMinor: 500_000_000n },
    ],
  });

  for (let offset = 5; offset >= 0; offset--) {
    const year = now.getUTCFullYear();
    const month0 = now.getUTCMonth() - offset;
    const growth = 1 + (5 - offset) * 0.08;

    const saasRevenue = BigInt(Math.round((85_000_000 * growth) / 100_000) * 100_000);
    const consultingRevenue = BigInt(Math.round((40_000_000 * (offset % 2 === 0 ? 1.2 : 0.85)) / 100_000) * 100_000);
    const payroll = 62_000_000n + BigInt((5 - offset) * 2_000_000);
    const cloudCost = 9_500_000n + BigInt((5 - offset) * 650_000);
    const marketingCost = 14_000_000n + BigInt((offset % 3) * 2_500_000);
    const officeRent = 12_000_000n;
    const bankFee = 220_000n;

    const dSaas = toUtcDate(year, month0, 5);
    const dCons = toUtcDate(year, month0, 12);
    const dCloud = toUtcDate(year, month0, 15);
    const dMkt = toUtcDate(year, month0, 18);
    const dRent = toUtcDate(year, month0, 20);
    const dPayroll = toUtcDate(year, month0, 25);
    const dFee = toUtcDate(year, month0, 27);

    entries.push(
      {
        entryNumber: nextNumber(dSaas),
        entryDate: dSaas,
        description: 'Thu doanh thu gói SaaS tháng',
        referenceCode: `SAAS-${dSaas.getUTCFullYear()}${String(dSaas.getUTCMonth() + 1).padStart(2, '0')}`,
        lines: [
          { accountCode: '1120', direction: EntryDirection.DEBIT, amountMinor: saasRevenue },
          { accountCode: '4110', direction: EntryDirection.CREDIT, amountMinor: saasRevenue },
        ],
      },
      {
        entryNumber: nextNumber(dCons),
        entryDate: dCons,
        description: 'Thanh toán hợp đồng tư vấn kỹ thuật',
        referenceCode: `INV-${dCons.getUTCFullYear()}${String(dCons.getUTCMonth() + 1).padStart(2, '0')}-02`,
        lines: [
          { accountCode: '1120', direction: EntryDirection.DEBIT, amountMinor: consultingRevenue },
          { accountCode: '4120', direction: EntryDirection.CREDIT, amountMinor: consultingRevenue },
        ],
      },
      {
        entryNumber: nextNumber(dCloud),
        entryDate: dCloud,
        description: 'Thanh toán hóa đơn AWS & SaaS tools',
        referenceCode: `AWS-${dCloud.getUTCFullYear()}${String(dCloud.getUTCMonth() + 1).padStart(2, '0')}`,
        lines: [
          { accountCode: '5120', direction: EntryDirection.DEBIT, amountMinor: cloudCost },
          { accountCode: '1120', direction: EntryDirection.CREDIT, amountMinor: cloudCost },
        ],
      },
      {
        entryNumber: nextNumber(dMkt),
        entryDate: dMkt,
        description: 'Chi phí quảng cáo & chiến dịch Marketing',
        referenceCode: `MKT-${dMkt.getUTCFullYear()}${String(dMkt.getUTCMonth() + 1).padStart(2, '0')}`,
        lines: [
          { accountCode: '5130', direction: EntryDirection.DEBIT, amountMinor: marketingCost },
          { accountCode: '1120', direction: EntryDirection.CREDIT, amountMinor: marketingCost },
        ],
      },
      {
        entryNumber: nextNumber(dRent),
        entryDate: dRent,
        description: 'Thuê văn phòng coworking & tiện ích',
        referenceCode: `RENT-${dRent.getUTCFullYear()}${String(dRent.getUTCMonth() + 1).padStart(2, '0')}`,
        lines: [
          { accountCode: '5140', direction: EntryDirection.DEBIT, amountMinor: officeRent },
          { accountCode: '1120', direction: EntryDirection.CREDIT, amountMinor: officeRent },
        ],
      },
      {
        entryNumber: nextNumber(dPayroll),
        entryDate: dPayroll,
        description: 'Chi trả lương đội ngũ tháng',
        referenceCode: `PAY-${dPayroll.getUTCFullYear()}${String(dPayroll.getUTCMonth() + 1).padStart(2, '0')}`,
        lines: [
          { accountCode: '5110', direction: EntryDirection.DEBIT, amountMinor: payroll },
          { accountCode: '1120', direction: EntryDirection.CREDIT, amountMinor: payroll },
        ],
      },
      {
        entryNumber: nextNumber(dFee),
        entryDate: dFee,
        description: 'Phí chuyển khoản & quản lý tài khoản Vietcombank',
        referenceCode: `FEE-${dFee.getUTCFullYear()}${String(dFee.getUTCMonth() + 1).padStart(2, '0')}`,
        lines: [
          { accountCode: '5150', direction: EntryDirection.DEBIT, amountMinor: bankFee },
          { accountCode: '1120', direction: EntryDirection.CREDIT, amountMinor: bankFee },
        ],
      },
    );
  }

  // Insert each entry following DRAFT -> lines -> POSTED lifecycle so DB triggers pass
  for (const item of entries) {
    await prisma.$transaction(async (tx) => {
      const entry = await tx.journalEntry.create({
        data: {
          workspaceId: workspace.id,
          entryNumber: item.entryNumber,
          entryDate: item.entryDate,
          description: item.description,
          referenceCode: item.referenceCode,
          currency: 'VND',
          status: 'DRAFT',
          createdById: demoUser.id,
        },
      });

      for (const line of item.lines) {
        const account = accountsByCode.get(line.accountCode);
        if (!account) throw new Error(`Missing seeded account ${line.accountCode}`);

        await tx.journalLine.create({
          data: {
            entryId: entry.id,
            accountId: account.id,
            direction: line.direction,
            amountMinor: line.amountMinor,
            currency: 'VND',
            memo: line.memo,
          },
        });

        const delta = line.amountMinor * normalSign(account.type, line.direction);
        await tx.account.update({
          where: { id: account.id },
          data: { cachedBalanceMinor: { increment: delta } },
        });

        await tx.dailyAccountBalance.upsert({
          where: {
            workspaceId_accountId_balanceDate: {
              workspaceId: workspace.id,
              accountId: account.id,
              balanceDate: item.entryDate,
            },
          },
          create: {
            workspaceId: workspace.id,
            accountId: account.id,
            balanceDate: item.entryDate,
            debitTotalMinor: line.direction === EntryDirection.DEBIT ? line.amountMinor : 0n,
            creditTotalMinor: line.direction === EntryDirection.CREDIT ? line.amountMinor : 0n,
            netChangeMinor: delta,
          },
          update: {
            debitTotalMinor: {
              increment: line.direction === EntryDirection.DEBIT ? line.amountMinor : 0n,
            },
            creditTotalMinor: {
              increment: line.direction === EntryDirection.CREDIT ? line.amountMinor : 0n,
            },
            netChangeMinor: { increment: delta },
          },
        });
      }

      await tx.journalEntry.update({
        where: { id: entry.id },
        data: { status: 'POSTED', postedAt: new Date() },
      });
    });
  }

  // Seed monthly budgets for current month
  const currentMonthStart = toUtcDate(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const budgetSpecs = [
    { code: '5120', limitMinor: 15_000_000n },
    { code: '5130', limitMinor: 20_000_000n },
    { code: '5140', limitMinor: 14_000_000n },
  ];

  for (const spec of budgetSpecs) {
    const account = accountsByCode.get(spec.code)!;
    await prisma.budget.create({
      data: {
        workspaceId: workspace.id,
        accountId: account.id,
        period: 'MONTHLY',
        periodStart: currentMonthStart,
        limitAmountMinor: spec.limitMinor,
        alertThresholdPct: 80,
      },
    });
  }

  await prisma.auditLog.create({
    data: {
      workspaceId: workspace.id,
      actorId: demoUser.id,
      action: 'workspace.seeded',
      entityType: 'workspace',
      entityId: workspace.id,
      metadata: { entriesCreated: entries.length, accountsCreated: chartOfAccounts.length },
    },
  });

  console.log(
    `[seed] Done! Created ${chartOfAccounts.length} accounts, ${entries.length} posted journal entries, and ${budgetSpecs.length} budgets for "${workspaceSlug}".`,
  );
  console.log(`[seed] Demo login: ${demoEmail} / ${demoPassword}`);
}

main()
  .catch((err) => {
    console.error('[seed] Failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
