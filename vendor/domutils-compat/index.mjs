// Cheerio-select and css-select still expect the domutils 3 isTag export.
// Domutils 4 removed this re-export; restore it from its original implementation.
// All traversal, text extraction and sorting run through the patched upstream module.
export * from "domutils-v4";
export { isTag } from "domhandler";
