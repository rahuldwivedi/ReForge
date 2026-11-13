import { Controller, Get } from '@nestjs/common';

@Controller('openapi.json')
export class OpenApiController {
  @Get()
  getSpec() {
    return {
      openapi: '3.0.3',
      info: {
        title: 'ReForge API',
        version: '0.1.0',
        description: 'Reverse-engineering investigation and modernization blueprint platform API'
      },
      servers: [{ url: '/api/v1' }],
      paths: {
        '/auth/register': { post: { summary: 'Register user account' } },
        '/auth/login': { post: { summary: 'Authenticate and receive bearer token' } },
        '/auth/forgot-password': { post: { summary: 'Request 6-digit email OTP reset code' } },
        '/auth/reset-password': { post: { summary: 'Verify OTP and reset password' } },
        '/me': { get: { summary: 'Get authenticated user profile' } },
        '/capabilities': { get: { summary: 'Inspect supported formats and engine readiness' } },
        '/metrics': { get: { summary: 'Authenticated queue and system metrics' } },
        '/projects': { get: { summary: 'List projects' }, post: { summary: 'Create project' } },
        '/projects/{projectId}/artifacts': { get: { summary: 'List artifacts (supports ?limit=&skip=)' }, post: { summary: 'Upload artifact with attestation' } },
        '/projects/{projectId}/jobs': { get: { summary: 'List jobs (supports ?limit=&skip=)' }, post: { summary: 'Enqueue analysis job' } },
        '/projects/{projectId}/jobs/{jobId}/events': { get: { summary: 'SSE stream of job progress' } },
        '/projects/{projectId}/investigation': { get: { summary: 'Aggregated investigation summary' } },
        '/projects/{projectId}/findings': { get: { summary: 'List findings (supports ?limit=&skip=&search=)' } },
        '/projects/{projectId}/blueprints': { get: { summary: 'List blueprints (supports ?limit=&skip=)' } },
        '/projects/{projectId}/blueprints/generate': { post: { summary: 'Generate modernization blueprint' } },
        '/public/blueprints': { get: { summary: 'List public showcase blueprints' } }
      }
    };
  }
}
