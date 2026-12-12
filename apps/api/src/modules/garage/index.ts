/**
 * Public surface of the garage module (30 Nov 2026). Other modules import only from here.
 */
export { buyerGarageRouter, garageRouter, sellerGarageRouter } from "./garage.routes";
export { getPostForAdmin, getPostForReply, getPostReferences, listPostsForAdmin, recordGarageReply, removePostForAdmin } from "./garage.service";
