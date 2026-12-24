import { RegistrantItem } from '../../types';
import { registrationApi } from './registrations';

/** Payment receipt and review operations (domain wrapper over registration payment endpoints). */
export const paymentsApi = {
  uploadReceipt(registrationId: string, file: File): Promise<RegistrantItem> {
    return registrationApi.uploadReceipt(registrationId, file);
  },

  openReceipt(registrationId: string): Promise<Blob> {
    return registrationApi.openReceipt(registrationId);
  },

  approve(registrationId: string): Promise<RegistrantItem> {
    return registrationApi.approve(registrationId);
  },

  reject(registrationId: string, reason: string): Promise<RegistrantItem> {
    return registrationApi.reject(registrationId, reason);
  },
};
