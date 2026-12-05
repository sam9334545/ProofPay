import { register } from "node:module";
// Lets tests import app code that uses the "@/" alias and extensionless paths.
register("./alias-hooks.mjs", import.meta.url);
