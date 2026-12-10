// Lets `node --test` import the package's .tsx files: a loader hook compiles
// JSX with Vite's Oxc transform. Logic tests (.ts) need nothing; render tests
// (`*.render.test.ts`) import components through this hook.
import { register } from "node:module";

register("./tsx-loader.ts", import.meta.url);
