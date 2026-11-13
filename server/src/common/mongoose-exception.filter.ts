import { ExceptionFilter, Catch, ArgumentsHost, HttpStatus } from '@nestjs/common';
import { Response } from 'express';

@Catch()
export class MongooseExceptionFilter implements ExceptionFilter {
  catch(exception: any, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();

    if (exception && typeof exception.getStatus === 'function') {
      const status = exception.getStatus();
      const resBody = exception.getResponse();
      return response.status(status).json(
        typeof resBody === 'string' ? { statusCode: status, message: resBody } : resBody
      );
    }

    if (exception?.name === 'CastError' || exception?.name === 'ValidationError') {
      return response.status(HttpStatus.BAD_REQUEST).json({
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: exception.name === 'CastError' ? 'Invalid identifier format' : 'Invalid input payload'
      });
    }

    if (exception?.code === 11000) {
      return response.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        message: 'Duplicate resource conflict'
      });
    }

    return response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred'
    });
  }
}
