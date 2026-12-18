
'use server';

import { authenticator } from 'otplib';
import QRCode from 'qrcode';
import { db } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';

// Generate 2FA Secret and QR Code
export async function generate2FASecret(email: string) {
  try {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      return { success: false, error: 'Email is required.' };
    }

    const [user] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!user) {
      return { success: false, error: 'User not found.' };
    }

    const secret = authenticator.generateSecret();

    const otpauth = authenticator.keyuri(
      normalizedEmail,
      'Apex Vault',
      secret
    );

    const qrCodeUrl = await QRCode.toDataURL(otpauth);

    await db
      .update(users)
      .set({
        twoFactorSecret: secret,
        twoFactorEnabled: false,
      })
      .where(eq(users.email, normalizedEmail));

    return {
      success: true,
      secret,
      qrCodeUrl,
    };
  } catch (error) {
    console.error('2FA secret generation error:', error);

    return {
      success: false,
      error: 'Failed to generate 2FA secret.',
    };
  }
}

// Verify and Enable 2FA
export async function verifyAndEnable2FA(
  email: string,
  token: string
) {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const normalizedToken = token.trim();

    if (!/^\d{6}$/.test(normalizedToken)) {
      return {
        success: false,
        error: 'Please enter a valid 6-digit authenticator code.',
      };
    }

    const [user] = await db
      .select({
        twoFactorSecret: users.twoFactorSecret,
      })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (!user || !user.twoFactorSecret) {
      return {
        success: false,
        error: 'No 2FA secret found. Please restart setup.',
      };
    }

    const isValid = authenticator.verify({
      token: normalizedToken,
      secret: user.twoFactorSecret,
    });

    if (!isValid) {
      return {
        success: false,
        error: 'Invalid authenticator code. Please try again.',
      };
    }

    await db
      .update(users)
      .set({ twoFactorEnabled: true })
      .where(eq(users.email, normalizedEmail));

    return {
      success: true,
      message: 'Two-Factor Authentication enabled successfully!',
    };
  } catch (error) {
    console.error('2FA verification error:', error);

    return {
      success: false,
      error: 'Failed to enable 2FA.',
    };
  }
}

// Disable 2FA
export async function disable2FA(email: string) {
  try {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail) {
      return {
        success: false,
        error: 'Email is required.',
      };
    }

    await db
      .update(users)
      .set({
        twoFactorEnabled: false,
        twoFactorSecret: null,
      })
      .where(eq(users.email, normalizedEmail));

    return {
      success: true,
      message: 'Two-Factor Authentication has been disabled.',
    };
  } catch (error) {
    console.error('2FA disable error:', error);

    return {
      success: false,
      error: 'Failed to disable 2FA.',
    };
  }
}
