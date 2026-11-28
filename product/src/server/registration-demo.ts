import { RegistrationService } from './registration-service';

const globalRegistration = globalThis as typeof globalThis & { pakkaRegistrationService?: RegistrationService };
export function registrationService(): RegistrationService {
  if (!globalRegistration.pakkaRegistrationService) globalRegistration.pakkaRegistrationService = new RegistrationService();
  return globalRegistration.pakkaRegistrationService;
}
