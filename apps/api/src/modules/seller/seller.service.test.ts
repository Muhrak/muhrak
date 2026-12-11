import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SellerProfileData, VerificationStatus } from "../../schemas";
import type { SellerDocumentRow, SellerProfileRow, SellerProfileUpdateRow } from "../../db/schema";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
  });
});
vi.mock("./seller.repository", () => ({
  inTransaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) => work({})),
  findProfile: vi.fn(),
  lockProfile: vi.fn(),
  insertProfile: vi.fn(),
  updateProfile: vi.fn(),
  insertVerificationEvent: vi.fn(),
  findCurrentDocuments: vi.fn(),
  findOwnDocument: vi.fn(),
  supersedeCurrentDocument: vi.fn(),
  insertDocument: vi.fn(),
  findOpenDocumentUpdates: vi.fn(async () => []),
  supersedeOpenDocumentUpdate: vi.fn(),
  findOpenProfileUpdate: vi.fn(async () => undefined),
  supersedeOpenProfileUpdate: vi.fn(),
  insertProfileUpdate: vi.fn(),
  oldestPendingUpdateAt: vi.fn(async () => null),
  setMapPin: vi.fn(async () => true),
}));
vi.mock("../../shared/jobs", () => ({ enqueueJob: vi.fn(async () => true), wakeWorker: vi.fn() }));
vi.mock("../upload", () => ({
  attachUpload: vi.fn(),
  getUploads: vi.fn(async () => []),
  getDownloadLink: vi.fn(async () => ({ url: "https://bucket.example/file?sig", expiresAt: "2026-11-12T10:05:00.000Z" })),
}));

vi.mock("../auth", () => ({
  isManagedSeller: vi.fn(async () => false),
  getManagedSellerIds: vi.fn(async () => new Set()),
  getAdminContacts: vi.fn(async () => [
    { email: "admin1@muhrak.test", fullName: "Admin One" },
    { email: "admin2@muhrak.test", fullName: "Admin Two" },
  ]),
  getUsersByIds: vi.fn(async (ids: string[]) => ids.map((id) => ({ id, sellerKind: "manufacturer" }))),
  getSuspendedUserIds: vi.fn(async () => new Set()),
  isUserSuspended: vi.fn(async () => false),
}));
vi.mock("../notification", () => ({
  sendSellerReviewRequestedEmail: vi.fn(),
  sendSellerChangesNeededEmail: vi.fn(),
  sendSellerUpdateReviewedEmail: vi.fn(),
  sendSellerVerifiedEmail: vi.fn(),
}));

const repo = await import("./seller.repository");
const notification = await import("../notification");
const upload = await import("../upload");
const service = await import("./seller.service");
const jobs = await import("../../shared/jobs");

const SELLER = "11111111-1111-4111-8111-111111111111";
const UPLOAD = "33333333-3333-4333-8333-333333333333";
const COVER = "77777777-7777-4777-8777-777777777777";
const now = new Date("2026-11-12T10:00:00Z");

