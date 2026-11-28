// Assemble la page autonome : le gabarit HTML + le code (interface, moteur, modèle) en un seul fichier.
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const out = await build({ entryPoints: ["app.ts"], bundle: true, format: "iife", target: "es2020", write: false, charset: "utf8" });
const code = out.outputFiles[0].text.replaceAll("</script", "<\\/script");
const html = readFileSync("index.template.html", "utf8").replace("/*__BUNDLE__*/", () => code);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/index.html", html);
console.log(`dist/index.html — ${(html.length / 1024).toFixed(0)} Ko`);
