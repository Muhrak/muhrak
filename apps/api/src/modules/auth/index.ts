/**
 * Public surface of the auth module.
 *
 * Other modules may import ONLY from this file, never from the files beside
 * it. If another module needs something that is not exported here, add an
 * export on purpose rather than reaching inside.
 */
export { authRouter } from "./auth.routes";
export { requireAuth, requireRole, tokenRole } from "./auth.middleware";
export {
  changeAdminEmail,
  confirmAdminTwoFactorSetup,
  confirmPassword,
  getAddressForOrder,
  getAdminContacts,
  getCurrentUser,
  getSellerKinds,
  getUsersByIds,
  isManufacturer,
  listManufacturerIds,
  startAdminTwoFactorSetup,
  upsertAdminAccount,
} from "./auth.service";
export { refuseOtherOrigins } from "./auth.cookies";
export {
  createManagedManufacturerAccount,
  getManagedAccount,
  getManagedSellerIds,
  isManagedSeller,
  renameManagedManufacturer,
  setManagedManufacturerHidden,
} from "./managed-manufacturers.service";
export {
  getSuspendedUserIds,
  getUserAccountForAdmin,
  getUserStatsForAdmin,
  isUserSuspended,
  listUsersForAdmin,
  reinstateUser,
  sendPasswordResetForAdmin,
  signOutUserForAdmin,
  suspendUser,
} from "./admin-users.service";
