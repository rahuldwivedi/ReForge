import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type UserDocument = User & Document;

@Schema({ timestamps: true, collection: 'users' })
export class User {
  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ type: String, trim: true })
  name?: string;

  @Prop({ type: String, required: true })
  passwordHash!: string;

  @Prop({ type: String, default: 'user', enum: ['user', 'admin'] })
  role!: string;

  @Prop({ type: String, default: 'active', enum: ['active', 'suspended', 'deactivated'] })
  status!: string;

  @Prop({ type: String })
  resetOtpHash?: string;

  @Prop({ type: Date })
  resetOtpExpiresAt?: Date;

  @Prop({ type: Number, default: 0 })
  resetOtpAttempts?: number;
}

export const UserSchema = SchemaFactory.createForClass(User);
