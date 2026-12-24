import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  const mockPrisma = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    workspace: {
      create: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };

  const mockJwt = {
    signAsync: jest.fn().mockResolvedValue('signed-access-token'),
  };

  const mockConfigValues: Record<string, string> = {
    NODE_ENV: 'test',
    JWT_ACCESS_SECRET: 'test-secret-key-at-least-32-characters',
    JWT_ACCESS_TTL: '15m',
    DEMO_ENABLED: 'true',
    DEMO_USER_EMAIL: 'demo@ledgerflow.app',
  };

  const mockConfig = {
    get: jest.fn((key: string) => mockConfigValues[key]),
  };

  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockConfigValues.DEMO_ENABLED = 'true';
    service = new AuthService(
      mockPrisma as unknown as PrismaService,
      mockJwt as unknown as JwtService,
      mockConfig as unknown as ConfigService,
    );
  });

  it('rejects duplicate email registration with ConflictException', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'u1', email: 'test@ledgerflow.app' });

    await expect(
      service.register({
        email: 'Test@LedgerFlow.app',
        fullName: 'Test User',
        password: 'Password123!',
        baseCurrency: 'VND',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects login when password does not match', async () => {
    const hash = await bcrypt.hash('CorrectPass123!', 4);
    mockPrisma.user.findUnique.mockResolvedValue({
      id: 'u1',
      email: 'alice@example.com',
      fullName: 'Alice',
      passwordHash: hash,
      isDemo: false,
    });

    await expect(
      service.login({ email: 'alice@example.com', password: 'WrongPassword!' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('blocks demo login when DEMO_ENABLED is false', async () => {
    mockConfigValues.DEMO_ENABLED = 'false';

    await expect(service.demoLogin()).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rotates valid refresh tokens and revokes the previous token', async () => {
    const demoUser = {
      id: 'demo-1',
      email: 'demo@ledgerflow.app',
      fullName: 'Demo User',
      isDemo: true,
    };

    mockPrisma.$transaction.mockImplementation(async (cb: (tx: typeof mockPrisma) => unknown) =>
      cb(mockPrisma),
    );
    mockPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-1',
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: demoUser,
    });
    mockPrisma.refreshToken.update.mockResolvedValue({ id: 'rt-1' });
    mockPrisma.refreshToken.create.mockResolvedValue({ id: 'rt-2' });
    mockPrisma.user.findUnique.mockResolvedValue({
      ...demoUser,
      memberships: [
        {
          role: 'OWNER',
          workspace: {
            id: 'ws-1',
            name: 'Acme Studio Demo',
            slug: 'acme-studio-demo',
            baseCurrency: 'VND',
            isDemo: true,
          },
        },
      ],
    });

    const result = await service.refresh('raw-refresh-token-value-123456');

    expect(mockPrisma.refreshToken.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'rt-1' },
        data: expect.objectContaining({ revokedAt: expect.any(Date) }),
      }),
    );
    expect(result.accessToken).toBe('signed-access-token');
    expect(result.refreshToken).not.toBe('raw-refresh-token-value-123456');
    expect(result.user.workspaces[0].name).toBe('Acme Studio Demo');
  });

  it('rejects already-revoked refresh tokens', async () => {
    mockPrisma.$transaction.mockImplementation(async (cb: (tx: typeof mockPrisma) => unknown) =>
      cb(mockPrisma),
    );
    mockPrisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-old',
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 'u1' },
    });

    await expect(service.refresh('revoked-token-123456')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