function profile(overrides: Partial<SellerProfileRow> = {}): SellerProfileRow {
  return {
    userId: SELLER,
    companyName: "Najd Equipment",
    country: "OM",
    city: "Muscat",
    phone: "+96891234567",
    website: null,
    about: "",
    address: null,
    mapUrl: null,
    mapLat: null,
    mapLng: null,
    brands: [],
    distributors: [],
    vatRegistered: false,
    logoUploadId: null,
    coverUploadId: COVER,
    verificationStatus: "draft",
    rejectionReason: null,
    submittedAt: null,
    reviewedAt: null,
    reviewedBy: null,
    updateSubmittedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function input(overrides: Partial<SellerProfileData> = {}): SellerProfileData {
  return {
    companyName: "Najd Equipment",
    country: "OM",
    city: "Muscat",
    phone: "+96891234567",
    website: null,
    about: "",
    address: null,
    mapUrl: null,
    brands: [],
    distributors: [],
    vatRegistered: false,
    ...overrides,
  };
}

function doc(type: SellerDocumentRow["type"], status: SellerDocumentRow["status"] = "pending"): SellerDocumentRow {
  return {
    id: `4444444${["commercial_registration", "vat_certificate", "owner_id", "bank_proof"].indexOf(type)}-4444-4444-8444-444444444444`,
    sellerUserId: SELLER,
    type,
    uploadId: UPLOAD,
    documentNumber: null,
    status,
    rejectionReason: null,
    reviewedAt: null,
    reviewedBy: null,
    supersededAt: null,
    isUpdate: false,
    createdAt: now,
  };
}

function profileUpdate(overrides: Partial<SellerProfileUpdateRow> = {}): SellerProfileUpdateRow {
  return {
    id: "66666666-6666-4666-8666-666666666666",
    sellerUserId: SELLER,
    companyName: "Najd Equipment LLC",
    country: "OM",
    vatRegistered: false,
    status: "pending",
    rejectionReason: null,
    reviewedAt: null,
    reviewedBy: null,
    supersededAt: null,
    createdAt: now,
    ...overrides,
  };
}

const ALL_DOCS = [doc("commercial_registration"), doc("owner_id"), doc("bank_proof")];

function given(row: SellerProfileRow | undefined, documents: SellerDocumentRow[] = []) {
  vi.mocked(repo.findProfile).mockResolvedValue(row);
  vi.mocked(repo.lockProfile).mockResolvedValue(row);
  vi.mocked(repo.findCurrentDocuments).mockResolvedValue(documents);
  vi.mocked(repo.updateProfile).mockImplementation(async (_tx, _id, values) => ({ ...row!, ...values }) as SellerProfileRow);
}

function statusChanges() {
  return vi.mocked(repo.insertVerificationEvent).mock.calls.map(([, event]) => `${event.fromStatus}->${event.toStatus}`);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("verification state machine", () => {
  it("allows only the listed moves", () => {
    const all: VerificationStatus[] = ["draft", "pending", "approved", "rejected"];
    const allowed = all.flatMap((from) => all.filter((to) => service.canTransition(from, to)).map((to) => `${from}->${to}`));
    expect(allowed.sort()).toEqual(
      ["draft->pending", "pending->approved", "pending->rejected", "rejected->pending"].sort(),
    );
  });

  it("requires the VAT certificate only when VAT registered", () => {
    expect(service.requiredDocuments(false)).not.toContain("vat_certificate");
    expect(service.requiredDocuments(true)).toContain("vat_certificate");
  });
});

describe("setCover", () => {
  const NEW_COVER = "88888888-8888-4888-8888-888888888888";

  it("attaches the seller's own upload as a cover and saves it, in every status", async () => {
    for (const status of ["draft", "pending", "approved", "rejected"] as const) {
      vi.clearAllMocks();
      given(profile({ verificationStatus: status }));
      await service.setCover(SELLER, NEW_COVER);
      expect(upload.attachUpload).toHaveBeenCalledWith(SELLER, NEW_COVER, "seller_cover");
      expect(repo.updateProfile).toHaveBeenCalledWith(expect.anything(), SELLER, { coverUploadId: NEW_COVER });
      // A cover is not a reviewed detail: no status change.
      expect(statusChanges()).toEqual([]);
    }
  });

  it("refuses without a company profile, before using up the upload", async () => {
    given(undefined);
    await expect(service.setCover(SELLER, NEW_COVER)).rejects.toMatchObject({ status: 400 });
    expect(upload.attachUpload).not.toHaveBeenCalled();
  });

  it("does not save when the upload cannot be attached (someone else's, wrong purpose, used)", async () => {
    given(profile());
    vi.mocked(upload.attachUpload).mockRejectedValueOnce(Object.assign(new Error("no"), { status: 400 }));
    await expect(service.setCover(SELLER, NEW_COVER)).rejects.toMatchObject({ status: 400 });
    expect(repo.updateProfile).not.toHaveBeenCalled();
  });

  it("sending the current cover again changes nothing (double submit)", async () => {
    given(profile({ coverUploadId: NEW_COVER }));
    await service.setCover(SELLER, NEW_COVER);
    expect(upload.attachUpload).not.toHaveBeenCalled();
    expect(repo.updateProfile).not.toHaveBeenCalled();
  });
});

describe("submitForReview", () => {
  it("moves a complete draft to pending and records who did it", async () => {
    given(profile(), ALL_DOCS);
    await service.submitForReview(SELLER, now);
    expect(repo.updateProfile).toHaveBeenCalledWith(expect.anything(), SELLER, expect.objectContaining({ verificationStatus: "pending", submittedAt: now }));
    expect(statusChanges()).toEqual(["draft->pending"]);
    expect(vi.mocked(repo.insertVerificationEvent).mock.calls[0]![1].actorUserId).toBe(SELLER);
  });

  it("emails every admin in the same transaction, with the company, kind and country", async () => {
    given(profile(), ALL_DOCS);
    vi.mocked(notification.sendSellerReviewRequestedEmail).mockClear();
    await service.submitForReview(SELLER, now);
    const calls = vi.mocked(notification.sendSellerReviewRequestedEmail).mock.calls;
    expect(calls.map(([mail]) => mail.to)).toEqual(["admin1@muhrak.test", "admin2@muhrak.test"]);
    expect(calls[0]![0]).toMatchObject({
      sellerUserId: SELLER,
      companyName: "Najd Equipment",
      kind: "Manufacturer",
      country: "Oman",
      resubmitted: false,
      submissionKey: `${SELLER}-${now.getTime()}`,
    });
    // Passed the transaction (the inTransaction mock hands over {}), so no submission means no email.
    expect(calls[0]![1]).toEqual({});
  });

  it("sends no admin email when the submission is refused", async () => {
    given(profile({ coverUploadId: null }), ALL_DOCS);
    vi.mocked(notification.sendSellerReviewRequestedEmail).mockClear();
    await expect(service.submitForReview(SELLER, now)).rejects.toMatchObject({ status: 400 });
    given(profile({ verificationStatus: "pending" }), ALL_DOCS);
    await expect(service.submitForReview(SELLER, now)).rejects.toMatchObject({ status: 409 });
    expect(notification.sendSellerReviewRequestedEmail).not.toHaveBeenCalled();
  });

  it("refuses when documents are missing (VAT counted when registered)", async () => {
    given(profile({ vatRegistered: true }), ALL_DOCS);
    await expect(service.submitForReview(SELLER, now)).rejects.toMatchObject({
      status: 400,
      details: { missingDocuments: ["vat_certificate"] },
    });
    expect(repo.updateProfile).not.toHaveBeenCalled();
  });

  it("refuses without a store cover photo, even with every document", async () => {
    given(profile({ coverUploadId: null }), ALL_DOCS);
    const account = await service.getAccount(SELLER);
    expect(account.verification).toMatchObject({ coverMissing: true, canSubmit: false });
    await expect(service.submitForReview(SELLER, now)).rejects.toMatchObject({ status: 400, code: "cover_missing" });
    expect(statusChanges()).toEqual([]);
  });

  it("refuses without a profile, when already pending, and when already approved", async () => {
    given(undefined);
    await expect(service.submitForReview(SELLER, now)).rejects.toMatchObject({ status: 400 });
    given(profile({ verificationStatus: "pending" }), ALL_DOCS);
    await expect(service.submitForReview(SELLER, now)).rejects.toMatchObject({ status: 409 });
    given(profile({ verificationStatus: "approved" }), ALL_DOCS);
    await expect(service.submitForReview(SELLER, now)).rejects.toMatchObject({ status: 409 });
    expect(statusChanges()).toEqual([]);
  });

  it("lets a rejected seller resubmit only after replacing rejected documents", async () => {
    given(profile({ verificationStatus: "rejected" }), [doc("commercial_registration", "rejected"), doc("owner_id"), doc("bank_proof")]);
    await expect(service.submitForReview(SELLER, now)).rejects.toMatchObject({ status: 400 });
    given(profile({ verificationStatus: "rejected", rejectionReason: "CR expired" }), ALL_DOCS);
    await service.submitForReview(SELLER, now);
    expect(repo.updateProfile).toHaveBeenCalledWith(expect.anything(), SELLER, expect.objectContaining({ rejectionReason: null }));
    expect(statusChanges()).toEqual(["rejected->pending"]);
  });
});

describe("saveProfile", () => {
  it("creates a draft profile on first save", async () => {
    given(undefined);
    vi.mocked(repo.insertProfile).mockResolvedValue(profile());
    await service.saveProfile(SELLER, input(), now);
    expect(repo.insertProfile).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: SELLER, companyName: "Najd Equipment" }));
  });

  it("refuses a change to company name, country or VAT status while under review, before using the upload", async () => {
    for (const change of [{ companyName: "Other" }, { country: "AE" as const }, { vatRegistered: true }]) {
      given(profile({ verificationStatus: "pending" }));
      await expect(service.saveProfile(SELLER, input({ ...change, logoUploadId: UPLOAD }), now)).rejects.toMatchObject({ status: 409 });
    }
    expect(upload.attachUpload).not.toHaveBeenCalled();
    expect(repo.updateProfile).not.toHaveBeenCalled();
  });

  it("allows other edits while under review", async () => {
    given(profile({ verificationStatus: "pending" }));
    await service.saveProfile(SELLER, input({ city: "Sohar" }), now);
    expect(repo.updateProfile).toHaveBeenCalled();
    expect(statusChanges()).toEqual([]);
  });

  it("a verified seller's distributor list changes at once, with no review and status unchanged (8 Dec 2026)", async () => {
    given(profile({ verificationStatus: "approved" }));
    const distributors = [{ name: "Muscat Hydraulics", country: "OM" as const, city: null, phone: null, email: null, website: "https://mh.om" }];
    await service.saveProfile(SELLER, input({ distributors }), now);
    expect(repo.updateProfile).toHaveBeenCalledWith(expect.anything(), SELLER, expect.objectContaining({ distributors }));
    expect(repo.insertProfileUpdate).not.toHaveBeenCalled();
    expect(statusChanges()).toEqual([]);
  });

  it("keeps a verified seller verified when the company name changes: the new name waits for review", async () => {
    given(profile({ verificationStatus: "approved" }));
    await service.saveProfile(SELLER, input({ companyName: "Najd Equipment LLC", city: "Sohar" }), now);
    expect(statusChanges()).toEqual([]);
    // The approved name stays in force; other fields change at once.
    const written = vi.mocked(repo.updateProfile).mock.calls.map(([, , values]) => values);
    expect(written.some((values) => "companyName" in values || "country" in values || "vatRegistered" in values)).toBe(false);
    expect(written).toContainEqual(expect.objectContaining({ city: "Sohar" }));
    expect(repo.insertProfileUpdate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ sellerUserId: SELLER, companyName: "Najd Equipment LLC", country: "OM", vatRegistered: false }),
    );
  });

  it("does not file the same change twice, and drops it when the seller goes back to the approved values", async () => {
    given(profile({ verificationStatus: "approved" }));
    vi.mocked(repo.findOpenProfileUpdate).mockResolvedValue(profileUpdate());
    await service.saveProfile(SELLER, input({ companyName: "Najd Equipment LLC" }), now);
    expect(repo.insertProfileUpdate).not.toHaveBeenCalled();
    await service.saveProfile(SELLER, input(), now);
    expect(repo.supersedeOpenProfileUpdate).toHaveBeenCalledWith(expect.anything(), SELLER, now);
    expect(repo.insertProfileUpdate).not.toHaveBeenCalled();
  });

  it("files a new request after a rejected one (the rejected one is kept, replaced)", async () => {
    given(profile({ verificationStatus: "approved" }));
    vi.mocked(repo.findOpenProfileUpdate).mockResolvedValue(profileUpdate({ status: "rejected", rejectionReason: "Name does not match the CR" }));
    await service.saveProfile(SELLER, input({ companyName: "Najd Equipment LLC" }), now);
    expect(repo.supersedeOpenProfileUpdate).toHaveBeenCalled();
    expect(repo.insertProfileUpdate).toHaveBeenCalled();
  });

  it("keeps an approved seller verified for other edits", async () => {
    given(profile({ verificationStatus: "approved" }));
    await service.saveProfile(SELLER, input({ about: "New text" }), now);
    expect(statusChanges()).toEqual([]);
  });

  it("saves a verified seller's new address at once, with no review request", async () => {
    given(profile({ verificationStatus: "approved" }));
    await service.saveProfile(SELLER, input({ address: "Way 3021, Al Khuwair, Muscat" }), now);
    expect(repo.updateProfile).toHaveBeenCalledWith(expect.anything(), SELLER, expect.objectContaining({ address: "Way 3021, Al Khuwair, Muscat" }));
    expect(repo.insertProfileUpdate).not.toHaveBeenCalled();
    expect(statusChanges()).toEqual([]);
  });

  describe("map link (8 Dec 2026)", () => {
    const FULL = "https://www.google.com/maps/place/DQC/@23.58,58.38,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d23.5881!4d58.3829";
    const SHORT = "https://maps.app.goo.gl/AbCdEf123";
    const writes = () => vi.mocked(repo.updateProfile).mock.calls.map(([, , values]) => values);

    beforeEach(() => {
      vi.mocked(jobs.enqueueJob).mockClear();
      vi.mocked(jobs.wakeWorker).mockClear();
    });

    it("stores the pin of a full link at once, with no background job", async () => {
      given(profile());
      await service.saveProfile(SELLER, input({ mapUrl: FULL }), now);
      expect(writes()).toContainEqual(expect.objectContaining({ mapUrl: FULL, mapLat: 23.5881, mapLng: 58.3829 }));
      expect(jobs.enqueueJob).not.toHaveBeenCalled();
    });

    it("saves a short link without a pin and queues the read, in the same transaction", async () => {
      given(profile());
      await service.saveProfile(SELLER, input({ mapUrl: SHORT }), now);
      expect(writes()).toContainEqual(expect.objectContaining({ mapUrl: SHORT, mapLat: null, mapLng: null }));
      expect(jobs.enqueueJob).toHaveBeenCalledWith(
        "seller-map",
        "read-map-pin",
        { userId: SELLER, mapUrl: SHORT },
        expect.objectContaining({ dedupeKey: expect.stringMatching(/^seller-map-1111/), tx: expect.anything() }),
      );
      expect(jobs.wakeWorker).toHaveBeenCalled();
    });

    it("keeps the pin when the link is unchanged, and clears it when the link is removed", async () => {
      given(profile({ mapUrl: SHORT, mapLat: 23.5, mapLng: 58.4 }));
      await service.saveProfile(SELLER, input({ mapUrl: SHORT }), now);
      expect(writes()[0]).not.toHaveProperty("mapLat");
      expect(jobs.enqueueJob).not.toHaveBeenCalled();
      vi.mocked(repo.updateProfile).mockClear();
      await service.saveProfile(SELLER, input({ mapUrl: null }), now);
      expect(writes()).toContainEqual(expect.objectContaining({ mapUrl: null, mapLat: null, mapLng: null }));
    });

    it("the job stores the pin only for the link it was given", async () => {
      vi.mocked(repo.setMapPin).mockClear();
      const resolver = { resolve: vi.fn(async () => FULL) };
      await service.runMapJob({ payload: { userId: SELLER, mapUrl: SHORT } }, resolver);
      expect(repo.setMapPin).toHaveBeenCalledWith(SELLER, SHORT, { lat: 23.5881, lng: 58.3829 });
    });

    it("the job leaves the map off when the link leads nowhere, and refuses bad payloads for good", async () => {
      vi.mocked(repo.setMapPin).mockClear();
      await service.runMapJob({ payload: { userId: SELLER, mapUrl: SHORT } }, { resolve: async () => null });
      expect(repo.setMapPin).not.toHaveBeenCalled();
      for (const payload of [{}, { userId: "x", mapUrl: SHORT }, { userId: SELLER, mapUrl: "https://evil.example/maps" }]) {
        await expect(service.runMapJob({ payload }, { resolve: async () => FULL })).rejects.toBeInstanceOf(service.PermanentMapJobError);
      }
    });
  });

  it("attaches a new logo as this seller, for the logo purpose only", async () => {
    given(profile());
    await service.saveProfile(SELLER, input({ logoUploadId: UPLOAD }), now);
    expect(upload.attachUpload).toHaveBeenCalledWith(SELLER, UPLOAD, "seller_logo");
  });

  it("does not attach again when the logo is unchanged", async () => {
    given(profile({ logoUploadId: UPLOAD }));
    await service.saveProfile(SELLER, input({ logoUploadId: UPLOAD }), now);
    expect(upload.attachUpload).not.toHaveBeenCalled();
  });
});

