/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { RegistrantItem, EligibilityResult, EligibilityCheckDetail } from '../types';

/**
 * Certificate eligibility mirrors the backend rule strictly:
 * A registration is eligible for an admin-issued certificate if and only if
 * `registration.backendStatus === 'CONFIRMED'` AND `registration.attended === true`.
 * Tasks / assignments do not affect certificate eligibility.
 */
export const eligibilityService = {
  evaluateCertificateEligibility(registrant: RegistrantItem): EligibilityResult {
    const registrationConfirmed = registrant.backendStatus === 'CONFIRMED';
    const attendanceCompleted = registrant.attended === true;

    let registrationMessage = 'Registration is confirmed.';
    if (!registrationConfirmed) {
      if (registrant.backendStatus === 'PAYMENT_PENDING') {
        registrationMessage = 'Registration is awaiting payment approval (PAYMENT_PENDING).';
      } else if (registrant.backendStatus === 'PAYMENT_REJECTED') {
        registrationMessage = 'Registration payment was rejected (PAYMENT_REJECTED).';
      } else if (registrant.backendStatus === 'CANCELLED') {
        registrationMessage = 'Registration was cancelled (CANCELLED).';
      } else {
        registrationMessage = 'Registration must be CONFIRMED.';
      }
    }

    const attendanceMessage = attendanceCompleted
      ? 'Attendance has been marked by an administrator.'
      : 'Attendance has not been marked yet.';

    const registrationDetail: EligibilityCheckDetail = {
      passed: registrationConfirmed,
      message: registrationMessage,
    };

    const paymentDetail: EligibilityCheckDetail = {
      passed: registrationConfirmed,
      message: registrationMessage,
    };

    const attendanceDetail: EligibilityCheckDetail = {
      passed: attendanceCompleted,
      message: attendanceMessage,
    };

    const assignmentDetail: EligibilityCheckDetail = {
      passed: true,
      message: 'Tasks do not affect certificate eligibility.',
    };

    const reasons: string[] = [];
    if (!registrationConfirmed) reasons.push(registrationMessage);
    if (!attendanceCompleted) reasons.push(attendanceMessage);

    return {
      eligible: registrationConfirmed && attendanceCompleted,
      checks: {
        registrationConfirmed,
        paymentApproved: registrationConfirmed,
        attendanceCompleted,
        assignmentCompleted: true,
      },
      details: {
        registration: registrationDetail,
        payment: paymentDetail,
        attendance: attendanceDetail,
        assignment: assignmentDetail,
      },
      reasons,
    };
  },
};
