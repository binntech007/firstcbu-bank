
'use server';

import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/lib/db';

import {
  users,
  ledgerAccounts,
  verificationCodes,
} from '@/lib/db/schema';

import {
  CustomerRegisterSchema,
  CustomerRegisterInput,
  CurrencyCode,
} from '@/lib/validations/auth';

import { sendEmail } from '@/lib/mail';

// Generate a unique development account number.
function generateAccountNumber(): string {
  const randomDigits = crypto.randomInt(100000000, 1000000000);
  return `3${randomDigits}`;
}

// STEP 1: Initiate registration.
export async function initiateRegistration(
  formData: CustomerRegisterInput
) {
  try {
    const validated = CustomerRegisterSchema.parse(formData);

    const email = validated.email.trim().toLowerCase();

    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existingUser) {
      return {
        success: false,
        error: 'An account with this email already exists.',
      };
    }

    const code = crypto
      .randomInt(100000, 1000000)
      .toString();

    const expiresAt = new Date(
      Date.now() + 15 * 60 * 1000
    );

    const hashedPassword = await bcrypt.hash(
      validated.password,
      12
    );

    await db
      .insert(verificationCodes)
      .values({
        email,
        code,
        password: hashedPassword,
        fullName: validated.fullName,
        phone: validated.phone,
        country: validated.country,
        gender: validated.gender,
        streetAddress: validated.streetAddress,
        primaryCurrency: validated.primaryCurrency,
        expiresAt,
      })
      .onConflictDoUpdate({
        target: verificationCodes.email,
        set: {
          code,
          password: hashedPassword,
          fullName: validated.fullName,
          phone: validated.phone,
          country: validated.country,
          gender: validated.gender,
          streetAddress: validated.streetAddress,
          primaryCurrency: validated.primaryCurrency,
          expiresAt,
        },
      });

    await sendEmail({
      to: email,
      subject: 'FirstCBU Test Account - Email Verification',
      html: `
        <div style="
          font-family: Arial, sans-serif;
          background: #0B0F17;
          color: #E2E8F0;
          padding: 24px;
          border-radius: 12px;
        ">
          <h2 style="color: #8B5CF6;">
            Email Verification
          </h2>

          <p>Your development verification code is:</p>

          <h1 style="
            color: #FFFFFF;
            letter-spacing: 4px;
          ">
            ${code}
          </h1>

          <p style="color: #94A3B8;">
            This code expires in 15 minutes.
          </p>
        </div>
      `,
    });

    return {
      success: true,
      requiresVerification: true,
    };

  } catch (error) {
    if (error instanceof z.ZodError) {
      return {
        success: false,
        fieldErrors: error.flatten().fieldErrors,
      };
    }

    console.error('Registration initiation failed:', error);

    return {
      success: false,
      error: 'Unable to initiate registration. Please try again.',
    };
  }
}

// STEP 2: Verify email and create development customer account.
export async function verifyAndRegister(
  email: string,
  code: string,
  primaryCurrency: CurrencyCode
) {
  try {
    const normalizedEmail = email.trim().toLowerCase();

    const [record] = await db
      .select()
      .from(verificationCodes)
      .where(eq(verificationCodes.email, normalizedEmail))
      .limit(1);

    if (!record) {
      return {
        success: false,
        error: 'Verification request not found.',
      };
    }

    if (record.code !== code) {
      return {
        success: false,
        error: 'Invalid verification code.',
      };
    }

    if (new Date() > record.expiresAt) {
      return {
        success: false,
        error: 'Verification code has expired.',
      };
    }

    // Never trust the currency supplied by the browser.
    if (record.primaryCurrency !== primaryCurrency) {
      return {
        success: false,
        error: 'Selected currency does not match registration.',
      };
    }

    const [existingUser] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingUser) {
      return {
        success: false,
        error: 'An account with this email already exists.',
      };
    }

    // Generate an account number and check uniqueness.
    let accountNumber = '';
    let unique = false;

    for (let attempt = 0; attempt < 10; attempt++) {
      const candidate = generateAccountNumber();

      const [existingAccount] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.accountNumber, candidate))
        .limit(1);

      if (!existingAccount) {
        accountNumber = candidate;
        unique = true;
        break;
      }
    }

    if (!unique) {
      throw new Error('Unable to generate a unique account number.');
    }

    // Create customer.
    const [newUser] = await db
      .insert(users)
      .values({
        name: record.fullName,
        email: record.email,
        password: record.password,
        phone: record.phone,
        country: record.country,
        gender: record.gender,
        streetAddress: record.streetAddress,
        accountNumber,
        role: 'customer',
        kycStatus: 'pending',
      })
      .returning();

    if (!newUser) {
      throw new Error('Customer account creation failed.');
    }

    try {
      // Create primary vault.
      await db
        .insert(ledgerAccounts)
        .values({
          userId: newUser.id,
          accountNumber: newUser.accountNumber,
          name: `Primary Vault (${record.primaryCurrency})`,
          category: 'liability',
          currency: record.primaryCurrency as CurrencyCode,
        });

    } catch (vaultError) {
      // Remove incomplete customer if vault creation fails.
      await db
        .delete(users)
        .where(eq(users.id, newUser.id));

      throw vaultError;
    }

    // Remove temporary verification record.
    await db
      .delete(verificationCodes)
      .where(eq(verificationCodes.email, normalizedEmail));

    return {
      success: true,
      user: {
        id: newUser.id,
        name: newUser.name,
        email: newUser.email,
        accountNumber: newUser.accountNumber,
      },
    };

  } catch (error) {
    console.error('Account creation failed:', error);

    return {
      success: false,
      error: 'Account creation failed. Please try again.',
    };
  }
}
