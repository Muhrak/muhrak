/**
 * Public surface of the catalog module. Other modules import only from here.
 */
export { catalogRouter, sellerProductsRouter } from "./catalog.routes";
export {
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
