/**
 * FlowForge — Integration Tests
 *
 * Tests API endpoints, RBAC, tenant isolation, and workflow CRUD.
 * Uses an in-memory approach with mocked repositories since we don't
 * spin up a real database in unit/integration test mode.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const request = require('supertest');
import { JwtService } from '@nestjs/jwt';
import { getRepositoryToken } from '@nestjs/typeorm';
import { UserRole, Tenant, User, Workflow, WorkflowVersion, Run, RunStep, RunLog } from '../../entities';
import type { AuthenticatedUser, JwtPayload } from '../auth/auth.dto';
import { AuthModule } from '../auth/auth.module';
import { WorkflowsModule } from '../workflows/workflows.module';
import { RunsModule } from '../runs/runs.module';
import { TenantsModule } from '../tenants/tenants.module';
import { EventsModule } from '../events/events.module';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';

// ─── Mock Repository Factory ───────────────────────────────────────────────

function createMockRepository() {
  const store: Record<string, unknown>[] = [];
  return {
    create: jest.fn((data: Record<string, unknown>) => ({ id: `mock-${Date.now()}-${Math.random()}`, ...data })),
    save: jest.fn(async (entity: Record<string, unknown>) => {
      const existing = store.findIndex((e) => e['id'] === entity['id']);
      if (existing >= 0) {
        store[existing] = { ...store[existing], ...entity };
        return store[existing];
      }
      if (!entity['id']) entity['id'] = `mock-${Date.now()}-${Math.random()}`;
      store.push(entity);
      return entity;
    }),
    findOne: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
      return store.find((e) =>
        Object.entries(where).every(([k, v]) => e[k] === v),
      ) ?? null;
    }),
    findAndCount: jest.fn(async () => [store, store.length]),
    find: jest.fn(async () => store),
    count: jest.fn(async () => store.length),
    update: jest.fn(),
    remove: jest.fn(async (entity: Record<string, unknown>) => {
      const idx = store.findIndex((e) => e['id'] === entity['id']);
      if (idx >= 0) store.splice(idx, 1);
    }),
    createQueryBuilder: jest.fn(() => ({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      select: jest.fn().mockReturnThis(),
      getCount: jest.fn(async () => 0),
      getRawOne: jest.fn(async () => ({ avg: null })),
    })),
  };
}

// ─── Test Suite ─────────────────────────────────────────────────────────────

describe('API Integration Tests', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const TENANT_A_ID = 'tenant-a-uuid';
  const TENANT_B_ID = 'tenant-b-uuid';

  function makeToken(tenantId: string, role: UserRole = UserRole.ADMIN): string {
    const payload: JwtPayload = {
      sub: `user-${tenantId}`,
      email: `user@${tenantId}.com`,
      tenantId,
      role,
    };
    return jwtService.sign(payload);
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        ThrottlerModule.forRoot([{ ttl: 60000, limit: 1000 }]),
        AuthModule,
        TenantsModule,
        WorkflowsModule,
        RunsModule,
        EventsModule,
      ],
    })
      .overrideProvider(getRepositoryToken(User))
      .useValue(createMockRepository())
      .overrideProvider(getRepositoryToken(Tenant))
      .useValue(createMockRepository())
      .overrideProvider(getRepositoryToken(Workflow))
      .useValue(createMockRepository())
      .overrideProvider(getRepositoryToken(WorkflowVersion))
      .useValue(createMockRepository())
      .overrideProvider(getRepositoryToken(Run))
      .useValue(createMockRepository())
      .overrideProvider(getRepositoryToken(RunStep))
      .useValue(createMockRepository())
      .overrideProvider(getRepositoryToken(RunLog))
      .useValue(createMockRepository())
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );

    await app.init();
    jwtService = moduleFixture.get<JwtService>(JwtService);
  });

  afterAll(async () => {
    await app.close();
  });

  // ─── Auth Tests ─────────────────────────────────────────────────────────

  describe('Authentication', () => {
    it('should reject requests without a JWT token', () => {
      return request(app.getHttpServer())
        .get('/api/workflows')
        .expect(401);
    });

    it('should reject requests with an invalid token', () => {
      return request(app.getHttpServer())
        .get('/api/workflows')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);
    });

    it('should accept requests with a valid JWT', () => {
      const token = makeToken(TENANT_A_ID);
      return request(app.getHttpServer())
        .get('/api/workflows')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });
  });

  // ─── RBAC Tests ─────────────────────────────────────────────────────────

  describe('RBAC', () => {
    it('should allow Viewer to list workflows', () => {
      const token = makeToken(TENANT_A_ID, UserRole.VIEWER);
      return request(app.getHttpServer())
        .get('/api/workflows')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    });

    it('should forbid Viewer from creating workflows', () => {
      const token = makeToken(TENANT_A_ID, UserRole.VIEWER);
      return request(app.getHttpServer())
        .post('/api/workflows')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'test',
          steps: [
            { id: 's1', name: 'Step', type: 'http', config: { url: 'http://x.com', method: 'GET' }, dependsOn: [] },
          ],
        })
        .expect(403);
    });

    it('should allow Editor to create workflows', () => {
      const token = makeToken(TENANT_A_ID, UserRole.EDITOR);
      return request(app.getHttpServer())
        .post('/api/workflows')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'test-editor',
          steps: [
            { id: 's1', name: 'Step', type: 'http', config: { url: 'http://x.com', method: 'GET' }, dependsOn: [] },
          ],
        })
        .expect(201);
    });

    it('should allow Admin to delete workflows', async () => {
      // First create a workflow
      const editorToken = makeToken(TENANT_A_ID, UserRole.EDITOR);
      const createRes = await request(app.getHttpServer())
        .post('/api/workflows')
        .set('Authorization', `Bearer ${editorToken}`)
        .send({
          name: 'to-delete',
          steps: [
            { id: 's1', name: 'Step', type: 'http', config: { url: 'http://x.com', method: 'GET' }, dependsOn: [] },
          ],
        })
        .expect(201);

      const adminToken = makeToken(TENANT_A_ID, UserRole.ADMIN);
      return request(app.getHttpServer())
        .delete(`/api/workflows/${createRes.body.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(204);
    });
  });

  // ─── Input Validation Tests ───────────────────────────────────────────────

  describe('Input Validation', () => {
    it('should reject workflow with invalid step type', () => {
      const token = makeToken(TENANT_A_ID, UserRole.EDITOR);
      return request(app.getHttpServer())
        .post('/api/workflows')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'bad-type',
          steps: [
            { id: 's1', name: 'Step', type: 'invalid', config: {}, dependsOn: [] },
          ],
        })
        .expect(400);
    });

    it('should reject workflow with empty name', () => {
      const token = makeToken(TENANT_A_ID, UserRole.EDITOR);
      return request(app.getHttpServer())
        .post('/api/workflows')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: '',
          steps: [
            { id: 's1', name: 'Step', type: 'http', config: { url: 'http://x.com', method: 'GET' }, dependsOn: [] },
          ],
        })
        .expect(400);
    });

    it('should reject workflow with no steps', () => {
      const token = makeToken(TENANT_A_ID, UserRole.EDITOR);
      return request(app.getHttpServer())
        .post('/api/workflows')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'no-steps', steps: [] })
        .expect(400);
    });

    it('should strip unknown fields (whitelist)', () => {
      const token = makeToken(TENANT_A_ID, UserRole.EDITOR);
      return request(app.getHttpServer())
        .post('/api/workflows')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'with-extra',
          steps: [
            { id: 's1', name: 'Step', type: 'http', config: { url: 'http://x.com', method: 'GET' }, dependsOn: [] },
          ],
          maliciousField: 'DROP TABLE users;',
        })
        .expect(400); // forbidNonWhitelisted rejects unknown fields
    });
  });

  // ─── Tenant Isolation Tests ───────────────────────────────────────────────

  describe('Tenant Isolation', () => {
    it('should NOT allow tenant B to see tenant A workflows', async () => {
      // Create workflow as tenant A
      const tokenA = makeToken(TENANT_A_ID, UserRole.EDITOR);
      const createRes = await request(app.getHttpServer())
        .post('/api/workflows')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'tenant-a-workflow',
          steps: [
            { id: 's1', name: 'Step', type: 'http', config: { url: 'http://x.com', method: 'GET' }, dependsOn: [] },
          ],
        })
        .expect(201);

      // Try to access as tenant B
      const tokenB = makeToken(TENANT_B_ID, UserRole.ADMIN);
      return request(app.getHttpServer())
        .get(`/api/workflows/${createRes.body.id}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404); // Should not find it — tenant isolation
    });

    it('should NOT allow tenant B to delete tenant A workflows', async () => {
      const tokenA = makeToken(TENANT_A_ID, UserRole.EDITOR);
      const createRes = await request(app.getHttpServer())
        .post('/api/workflows')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'tenant-a-protected',
          steps: [
            { id: 's1', name: 'Step', type: 'http', config: { url: 'http://x.com', method: 'GET' }, dependsOn: [] },
          ],
        })
        .expect(201);

      const tokenB = makeToken(TENANT_B_ID, UserRole.ADMIN);
      return request(app.getHttpServer())
        .delete(`/api/workflows/${createRes.body.id}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404); // Can't even find it to delete
    });

    it('should NOT allow tenant B to access tenant A runs', async () => {
      const tokenA = makeToken(TENANT_A_ID, UserRole.EDITOR);
      
      // 1. Create Workflow A
      const wfRes = await request(app.getHttpServer())
        .post('/api/workflows')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'tenant-a-workflow-run',
          steps: [
            { id: 's1', name: 'Step', type: 'http', config: { url: 'http://x.com', method: 'GET' }, dependsOn: [] },
          ],
        })
        .expect(201);
        
      // 2. Trigger Run A
      const runRes = await request(app.getHttpServer())
        .post(`/api/workflows/${wfRes.body.id}/runs`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({})
        .expect(201);
        
      // 3. Try to access Run A as Tenant B
      const tokenB = makeToken(TENANT_B_ID, UserRole.EDITOR);
      return request(app.getHttpServer())
        .get(`/api/runs/${runRes.body.id}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404); // Should not find it
    });
  });
});
