import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { Types } from 'mongoose';
import { ProjectsService } from './projects.service.js';

const { mockProjectModel, mockBlueprintModel } = vi.hoisted(() => ({
  mockProjectModel: class {
    constructor(data: any) {
      Object.assign(this, data);
      this.save = vi.fn().mockResolvedValue(this);
    }
    static findOne = vi.fn();
    static find = vi.fn();
  },
  mockBlueprintModel: {
    countDocuments: vi.fn(),
    deleteMany: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({ deletedCount: 0 }) })
  }
}));

const { mockUsersService } = vi.hoisted(() => ({
  mockUsersService: {}
}));

describe('ProjectsService', () => {
  let service: ProjectsService;

  beforeEach(() => {
    vi.resetAllMocks();
    service = new ProjectsService(
      mockProjectModel as any,
      undefined,
      undefined,
      undefined,
      undefined,
      mockBlueprintModel as any
    );
  });

  const query = (resolvedValue: any) => {
    const promise = Promise.resolve(resolvedValue);
    return {
      exec: vi.fn().mockResolvedValue(resolvedValue),
      then: promise.then.bind(promise),
      catch: promise.catch.bind(promise)
    } as any;
  };

  describe('slugify', () => {
    it('converts name to lowercase kebab slug', () => {
      const slug = (service as any).slugify('My Project Name');
      expect(slug).toBe('my-project-name');
    });

    it('removes special characters', () => {
      const slug = (service as any).slugify('Hello, World! @2024');
      expect(slug).toBe('hello-world-2024');
    });

    it('trims leading/trailing dashes', () => {
      const slug = (service as any).slugify('---Test---');
      expect(slug).toBe('test');
    });

    it('returns empty string for only special chars', () => {
      const slug = (service as any).slugify('!!!');
      expect(slug).toBe('');
    });
  });

  describe('create', () => {
    const ownerId = new Types.ObjectId().toString();
    const projectId = new Types.ObjectId().toString();

    beforeEach(() => {
      mockProjectModel.findOne.mockReturnValue(query(null));
    });

    it('creates a project with slugified name', async () => {
      const result = await service.create(ownerId, {
        name: 'Test Project',
        description: 'A test',
        intendedUse: 'authorized study',
        targetStack: { frontend: 'React', backend: 'NestJS', database: 'MongoDB' }
      });
      expect(result.slug).toBe('test-project');
      expect(mockProjectModel.findOne).toHaveBeenCalled();
    });

    it('throws ConflictException for duplicate slug', async () => {
      mockProjectModel.findOne.mockReturnValue(query({ _id: projectId, slug: 'test-project' }));
      await expect(
        service.create(ownerId, { name: 'Test Project', intendedUse: 'study' })
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('throws ConflictException for invalid name (empty slug)', async () => {
      await expect(
        service.create(ownerId, { name: '!!!', intendedUse: 'study' })
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('findById', () => {
    const ownerId = new Types.ObjectId().toString();
    const projectId = new Types.ObjectId().toString();

    it('throws NotFoundException for invalid ObjectId', async () => {
      await expect(service.findById(ownerId, 'not-an-id')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws NotFoundException when project not found', async () => {
      mockProjectModel.findOne.mockReturnValue(query(null));
      await expect(service.findById(ownerId, projectId)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns project when found and owned', async () => {
      const project = { _id: projectId, ownerId, name: 'Test', visibility: 'private' };
      mockProjectModel.findOne.mockReturnValue(query(project));
      const result = await service.findById(ownerId, projectId);
      expect(result).toBe(project);
    });

    it('does not mutate public project visibility on read (side-effect-free GET)', async () => {
      const project = { _id: projectId, ownerId, name: 'Test', visibility: 'public', save: vi.fn().mockResolvedValue(true) };
      mockProjectModel.findOne.mockReturnValue(query(project));
      mockBlueprintModel.countDocuments.mockResolvedValue(0);

      const result = await service.findById(ownerId, projectId);
      expect(result.visibility).toBe('public');
      expect(project.save).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    const ownerId = new Types.ObjectId().toString();
    const projectId = new Types.ObjectId().toString();

    it('updates project and increments version', async () => {
      const project = {
        _id: projectId,
        ownerId,
        name: 'Old Name',
        slug: 'old-name',
        version: 1,
        save: vi.fn().mockResolvedValue({ _id: projectId, version: 2 })
      };
      mockProjectModel.findOne.mockReturnValueOnce(query(project));
      mockProjectModel.findOne.mockReturnValue(query(null));

      const result = await service.update(ownerId, projectId, { name: 'New Name' });
      expect(project.version).toBe(2);
    });

    it('throws NotFoundException for invalid projectId', async () => {
      await expect(service.update(ownerId, 'invalid', { name: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    });

    it('throws BadRequestException when updating visibility to public without blueprints', async () => {
      const project = {
        _id: projectId,
        ownerId,
        name: 'Test',
        visibility: 'private',
        version: 1,
        save: vi.fn().mockResolvedValue({ _id: projectId, version: 2 })
      };
      mockProjectModel.findOne.mockReturnValue(query(project));
      mockBlueprintModel.countDocuments.mockResolvedValue(0);

      await expect(
        service.update(ownerId, projectId, { visibility: 'public' })
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('allows updating visibility to public when blueprint exists', async () => {
      const project = {
        _id: projectId,
        ownerId,
        name: 'Test',
        visibility: 'private',
        version: 1,
        save: vi.fn().mockResolvedValue({ _id: projectId, version: 2 })
      };
      mockProjectModel.findOne.mockReturnValue(query(project));
      mockBlueprintModel.countDocuments.mockResolvedValue(1);

      await service.update(ownerId, projectId, { visibility: 'public' });
      expect(project.visibility).toBe('public');
      expect(project.save).toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    const ownerId = new Types.ObjectId().toString();
    const projectId = new Types.ObjectId().toString();

    it('permanently deletes the project instead of tombstoning', async () => {
      const project = {
        _id: projectId,
        ownerId,
        name: 'Test',
        status: 'active'
      };
      mockProjectModel.findOne.mockReturnValue(query(project));
      mockProjectModel.deleteOne = vi.fn().mockReturnValue(query({ deletedCount: 1 }));

      await service.delete(ownerId, projectId);
      expect(mockProjectModel.deleteOne).toHaveBeenCalled();
    });

    it('throws NotFoundException for invalid projectId', async () => {
      await expect(service.delete(ownerId, 'invalid')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
