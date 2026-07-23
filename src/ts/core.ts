export const PRODUCT_NAME = "miku-json2xlsx";
export const RUNTIME_API_VERSION = 1;

export interface ProductInfo {
  name: string;
  version: string;
  runtimeApiVersion: number;
}

export function createProductInfo(version: string): ProductInfo {
  return {
    name: PRODUCT_NAME,
    version,
    runtimeApiVersion: RUNTIME_API_VERSION
  };
}
