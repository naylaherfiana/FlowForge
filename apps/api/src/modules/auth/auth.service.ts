import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User, UserRole } from '../../entities';
import type { JwtPayload, AuthenticatedUser } from './auth.dto';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly jwtService: JwtService,
  ) {}

  async validateUser(
    email: string,
    password: string,
    tenantId?: string,
  ): Promise<User> {
    const query: any = { email, isActive: true };
    if (tenantId) {
      query.tenantId = tenantId;
    }
    const user = await this.userRepo.findOne({
      where: query,
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return user;
  }

  async login(
    email: string,
    password: string,
    tenantId?: string,
  ): Promise<{ accessToken: string; tenantId: string }> {
    const user = await this.validateUser(email, password, tenantId);

    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      tenantId: user.tenantId,
      role: user.role,
    };

    return {
      accessToken: this.jwtService.sign(payload),
      tenantId: user.tenantId,
    };
  }

  async register(
    tenantId: string,
    email: string,
    password: string,
    name: string,
    role: UserRole = UserRole.VIEWER,
  ): Promise<User> {
    const existing = await this.userRepo.findOne({
      where: { email, tenantId },
    });

    if (existing) {
      throw new UnauthorizedException('User with this email already exists');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = this.userRepo.create({
      tenantId,
      email,
      passwordHash,
      name,
      role,
    });

    return this.userRepo.save(user);
  }

  decodeToken(token: string): AuthenticatedUser {
    const payload = this.jwtService.verify<JwtPayload>(token);
    return {
      userId: payload.sub,
      email: payload.email,
      tenantId: payload.tenantId,
      role: payload.role,
    };
  }
}
