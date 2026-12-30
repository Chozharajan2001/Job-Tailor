/**
 * Shared E2E constants (#11): the harness (global-setup) and the spec
 * must agree on ports and the seeded account, with no other coupling.
 */
export const E2E_API_PORT = 5100;
export const E2E_CLIENT_PORT = 5317; // 5173 sits in a Windows reserved range on some machines
export const E2E_API_URL = `http://127.0.0.1:${E2E_API_PORT}/api/v1`;
export const E2E_USER = {
  email: "e2e@jobtailor.test",
  // >=8 chars with upper/lower/digit per the register schema.
  password: "E2ePassw0rd",
  firstName: "E2E",
  lastName: "Tester",
};
export const E2E_JOB = {
  companyName: "E2E Corp",
  jobTitle: "Senior Frontend Engineer",
};
