/**
 * Public surface of the upload module. Other modules import only from here.
 */
export { uploadRouter } from "./upload.routes";
export {
  attachUpload,
  attachUploadsInTx,
  getDownloadLink,
  getStoreDocumentLink,
  getOwnedPartPhotoLink,
  getOwnedPhotoForAi,
  getProductPhotoUrls,
  getPublicCoverUrls,
  getPublicLogoUrls,
  getUploads,
  importManagedImage,
  readPhotoForAi,
} from "./upload.service";
export type { AiPhotoPurpose } from "./upload.service";
