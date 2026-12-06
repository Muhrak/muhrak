/**
 * Public surface of the upload module. Other modules import only from here.
 */
export { uploadRouter } from "./upload.routes";
export {
  attachUpload,
  attachUploadsInTx,
  getDownloadLink,
  getOwnedPartPhotoLink,
  getOwnedPhotoForAi,
  getProductPhotoUrls,
  getPublicCoverUrls,
  getPublicLogoUrls,
  getUploads,
  readPhotoForAi,
} from "./upload.service";
export type { AiPhotoPurpose } from "./upload.service";
