import { WorkspaceRole } from '@ledgerflow/shared';
import { Request } from 'express';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  fullName: string;
  isDemo: boolean;
}

export interface WorkspaceContext {
  workspaceId: string;
  role: WorkspaceRole;
  baseCurrency: string;
  isDemo: boolean;
}

export interface AuthenticatedRequest extends Request {
  user: AccessTokenPayload;
  workspace?: WorkspaceContext;
}
