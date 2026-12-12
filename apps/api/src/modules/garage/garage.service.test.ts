import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GaragePostRow } from "../../db/schema";
import { garagePostCreateSchema, hasContactDetails, type GaragePostCreateInput } from "../../schemas";

vi.hoisted(() => {
  Object.assign(process.env, {
    DATABASE_URL: "postgres://test:test@localhost:5432/test",
    JWT_SECRET: "test-secret-that-is-at-least-32-characters-long",
  });
});

const TX = { tx: true };
vi.mock("./garage.repository", () => ({
  inTransaction: vi.fn(async (work: (tx: unknown) => unknown) => work(TX)),
  insertPost: vi.fn(),
  insertPhotos: vi.fn(),
  lockBuyer: vi.fn(),
  findPost: vi.fn(),
  findByPostKey: vi.fn(),
  countOpenForBuyer: vi.fn(),
  listPhotos: vi.fn(async () => new Map()),
  listOpen: vi.fn(),
  listForBuyer: vi.fn(),
  transition: vi.fn(),
  listForAdmin: vi.fn(async () => []),
  removeAsAdmin: vi.fn(),
  insertSellerView: vi.fn(),
  upsertSellerReply: vi.fn(),
  countSellerActivity: vi.fn(async () => new Map()),
}));
vi.mock("../auth", () => ({ getUsersByIds: vi.fn(), getSuspendedUserIds: vi.fn(), isUserSuspended: vi.fn(), confirmPassword: vi.fn() }));
vi.mock("../audit", () => ({ recordAudit: vi.fn() }));
vi.mock("../notification", () => ({ sendGarageRemovedEmail: vi.fn() }));
vi.mock("../upload", () => ({ attachUploadsInTx: vi.fn(), getDownloadLink: vi.fn() }));

const repo = await import("./garage.repository");
const { getUsersByIds, getSuspendedUserIds, isUserSuspended } = await import("../auth");
const { attachUploadsInTx, getDownloadLink } = await import("../upload");
const { confirmPassword } = await import("../auth");
const { recordAudit } = await import("../audit");
const { sendGarageRemovedEmail } = await import("../notification");
const { badRequest } = await import("../../shared/errors");
const service = await import("./garage.service");

const BUYER = "11111111-1111-4111-8111-111111111111";
const OTHER_BUYER = "22222222-2222-4222-8222-222222222222";
const POST = "77777777-7777-4777-8777-777777777777";
const KEY = "88888888-8888-4888-8888-888888888888";
const PHOTO_1 = "99999999-9999-4999-8999-999999999991";
const PHOTO_2 = "99999999-9999-4999-8999-999999999992";
const now = new Date("2026-11-30T10:00:00.000Z");

function input(overrides: Partial<GaragePostCreateInput> = {}): GaragePostCreateInput {
  return {
    postKey: KEY,
    photoUploadIds: [PHOTO_1, PHOTO_2],
    caption: "Does anyone have this?",
    partName: "Swing motor seal kit",
    partNumber: "XKAH-00123",
    fitment: "Hyundai R210-9",
    quantity: 2,
    condition: "any",
    neededBy: "one_week",
    deliveryCountry: "OM",
    deliveryCity: "Sohar",
    note: null,
    ...overrides,
  };
}

function row(overrides: Partial<GaragePostRow> = {}): GaragePostRow {
  return {
    id: POST,
    number: 1001,
    buyerUserId: BUYER,
    postKey: KEY,
    caption: "Does anyone have this?",
    partName: "Swing motor seal kit",
    partNumber: "XKAH-00123",
    fitment: "Hyundai R210-9",
    quantity: 2,
    condition: "any",
    neededBy: "one_week",
    deliveryCountry: "OM",
    deliveryCity: "Sohar",
    note: "Original only",
    status: "open",
    expiresAt: new Date(now.getTime() + 14 * 86_400_000),
    closedAt: null,
    removedReason: null,
    removedBy: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(repo.listPhotos).mockResolvedValue(new Map([[POST, [PHOTO_1, PHOTO_2]]]));
  vi.mocked(getUsersByIds).mockResolvedValue([{ id: BUYER, fullName: "Basil Al Harthy" } as never]);
  vi.mocked(getSuspendedUserIds).mockResolvedValue(new Set());
  vi.mocked(isUserSuspended).mockResolvedValue(false);
  vi.mocked(getDownloadLink).mockImplementation(async (uploadId) => ({ url: `https://files.example/${uploadId}`, expiresAt: now.toISOString() }));
  vi.mocked(repo.countOpenForBuyer).mockResolvedValue(0);
  vi.mocked(repo.findByPostKey).mockResolvedValue(undefined);
  vi.mocked(repo.countSellerActivity).mockResolvedValue(new Map());
});

