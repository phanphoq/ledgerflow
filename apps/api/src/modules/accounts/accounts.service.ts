import {
  CreateAccountInput,
  UpdateAccountInput,
} from '@ledgerflow/shared';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface AccountDto {
  id: string;
  workspaceId: string;
  code: string;
  name: string;
  type: string;
  currency: string;
  description: string | null;
  cachedBalanceMinor: string;
  isActive: boolean;
  createdAt: string;
}

@Injectable()
export class AccountsService {
  constructor(private readonly prisma: PrismaService) {}

  private toDto(acc: {
    id: string;
    workspaceId: string;
    code: string;
    name: string;
    type: string;
    currency: string;
    description: string | null;
    cachedBalanceMinor: bigint;
    isActive: boolean;
    createdAt: Date;
  }): AccountDto {
    return {
      ...acc,
      cachedBalanceMinor: acc.cachedBalanceMinor.toString(),
      createdAt: acc.createdAt.toISOString(),
    };
  }

  async list(workspaceId: string): Promise<AccountDto[]> {
    const rows = await this.prisma.account.findMany({
      where: { workspaceId },
      orderBy: [{ code: 'asc' }],
    });
    return rows.map((row) => this.toDto(row));
  }

  async create(
    workspaceId: string,
    currency: string,
    actorId: string,
    input: CreateAccountInput,
  ): Promise<AccountDto> {
    const exists = await this.prisma.account.findUnique({
      where: { workspaceId_code: { workspaceId, code: input.code } },
    });
    if (exists) {
      throw new ConflictException({
        code: 'ACCOUNT_CODE_EXISTS',
        message: `Account code ${input.code} already exists in this workspace`,
      });
    }

    const account = await this.prisma.$transaction(async (tx) => {
      const created = await tx.account.create({
        data: {
          workspaceId,
          code: input.code,
          name: input.name,
          type: input.type,
          currency,
          description: input.description,
        },
      });
      await tx.auditLog.create({
        data: {
          workspaceId,
          actorId,
          action: 'account.created',
          entityType: 'account',
          entityId: created.id,
          metadata: { code: created.code, type: created.type },
        },
      });
      return created;
    });

    return this.toDto(account);
  }

  async update(
    workspaceId: string,
    accountId: string,
    actorId: string,
    input: UpdateAccountInput,
  ): Promise<AccountDto> {
    const existing = await this.prisma.account.findFirst({
      where: { id: accountId, workspaceId },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'ACCOUNT_NOT_FOUND',
        message: 'Account not found in workspace',
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.account.update({
        where: { id: accountId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          workspaceId,
          actorId,
          action: 'account.updated',
          entityType: 'account',
          entityId: row.id,
          metadata: input,
        },
      });
      return row;
    });

    return this.toDto(updated);
  }
}
