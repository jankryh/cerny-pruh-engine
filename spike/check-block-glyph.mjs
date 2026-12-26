// Does each Liberation face (DocCloak's fallback) have a glyph for U+2588 FULL BLOCK?
import { readFileSync, readdirSync } from "node:fs";
import fontkit from "@cantoo/fontkit";
const dir = "node_modules/@doccloak/core/fonts/liberation/";
for (const f of readdirSync(dir).filter((f) => f.endsWith(".ttf"))) console.log(f, fontkit.create(readFileSync(dir + f)).hasGlyphForCodePoint(0x2588));