describe("createPost", () => {
  it("creates an open post for 14 days, attaching the photos in the same transaction", async () => {
    vi.mocked(repo.insertPost).mockResolvedValue(row());
    const { post, created } = await service.createPost(BUYER, input(), now);
    expect(created).toBe(true);
    expect(post.reference).toBe("GP-1001");
    expect(post.status).toBe("open");
    expect(post.photoUrls).toHaveLength(2);
    expect(post.caption).toBe("Does anyone have this?");
    expect(vi.mocked(repo.insertPost).mock.calls[0]![1]).toMatchObject({ buyerUserId: BUYER, caption: "Does anyone have this?", expiresAt: new Date(now.getTime() + 14 * 86_400_000) });
    expect(repo.lockBuyer).toHaveBeenCalledWith(TX, BUYER);
    expect(attachUploadsInTx).toHaveBeenCalledWith(TX, BUYER, [PHOTO_1, PHOTO_2], "part_photo", now);
    expect(repo.insertPhotos).toHaveBeenCalledWith(TX, POST, [PHOTO_1, PHOTO_2]);
  });

  it("shows the buyer's first name only", async () => {
    vi.mocked(repo.insertPost).mockResolvedValue(row());
    const { post } = await service.createPost(BUYER, input(), now);
    expect(post.buyerFirstName).toBe("Basil");
    expect(JSON.stringify(post)).not.toContain("Harthy");
  });

  it("returns the first post for the same post key (double submit)", async () => {
    vi.mocked(repo.findByPostKey).mockResolvedValue(row());
    const { created } = await service.createPost(BUYER, input(), now);
    expect(created).toBe(false);
    expect(repo.insertPost).not.toHaveBeenCalled();
    expect(attachUploadsInTx).not.toHaveBeenCalled();
  });

  it("refuses a sixth open post", async () => {
    vi.mocked(repo.countOpenForBuyer).mockResolvedValue(5);
    await expect(service.createPost(BUYER, input(), now)).rejects.toMatchObject({ status: 403 });
    expect(repo.insertPost).not.toHaveBeenCalled();
  });

  it("re-checks the limit under the lock (two posts at the same moment)", async () => {
    vi.mocked(repo.countOpenForBuyer).mockResolvedValueOnce(4).mockResolvedValueOnce(5);
    await expect(service.createPost(BUYER, input(), now)).rejects.toMatchObject({ status: 403 });
    expect(repo.insertPost).not.toHaveBeenCalled();
  });

  it("fails as a whole when a photo is not the buyer's own, unused, ready part photo", async () => {
    vi.mocked(repo.insertPost).mockResolvedValue(row());
    vi.mocked(attachUploadsInTx).mockRejectedValueOnce(badRequest("A photo cannot be used. Please upload it again."));
    await expect(service.createPost(BUYER, input(), now)).rejects.toMatchObject({ status: 400 });
    expect(repo.insertPhotos).not.toHaveBeenCalled();
  });

  it("answers with the raced post when the same key won at the same moment", async () => {
    vi.mocked(repo.insertPost).mockResolvedValue(undefined);
    vi.mocked(repo.findByPostKey).mockResolvedValueOnce(undefined).mockResolvedValueOnce(row());
    const { created } = await service.createPost(BUYER, input(), now);
    expect(created).toBe(false);
    expect(attachUploadsInTx).not.toHaveBeenCalled();
  });
});

