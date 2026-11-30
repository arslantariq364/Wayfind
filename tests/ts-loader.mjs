import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import path from "node:path";
import ts from "typescript";

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "server-only") {
    return { shortCircuit: true, url: "data:text/javascript,export default {};" };
  }

  if (specifier.startsWith("next/") && !specifier.endsWith(".js")) {
    try {
      return await nextResolve(`${specifier}.js`, context);
    } catch {}
  }

  let mapped = specifier;
  if (mapped.startsWith("@/")) {
    mapped = pathToFileURL(path.join(PROJECT_ROOT, "src", mapped.slice(2))).href;
  }

  if (mapped.startsWith(".") || mapped.startsWith("file://")) {
    const base = mapped.startsWith("file://")
      ? fileURLToPath(mapped)
      : path.resolve(path.dirname(fileURLToPath(context.parentURL)), mapped);
    for (const candidate of [base, `${base}.ts`, `${base}.tsx`, path.join(base, "index.ts")]) {
      if (existsSync(candidate) && !candidate.endsWith(path.sep)) {
        try {
          // Ensure it's a file, not a directory
          if (candidate.endsWith(".ts") || candidate.endsWith(".tsx") || candidate.endsWith(".js") || candidate.endsWith(".mjs")) {
            return nextResolve(pathToFileURL(candidate).href, context);
          }
        } catch {
          // ignore
        }
      }
    }
  }

  return nextResolve(mapped, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file://") && (url.endsWith(".ts") || url.endsWith(".tsx"))) {
    const filePath = fileURLToPath(url);
    const rawSource = readFileSync(filePath, "utf8");
    const transpiled = ts.transpileModule(rawSource, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ESNext,
        jsx: ts.JsxEmit.ReactJSX,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        esModuleInterop: true,
      },
      fileName: filePath,
    });
    return {
      format: "module",
      shortCircuit: true,
      source: transpiled.outputText,
    };
  }
  return nextLoad(url, context);
}
