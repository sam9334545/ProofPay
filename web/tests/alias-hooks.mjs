import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tryFile = (base) => [".ts", ".tsx", "/index.ts"].map((e) => base + e).find((f) => fs.existsSync(f));

export async function resolve(specifier, context, next) {
  if (specifier.startsWith("@/")) {
    const file = tryFile(path.join(root, specifier.slice(2)));
    if (file) return next(pathToFileURL(file).href, context);
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && !path.extname(specifier) && context.parentURL?.startsWith("file:")) {
    const file = tryFile(path.resolve(path.dirname(fileURLToPath(context.parentURL)), specifier));
    if (file) return next(pathToFileURL(file).href, context);
  }
  return next(specifier, context);
}
