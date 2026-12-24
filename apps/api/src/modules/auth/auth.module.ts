import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { WorkspaceRoleGuard } from './guards/workspace-role.guard';

@Global()
@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, WorkspaceRoleGuard],
  exports: [AuthService, JwtAuthGuard, WorkspaceRoleGuard, JwtModule],
})
export class AuthModule {}
