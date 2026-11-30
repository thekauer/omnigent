// The build's product file, `web/product.json` (`{ "theme": ..., "settings": ..., "layout": ... }`),
// when a build ships one: the middle source of the product theme (`theme/productTheme.ts`) and of
// the product's settings and layout (`product/productConfig.ts`), below an embed's `product` prop
// and above the server's `/v1/info` blocks.
//
// The dev server can serve another file in its place: `OMNIGENT_PRODUCT_JSON=/path/product.json`
// (`vite.omnigentProductFile.ts`), which replaces this module's value with that file's, so a
// dev server against a server whose config you don't control still shows the product's look.

const FILES = import.meta.glob<unknown>("../../product.json", {
  eager: true,
  import: "default",
});

/** The build's product file, parsed; undefined when the build ships none. */
export const BUILD_PRODUCT_FILE: unknown = Object.values(FILES)[0];
