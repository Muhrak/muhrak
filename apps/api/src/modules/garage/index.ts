/**
 * Public surface of the garage module (30 Nov 2026). Other modules import only from here.
 */
export { buyerGarageRouter, garageRouter } from "./garage.routes";
export { getPostForAdmin, getPostForReply, getPostReferences, listPostsForAdmin, removePostForAdmin } from "./garage.service";
