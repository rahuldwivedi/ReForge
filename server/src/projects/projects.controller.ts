import { Controller, Post, Get, Patch, Delete, Body, Param, Req, UseGuards, Inject } from '@nestjs/common';
import { ProjectsService, CreateProjectDto, UpdateProjectDto } from './projects.service.js';
import { AuthGuard } from '../auth/guards/auth.guard.js';

@Controller('projects')
@UseGuards(AuthGuard)
export class ProjectsController {
  constructor(@Inject(ProjectsService) private projectsService: ProjectsService) {}

  @Post()
  async create(@Req() req: any, @Body() body: CreateProjectDto) {
    const project = await this.projectsService.create(req.user.id, body);
    return { project };
  }

  @Get()
  async list(@Req() req: any) {
    const projects = await this.projectsService.list(req.user.id);
    return { projects };
  }

  @Get(':id')
  async get(@Req() req: any, @Param('id') id: string) {
    const project = await this.projectsService.findById(req.user.id, id);
    return { project };
  }

  @Patch(':id')
  async update(@Req() req: any, @Param('id') id: string, @Body() body: UpdateProjectDto) {
    const project = await this.projectsService.update(req.user.id, id, body);
    return { project };
  }

  @Delete(':id')
  async delete(@Req() req: any, @Param('id') id: string) {
    await this.projectsService.delete(req.user.id, id);
    return { success: true };
  }
}
