import 'reflect-metadata';
import { describe, it, beforeAll, afterAll, expect } from 'vitest';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { MongooseModule } from '@nestjs/mongoose';
import request from 'supertest';
import { HealthModule } from '../src/health/health.module.js';
import { UsersModule } from '../src/users/users.module.js';
import { AuthModule } from '../src/auth/auth.module.js';
import { ProjectsModule } from '../src/projects/projects.module.js';

describe('ReForge Phase 1 E2E Integration Suite', () => {
  let app: INestApplication;
  let mongod: MongoMemoryServer;

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    const uri = mongod.getUri();

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        MongooseModule.forRoot(uri),
        HealthModule,
        UsersModule,
        AuthModule,
        ProjectsModule
      ]
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (mongod) await mongod.stop();
  });

  describe('1. Health & Readiness', () => {
    it('GET /api/v1/health returns 200 ok', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
    });

    it('GET /api/v1/health/ready returns 200 ready', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health/ready');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ready');
      expect(res.body.database).toBe('connected');
    });
  });

  describe('2. Authentication & Authorization', () => {
    it('rejects registration with short password', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ email: 'test@example.com', password: '123' });
      expect(res.status).toBe(400);
    });

    let tokenUserA: string;

    it('registers user A successfully', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ email: 'userA@reforge.test', password: 'password123' });
      expect(res.status).toBe(201);
      expect(res.body.user.email).toBe('usera@reforge.test');
      expect(res.body.token).toBeDefined();
      tokenUserA = res.body.token;
    });

    it('rejects duplicate email registration', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ email: 'userA@reforge.test', password: 'anotherpassword' });
      expect(res.status).toBe(409);
    });

    it('logs in user A successfully', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'userA@reforge.test', password: 'password123' });
      expect(res.status).toBe(201);
      expect(res.body.token).toBeDefined();
    });

    it('rejects login with invalid password', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'userA@reforge.test', password: 'wrongpassword' });
      expect(res.status).toBe(401);
    });

    it('GET /api/v1/me returns authenticated profile', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/me')
        .set('Authorization', `Bearer ${tokenUserA}`);
      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe('usera@reforge.test');
    });

    it('GET /api/v1/me rejects unauthenticated request', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/me');
      expect(res.status).toBe(401);
    });
  });

  describe('3. Project Management & Tenant Isolation', () => {
    let tokenUserA: string;
    let tokenUserB: string;
    let projectAId: string;

    beforeAll(async () => {
      // Login User A
      const resA = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'userA@reforge.test', password: 'password123' });
      tokenUserA = resA.body.token;

      // Register User B
      const resB = await request(app.getHttpServer())
        .post('/api/v1/auth/register')
        .send({ email: 'userB@reforge.test', password: 'password456' });
      tokenUserB = resB.body.token;
    });

    it('User A creates Project A', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          name: 'Bhargav Pizza Chain',
          description: 'Pizza ordering mobile and web platform',
          intendedUse: 'authorized modernization',
          targetStack: { frontend: 'React Native', backend: 'NestJS', database: 'MongoDB' }
        });

      expect(res.status).toBe(201);
      expect(res.body.project.name).toBe('Bhargav Pizza Chain');
      expect(res.body.project.slug).toBe('bhargav-pizza-chain');
      expect(res.body.project.visibility).toBe('private');
      projectAId = res.body.project._id;
    });

    it('User A cannot create duplicate slug project', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({
          name: 'Bhargav Pizza Chain',
          description: 'Duplicate attempt'
        });
      expect(res.status).toBe(409);
    });

    it('User B CAN create project with identical name (per-owner slug isolation)', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/projects')
        .set('Authorization', `Bearer ${tokenUserB}`)
        .send({
          name: 'Bhargav Pizza Chain',
          description: "User B's independent pizza app"
        });
      expect(res.status).toBe(201);
      expect(res.body.project.slug).toBe('bhargav-pizza-chain');
    });

    it('User B cannot see User A project in list', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/projects')
        .set('Authorization', `Bearer ${tokenUserB}`);

      expect(res.status).toBe(200);
      expect(res.body.projects.length).toBe(1);
      expect(res.body.projects[0]._id).not.toBe(projectAId);
    });

    it('TENANT ISOLATION: User B cannot access User A project by ID', async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}`)
        .set('Authorization', `Bearer ${tokenUserB}`);

      expect(res.status).toBe(404);
    });

    it('TENANT ISOLATION: User B cannot delete User A project', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/projects/${projectAId}`)
        .set('Authorization', `Bearer ${tokenUserB}`);

      expect(res.status).toBe(404);
    });

    it('User A can update Project A', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/projects/${projectAId}`)
        .set('Authorization', `Bearer ${tokenUserA}`)
        .send({ description: 'Updated pizza description' });

      expect(res.status).toBe(200);
      expect(res.body.project.description).toBe('Updated pizza description');
      expect(res.body.project.version).toBe(2);
    });

    it('User A can delete Project A (tombstoned)', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/api/v1/projects/${projectAId}`)
        .set('Authorization', `Bearer ${tokenUserA}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);

      // Now inaccessible
      const getRes = await request(app.getHttpServer())
        .get(`/api/v1/projects/${projectAId}`)
        .set('Authorization', `Bearer ${tokenUserA}`);
      expect(getRes.status).toBe(404);
    });
  });
});