describe("submitDocument", () => {
  it("replaces the current document of that type, keeping the old one", async () => {
    given(profile());
    await service.submitDocument(SELLER, "owner_id", { uploadId: UPLOAD, documentNumber: null }, now);
    expect(upload.attachUpload).toHaveBeenCalledWith(SELLER, UPLOAD, "seller_document");
    expect(repo.supersedeCurrentDocument).toHaveBeenCalledWith(expect.anything(), SELLER, "owner_id");
    expect(repo.insertDocument).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ sellerUserId: SELLER, type: "owner_id", uploadId: UPLOAD }));
  });

  it("refuses without a profile, while under review, and VAT when not registered", async () => {
    given(undefined);
    await expect(service.submitDocument(SELLER, "owner_id", { uploadId: UPLOAD, documentNumber: null }, now)).rejects.toMatchObject({ status: 400 });
    given(profile({ verificationStatus: "pending" }));
    await expect(service.submitDocument(SELLER, "owner_id", { uploadId: UPLOAD, documentNumber: null }, now)).rejects.toMatchObject({ status: 409 });
    given(profile({ vatRegistered: false }));
    await expect(service.submitDocument(SELLER, "vat_certificate", { uploadId: UPLOAD, documentNumber: null }, now)).rejects.toMatchObject({ status: 400 });
    expect(upload.attachUpload).not.toHaveBeenCalled();
    expect(repo.insertDocument).not.toHaveBeenCalled();
  });

  it("refuses if the review started between the check and the write (row lock)", async () => {
    vi.mocked(repo.findProfile).mockResolvedValue(profile());
    vi.mocked(repo.lockProfile).mockResolvedValue(profile({ verificationStatus: "pending" }));
    vi.mocked(repo.findCurrentDocuments).mockResolvedValue([]);
    await expect(service.submitDocument(SELLER, "owner_id", { uploadId: UPLOAD, documentNumber: null }, now)).rejects.toMatchObject({ status: 409 });
    expect(repo.insertDocument).not.toHaveBeenCalled();
  });

  it("keeps a verified seller verified: a new document is an update, the approved one stays in force", async () => {
    given(profile({ verificationStatus: "approved" }));
    await service.submitDocument(SELLER, "bank_proof", { uploadId: UPLOAD, documentNumber: null }, now);
    expect(statusChanges()).toEqual([]);
    expect(repo.supersedeCurrentDocument).not.toHaveBeenCalled();
    expect(repo.supersedeOpenDocumentUpdate).toHaveBeenCalledWith(expect.anything(), SELLER, "bank_proof", now);
    expect(repo.insertDocument).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ type: "bank_proof", isUpdate: true }));
    // The admin "Updates" queue time is refreshed in the same transaction.
    expect(repo.updateProfile).toHaveBeenCalledWith(expect.anything(), SELLER, expect.objectContaining({ updateSubmittedAt: null }));
  });

  it("a verified seller asking to become VAT registered may send a VAT certificate; otherwise not", async () => {
    given(profile({ verificationStatus: "approved", vatRegistered: false }));
    await expect(service.submitDocument(SELLER, "vat_certificate", { uploadId: UPLOAD, documentNumber: null }, now)).rejects.toMatchObject({ status: 400 });
    vi.mocked(repo.findOpenProfileUpdate).mockResolvedValue(profileUpdate({ vatRegistered: true }));
    await service.submitDocument(SELLER, "vat_certificate", { uploadId: UPLOAD, documentNumber: null }, now);
    expect(repo.insertDocument).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ type: "vat_certificate", isUpdate: true }));
  });

  it("shows the seller their open updates only while verified", async () => {
    given(profile({ verificationStatus: "approved" }), ALL_DOCS);
    vi.mocked(repo.findOpenDocumentUpdates).mockResolvedValue([{ ...doc("bank_proof"), isUpdate: true }]);
    const account = await service.getAccount(SELLER);
    expect(account.verification).toMatchObject({ status: "approved", updatePending: true });
    expect(account.documentUpdates.map((item) => item.type)).toEqual(["bank_proof"]);
  });
});

describe("getDocumentLink", () => {
  it("returns not found for a document that is not this seller's", async () => {
    vi.mocked(repo.findOwnDocument).mockResolvedValue(undefined);
    await expect(service.getDocumentLink(SELLER, "55555555-5555-4555-8555-555555555555")).rejects.toMatchObject({ status: 404 });
    expect(repo.findOwnDocument).toHaveBeenCalledWith("55555555-5555-4555-8555-555555555555", SELLER);
    expect(upload.getDownloadLink).not.toHaveBeenCalled();
  });
});
