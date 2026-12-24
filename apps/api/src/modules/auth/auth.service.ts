import {
  AuthTokenResponse,
  AuthUserProfile,
  ErrorCodes,
  LoginInput,
  RegisterInput,
  WorkspaceSummary,
} from '@ledgerflow/shared';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { WorkspaceRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessTokenPayload } from './auth.types';

const REFRESH_TTL_DAYS = 7;

function hashRefreshToken(rawToken: string): string {
  return createHash('sha256').update(rawToken).digest('hex');
}

function slugifyWorkspace(name: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  const suffix = randomBytes(3).toString('hex');
  return `${base || 'workspace'}-${suffix}`;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  private getAccessSecret(): string {
    const secret = this.config.get<string>('JWT_ACCESS_SECRET');
    if (!secret && this.config.get<string>('NODE_ENV') === 'production') {
      throw new Error('JWT_ACCESS_SECRET must be set in production');
    }
    return secret ?? 'dev-only-insecure-access-key';
  }

  private getAccessTtl(): string {
    return this.config.get<string>('JWT_ACCESS_TTL') ?? '15m';
  }

  private async issueTokenPair(user: {
    id: string;
    email: string;
    fullName: string;
    isDemo: boolean;
  }): Promise<AuthTokenResponse> {
    const expiresIn = this.getAccessTtl();
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      fullName: user.fullName,
      isDemo: user.isDemo,
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.getAccessSecret(),
      expiresIn: expiresIn as `${number}${'s' | 'm' | 'h' | 'd'}`,
    });

    const rawRefreshToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashRefreshToken(rawRefreshToken),
        expiresAt,
      },
    });

    const profile = await this.getMe(user.id);
    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn,
      user: profile,
    };
  }

  async register(input: RegisterInput): Promise<AuthTokenResponse> {
    const normalizedEmail = input.email.toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) {
      throw new ConflictException({
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'An account with this email already exists',
      });
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const workspaceName = input.workspaceName ?? `${input.fullName}'s Workspace`;
    const workspaceSlug = slugifyWorkspace(workspaceName);

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          fullName: input.fullName,
          passwordHash,
          isDemo: false,
        },
      });

      const workspace = await tx.workspace.create({
        data: {
          name: workspaceName,
          slug: workspaceSlug,
          baseCurrency: input.baseCurrency,
          isDemo: false,
          members: {
            create: {
              userId: user.id,
              role: WorkspaceRole.OWNER,
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          workspaceId: workspace.id,
          actorId: user.id,
          action: 'workspace.created',
          entityType: 'workspace',
          entityId: workspace.id,
          metadata: { source: 'register' },
        },
      });

      return user;
    });

    return this.issueTokenPair(createdUser);
  }

  async login(input: LoginInput): Promise<AuthTokenResponse> {
    const normalizedEmail = input.email.toLowerCase();
    const user = await this.prisma.user.findUnique({ where: { email: normalizedEmail } });

    if (!user) {
      throw new UnauthorizedException({
        code: ErrorCodes.AUTH_INVALID_CREDENTIALS,
        message: 'Invalid email or password',
      });
    }

    const valid = await bcrypt.compare(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException({
        code: ErrorCodes.AUTH_INVALID_CREDENTIALS,
        message: 'Invalid email or password',
      });
    }

    return this.issueTokenPair(user);
  }

  async demoLogin(): Promise<AuthTokenResponse> {
    if (this.config.get<string>('DEMO_ENABLED') === 'false') {
      throw new ForbiddenException({
        code: ErrorCodes.DEMO_ACTION_FORBIDDEN,
        message: 'Demo login is disabled in this environment',
      });
    }

    const demoEmail = (this.config.get<string>('DEMO_USER_EMAIL') ?? 'demo@ledgerflow.app').toLowerCase();
    const demoUser = await this.prisma.user.findUnique({ where: { email: demoEmail } });

    if (!demoUser || !demoUser.isDemo) {
      throw new NotFoundException({
        code: 'DEMO_ACCOUNT_NOT_SEEDED',
        message: 'Demo account is not seeded yet. Run `pnpm db:seed` first.',
      });
    }

    return this.issueTokenPair(demoUser);
  }

  async refresh(rawRefreshToken: string): Promise<AuthTokenResponse> {
    const tokenHash = hashRefreshToken(rawRefreshToken);

    const user = await this.prisma.$transaction(async (tx) => {
      const stored = await tx.refreshToken.findUnique({
        where: { tokenHash },
        include: { user: true },
      });

      if (!stored || stored.revokedAt || stored.expiresAt <= new Date()) {
        throw new UnauthorizedException({
          code: ErrorCodes.AUTH_TOKEN_EXPIRED,
          message: 'Refresh token is invalid, revoked, or expired',
        });
      }

      await tx.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      });

      return stored.user;
    });

    return this.issueTokenPair(user);
  }

  async logout(rawRefreshToken: string): Promise<{ success: true }> {
    const tokenHash = hashRefreshToken(rawRefreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  async getMe(userId: string): Promise<AuthUserProfile> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        memberships: {
          include: {
            workspace: {
              select: {
                id: true,
                name: true,
                slug: true,
                baseCurrency: true,
                isDemo: true,
              },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!user) {
      throw new UnauthorizedException({
        code: ErrorCodes.AUTH_TOKEN_EXPIRED,
        message: 'User account not found',
      });
    }

    const workspaces: WorkspaceSummary[] = user.memberships.map((m) => ({
      id: m.workspace.id,
      name: m.workspace.name,
      slug: m.workspace.slug,
      baseCurrency: m.workspace.baseCurrency === 'USD' ? 'USD' : 'VND',
      isDemo: m.workspace.isDemo,
      role: m.role,
    }));

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      isDemo: user.isDemo,
      workspaces,
    };
  }
}
