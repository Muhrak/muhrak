/**
 * Public surface of the catalog module. Other modules import only from here.
 */
export { catalogRouter, sellerProductsRouter } from "./catalog.routes";
export {
  // For the manufacturers module (Muhrak-managed manufacturers, 11 Dec 2026): the same rules as a seller's own.
  changeProductStatus,
  createProduct,
  getProduct,
  listProducts,
  countSellersPerCategory,
  getLiveProductForRfq,
  getOwnedProductNames,
  isPublishedProductOf,
  getPublishedProduct,
  getProductSnapshots,
  getSellerCatalogStats,
  searchLiveProducts,
  type LiveProductMatch,
  listCategories,
  listPublishedProducts,
  listSellerModels,
  sellersMatchingProductText,
  sellersPublishingInCategory,
  type SellerCatalogStats,
} from "./catalog.service";