describe("public board", () => {
  it("lists open posts without suspended buyers, with one photo link each", async () => {
    vi.mocked(getSuspendedUserIds).mockResolvedValue(new Set([OTHER_BUYER]));
    vi.mocked(repo.listOpen).mockResolvedValue([row()]);
    const list = await service.listOpenPosts({ limit: 24 }, now);
    expect(vi.mocked(repo.listOpen).mock.calls[0]![0]).toMatchObject({ excludeBuyerIds: [OTHER_BUYER], limit: 25, now });
    expect(list.items[0]!.photoUrl).toBe(`https://files.example/${PHOTO_1}`);
    expect(list.items[0]!.photoCount).toBe(2);
    expect(list.items[0]).not.toHaveProperty("note");
    expect(list.nextCursor).toBeNull();
  });

  it("gives a cursor when there are more posts, and refuses a tampered cursor", async () => {
    vi.mocked(repo.listOpen).mockResolvedValue([row(), row({ id: "77777777-7777-4777-8777-777777777778" })]);
    const list = await service.listOpenPosts({ limit: 1 }, now);
    expect(list.nextCursor).not.toBeNull();
    await expect(service.listOpenPosts({ limit: 1, cursor: "not-a-cursor" }, now)).rejects.toMatchObject({ status: 400 });
  });

  it("shows an open post to anyone", async () => {
    vi.mocked(repo.findPost).mockResolvedValue(row());
    const post = await service.getOpenPost(POST, now);
    expect(post.note).toBe("Original only");
  });

  it.each([
    ["closed", row({ status: "closed", closedAt: now })],
    ["expired", row({ expiresAt: now })],
    ["removed", row({ status: "removed", closedAt: now })],
  ])("hides a %s post from the public", async (_name, post) => {
    vi.mocked(repo.findPost).mockResolvedValue(post);
    await expect(service.getOpenPost(POST, now)).rejects.toMatchObject({ status: 404 });
  });

  it("hides a suspended buyer's post", async () => {
    vi.mocked(repo.findPost).mockResolvedValue(row());
    vi.mocked(isUserSuspended).mockResolvedValue(true);
    await expect(service.getOpenPost(POST, now)).rejects.toMatchObject({ status: 404 });
  });

  it("still shows a post whose photo cannot be linked", async () => {
    vi.mocked(repo.findPost).mockResolvedValue(row());
    vi.mocked(getDownloadLink).mockRejectedValue(new Error("storage down"));
    const post = await service.getOpenPost(POST, now);
    expect(post.photoUrl).toBeNull();
    expect(post.photoUrls).toEqual([]);
  });
});

describe("buyer's own posts", () => {
  it("another buyer's post looks like one that does not exist", async () => {
    vi.mocked(repo.findPost).mockResolvedValue(row({ buyerUserId: OTHER_BUYER }));
    await expect(service.getBuyerPost(BUYER, POST, now)).rejects.toMatchObject({ status: 404 });
    await expect(service.closePost(BUYER, POST, now)).rejects.toMatchObject({ status: 404 });
    expect(repo.transition).not.toHaveBeenCalled();
  });

  it("shows the owner their closed post", async () => {
    vi.mocked(repo.findPost).mockResolvedValue(row({ status: "closed", closedAt: now }));
    expect((await service.getBuyerPost(BUYER, POST, now)).status).toBe("closed");
  });

  it("closes an open post with a conditional update from 'open' only", async () => {
    vi.mocked(repo.findPost).mockResolvedValue(row());
    vi.mocked(repo.transition).mockResolvedValue(row({ status: "closed", closedAt: now }));
    const post = await service.closePost(BUYER, POST, now);
    expect(post.status).toBe("closed");
    expect(repo.transition).toHaveBeenCalledWith({ id: POST, buyerUserId: BUYER, from: ["open"], to: "closed", at: now });
  });

  it.each([
    ["closed", row({ status: "closed", closedAt: now }), /already closed/],
    ["expired", row({ expiresAt: now }), /already expired/],
    ["removed", row({ status: "removed", closedAt: now }), /already removed/],
  ])("cannot close a %s post", async (_name, current, message) => {
    vi.mocked(repo.findPost).mockResolvedValue(current);
    vi.mocked(repo.transition).mockResolvedValue(undefined);
    await expect(service.closePost(BUYER, POST, now)).rejects.toMatchObject({ status: 409, message: expect.stringMatching(message) });
  });

  it("lists every status with the open count", async () => {
    vi.mocked(repo.listForBuyer).mockResolvedValue([row(), row({ id: "77777777-7777-4777-8777-777777777778", status: "closed", closedAt: now })]);
    vi.mocked(repo.countOpenForBuyer).mockResolvedValue(1);
    const list = await service.listBuyerPosts(BUYER, { limit: 24 }, now);
    expect(list.openCount).toBe(1);
    expect(list.items.map((item) => item.status)).toEqual(["open", "closed"]);
    expect(vi.mocked(repo.listForBuyer).mock.calls[0]![0]).toMatchObject({ buyerUserId: BUYER });
  });
});

