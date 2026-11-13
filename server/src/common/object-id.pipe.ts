import { BadRequestException, Injectable, PipeTransform, ArgumentMetadata } from '@nestjs/common';
import { Types } from 'mongoose';

const OBJECT_ID_PARAMS = new Set(['id', 'projectId', 'artifactId', 'sourceArtifactId']);

/**
 * Reject malformed database identifiers before they reach Mongoose.  This
 * keeps malformed public input on the 400 path rather than relying on a
 * downstream CastError.
 */
@Injectable()
export class ObjectIdParamPipe implements PipeTransform {
  transform(value: unknown, metadata: ArgumentMetadata): unknown {
    if (
      metadata.type === 'param' &&
      metadata.data &&
      OBJECT_ID_PARAMS.has(metadata.data) &&
      (typeof value !== 'string' || !Types.ObjectId.isValid(value))
    ) {
      throw new BadRequestException(`Invalid ${metadata.data} format`);
    }
    return value;
  }
}
