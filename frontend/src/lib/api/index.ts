export {
  ApiError,
  JSON_HEADERS,
  SESSION_USER_KEYS,
  apiFetch,
  clearStoredSession,
  getApiBaseUrl,
  getStoredAuthToken,
  jsonRequest,
  readError,
  setStoredAuthToken,
} from './client';

export type {
  AuthLoginResponse,
  AuthRegisterParams,
  BackendRegistrationStatus,
  CreateEventInput,
  CreateSessionInput,
  EventFilters,
  EventMeta,
  ListUsersParams,
  LookupOption,
  ManagedUserRole,
  ProfilePatchParams,
} from './types';

export { authApi, mapBackendUser } from './auth';
export { eventsApi, mapBackendEvent } from './events';
export { sessionsApi, mapBackendSession } from './sessions';
export { registrationApi, mapBackendRegistration } from './registrations';
export { paymentsApi } from './payments';
export { assignmentsApi } from './assignments';
export type { SessionAssignmentOut, AssignmentSubmissionOut } from './assignments';
export { resourcesApi } from './resources';
export type { SessionResourceOut } from './resources';
export { commentsApi } from './comments';
export type { SessionPostOut } from './comments';
export { lookupsApi } from './lookups';
export { certificateApi, mapBackendCertificate, mapBackendSettings } from './certificates';
export { formsApi } from './forms';
export { usersApi, mapBackendManagedUser } from './users';
