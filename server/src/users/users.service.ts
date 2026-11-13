import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument } from './schemas/user.schema.js';

@Injectable()
export class UsersService {
  constructor(@InjectModel(User.name) private userModel: Model<UserDocument>) {}

  async create(email: string, passwordHash: string, name?: string): Promise<UserDocument> {
    const user = new this.userModel({
      email,
      passwordHash,
      ...(name?.trim() ? { name: name.trim() } : {})
    });
    return user.save();
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email: email.toLowerCase().trim() }).exec();
  }

  async findById(id: string): Promise<UserDocument | null> {
    return this.userModel.findById(id).exec();
  }

  async setResetOtp(userId: string, otpHash: string, expiresAt: Date): Promise<void> {
    await this.userModel.updateOne(
      { _id: userId },
      { $set: { resetOtpHash: otpHash, resetOtpExpiresAt: expiresAt, resetOtpAttempts: 0 } }
    ).exec();
  }

  async incrementResetOtpAttempts(userId: string): Promise<number> {
    const updated = await this.userModel.findByIdAndUpdate(
      userId,
      { $inc: { resetOtpAttempts: 1 } },
      { new: true }
    ).exec();
    return updated?.resetOtpAttempts ?? 0;
  }

  async resetPasswordAndClearOtp(userId: string, newPasswordHash: string): Promise<void> {
    await this.userModel.updateOne(
      { _id: userId },
      {
        $set: { passwordHash: newPasswordHash },
        $unset: { resetOtpHash: 1, resetOtpExpiresAt: 1, resetOtpAttempts: 1 }
      }
    ).exec();
  }
}