describe("post form rules", () => {
  const valid = { ...input(), note: "Need it for two machines" };

  it("accepts a normal post", () => {
    expect(garagePostCreateSchema.safeParse(valid).success).toBe(true);
  });

  it("treats the caption as optional: missing or blank becomes null", () => {
    const { caption: _caption, ...withoutCaption } = valid;
    expect(garagePostCreateSchema.parse(withoutCaption).caption).toBeNull();
    expect(garagePostCreateSchema.parse({ ...valid, caption: "   " }).caption).toBeNull();
    expect(garagePostCreateSchema.parse({ ...valid, caption: "  Does anyone have this?  " }).caption).toBe("Does anyone have this?");
  });

  it.each([
    ["no photo", { photoUploadIds: [] }],
    ["five photos", { photoUploadIds: [PHOTO_1, PHOTO_2, KEY, POST, OTHER_BUYER] }],
    ["the same photo twice", { photoUploadIds: [PHOTO_1, PHOTO_1] }],
    ["quantity 0", { quantity: 0 }],
    ["a country outside the GCC", { deliveryCountry: "US" }],
    ["control characters", { partName: "Seal\u0000kit" }],
    ["a caption over 200 characters", { caption: "a".repeat(201) }],
    ["a caption on two lines", { caption: "Does anyone\nhave this?" }],
    ["a phone number in the caption", { caption: "Anyone? Call +968 9123 4567" }],
  ])("refuses %s", (_name, change) => {
    expect(garagePostCreateSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });

  it.each([
    "Call me on +968 9123 4567",
    "whatsapp 0096891234567",
    "my number 9123 4567",
    "call 91234567",
    "UAE 050 123 4567",
    "mail basil@example.com",
    "see https://example.com/part",
    "wa.me/96891234567",
  ])("refuses contact details: %s", (note) => {
    expect(hasContactDetails(note)).toBe(true);
    expect(garagePostCreateSchema.safeParse({ ...valid, note }).success).toBe(false);
  });

  it.each(["Part 708-2L-00300 for PC200", "Bosch 0445120231 injector", "Need 2 pieces, 2015 model, 320D", "Komatsu 6754-71-6110"])(
    "allows part numbers and years: %s",
    (note) => {
      expect(hasContactDetails(note)).toBe(false);
    },
  );
});

describe("admin: remove a post (2 Dec 2026)", () => {
  const ADMIN = "33333333-3333-4333-8333-333333333333";
  const actor = { userId: ADMIN, ip: "127.0.0.1" };
  const REASON = "Selling, not looking for a part (spam).";

  beforeEach(() => {
    vi.mocked(getUsersByIds).mockResolvedValue([
      { id: BUYER, fullName: "Basil Al Harthy", email: "buyer@example.test" },
      { id: ADMIN, fullName: "Muhrak Admin", email: "admin@example.test" },
    ] as never);
  });

  it("asks for the password first: a wrong one changes nothing", async () => {
    vi.mocked(confirmPassword).mockRejectedValueOnce(Object.assign(new Error("wrong"), { status: 401 }));
    await expect(service.removePostForAdmin(actor, POST, { reason: REASON, password: "x" }, now)).rejects.toMatchObject({ status: 401 });
    expect(repo.removeAsAdmin).not.toHaveBeenCalled();
    expect(recordAudit).not.toHaveBeenCalled();
    expect(sendGarageRemovedEmail).not.toHaveBeenCalled();
  });

  it("removes an open post: audit row and the buyer's email in the same transaction", async () => {
    vi.mocked(repo.findPost).mockResolvedValueOnce(row()).mockResolvedValue(row({ status: "removed", closedAt: now, removedReason: REASON, removedBy: ADMIN }));
    vi.mocked(repo.removeAsAdmin).mockResolvedValue(row({ status: "removed", closedAt: now, removedReason: REASON, removedBy: ADMIN }));
    const post = await service.removePostForAdmin(actor, POST, { reason: REASON, password: "right" }, now);
    expect(confirmPassword).toHaveBeenCalledWith(ADMIN, "right", "admin");
    expect(repo.removeAsAdmin).toHaveBeenCalledWith(TX, { id: POST, by: ADMIN, reason: REASON, at: now });
    expect(vi.mocked(recordAudit).mock.calls[0]).toEqual([
      expect.objectContaining({ actorUserId: ADMIN, action: "garage.post_removed", entityType: "garage_post", entityId: POST, details: { reason: REASON, reference: "GP-1001" } }),
      TX,
    ]);
    expect(vi.mocked(sendGarageRemovedEmail).mock.calls[0]).toEqual([expect.objectContaining({ to: "buyer@example.test", reason: REASON, postReference: "GP-1001" }), TX]);
    expect(post.status).toBe("removed");
    expect(post.removal).toEqual({ reason: REASON, by: "Muhrak Admin", at: now.toISOString() });
  });

  it("an already removed or closed post: 409, nothing written; an unknown post: 404", async () => {
    vi.mocked(repo.removeAsAdmin).mockResolvedValue(undefined);
    vi.mocked(repo.findPost).mockResolvedValue(row({ status: "removed", closedAt: now, removedReason: REASON, removedBy: ADMIN }));
    await expect(service.removePostForAdmin(actor, POST, { reason: REASON, password: "right" }, now)).rejects.toMatchObject({ status: 409 });
    vi.mocked(repo.findPost).mockResolvedValue(row({ status: "closed", closedAt: now }));
    await expect(service.removePostForAdmin(actor, POST, { reason: REASON, password: "right" }, now)).rejects.toMatchObject({ status: 409 });
    expect(recordAudit).not.toHaveBeenCalled();
    expect(sendGarageRemovedEmail).not.toHaveBeenCalled();
    vi.mocked(repo.findPost).mockResolvedValue(undefined);
    await expect(service.removePostForAdmin(actor, POST, { reason: REASON, password: "right" }, now)).rejects.toMatchObject({ status: 404 });
  });

  it("a removed post is gone from the public board and its page (404)", async () => {
    vi.mocked(repo.findPost).mockResolvedValue(row({ status: "removed", closedAt: now, removedReason: REASON, removedBy: ADMIN }));
    await expect(service.getOpenPost(POST, now)).rejects.toMatchObject({ status: 404 });
    expect(await service.getPostForReply(POST, now)).toBeUndefined();
  });

  it("lists by post number or by words of the part name", async () => {
    await service.listPostsForAdmin({ q: "GP-1001", view: "all", limit: 20 }, now);
    expect(vi.mocked(repo.listForAdmin).mock.calls[0]![0]).toMatchObject({ number: 1001, words: null, view: "all" });
    await service.listPostsForAdmin({ q: "seal kit", view: "open", limit: 20 }, now);
    expect(vi.mocked(repo.listForAdmin).mock.calls[1]![0]).toMatchObject({ number: null, words: "seal kit", view: "open" });
  });
});

describe("sellers' views and replies (12 Dec 2026)", () => {
  const SELLER = "33333333-3333-4333-8333-333333333333";

  it("records a seller's view of an open post (the repository keeps only the first)", async () => {
    vi.mocked(repo.findPost).mockResolvedValue(row());
    await service.recordSellerView(SELLER, POST, now);
    expect(repo.insertSellerView).toHaveBeenCalledWith({ postId: POST, sellerUserId: SELLER, at: now });
  });

  it.each([
    ["unknown", undefined],
    ["closed", row({ status: "closed", closedAt: now })],
    ["expired", row({ expiresAt: now })],
    ["removed", row({ status: "removed", closedAt: now })],
  ])("an %s post: 404 and nothing recorded", async (_name, post) => {
    vi.mocked(repo.findPost).mockResolvedValue(post);
    await expect(service.recordSellerView(SELLER, POST, now)).rejects.toMatchObject({ status: 404 });
    expect(repo.insertSellerView).not.toHaveBeenCalled();
  });

  it("a suspended buyer's post: 404 and nothing recorded", async () => {
    vi.mocked(repo.findPost).mockResolvedValue(row());
    vi.mocked(isUserSuspended).mockResolvedValue(true);
    await expect(service.recordSellerView(SELLER, POST, now)).rejects.toMatchObject({ status: 404 });
    expect(repo.insertSellerView).not.toHaveBeenCalled();
  });

  it("a reply is recorded in the caller's transaction", async () => {
    await service.recordGarageReply(TX as never, { postId: POST, sellerUserId: SELLER, at: now });
    expect(repo.upsertSellerReply).toHaveBeenCalledWith(TX, { postId: POST, sellerUserId: SELLER, at: now });
  });

  it("cards carry the counts (0 when no seller has opened the post)", async () => {
    vi.mocked(repo.listOpen).mockResolvedValue([row(), row({ id: "77777777-7777-4777-8777-777777777778" })]);
    vi.mocked(repo.countSellerActivity).mockResolvedValue(new Map([[POST, { views: 5, replies: 2 }]]));
    const list = await service.listOpenPosts({ limit: 24 }, now);
    expect(list.items[0]).toMatchObject({ sellerViewCount: 5, replyCount: 2 });
    expect(list.items[1]).toMatchObject({ sellerViewCount: 0, replyCount: 0 });
  });
});
